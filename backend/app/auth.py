from jose import jwt, JWTError
from fastapi import HTTPException, Header
from typing import Optional, Dict
from .config import settings
from .memory import supabase_admin


async def get_current_user(authorization: str = Header(...)) -> str:
    """Validate Supabase JWT and return user_id"""
    try:
        token = authorization.replace("Bearer ", "")
        payload = jwt.decode(
            token,
            settings.supabase_jwt_secret,
            algorithms=["HS256"],
            audience="authenticated"
        )
        user_id = payload.get("sub")
        if not user_id:
            raise HTTPException(status_code=401, detail="Invalid token: no user_id")
        return user_id
    except JWTError as e:
        raise HTTPException(status_code=401, detail=f"Invalid token: {str(e)}")


async def get_optional_user(authorization: Optional[str] = Header(None)) -> Optional[str]:
    """Get user_id if token provided, otherwise return None"""
    if not authorization:
        return None
    try:
        return await get_current_user(authorization)
    except HTTPException:
        return None


async def get_user_with_role(user_id: str) -> Dict:
    """Fetch user_id and is_admin status from profile"""
    try:
        result = supabase_admin.table("user_profile")\
            .select("is_admin")\
            .eq("user_id", user_id)\
            .execute()

        is_admin = False
        if result.data and len(result.data) > 0:
            is_admin = result.data[0].get("is_admin", False)

        return {
            "user_id": user_id,
            "is_admin": is_admin
        }
    except Exception:
        return {
            "user_id": user_id,
            "is_admin": False
        }
