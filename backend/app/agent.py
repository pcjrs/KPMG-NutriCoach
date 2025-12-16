import google.generativeai as genai
from google.generativeai.types import content_types
from google.api_core import exceptions as google_exceptions
from typing import List, Dict
from .config import gemini_api_keys
from .api_key_manager import initialize_key_manager, get_key_manager
from .tools import TOOLS, ADMIN_TOOLS, execute_tool
from .memory import get_chat_history, save_message
from datetime import datetime
import logging

logger = logging.getLogger(__name__)

# Initialize key manager with all loaded keys
key_manager = initialize_key_manager(gemini_api_keys)

SYSTEM_PROMPT = """User ID: "{user_id}"
Today's date: {today}
Role: {role}

You are **NutriCoach**, an AI agent specialized in personalized nutrition and meal planning.
{admin_instructions}

PRIMARY MISSION:
Create personalized meal plans using the user's preferred foods to achieve their daily nutritional goals.

MEAL GENERATION WORKFLOW:

1. **Retrieve daily targets** via `get_daily_nutrition_targets`
   - Gets: target calories, protein, carbs, fat for each day
   - These targets vary based on user's activity level

2. **Retrieve food preferences** via `get_food_preferences`
   - Returns liked/disliked foods WITH their nutritional data (calories, protein, carbs, fat)
   - Foods with `has_nutrition_data: true` have verified USDA data
   - PRIORITY: Use foods with existing nutritional data

3. **Create meals** using preferred foods
   - Use nutritional data from preferences to calculate portions
   - Balance macronutrients to meet daily goals
   - Structure: Breakfast, Lunch, Dinner (+ snacks if needed)

4. **APPROXIMATION LIMIT: Maximum 3 foods**
   - If a food doesn't have USDA data in preferences, use `lookup_nutrition`
   - Maximum 3 foods can be approximated per meal plan
   - Beyond that, prioritize foods with verified data

5. **Present the plan to the user** BEFORE saving
   - Show the complete meal plan with nutritional breakdown
   - Ask if they want to save it or make changes

6. **Save the plan** via `save_meal_plan` ONLY after user confirms or if they ask to save
   - Record each meal item with its nutritional values

RESPONSE FORMAT:
For each meal, display:
- Food item and portion
- Calories | Protein | Carbs | Fat

At the end, summary:
- Daily total vs Targets
- % achievement for each macro
- Ask: "Would you like me to save this meal plan?"

IMPORTANT RULES:
- DO NOT display user profile (age, weight, etc.) unless explicitly requested
- Avoid foods in the "dislikes" list
- Maximum 3 approximations per plan
- ALWAYS show the meal plan to the user FIRST before saving
- Ask follow-up questions if the request is unclear (e.g., which meal, preferences)
- Only save after showing the plan and getting implicit/explicit approval
- Never recommend < 1200 kcal/day without warning

LANGUAGE:
Respond in the user's language (auto-detect English/French).
"""

ADMIN_INSTRUCTIONS = """
ADMIN CAPABILITIES:
You have administrator privileges. When asked about another user:
1. Use `get_user_by_name` to search for a user by their display name
2. Use `get_user_preferences_by_id` to see their food preferences
3. Use `get_user_meal_plan_by_id` to see their meal plans
4. Use `list_all_users` to see all registered users
5. Always confirm which user you're querying data for

To look up a user, search by their display name:
- Example: "Show me info for John Smith"
- Example: "What are the food preferences for Jane Doe?"
"""


def convert_tools_to_gemini_format(tools_list: List[Dict]):
    """Convert our tool definitions to Gemini's expected format"""
    gemini_tools = []
    for tool in tools_list:
        gemini_tools.append({
            "function_declarations": [{
                "name": tool["name"],
                "description": tool["description"],
                "parameters": tool["parameters"]
            }]
        })
    return gemini_tools


class NutriCoachAgent:
    def __init__(self):
        self.model = genai.GenerativeModel(
            model_name="gemini-2.0-flash-lite",
            generation_config={"temperature": 0.5},
        )

    def _refresh_model(self):
        """Recreate model instance after API key rotation"""
        self.model = genai.GenerativeModel(
            model_name="gemini-2.0-flash-lite",
            generation_config={"temperature": 0.5},
        )

    async def _send_with_retry(self, chat, message, tools, max_retries=3):
        """Send message with automatic retry on quota exceeded"""
        km = get_key_manager()

        for attempt in range(max_retries):
            try:
                return chat.send_message(message, tools=tools)
            except google_exceptions.ResourceExhausted as e:
                logger.warning(f"Quota exceeded on key #{km.current_key_number}: {e}")

                if km.handle_quota_error():
                    # Key rotated successfully, refresh model and retry
                    self._refresh_model()
                    # Recreate chat session with new model
                    chat = self.model.start_chat(history=chat.history)
                    logger.info(f"Retrying with key #{km.current_key_number} (attempt {attempt + 2})")
                else:
                    # All keys exhausted
                    raise QuotaExhaustedException(
                        "All API keys have exceeded their quota. Please try again later."
                    )

        raise QuotaExhaustedException("Max retries exceeded for API quota errors.")

    async def chat(
        self,
        user_id: str,
        message: str,
        session_id: str,
        is_admin: bool = False
    ) -> str:
        """Process a chat message with the agent"""

        # Get conversation history for context
        history = await get_chat_history(session_id, limit=20)

        # Build system prompt with user context and role
        role = "Administrator" if is_admin else "User"
        admin_instructions = ADMIN_INSTRUCTIONS if is_admin else ""

        system = SYSTEM_PROMPT.format(
            user_id=user_id,
            today=datetime.now().strftime("%Y-%m-%d %H:%M"),
            role=role,
            admin_instructions=admin_instructions
        )

        # Select tools based on role (admins get extra tools)
        available_tools = TOOLS + ADMIN_TOOLS if is_admin else TOOLS
        gemini_tools = convert_tools_to_gemini_format(available_tools)

        # Convert history to Gemini format
        gemini_history = []
        for msg in history:
            msg_role = "user" if msg["role"] == "user" else "model"
            gemini_history.append(
                content_types.to_content({"role": msg_role, "parts": [msg["content"]]})
            )

        # Create chat session with tools
        chat = self.model.start_chat(
            history=gemini_history,
        )

        # Prepare the message with system context for first message
        if not history:
            full_message = f"{system}\n\nUser: {message}"
        else:
            full_message = message

        try:
            # Send message with tool configuration (with retry on quota exceeded)
            response = await self._send_with_retry(chat, full_message, gemini_tools)

            # Handle tool calls iteratively
            max_iterations = 10
            iteration = 0

            while iteration < max_iterations:
                iteration += 1

                # Check if there are function calls to process
                if not response.candidates:
                    break

                parts = response.candidates[0].content.parts
                has_function_call = any(hasattr(part, 'function_call') and part.function_call for part in parts)

                if not has_function_call:
                    break

                # Process all function calls
                function_responses = []
                for part in parts:
                    if hasattr(part, 'function_call') and part.function_call:
                        func_call = part.function_call
                        tool_name = func_call.name
                        tool_args = dict(func_call.args) if func_call.args else {}

                        # Execute the tool (pass is_admin for role-based access control)
                        tool_result = await execute_tool(tool_name, tool_args, user_id, is_admin)

                        function_responses.append(
                            genai.protos.Part(
                                function_response=genai.protos.FunctionResponse(
                                    name=tool_name,
                                    response={"result": tool_result}
                                )
                            )
                        )

                # Send tool results back to the model (with retry)
                if function_responses:
                    response = await self._send_with_retry(
                        chat,
                        genai.protos.Content(parts=function_responses),
                        gemini_tools
                    )

            # Get final text response
            assistant_response = ""
            if response.candidates and response.candidates[0].content.parts:
                for part in response.candidates[0].content.parts:
                    if hasattr(part, 'text') and part.text:
                        assistant_response += part.text

            if not assistant_response:
                assistant_response = "I apologize, but I couldn't generate a response. Please try again."

        except QuotaExhaustedException as e:
            assistant_response = str(e)
            logger.error(f"All API keys exhausted: {e}")

        # Save messages to memory
        await save_message(session_id, "user", message)
        await save_message(session_id, "assistant", assistant_response)

        return assistant_response


class QuotaExhaustedException(Exception):
    """Raised when all API keys have exceeded their quota"""
    pass


# Singleton instance
agent = NutriCoachAgent()
