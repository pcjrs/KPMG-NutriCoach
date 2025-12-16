# NutriCoach AI Agent - Vercel Deployment Plan

## Overview
Build a **Python AI agent** that orchestrates conversations using Google Gemini, calls n8n MCP tools, and manages memory in Supabase. Deploy with a Next.js chat UI on Vercel.

**Configuration:**
- **Location:** `C:\Users\pcjs\OneDrive\Documents\Coding\KPMG`
- **Platform:** Vercel (Free tier)
- **Auth/DB/Memory:** Existing Supabase project
- **LLM:** Google Gemini 2.0 Flash Lite (matching your n8n config)
- **Tools:** n8n MCP endpoints (no n8n chat trigger)

---

## Architecture

```
┌─────────────────┐     ┌───────────────────────────────┐     ┌─────────────────┐
│   Frontend      │────▶│     Python AI Agent           │────▶│   n8n MCP       │
│   (Next.js)     │     │     (FastAPI + Gemini)        │     │   Tools         │
│   Vercel        │     │     Vercel Serverless         │     │   n8n.kaso.ca   │
└────────┬────────┘     └─────────────┬─────────────────┘     └─────────────────┘
         │                            │                        ┌─────────────────┐
         │                            │                        │ • Meal Planning │
         │                            │                        │ • User Profile  │
         │                            │                        │ • get_nutrient  │
         │                            │                        │ • Nutrition API │
         │    ┌───────────────────────┘                        └─────────────────┘
         │    │
         ▼    ▼
    ┌─────────────────┐
    │    Supabase     │
    │  - Auth (JWT)   │
    │  - User Data    │
    │  - Chat Memory  │
    └─────────────────┘
```

---

## Components

### 1. Python AI Agent (FastAPI on Vercel)
- **LLM:** Google Gemini 2.0 Flash Lite via `google-generativeai` SDK
- **Tool Calling:** Call n8n MCP endpoints via HTTP
- **Memory:** Supabase chat_messages table
- **Auth:** Validate Supabase JWT, extract user_id

### 2. n8n MCP Tools (Already Built)
The Python agent will call these endpoints directly:
- `https://n8n.kaso.ca/mcp/meal-planning` - Meal planning operations
- `https://n8n.kaso.ca/mcp/user-profile-mcp` - User profile and preferences
- `https://n8n.kaso.ca/mcp/nutrition-api-mcp` - USDA nutrition lookup
- Plus workflow tools (get_nutrient_targets, etc.) - need HTTP endpoints

### 3. Chat UI (Next.js on Vercel)
- Chat interface with message input
- Supabase Auth (sign in/up + guest mode)
- JWT attached to every API request

### 4. Supabase (Existing)
- **Auth:** JWT for user sessions + anonymous for guests
- **Existing tables:** user_profile, meal_plan, food_preferences, etc.
- **New tables:** chat_sessions, chat_messages (for memory)

---

## Detailed Implementation Plan

### Phase 1: Supabase - Add Chat Memory Tables

Run this SQL in your Supabase SQL Editor:

```sql
-- Chat sessions
CREATE TABLE public.chat_sessions (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT DEFAULT 'New Chat',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Chat messages (conversation memory)
CREATE TABLE public.chat_messages (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  session_id UUID REFERENCES public.chat_sessions(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Indexes for performance
CREATE INDEX idx_chat_sessions_user ON public.chat_sessions(user_id);
CREATE INDEX idx_chat_messages_session ON public.chat_messages(session_id);
CREATE INDEX idx_chat_messages_created ON public.chat_messages(created_at);

-- Enable RLS
ALTER TABLE public.chat_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;

-- RLS Policies
CREATE POLICY "Users own their sessions" ON public.chat_sessions
  FOR ALL USING (auth.uid() = user_id);

CREATE POLICY "Users own their messages" ON public.chat_messages
  FOR ALL USING (
    session_id IN (SELECT id FROM public.chat_sessions WHERE user_id = auth.uid())
  );

-- Function to update session timestamp
CREATE OR REPLACE FUNCTION update_session_timestamp()
RETURNS TRIGGER AS $$
BEGIN
  UPDATE public.chat_sessions SET updated_at = NOW() WHERE id = NEW.session_id;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER update_session_on_message
  AFTER INSERT ON public.chat_messages
  FOR EACH ROW EXECUTE FUNCTION update_session_timestamp();
```

Also enable **Anonymous Auth**:
- Supabase Dashboard → Authentication → Providers → Enable "Anonymous Sign-ins"

---

### Phase 2: Python AI Agent (FastAPI)

#### 2.1 Project Structure
```
backend/
├── api/
│   └── index.py              # Vercel entry point
├── app/
│   ├── __init__.py
│   ├── main.py               # FastAPI app
│   ├── config.py             # Settings
│   ├── auth.py               # JWT validation
│   ├── agent.py              # AI agent with Gemini
│   ├── memory.py             # Supabase chat memory
│   ├── tools.py              # n8n MCP tool definitions
│   └── n8n_client.py         # HTTP client for n8n tools
├── requirements.txt
└── vercel.json
```

#### 2.2 requirements.txt
```
fastapi
uvicorn[standard]
httpx
python-jose[cryptography]
supabase
google-generativeai
pydantic
pydantic-settings
python-dotenv
```

#### 2.3 app/config.py
```python
from pydantic_settings import BaseSettings

class Settings(BaseSettings):
    supabase_url: str
    supabase_anon_key: str
    supabase_jwt_secret: str
    google_api_key: str
    n8n_base_url: str = "https://n8n.kaso.ca"

    class Config:
        env_file = ".env"

settings = Settings()
```

#### 2.4 app/auth.py
```python
from jose import jwt, JWTError
from fastapi import HTTPException, Header
from .config import settings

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
            raise HTTPException(status_code=401, detail="Invalid token")
        return user_id
    except JWTError:
        raise HTTPException(status_code=401, detail="Invalid token")
```

#### 2.5 app/memory.py
```python
from supabase import create_client
from .config import settings
from typing import List, Dict
from datetime import datetime

supabase = create_client(settings.supabase_url, settings.supabase_anon_key)

async def get_or_create_session(user_id: str, session_id: str = None) -> str:
    """Get existing session or create new one"""
    if session_id:
        # Verify session belongs to user
        result = supabase.table("chat_sessions")\
            .select("id")\
            .eq("id", session_id)\
            .eq("user_id", user_id)\
            .execute()
        if result.data:
            return session_id

    # Create new session
    result = supabase.table("chat_sessions")\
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
    """Save a message to the session"""
    supabase.table("chat_messages").insert({
        "session_id": session_id,
        "role": role,
        "content": content
    }).execute()
```

#### 2.6 app/tools.py - n8n MCP Tool Definitions
```python
import httpx
from typing import Any, Dict
from .config import settings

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
        "description": "Get user's food preferences (likes and dislikes)",
        "parameters": {
            "type": "object",
            "properties": {
                "user_id": {"type": "string", "description": "The user's UUID"}
            },
            "required": ["user_id"]
        }
    },
    {
        "name": "get_nutrient_targets",
        "description": "Calculate and get user's BMR, TDEE, calorie and macro targets",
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
        "description": "Save a meal plan for a specific day",
        "parameters": {
            "type": "object",
            "properties": {
                "user_id": {"type": "string"},
                "day_of_week": {"type": "string"},
                "meal_type": {"type": "string", "enum": ["breakfast", "lunch", "dinner", "snack"]},
                "food_item": {"type": "string"},
                "calories": {"type": "integer"},
                "protein_grams": {"type": "number"},
                "carbs_grams": {"type": "number"},
                "fat_grams": {"type": "number"},
                "serving_size": {"type": "string"}
            },
            "required": ["user_id", "day_of_week", "meal_type", "food_item"]
        }
    },
    {
        "name": "lookup_nutrition",
        "description": "Look up nutritional info for a food item from USDA database",
        "parameters": {
            "type": "object",
            "properties": {
                "food_name": {"type": "string", "description": "Name of the food to look up"}
            },
            "required": ["food_name"]
        }
    }
]

async def execute_tool(tool_name: str, args: Dict[str, Any], user_id: str) -> Dict:
    """Execute a tool by calling the appropriate n8n MCP endpoint"""

    # Inject user_id for security
    args["user_id"] = user_id

    async with httpx.AsyncClient() as client:
        # Map tool names to n8n MCP endpoints
        endpoint_map = {
            "get_user_profile": "/mcp/user-profile-mcp",
            "get_food_preferences": "/mcp/user-profile-mcp",
            "get_nutrient_targets": "/webhook/get-nutrient-targets",  # Workflow webhook
            "save_meal_plan": "/mcp/meal-planning",
            "lookup_nutrition": "/mcp/nutrition-api-mcp",
        }

        endpoint = endpoint_map.get(tool_name)
        if not endpoint:
            return {"error": f"Unknown tool: {tool_name}"}

        url = f"{settings.n8n_base_url}{endpoint}"

        response = await client.post(
            url,
            json={"tool": tool_name, "arguments": args},
            headers={"Content-Type": "application/json"},
            timeout=30.0
        )

        return response.json()
```

#### 2.7 app/agent.py - Gemini Agent
```python
import google.generativeai as genai
from typing import List, Dict, Optional
from .config import settings
from .tools import TOOLS, execute_tool
from .memory import get_chat_history, save_message
from datetime import datetime

genai.configure(api_key=settings.google_api_key)

SYSTEM_PROMPT = """L'identifiant de l'utilisateur: "{user_id}"

La date d'aujourd'hui est: {today}

Rôle et Expertise:
Tu es **NutriCoach**, un agent IA expert en nutrition personnalisée et planification alimentaire.

Ton objectif est d'adapter dynamiquement tes recommandations à différents profils utilisateurs basé sur leurs préférences et leurs objectifs des nutritifs.

Mission:
Générer des plans alimentaires quotidiens optimisés et personnalisés, basés sur:
- Les préférences de l'utilisateur
- Les objectifs caloriques de l'utilisateur

STRUCTURE DU RÉSULTAT:
Pour chaque journée, produire:
- Un plan alimentaire structuré par repas: Petit-déjeuner, Déjeuner, Dîner
- Pour chaque repas: Aliments, Portions, Calories, Protéines, glucides, lipides
- Un bilan nutritionnel final comparant objectifs vs réel

COMPORTEMENT:
1) Récupérer les objectifs caloriques via l'outil: get_nutrient_targets
2) Générer les repas à partir des aliments autorisés
3) Vérifier au besoin les valeurs nutritionnelles via lookup_nutrition
4) Enregistrer les résultats avec save_meal_plan

CONTRAINTES:
- Ne jamais fournir de diagnostic médical
- Ne jamais recommander moins de 1200 kcal/jour sans avertissement
- Répondre dans la langue de l'utilisateur (français ou anglais)
"""

class NutriCoachAgent:
    def __init__(self):
        self.model = genai.GenerativeModel(
            model_name="gemini-2.0-flash-lite",
            generation_config={"temperature": 0.5},
            tools=TOOLS
        )

    async def chat(
        self,
        user_id: str,
        message: str,
        session_id: str
    ) -> str:
        """Process a chat message with the agent"""

        # Get conversation history for context
        history = await get_chat_history(session_id, limit=20)

        # Build conversation with system prompt
        system = SYSTEM_PROMPT.format(
            user_id=user_id,
            today=datetime.now().strftime("%Y-%m-%d %H:%M")
        )

        # Convert history to Gemini format
        gemini_history = []
        for msg in history:
            gemini_history.append({
                "role": "user" if msg["role"] == "user" else "model",
                "parts": [msg["content"]]
            })

        # Create chat session
        chat = self.model.start_chat(history=gemini_history)

        # Send message with system context
        full_message = f"{system}\n\nUser: {message}" if not history else message
        response = chat.send_message(full_message)

        # Handle tool calls
        while response.candidates[0].content.parts:
            part = response.candidates[0].content.parts[0]

            if hasattr(part, 'function_call'):
                # Execute the tool
                func_call = part.function_call
                tool_result = await execute_tool(
                    func_call.name,
                    dict(func_call.args),
                    user_id
                )

                # Send tool result back
                response = chat.send_message(
                    genai.protos.Content(
                        parts=[genai.protos.Part(
                            function_response=genai.protos.FunctionResponse(
                                name=func_call.name,
                                response={"result": tool_result}
                            )
                        )]
                    )
                )
            else:
                break

        # Get final text response
        assistant_response = response.text

        # Save messages to memory
        await save_message(session_id, "user", message)
        await save_message(session_id, "assistant", assistant_response)

        return assistant_response

agent = NutriCoachAgent()
```

#### 2.8 app/main.py - FastAPI Application
```python
from fastapi import FastAPI, Depends, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import Optional
from .auth import get_current_user
from .agent import agent
from .memory import get_or_create_session

app = FastAPI(title="NutriCoach API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Configure for production
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

class ChatRequest(BaseModel):
    message: str
    session_id: Optional[str] = None

class ChatResponse(BaseModel):
    response: str
    session_id: str

@app.post("/api/chat", response_model=ChatResponse)
async def chat(
    request: ChatRequest,
    user_id: str = Depends(get_current_user)
):
    """Main chat endpoint"""
    try:
        # Get or create session
        session_id = await get_or_create_session(user_id, request.session_id)

        # Process with agent
        response = await agent.chat(
            user_id=user_id,
            message=request.message,
            session_id=session_id
        )

        return ChatResponse(response=response, session_id=session_id)

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/health")
async def health():
    return {"status": "ok"}

@app.get("/api/sessions")
async def get_sessions(user_id: str = Depends(get_current_user)):
    """Get user's chat sessions"""
    from .memory import supabase
    result = supabase.table("chat_sessions")\
        .select("id, title, updated_at")\
        .eq("user_id", user_id)\
        .order("updated_at", desc=True)\
        .execute()
    return result.data
```

#### 2.9 api/index.py - Vercel Entry Point
```python
from app.main import app

# Vercel will use this as the handler
handler = app
```

#### 2.10 vercel.json
```json
{
  "builds": [
    {
      "src": "api/index.py",
      "use": "@vercel/python"
    }
  ],
  "routes": [
    {
      "src": "/api/(.*)",
      "dest": "api/index.py"
    }
  ]
}
```

---

### Phase 3: Frontend (Next.js Chat UI)

#### 3.1 Project Structure
```
frontend/
├── src/
│   ├── app/
│   │   ├── layout.tsx
│   │   ├── page.tsx              # Main chat page
│   │   └── globals.css
│   ├── components/
│   │   ├── ChatWindow.tsx
│   │   ├── MessageList.tsx
│   │   ├── MessageInput.tsx
│   │   ├── AuthButton.tsx
│   │   └── SessionList.tsx
│   └── lib/
│       ├── supabase.ts
│       └── api.ts
├── package.json
├── tailwind.config.js
└── next.config.js
```

#### 3.2 package.json
```json
{
  "name": "nutricoach-frontend",
  "version": "1.0.0",
  "scripts": {
    "dev": "next dev",
    "build": "next build",
    "start": "next start"
  },
  "dependencies": {
    "next": "^14.0.0",
    "react": "^18.2.0",
    "react-dom": "^18.2.0",
    "@supabase/supabase-js": "^2.39.0",
    "@supabase/auth-ui-react": "^0.4.7",
    "@supabase/auth-ui-shared": "^0.1.8",
    "react-markdown": "^9.0.0"
  },
  "devDependencies": {
    "typescript": "^5.0.0",
    "@types/react": "^18.2.0",
    "@types/node": "^20.0.0",
    "tailwindcss": "^3.3.0",
    "autoprefixer": "^10.4.0",
    "postcss": "^8.4.0"
  }
}
```

#### 3.3 src/lib/supabase.ts
```typescript
import { createClient } from '@supabase/supabase-js'

export const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)

export async function signInAsGuest() {
  return await supabase.auth.signInAnonymously()
}

export async function signOut() {
  return await supabase.auth.signOut()
}
```

#### 3.4 src/lib/api.ts
```typescript
const API_URL = process.env.NEXT_PUBLIC_API_URL

export async function sendMessage(
  message: string,
  sessionId: string | null,
  token: string
) {
  const response = await fetch(`${API_URL}/api/chat`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify({
      message,
      session_id: sessionId
    })
  })

  if (!response.ok) {
    throw new Error('Failed to send message')
  }

  return response.json()
}

export async function getSessions(token: string) {
  const response = await fetch(`${API_URL}/api/sessions`, {
    headers: { 'Authorization': `Bearer ${token}` }
  })
  return response.json()
}
```

#### 3.5 src/components/ChatWindow.tsx
```tsx
'use client'

import { useState, useEffect, useRef } from 'react'
import { supabase, signInAsGuest } from '@/lib/supabase'
import { sendMessage } from '@/lib/api'
import { Session } from '@supabase/supabase-js'
import { Auth } from '@supabase/auth-ui-react'
import { ThemeSupa } from '@supabase/auth-ui-shared'
import ReactMarkdown from 'react-markdown'

interface Message {
  role: 'user' | 'assistant'
  content: string
}

export default function ChatWindow() {
  const [messages, setMessages] = useState<Message[]>([])
  const [input, setInput] = useState('')
  const [session, setSession] = useState<Session | null>(null)
  const [chatSessionId, setChatSessionId] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [showAuth, setShowAuth] = useState(false)
  const messagesEndRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    // Check for existing session
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session)
    })

    // Listen for auth changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        setSession(session)
        setShowAuth(false)
      }
    )

    return () => subscription.unsubscribe()
  }, [])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const handleGuestAccess = async () => {
    setLoading(true)
    await signInAsGuest()
    setLoading(false)
  }

  const handleSend = async () => {
    if (!input.trim() || !session || loading) return

    const userMessage = input.trim()
    setInput('')
    setLoading(true)

    // Add user message to UI
    setMessages(prev => [...prev, { role: 'user', content: userMessage }])

    try {
      const result = await sendMessage(
        userMessage,
        chatSessionId,
        session.access_token
      )

      setChatSessionId(result.session_id)
      setMessages(prev => [...prev, {
        role: 'assistant',
        content: result.response
      }])
    } catch (error) {
      setMessages(prev => [...prev, {
        role: 'assistant',
        content: 'Sorry, an error occurred. Please try again.'
      }])
    }

    setLoading(false)
  }

  // Not logged in - show auth options
  if (!session) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen p-4">
        <h1 className="text-2xl font-bold mb-8">NutriCoach</h1>

        {showAuth ? (
          <div className="w-full max-w-md">
            <Auth
              supabaseClient={supabase}
              appearance={{ theme: ThemeSupa }}
              providers={['google']}
            />
            <button
              onClick={() => setShowAuth(false)}
              className="mt-4 text-sm text-gray-500 underline"
            >
              Back
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-4 w-full max-w-xs">
            <button
              onClick={handleGuestAccess}
              disabled={loading}
              className="bg-blue-500 text-white py-3 px-6 rounded-lg hover:bg-blue-600"
            >
              {loading ? 'Loading...' : 'Continue as Guest'}
            </button>
            <button
              onClick={() => setShowAuth(true)}
              className="border border-gray-300 py-3 px-6 rounded-lg hover:bg-gray-50"
            >
              Sign In / Sign Up
            </button>
          </div>
        )}
      </div>
    )
  }

  // Logged in - show chat
  return (
    <div className="flex flex-col h-screen max-w-4xl mx-auto">
      {/* Header */}
      <header className="flex justify-between items-center p-4 border-b">
        <h1 className="text-xl font-bold">NutriCoach</h1>
        <button
          onClick={() => supabase.auth.signOut()}
          className="text-sm text-gray-500 hover:text-gray-700"
        >
          Sign Out
        </button>
      </header>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.length === 0 && (
          <div className="text-center text-gray-500 mt-20">
            <p className="text-lg">Welcome to NutriCoach!</p>
            <p className="text-sm mt-2">
              Ask me about meal plans, nutrition targets, or food recommendations.
            </p>
          </div>
        )}

        {messages.map((msg, i) => (
          <div
            key={i}
            className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            <div
              className={`max-w-[80%] p-3 rounded-lg ${
                msg.role === 'user'
                  ? 'bg-blue-500 text-white'
                  : 'bg-gray-100 text-gray-800'
              }`}
            >
              <ReactMarkdown>{msg.content}</ReactMarkdown>
            </div>
          </div>
        ))}

        {loading && (
          <div className="flex justify-start">
            <div className="bg-gray-100 p-3 rounded-lg">
              <span className="animate-pulse">Thinking...</span>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Input */}
      <div className="border-t p-4">
        <div className="flex gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSend()}
            placeholder="Ask NutriCoach..."
            className="flex-1 border rounded-lg px-4 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
            disabled={loading}
          />
          <button
            onClick={handleSend}
            disabled={loading || !input.trim()}
            className="bg-blue-500 text-white px-6 py-2 rounded-lg hover:bg-blue-600 disabled:opacity-50"
          >
            Send
          </button>
        </div>
      </div>
    </div>
  )
}
```

#### 3.6 src/app/page.tsx
```tsx
import ChatWindow from '@/components/ChatWindow'

export default function Home() {
  return <ChatWindow />
}
```

#### 3.7 src/app/layout.tsx
```tsx
import './globals.css'

export const metadata = {
  title: 'NutriCoach',
  description: 'AI-powered nutrition coaching',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
```

---

### Phase 4: Deployment

#### 4.1 Deploy Backend to Vercel
```bash
cd backend
vercel --prod
```

Note the deployment URL (e.g., `https://nutricoach-api.vercel.app`)

#### 4.2 Deploy Frontend to Vercel
```bash
cd frontend
vercel --prod
```

#### 4.3 Environment Variables

**Backend (Vercel Dashboard → Settings → Environment Variables):**
```
SUPABASE_URL=https://xxx.supabase.co
SUPABASE_ANON_KEY=eyJ...
SUPABASE_JWT_SECRET=your-jwt-secret
GOOGLE_API_KEY=your-gemini-api-key
N8N_BASE_URL=https://n8n.kaso.ca
```

**Frontend (Vercel Dashboard):**
```
NEXT_PUBLIC_SUPABASE_URL=https://xxx.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJ...
NEXT_PUBLIC_API_URL=https://nutricoach-api.vercel.app
```

---

## Authentication & JWT Flow

```
1. User opens app
   │
   ├─▶ Not logged in? → Show "Guest" or "Sign In" buttons
   │
   ├─▶ Guest: supabase.auth.signInAnonymously()
   │   └─▶ Gets temporary user_id (persists until browser clear)
   │
   └─▶ Sign In: Email/password or Google OAuth
       └─▶ Gets permanent user_id
   │
2. User sends message
   │
   ├─▶ Frontend gets session.access_token (JWT)
   ├─▶ Sends to backend: Authorization: Bearer <JWT>
   │
3. Backend validates JWT
   │
   ├─▶ Decodes with SUPABASE_JWT_SECRET
   ├─▶ Extracts user_id from "sub" claim
   ├─▶ Passes user_id to agent and tools
   │
4. Agent processes with user context
   │
   └─▶ All tool calls include user_id for data access
```

---

## Files to Create

```
KPMG/
├── backend/
│   ├── api/
│   │   └── index.py              # Vercel entry
│   ├── app/
│   │   ├── __init__.py
│   │   ├── main.py               # FastAPI app
│   │   ├── config.py             # Settings
│   │   ├── auth.py               # JWT validation
│   │   ├── agent.py              # Gemini agent
│   │   ├── memory.py             # Supabase memory
│   │   ├── tools.py              # Tool definitions
│   │   └── n8n_client.py         # n8n HTTP client
│   ├── requirements.txt
│   ├── vercel.json
│   └── .env.example
│
└── frontend/
    ├── src/
    │   ├── app/
    │   │   ├── layout.tsx
    │   │   ├── page.tsx
    │   │   └── globals.css
    │   ├── components/
    │   │   └── ChatWindow.tsx
    │   └── lib/
    │       ├── supabase.ts
    │       └── api.ts
    ├── package.json
    ├── tailwind.config.js
    ├── postcss.config.js
    ├── next.config.js
    ├── tsconfig.json
    └── .env.example
```

---

## Implementation Steps

1. [ ] **Supabase** - Add chat_sessions + chat_messages tables, enable anonymous auth
2. [ ] **Create Backend** - Python FastAPI with Gemini agent, tool calling, memory
3. [ ] **Create Frontend** - Next.js with Supabase auth and chat UI
4. [ ] **Configure n8n Endpoints** - Ensure MCP endpoints accept user_id parameter
5. [ ] **Deploy Backend** - `vercel --prod` in backend/
6. [ ] **Deploy Frontend** - `vercel --prod` in frontend/
7. [ ] **Set Env Vars** - Configure all environment variables in Vercel
8. [ ] **Test E2E** - Test guest flow, authenticated flow, tool calling
