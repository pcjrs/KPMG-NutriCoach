from supabase import create_client, Client
from .config import settings
from typing import List, Dict, Optional

# Initialize Supabase clients
# Anon client for read operations (respects RLS)
supabase: Client = create_client(settings.supabase_url, settings.supabase_anon_key)

# Service role client for write operations (bypasses RLS)
# Backend already validates JWT, so security is maintained at API level
supabase_admin: Client = create_client(settings.supabase_url, settings.supabase_service_role_key)


async def get_or_create_session(user_id: str, session_id: Optional[str] = None) -> str:
    """Get existing session or create new one"""
    if session_id:
        # Verify session belongs to user (read operation - use anon client)
        result = supabase.table("chat_sessions")\
            .select("id")\
            .eq("id", session_id)\
            .eq("user_id", user_id)\
            .execute()
        if result.data:
            return session_id

    # Create new session (write operation - use admin client)
    result = supabase_admin.table("chat_sessions")\
        .insert({"user_id": user_id})\
        .execute()
    return result.data[0]["id"]


async def get_chat_history(session_id: str, limit: int = 20) -> List[Dict]:
    """Get recent messages for context window"""
    result = supabase.table("chat_messages")\
        .select("role, content")\
        .eq("session_id", session_id)\
        .order("created_at", desc=False)\
        .limit(limit)\
        .execute()
    return result.data


async def save_message(session_id: str, role: str, content: str):
    """Save a message to the session (write operation - use admin client)"""
    supabase_admin.table("chat_messages").insert({
        "session_id": session_id,
        "role": role,
        "content": content
    }).execute()


async def get_user_sessions(user_id: str) -> List[Dict]:
    """Get all chat sessions for a user"""
    result = supabase.table("chat_sessions")\
        .select("id, title, updated_at")\
        .eq("user_id", user_id)\
        .order("updated_at", desc=True)\
        .execute()
    return result.data


async def delete_session(user_id: str, session_id: str) -> bool:
    """Delete a chat session (write operation - use admin client)"""
    result = supabase_admin.table("chat_sessions")\
        .delete()\
        .eq("id", session_id)\
        .eq("user_id", user_id)\
        .execute()
    return len(result.data) > 0
