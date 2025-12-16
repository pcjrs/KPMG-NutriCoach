"""User profile and food preferences management"""
import httpx
from typing import List, Dict, Optional
from pydantic import BaseModel
from .memory import supabase, supabase_admin

# USDA API configuration
USDA_API_KEY = "FuucSsEpd2DJZLhuEDqOnUlzcEOlqkC3YjIwlWtW"
USDA_API_URL = "https://api.nal.usda.gov/fdc/v1/foods/search"


class FoodPreference(BaseModel):
    food_name: str
    preference_type: str  # 'like' or 'dislike'
    fdc_id: Optional[int] = None
    calories: Optional[float] = None
    protein_g: Optional[float] = None
    fat_g: Optional[float] = None
    carbs_g: Optional[float] = None


class UserProfileUpdate(BaseModel):
    age: Optional[int] = None
    weight_lbs: Optional[float] = None
    height_inches: Optional[float] = None
    sex: Optional[str] = None
    goal: Optional[str] = None
    display_name: Optional[str] = None


async def get_user_profile(user_id: str) -> Optional[Dict]:
    """Get user profile data (use admin client to bypass RLS)"""
    result = supabase_admin.table("user_profile")\
        .select("*")\
        .eq("user_id", user_id)\
        .execute()
    return result.data[0] if result.data else None


async def update_user_profile(user_id: str, updates: UserProfileUpdate) -> Dict:
    """Update user profile data (write operation - use admin client with upsert)"""
    # Filter out None values
    data = {k: v for k, v in updates.model_dump().items() if v is not None}

    if not data:
        return {"error": "No data to update"}

    # Add user_id for upsert
    data["user_id"] = user_id

    # Use upsert to handle both insert and update in one operation
    result = supabase_admin.table("user_profile")\
        .upsert(data, on_conflict="user_id")\
        .execute()

    return result.data[0] if result.data else {"success": True}


async def get_food_preferences(user_id: str) -> List[Dict]:
    """Get all food preferences for a user (use admin client to bypass RLS)"""
    result = supabase_admin.table("food_preferences")\
        .select("id, food_name, preference_type, fdc_id, calories, protein_g, fat_g, carbs_g")\
        .eq("user_id_new", user_id)\
        .order("food_name")\
        .execute()
    return result.data


async def lookup_and_cache_usda(food_name: str) -> Optional[Dict]:
    """Look up USDA nutrition data and cache it"""
    # First check cache
    cache_result = supabase_admin.table("usda_food_cache")\
        .select("fdc_id, calories, protein_g, fat_g, carbs_g, description")\
        .eq("search_term", food_name)\
        .execute()

    if cache_result.data:
        return cache_result.data[0]

    # Not in cache, fetch from USDA API
    try:
        async with httpx.AsyncClient() as client:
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
                return None

            food = foods[0]
            nutrients = food.get("foodNutrients", [])

            def find_nutrient(nutrient_number: int) -> Optional[float]:
                for n in nutrients:
                    if str(n.get("nutrientNumber")) == str(nutrient_number):
                        return n.get("value")
                return None

            nutrition_data = {
                "fdc_id": food.get("fdcId"),
                "description": food.get("description"),
                "data_type": food.get("dataType"),
                "search_term": food_name,
                "calories": find_nutrient(208),
                "protein_g": find_nutrient(203),
                "fat_g": find_nutrient(204),
                "carbs_g": find_nutrient(205)
            }

            # Cache the result (ignore errors if already exists)
            try:
                supabase_admin.table("usda_food_cache").insert(nutrition_data).execute()
            except:
                pass  # Ignore cache insert errors (e.g., duplicate fdc_id)

            return nutrition_data
    except Exception as e:
        print(f"USDA API error for '{food_name}': {e}")
        return None


async def add_food_preference(user_id: str, preference: FoodPreference) -> Dict:
    """Add a new food preference with auto USDA enrichment"""
    data = {
        "user_id_new": user_id,
        "food_name": preference.food_name,
        "preference_type": preference.preference_type,
    }

    # Use provided nutrition data if available
    if preference.fdc_id:
        data["fdc_id"] = preference.fdc_id
    if preference.calories:
        data["calories"] = preference.calories
    if preference.protein_g:
        data["protein_g"] = preference.protein_g
    if preference.fat_g:
        data["fat_g"] = preference.fat_g
    if preference.carbs_g:
        data["carbs_g"] = preference.carbs_g

    # Auto-enrich with USDA data if no nutrition data provided
    if not preference.fdc_id:
        usda_data = await lookup_and_cache_usda(preference.food_name)
        if usda_data:
            data["fdc_id"] = usda_data.get("fdc_id")
            data["calories"] = usda_data.get("calories")
            data["protein_g"] = usda_data.get("protein_g")
            data["fat_g"] = usda_data.get("fat_g")
            data["carbs_g"] = usda_data.get("carbs_g")

    result = supabase_admin.table("food_preferences")\
        .insert(data)\
        .execute()

    if result.data:
        response = result.data[0]
        response["usda_enriched"] = data.get("fdc_id") is not None
        return response
    return {"error": "Failed to add preference"}


async def remove_food_preference(user_id: str, preference_id: int) -> bool:
    """Remove a food preference by ID (write operation - use admin client)"""
    result = supabase_admin.table("food_preferences")\
        .delete()\
        .eq("id", preference_id)\
        .eq("user_id_new", user_id)\
        .execute()

    return len(result.data) > 0


async def update_food_preference(
    user_id: str,
    preference_id: int,
    updates: Dict
) -> Dict:
    """Update an existing food preference (write operation - use admin client)"""
    # Filter allowed fields
    allowed_fields = {"food_name", "preference_type", "fdc_id", "calories", "protein_g", "fat_g", "carbs_g"}
    data = {k: v for k, v in updates.items() if k in allowed_fields and v is not None}

    if not data:
        return {"error": "No valid data to update"}

    result = supabase_admin.table("food_preferences")\
        .update(data)\
        .eq("id", preference_id)\
        .eq("user_id_new", user_id)\
        .execute()

    return result.data[0] if result.data else {"error": "Failed to update or not found"}
