import httpx
from typing import Any, Dict, Optional, List
from datetime import datetime, timedelta
from .config import settings
from .profile import get_user_profile as db_get_user_profile, get_food_preferences as db_get_food_preferences
from .memory import supabase_admin

# USDA API configuration
USDA_API_KEY = "FuucSsEpd2DJZLhuEDqOnUlzcEOlqkC3YjIwlWtW"
USDA_API_URL = "https://api.nal.usda.gov/fdc/v1/foods/search"

# Tool definitions for Gemini function calling
TOOLS = [
    {
        "name": "get_user_profile",
        "description": "Get user profile including age, weight, height, sex, and nutrition goals",
        "parameters": {
            "type": "object",
            "properties": {
                "user_id": {"type": "string", "description": "The user's UUID"}
            },
            "required": ["user_id"]
        }
    },
    {
        "name": "get_food_preferences",
        "description": "Get user's food preferences (likes and dislikes) WITH nutrition data (calories, protein, carbs, fat) from USDA. Use this to plan meals with accurate nutritional values.",
        "parameters": {
            "type": "object",
            "properties": {
                "user_id": {"type": "string", "description": "The user's UUID"}
            },
            "required": ["user_id"]
        }
    },
    {
        "name": "get_daily_nutrition_targets",
        "description": "Get user's daily calorie and macro targets for each day of the week based on their activity calendar",
        "parameters": {
            "type": "object",
            "properties": {
                "user_id": {"type": "string", "description": "The user's UUID"},
                "day_of_week": {"type": "string", "description": "Optional: specific day (Monday, Tuesday, etc.)"}
            },
            "required": ["user_id"]
        }
    },
    {
        "name": "get_nutrient_targets",
        "description": "Calculate and get user's BMR, TDEE, calorie and macro targets based on their profile and goals",
        "parameters": {
            "type": "object",
            "properties": {
                "user_id": {"type": "string", "description": "The user's UUID"}
            },
            "required": ["user_id"]
        }
    },
    {
        "name": "save_meal_plan",
        "description": "Save a meal plan item for a specific day and meal type",
        "parameters": {
            "type": "object",
            "properties": {
                "user_id": {"type": "string", "description": "The user's UUID"},
                "day_of_week": {"type": "string", "description": "Day of the week (e.g., Monday, Tuesday)"},
                "meal_type": {"type": "string", "enum": ["breakfast", "lunch", "dinner", "snack"], "description": "Type of meal"},
                "food_item": {"type": "string", "description": "Name of the food item"},
                "calories": {"type": "integer", "description": "Calories in the serving"},
                "protein_grams": {"type": "number", "description": "Protein in grams"},
                "carbs_grams": {"type": "number", "description": "Carbohydrates in grams"},
                "fat_grams": {"type": "number", "description": "Fat in grams"},
                "serving_size": {"type": "string", "description": "Serving size description"}
            },
            "required": ["user_id", "day_of_week", "meal_type", "food_item"]
        }
    },
    {
        "name": "lookup_nutrition",
        "description": "Look up nutritional information for a food item from the USDA database. Use this when you need accurate nutrition data for foods not in the user's preferences.",
        "parameters": {
            "type": "object",
            "properties": {
                "food_name": {"type": "string", "description": "Name of the food to look up (e.g., 'chicken breast', 'brown rice')"}
            },
            "required": ["food_name"]
        }
    },
    {
        "name": "get_meal_plan",
        "description": "Get existing meal plans for the user, optionally filtered by day or week",
        "parameters": {
            "type": "object",
            "properties": {
                "user_id": {"type": "string", "description": "The user's UUID"},
                "day_of_week": {"type": "string", "description": "Optional: specific day to filter"},
                "week": {"type": "string", "description": "Optional: week date (YYYY-MM-DD format)"}
            },
            "required": ["user_id"]
        }
    }
]

# Admin-only tools (only available to users with is_admin=True)
ADMIN_TOOLS = [
    {
        "name": "get_user_by_name",
        "description": "ADMIN ONLY: Search for a user by their display name and get their full profile",
        "parameters": {
            "type": "object",
            "properties": {
                "display_name": {
                    "type": "string",
                    "description": "The user's display name to search for"
                }
            },
            "required": ["display_name"]
        }
    },
    {
        "name": "get_user_preferences_by_id",
        "description": "ADMIN ONLY: Get food preferences for any user by their user ID",
        "parameters": {
            "type": "object",
            "properties": {
                "target_user_id": {
                    "type": "string",
                    "description": "The user ID to query"
                }
            },
            "required": ["target_user_id"]
        }
    },
    {
        "name": "get_user_meal_plan_by_id",
        "description": "ADMIN ONLY: Get meal plans for any user by their user ID",
        "parameters": {
            "type": "object",
            "properties": {
                "target_user_id": {
                    "type": "string",
                    "description": "The user ID to query"
                },
                "day_of_week": {
                    "type": "string",
                    "description": "Optional: specific day to filter"
                }
            },
            "required": ["target_user_id"]
        }
    },
    {
        "name": "list_all_users",
        "description": "ADMIN ONLY: List all registered users with their basic info (name, goal, created date)",
        "parameters": {
            "type": "object",
            "properties": {
                "limit": {
                    "type": "integer",
                    "description": "Maximum number of users to return (default 20)"
                }
            }
        }
    }
]


def calculate_nutrient_targets(profile: Dict) -> Dict:
    """Calculate BMR, TDEE, and macro targets based on user profile"""
    if not profile:
        return {"error": "No profile found"}

    age = profile.get("age")
    weight_lbs = profile.get("weight_lbs")
    height_inches = profile.get("height_inches")
    sex = profile.get("sex")
    goal = profile.get("goal")

    if not all([age, weight_lbs, height_inches, sex]):
        return {"error": "Incomplete profile - missing age, weight, height, or sex"}

    # Convert to metric
    weight_kg = weight_lbs * 0.453592
    height_cm = height_inches * 2.54

    # Calculate BMR using Mifflin-St Jeor equation
    if sex == "homme":
        bmr = 10 * weight_kg + 6.25 * height_cm - 5 * age + 5
    else:
        bmr = 10 * weight_kg + 6.25 * height_cm - 5 * age - 161

    # Assume moderate activity level (1.55 multiplier)
    tdee = bmr * 1.55

    # Adjust based on goal
    if goal == "perte_de_poids":
        calorie_target = tdee - 500  # 500 calorie deficit
        protein_ratio = 0.30
        carb_ratio = 0.40
        fat_ratio = 0.30
    elif goal == "prise_de_masse":
        calorie_target = tdee + 300  # 300 calorie surplus
        protein_ratio = 0.30
        carb_ratio = 0.45
        fat_ratio = 0.25
    elif goal == "performance_sportive":
        calorie_target = tdee + 200
        protein_ratio = 0.25
        carb_ratio = 0.50
        fat_ratio = 0.25
    else:  # maintien
        calorie_target = tdee
        protein_ratio = 0.25
        carb_ratio = 0.45
        fat_ratio = 0.30

    # Calculate macros in grams
    protein_g = (calorie_target * protein_ratio) / 4  # 4 cal/g
    carbs_g = (calorie_target * carb_ratio) / 4  # 4 cal/g
    fat_g = (calorie_target * fat_ratio) / 9  # 9 cal/g

    return {
        "bmr": round(bmr),
        "tdee": round(tdee),
        "calorie_target": round(calorie_target),
        "protein_g": round(protein_g),
        "carbs_g": round(carbs_g),
        "fat_g": round(fat_g),
        "goal": goal or "maintien"
    }


async def lookup_usda_nutrition(food_name: str) -> Dict:
    """Look up nutrition data from USDA API"""
    async with httpx.AsyncClient() as client:
        try:
            response = await client.get(
                USDA_API_URL,
                params={
                    "api_key": USDA_API_KEY,
                    "query": food_name,
                    "dataType": "Foundation",
                    "pageSize": 1
                },
                timeout=15.0
            )
            response.raise_for_status()
            data = response.json()

            foods = data.get("foods", [])
            if not foods:
                return {"error": f"No USDA data found for '{food_name}'"}

            food = foods[0]
            nutrients = food.get("foodNutrients", [])

            def find_nutrient(nutrient_number: int) -> Optional[float]:
                for n in nutrients:
                    if str(n.get("nutrientNumber")) == str(nutrient_number) or n.get("nutrientId") == nutrient_number:
                        return n.get("value")
                return None

            return {
                "fdc_id": food.get("fdcId"),
                "food_name": food_name,
                "description": food.get("description"),
                "calories": find_nutrient(208),
                "protein_g": find_nutrient(203),
                "fat_g": find_nutrient(204),
                "carbs_g": find_nutrient(205),
                "source": "usda_api"
            }
        except Exception as e:
            return {"error": f"USDA API error: {str(e)}"}


async def get_daily_targets_from_db(user_id: str, day_of_week: Optional[str] = None) -> Dict:
    """Get daily nutrition targets from daily_nutrition_summary table"""
    try:
        # Get current week's Monday
        today = datetime.now()
        days_since_monday = today.weekday()
        monday = today - timedelta(days=days_since_monday)
        week_date = monday.strftime("%Y-%m-%d")

        query = supabase_admin.table("daily_nutrition_summary")\
            .select("day_of_week, target_calories, target_protein, target_carbs_new, target_fat_new")\
            .eq("user_id_new", user_id)\
            .eq("week_new", week_date)

        if day_of_week:
            query = query.eq("day_of_week", day_of_week)

        result = query.execute()

        if result.data:
            targets = []
            for row in result.data:
                targets.append({
                    "day": row["day_of_week"],
                    "calories": row["target_calories"],
                    "protein_g": row["target_protein"],
                    "carbs_g": row["target_carbs_new"],
                    "fat_g": row["target_fat_new"]
                })
            return {"targets": targets, "week": week_date}
        else:
            return {"error": "No daily targets found", "message": "Activity calendar not set up"}
    except Exception as e:
        return {"error": f"Failed to get daily targets: {str(e)}"}


async def save_meal_plan_to_db(
    user_id: str,
    day_of_week: str,
    meal_type: str,
    food_item: str,
    calories: Optional[int] = None,
    protein_grams: Optional[float] = None,
    carbs_grams: Optional[float] = None,
    fat_grams: Optional[float] = None,
    serving_size: Optional[str] = None
) -> Dict:
    """Save a meal plan item to the database"""
    try:
        # Get current week's Monday
        today = datetime.now()
        days_since_monday = today.weekday()
        monday = today - timedelta(days=days_since_monday)
        week_date = monday.strftime("%Y-%m-%d")

        data = {
            "user_id_new": user_id,
            "day_of_week": day_of_week,
            "meal_type": meal_type,
            "food_item": food_item,
            "week_new": week_date
        }

        if calories is not None:
            data["calories"] = int(calories)  # Convert to int for database
        if protein_grams is not None:
            data["protein_grams"] = float(protein_grams)
        if carbs_grams is not None:
            data["carbs_grams"] = float(carbs_grams)
        if fat_grams is not None:
            data["fat_grams"] = float(fat_grams)
        if serving_size is not None:
            data["serving_size"] = serving_size

        result = supabase_admin.table("meal_plan").insert(data).execute()

        if result.data:
            return {"success": True, "meal_id": result.data[0].get("id")}
        else:
            return {"error": "Failed to save meal plan"}
    except Exception as e:
        return {"error": f"Failed to save meal plan: {str(e)}"}


async def get_meal_plan_from_db(user_id: str, day_of_week: Optional[str] = None) -> Dict:
    """Get meal plans from database"""
    try:
        # Get current week's Monday
        today = datetime.now()
        days_since_monday = today.weekday()
        monday = today - timedelta(days=days_since_monday)
        week_date = monday.strftime("%Y-%m-%d")

        query = supabase_admin.table("meal_plan")\
            .select("*")\
            .eq("user_id_new", user_id)\
            .eq("week_new", week_date)

        if day_of_week:
            query = query.eq("day_of_week", day_of_week)

        result = query.order("created_date", desc=False).execute()

        return {"meal_plans": result.data, "week": week_date}
    except Exception as e:
        return {"error": f"Failed to get meal plans: {str(e)}"}


async def execute_tool(tool_name: str, args: Dict[str, Any], user_id: str, is_admin: bool = False) -> Dict:
    """Execute a tool with role-based access control"""

    # Define admin-only tools
    admin_only_tools = ["get_user_by_name", "get_user_preferences_by_id",
                        "get_user_meal_plan_by_id", "list_all_users"]

    # Check if tool requires admin
    if tool_name in admin_only_tools and not is_admin:
        return {"error": "This operation requires administrator privileges"}

    # For regular tools, inject user_id for security
    if tool_name not in admin_only_tools:
        args["user_id"] = user_id

    # ==================== ADMIN TOOLS ====================

    if tool_name == "get_user_by_name":
        display_name = args.get("display_name", "")
        if not display_name:
            return {"error": "display_name is required"}
        try:
            # Search for user by display name (case-insensitive partial match)
            result = supabase_admin.table("user_profile")\
                .select("user_id, display_name, age, weight_lbs, height_inches, sex, goal, created_at")\
                .ilike("display_name", f"%{display_name}%")\
                .execute()

            if not result.data:
                return {"error": f"No user found with name containing '{display_name}'"}

            users = []
            for user in result.data:
                users.append({
                    "user_id": user.get("user_id"),
                    "display_name": user.get("display_name"),
                    "age": user.get("age"),
                    "weight_lbs": user.get("weight_lbs"),
                    "height_inches": user.get("height_inches"),
                    "sex": user.get("sex"),
                    "goal": user.get("goal"),
                    "created_at": user.get("created_at")
                })
            return {"users_found": len(users), "users": users}
        except Exception as e:
            return {"error": f"Failed to search users: {str(e)}"}

    elif tool_name == "get_user_preferences_by_id":
        target_user_id = args.get("target_user_id", "")
        if not target_user_id:
            return {"error": "target_user_id is required"}
        try:
            preferences = await db_get_food_preferences(target_user_id)
            likes = []
            dislikes = []
            for p in preferences:
                food_data = {
                    "food_name": p.get("food_name"),
                    "calories": p.get("calories"),
                    "protein_g": p.get("protein_g"),
                    "carbs_g": p.get("carbs_g"),
                    "fat_g": p.get("fat_g"),
                }
                if p.get("preference_type") == "like":
                    likes.append(food_data)
                else:
                    dislikes.append(food_data)
            return {
                "target_user_id": target_user_id,
                "likes": likes,
                "dislikes": dislikes,
                "total_count": len(preferences)
            }
        except Exception as e:
            return {"error": f"Failed to get preferences: {str(e)}"}

    elif tool_name == "get_user_meal_plan_by_id":
        target_user_id = args.get("target_user_id", "")
        if not target_user_id:
            return {"error": "target_user_id is required"}
        day = args.get("day_of_week")
        result = await get_meal_plan_from_db(target_user_id, day)
        result["target_user_id"] = target_user_id
        return result

    elif tool_name == "list_all_users":
        limit = args.get("limit", 20)
        try:
            result = supabase_admin.table("user_profile")\
                .select("user_id, display_name, goal, created_at")\
                .order("created_at", desc=True)\
                .limit(limit)\
                .execute()

            users = []
            for user in result.data:
                users.append({
                    "user_id": user.get("user_id"),
                    "display_name": user.get("display_name") or "Unnamed",
                    "goal": user.get("goal") or "Not set",
                    "created_at": user.get("created_at")
                })
            return {"total_users": len(users), "users": users}
        except Exception as e:
            return {"error": f"Failed to list users: {str(e)}"}

    # ==================== REGULAR TOOLS ====================

    elif tool_name == "get_user_profile":
        try:
            profile = await db_get_user_profile(user_id)
            if not profile:
                return {"error": "No profile found", "message": "User has not set up their profile yet"}
            return {"profile": profile}
        except Exception as e:
            return {"error": f"Failed to get profile: {str(e)}"}

    elif tool_name == "get_food_preferences":
        try:
            preferences = await db_get_food_preferences(user_id)
            likes = []
            dislikes = []
            for p in preferences:
                food_data = {
                    "food_name": p.get("food_name"),
                    "fdc_id": p.get("fdc_id"),
                    "calories": p.get("calories"),
                    "protein_g": p.get("protein_g"),
                    "carbs_g": p.get("carbs_g"),
                    "fat_g": p.get("fat_g"),
                    "has_nutrition_data": p.get("fdc_id") is not None
                }
                if p.get("preference_type") == "like":
                    likes.append(food_data)
                else:
                    dislikes.append(food_data)
            return {
                "likes": likes,
                "dislikes": dislikes,
                "total_count": len(preferences),
                "with_nutrition_data": sum(1 for p in preferences if p.get("fdc_id"))
            }
        except Exception as e:
            return {"error": f"Failed to get preferences: {str(e)}"}

    elif tool_name == "get_nutrient_targets":
        try:
            profile = await db_get_user_profile(user_id)
            if not profile:
                return {"error": "No profile found", "message": "User has not set up their profile yet"}
            return calculate_nutrient_targets(profile)
        except Exception as e:
            return {"error": f"Failed to calculate targets: {str(e)}"}

    elif tool_name == "get_daily_nutrition_targets":
        day = args.get("day_of_week")
        return await get_daily_targets_from_db(user_id, day)

    elif tool_name == "save_meal_plan":
        return await save_meal_plan_to_db(
            user_id=user_id,
            day_of_week=args.get("day_of_week", ""),
            meal_type=args.get("meal_type", ""),
            food_item=args.get("food_item", ""),
            calories=args.get("calories"),
            protein_grams=args.get("protein_grams"),
            carbs_grams=args.get("carbs_grams"),
            fat_grams=args.get("fat_grams"),
            serving_size=args.get("serving_size")
        )

    elif tool_name == "get_meal_plan":
        day = args.get("day_of_week")
        return await get_meal_plan_from_db(user_id, day)

    elif tool_name == "lookup_nutrition":
        food_name = args.get("food_name", "")
        if not food_name:
            return {"error": "food_name is required"}
        return await lookup_usda_nutrition(food_name)

    else:
        return {"error": f"Unknown tool: {tool_name}"}
