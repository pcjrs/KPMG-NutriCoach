from fastapi import FastAPI, Depends, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import Optional, List, Dict
from datetime import datetime, timedelta
from .auth import get_current_user, get_user_with_role
from .agent import agent
from .memory import get_or_create_session, get_user_sessions, delete_session, supabase, supabase_admin
from .profile import (
    get_user_profile,
    update_user_profile,
    get_food_preferences,
    add_food_preference,
    remove_food_preference,
    update_food_preference,
    FoodPreference,
    UserProfileUpdate
)

app = FastAPI(
    title="NutriCoach API",
    description="AI-powered nutrition coaching backend",
    version="1.0.0"
)

# CORS middleware - configure for production
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Update with your frontend domain in production
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ============== Request/Response Models ==============

class ChatRequest(BaseModel):
    message: str
    session_id: Optional[str] = None


class ChatResponse(BaseModel):
    response: str
    session_id: str


class SessionResponse(BaseModel):
    id: str
    title: str
    updated_at: str


class FoodPreferenceRequest(BaseModel):
    food_name: str
    preference_type: str  # 'like' or 'dislike'
    fdc_id: Optional[int] = None
    calories: Optional[float] = None
    protein_g: Optional[float] = None
    fat_g: Optional[float] = None
    carbs_g: Optional[float] = None


class FoodPreferenceUpdateRequest(BaseModel):
    food_name: Optional[str] = None
    preference_type: Optional[str] = None
    fdc_id: Optional[int] = None
    calories: Optional[float] = None
    protein_g: Optional[float] = None
    fat_g: Optional[float] = None
    carbs_g: Optional[float] = None


class MealLogRequest(BaseModel):
    date: str  # YYYY-MM-DD format
    meal_type: str  # breakfast, lunch, dinner, snack
    food_item: str
    calories: Optional[float] = None
    protein_g: Optional[float] = None
    carbs_g: Optional[float] = None
    fat_g: Optional[float] = None
    serving_size: Optional[str] = None


# ============== Health Check ==============

@app.get("/api/health")
async def health():
    """Health check endpoint"""
    return {"status": "ok", "service": "nutricoach-api"}


# ============== Chat Endpoints ==============

@app.post("/api/chat", response_model=ChatResponse)
async def chat(
    request: ChatRequest,
    user_id: str = Depends(get_current_user)
):
    """Main chat endpoint - processes messages with the AI agent"""
    try:
        # Fetch user role for role-based access control
        user_context = await get_user_with_role(user_id)
        is_admin = user_context.get("is_admin", False)

        # Get or create chat session
        session_id = await get_or_create_session(user_id, request.session_id)

        # Process message with agent (pass admin status for role-based tools)
        response = await agent.chat(
            user_id=user_id,
            message=request.message,
            session_id=session_id,
            is_admin=is_admin
        )

        return ChatResponse(response=response, session_id=session_id)

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/sessions", response_model=List[SessionResponse])
async def get_sessions(user_id: str = Depends(get_current_user)):
    """Get all chat sessions for the current user"""
    sessions = await get_user_sessions(user_id)
    return sessions


@app.delete("/api/sessions/{session_id}")
async def delete_chat_session(
    session_id: str,
    user_id: str = Depends(get_current_user)
):
    """Delete a chat session"""
    success = await delete_session(user_id, session_id)
    if not success:
        raise HTTPException(status_code=404, detail="Session not found")
    return {"success": True}


# ============== Profile Endpoints ==============

@app.get("/api/profile")
async def get_profile(user_id: str = Depends(get_current_user)):
    """Get user profile data"""
    profile = await get_user_profile(user_id)
    if not profile:
        return {"user_id": user_id, "profile_exists": False}
    return profile


@app.patch("/api/profile")
async def update_profile(
    updates: UserProfileUpdate,
    user_id: str = Depends(get_current_user)
):
    """Update user profile data"""
    result = await update_user_profile(user_id, updates)
    return result


# ============== Food Preferences Endpoints ==============

@app.get("/api/preferences")
async def get_preferences(user_id: str = Depends(get_current_user)):
    """Get all food preferences for the current user"""
    preferences = await get_food_preferences(user_id)
    return {"preferences": preferences}


@app.post("/api/preferences")
async def add_preference(
    preference: FoodPreferenceRequest,
    user_id: str = Depends(get_current_user)
):
    """Add a new food preference"""
    pref = FoodPreference(
        food_name=preference.food_name,
        preference_type=preference.preference_type,
        fdc_id=preference.fdc_id,
        calories=preference.calories,
        protein_g=preference.protein_g,
        fat_g=preference.fat_g,
        carbs_g=preference.carbs_g
    )
    result = await add_food_preference(user_id, pref)
    return result


@app.patch("/api/preferences/{preference_id}")
async def update_preference(
    preference_id: int,
    updates: FoodPreferenceUpdateRequest,
    user_id: str = Depends(get_current_user)
):
    """Update an existing food preference"""
    result = await update_food_preference(
        user_id,
        preference_id,
        updates.model_dump(exclude_none=True)
    )
    return result


@app.delete("/api/preferences/{preference_id}")
async def delete_preference(
    preference_id: int,
    user_id: str = Depends(get_current_user)
):
    """Delete a food preference"""
    success = await remove_food_preference(user_id, preference_id)
    if not success:
        raise HTTPException(status_code=404, detail="Preference not found")
    return {"success": True}


# ============== Nutrition Targets Endpoint ==============

@app.get("/api/nutrition-targets")
async def get_nutrition_targets(user_id: str = Depends(get_current_user)):
    """Get BMR, TDEE, and macro targets with calculation breakdown"""
    profile = await get_user_profile(user_id)

    if not profile or profile.get("profile_exists") is False:
        raise HTTPException(status_code=404, detail="Profile not found. Please complete your profile first.")

    age = profile.get("age")
    weight_lbs = profile.get("weight_lbs")
    height_inches = profile.get("height_inches")
    sex = profile.get("sex")
    goal = profile.get("goal")

    if not all([age, weight_lbs, height_inches, sex]):
        raise HTTPException(
            status_code=400,
            detail="Incomplete profile. Please fill in age, weight, height, and sex."
        )

    # Convert to metric
    weight_kg = weight_lbs * 0.453592
    height_cm = height_inches * 2.54

    # Calculate BMR using Mifflin-St Jeor equation
    if sex == "homme":
        bmr = 10 * weight_kg + 6.25 * height_cm - 5 * age + 5
        sex_adjustment = "+ 5 (male)"
    else:
        bmr = 10 * weight_kg + 6.25 * height_cm - 5 * age - 161
        sex_adjustment = "- 161 (female)"

    # Activity multiplier (moderate by default)
    activity_multiplier = 1.55
    tdee = bmr * activity_multiplier

    # Goal adjustments
    goal_labels = {
        "perte_de_poids": ("Weight Loss", -500),
        "maintien": ("Maintenance", 0),
        "prise_de_masse": ("Muscle Gain", +300),
        "performance_sportive": ("Athletic Performance", +200)
    }
    goal_label, goal_adjustment = goal_labels.get(goal, ("Maintenance", 0))
    calorie_target = tdee + goal_adjustment

    # Macro ratios by goal
    macro_ratios = {
        "perte_de_poids": {"protein": 0.30, "carbs": 0.40, "fat": 0.30},
        "maintien": {"protein": 0.25, "carbs": 0.45, "fat": 0.30},
        "prise_de_masse": {"protein": 0.30, "carbs": 0.45, "fat": 0.25},
        "performance_sportive": {"protein": 0.25, "carbs": 0.50, "fat": 0.25}
    }
    ratios = macro_ratios.get(goal, macro_ratios["maintien"])

    protein_g = (calorie_target * ratios["protein"]) / 4
    carbs_g = (calorie_target * ratios["carbs"]) / 4
    fat_g = (calorie_target * ratios["fat"]) / 9

    return {
        "bmr": {
            "value": round(bmr),
            "formula": "Mifflin-St Jeor",
            "calculation": f"10 × {weight_kg:.1f}kg + 6.25 × {height_cm:.1f}cm - 5 × {age} {sex_adjustment}"
        },
        "tdee": {
            "value": round(tdee),
            "activity_multiplier": activity_multiplier,
            "activity_level": "Moderate"
        },
        "calorie_target": {
            "value": round(calorie_target),
            "goal": goal_label,
            "adjustment": goal_adjustment
        },
        "macros": {
            "protein": {
                "grams": round(protein_g),
                "percentage": round(ratios["protein"] * 100)
            },
            "carbs": {
                "grams": round(carbs_g),
                "percentage": round(ratios["carbs"] * 100)
            },
            "fat": {
                "grams": round(fat_g),
                "percentage": round(ratios["fat"] * 100)
            }
        }
    }


# ============== Meal Plan Endpoints ==============

def get_week_monday(date: datetime) -> str:
    """Get the Monday of the week for a given date"""
    monday = date - timedelta(days=date.weekday())
    return monday.strftime("%Y-%m-%d")


def get_day_name(date: datetime) -> str:
    """Get day name (Monday, Tuesday, etc.)"""
    days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
    return days[date.weekday()]


@app.get("/api/meal-plan")
async def get_meal_plan(
    date: Optional[str] = Query(None, description="Date in YYYY-MM-DD format"),
    user_id: str = Depends(get_current_user)
):
    """Get meal plan for a specific date or today"""
    try:
        if date:
            target_date = datetime.strptime(date, "%Y-%m-%d")
        else:
            target_date = datetime.now()

        week_monday = get_week_monday(target_date)
        day_name = get_day_name(target_date)

        # Query meal_plan table
        result = supabase.table("meal_plan")\
            .select("*")\
            .eq("user_id_new", user_id)\
            .eq("week_new", week_monday)\
            .eq("day_of_week", day_name)\
            .execute()

        # Group by meal_type
        meals = {"breakfast": [], "lunch": [], "dinner": [], "snack": []}
        totals = {"calories": 0, "protein": 0, "carbs": 0, "fat": 0}

        for item in result.data:
            meal_type = item.get("meal_type", "snack").lower()
            if meal_type not in meals:
                meal_type = "snack"

            meal_item = {
                "id": item.get("id"),
                "food_item": item.get("food_item"),
                "calories": item.get("calories") or 0,
                "protein_g": item.get("protein_grams") or 0,
                "carbs_g": item.get("carbs_grams") or 0,
                "fat_g": item.get("fat_grams") or 0,
                "serving_size": item.get("serving_size")
            }
            meals[meal_type].append(meal_item)

            totals["calories"] += meal_item["calories"]
            totals["protein"] += meal_item["protein_g"]
            totals["carbs"] += meal_item["carbs_g"]
            totals["fat"] += meal_item["fat_g"]

        return {
            "date": target_date.strftime("%Y-%m-%d"),
            "day_of_week": day_name,
            "meals": meals,
            "totals": {
                "calories": round(totals["calories"]),
                "protein_g": round(totals["protein"]),
                "carbs_g": round(totals["carbs"]),
                "fat_g": round(totals["fat"])
            }
        }
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid date format. Use YYYY-MM-DD")


@app.get("/api/meal-plan/week")
async def get_meal_plan_week(
    week: Optional[str] = Query(None, description="Week start date (Monday) in YYYY-MM-DD format"),
    user_id: str = Depends(get_current_user)
):
    """Get meal plan for entire week"""
    try:
        if week:
            week_monday = week
        else:
            week_monday = get_week_monday(datetime.now())

        result = supabase.table("meal_plan")\
            .select("*")\
            .eq("user_id_new", user_id)\
            .eq("week_new", week_monday)\
            .execute()

        # Group by day and meal_type
        days = {}
        for day in ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]:
            days[day] = {
                "meals": {"breakfast": [], "lunch": [], "dinner": [], "snack": []},
                "totals": {"calories": 0, "protein": 0, "carbs": 0, "fat": 0}
            }

        for item in result.data:
            day = item.get("day_of_week", "Monday")
            if day not in days:
                continue

            meal_type = item.get("meal_type", "snack").lower()
            if meal_type not in days[day]["meals"]:
                meal_type = "snack"

            meal_item = {
                "id": item.get("id"),
                "food_item": item.get("food_item"),
                "calories": item.get("calories") or 0,
                "protein_g": item.get("protein_grams") or 0,
                "carbs_g": item.get("carbs_grams") or 0,
                "fat_g": item.get("fat_grams") or 0,
                "serving_size": item.get("serving_size")
            }
            days[day]["meals"][meal_type].append(meal_item)
            days[day]["totals"]["calories"] += meal_item["calories"]
            days[day]["totals"]["protein"] += meal_item["protein_g"]
            days[day]["totals"]["carbs"] += meal_item["carbs_g"]
            days[day]["totals"]["fat"] += meal_item["fat_g"]

        return {
            "week_start": week_monday,
            "days": days
        }
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid date format. Use YYYY-MM-DD")


# ============== Meal Log Endpoints ==============

@app.post("/api/meal-log")
async def log_meal(
    meal: MealLogRequest,
    user_id: str = Depends(get_current_user)
):
    """Log an actually consumed meal"""
    try:
        target_date = datetime.strptime(meal.date, "%Y-%m-%d")
        week_monday = get_week_monday(target_date)
        day_name = get_day_name(target_date)

        try:
            # Insert into meal_log table
            result = supabase_admin.table("meal_log").insert({
                "user_id_new": user_id,
                "date": meal.date,
                "week_new": week_monday,
                "day_of_week": day_name,
                "meal_type": meal.meal_type,
                "food_item": meal.food_item,
                "calories": meal.calories,
                "protein_grams": meal.protein_g,
                "carbs_grams": meal.carbs_g,
                "fat_grams": meal.fat_g,
                "serving_size": meal.serving_size
            }).execute()

            return {"success": True, "id": result.data[0]["id"] if result.data else None}
        except Exception as e:
            raise HTTPException(status_code=500, detail=f"Meal logging not available: {str(e)}")
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid date format. Use YYYY-MM-DD")


@app.get("/api/meal-log")
async def get_meal_log(
    date: Optional[str] = Query(None, description="Date in YYYY-MM-DD format"),
    user_id: str = Depends(get_current_user)
):
    """Get logged meals for a specific date or today"""
    try:
        if date:
            target_date = datetime.strptime(date, "%Y-%m-%d")
        else:
            target_date = datetime.now()

        date_str = target_date.strftime("%Y-%m-%d")
        day_name = get_day_name(target_date)

        # Group by meal_type
        meals = {"breakfast": [], "lunch": [], "dinner": [], "snack": []}
        totals = {"calories": 0, "protein": 0, "carbs": 0, "fat": 0}

        try:
            result = supabase.table("meal_log")\
                .select("*")\
                .eq("user_id_new", user_id)\
                .eq("date", date_str)\
                .execute()

            for item in result.data:
                meal_type = item.get("meal_type", "snack").lower()
                if meal_type not in meals:
                    meal_type = "snack"

                meal_item = {
                    "id": item.get("id"),
                    "food_item": item.get("food_item"),
                    "calories": item.get("calories") or 0,
                    "protein_g": item.get("protein_grams") or 0,
                    "carbs_g": item.get("carbs_grams") or 0,
                    "fat_g": item.get("fat_grams") or 0,
                    "serving_size": item.get("serving_size"),
                    "logged_at": item.get("created_at")
                }
                meals[meal_type].append(meal_item)

                totals["calories"] += meal_item["calories"]
                totals["protein"] += meal_item["protein_g"]
                totals["carbs"] += meal_item["carbs_g"]
                totals["fat"] += meal_item["fat_g"]
        except Exception:
            # Table might not exist yet - return empty data
            pass

        return {
            "date": date_str,
            "day_of_week": day_name,
            "meals": meals,
            "totals": {
                "calories": round(totals["calories"]),
                "protein_g": round(totals["protein"]),
                "carbs_g": round(totals["carbs"]),
                "fat_g": round(totals["fat"])
            }
        }
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid date format. Use YYYY-MM-DD")


@app.delete("/api/meal-log/{log_id}")
async def delete_meal_log(
    log_id: int,
    user_id: str = Depends(get_current_user)
):
    """Delete a logged meal entry"""
    try:
        result = supabase_admin.table("meal_log")\
            .delete()\
            .eq("id", log_id)\
            .eq("user_id_new", user_id)\
            .execute()

        if not result.data:
            raise HTTPException(status_code=404, detail="Meal log entry not found")

        return {"success": True}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Meal log deletion not available: {str(e)}")
