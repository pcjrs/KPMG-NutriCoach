'use client'

import { useState, useEffect, useRef } from 'react'
import { supabase, signInAsGuest, signOut } from '@/lib/supabase'
import { sendMessage } from '@/lib/api'
import { Session } from '@supabase/supabase-js'
import { Auth } from '@supabase/auth-ui-react'
import { ThemeSupa } from '@supabase/auth-ui-shared'
import ReactMarkdown from 'react-markdown'
import Link from 'next/link'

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
  const [initialLoading, setInitialLoading] = useState(true)
  const [showAuth, setShowAuth] = useState(false)
  const messagesEndRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    // Check for existing session
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session)
      setInitialLoading(false)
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
    const { error } = await signInAsGuest()
    if (error) {
      console.error('Guest sign-in error:', error)
      alert('Failed to sign in as guest. Please try again.')
    }
    setLoading(false)
  }

  const handleSignOut = async () => {
    await signOut()
    setMessages([])
    setChatSessionId(null)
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
    } catch (error: any) {
      console.error('Chat error:', error)
      setMessages(prev => [...prev, {
        role: 'assistant',
        content: `Sorry, an error occurred: ${error.message || 'Please try again.'}`
      }])
    }

    setLoading(false)
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }

  // Initial loading
  if (initialLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-500"></div>
      </div>
    )
  }

  // Not logged in - show auth options
  if (!session) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen p-4 bg-gradient-to-b from-blue-50 to-white dark:from-gray-900 dark:to-gray-800">
        <div className="text-center mb-8">
          <h1 className="text-4xl font-bold text-blue-600 dark:text-blue-400 mb-2">
            NutriCoach
          </h1>
          <p className="text-gray-600 dark:text-gray-300">
            Your AI-powered nutrition assistant
          </p>
        </div>

        {showAuth ? (
          <div className="w-full max-w-md bg-white dark:bg-gray-800 p-6 rounded-xl shadow-lg">
            <Auth
              supabaseClient={supabase}
              appearance={{
                theme: ThemeSupa,
                variables: {
                  default: {
                    colors: {
                      brand: '#3b82f6',
                      brandAccent: '#2563eb',
                      inputText: '#1f2937',
                      inputPlaceholder: '#6b7280',
                      inputBackground: '#ffffff',
                      inputBorder: '#d1d5db',
                      inputBorderFocus: '#3b82f6',
                      inputBorderHover: '#9ca3af',
                    },
                    fonts: {
                      bodyFontFamily: 'inherit',
                      inputFontFamily: 'inherit',
                    },
                    fontSizes: {
                      baseInputSize: '16px',
                    },
                    space: {
                      inputPadding: '12px 16px',
                    },
                    radii: {
                      borderRadiusButton: '8px',
                      inputBorderRadius: '8px',
                    }
                  },
                  dark: {
                    colors: {
                      inputText: '#f9fafb',
                      inputPlaceholder: '#9ca3af',
                      inputBackground: '#374151',
                      inputBorder: '#4b5563',
                      inputBorderFocus: '#3b82f6',
                      inputBorderHover: '#6b7280',
                    }
                  }
                }
              }}
              providers={['azure']}
              redirectTo={typeof window !== 'undefined' ? window.location.origin : undefined}
            />
            <button
              onClick={() => setShowAuth(false)}
              className="mt-4 w-full text-sm text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
            >
              ← Back to options
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-4 w-full max-w-xs">
            <button
              onClick={handleGuestAccess}
              disabled={loading}
              className="bg-blue-500 text-white py-3 px-6 rounded-lg hover:bg-blue-600 transition-colors disabled:opacity-50 font-medium shadow-md"
            >
              {loading ? 'Loading...' : 'Continue as Guest'}
            </button>
            <button
              onClick={() => setShowAuth(true)}
              className="border-2 border-gray-300 dark:border-gray-600 py-3 px-6 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors font-medium"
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
    <div className="flex flex-col h-screen max-w-4xl mx-auto bg-white dark:bg-gray-900">
      {/* Header */}
      <header className="flex justify-between items-center p-4 border-b border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900">
        <h1 className="text-xl font-bold text-blue-600 dark:text-blue-400">
          NutriCoach
        </h1>
        <div className="flex items-center gap-4">
          <Link
            href="/meals"
            className="text-sm text-gray-600 hover:text-blue-600 dark:text-gray-300 dark:hover:text-blue-400 transition-colors"
          >
            Meal Plan
          </Link>
          <Link
            href="/profile"
            className="text-sm text-gray-600 hover:text-blue-600 dark:text-gray-300 dark:hover:text-blue-400 transition-colors"
          >
            Profile
          </Link>
          <button
            onClick={() => {
              setMessages([])
              setChatSessionId(null)
            }}
            className="text-sm text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
          >
            New Chat
          </button>
          <button
            onClick={handleSignOut}
            className="text-sm text-red-500 hover:text-red-700"
          >
            Sign Out
          </button>
        </div>
      </header>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.length === 0 && (
          <div className="text-center text-gray-500 dark:text-gray-400 mt-20">
            <div className="text-6xl mb-4">🥗</div>
            <p className="text-lg font-medium">Welcome to NutriCoach!</p>
            <p className="text-sm mt-2 max-w-md mx-auto">
              I can help you with personalized meal plans, nutrition targets,
              and food recommendations based on your preferences.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-2">
              {[
                "Create a meal plan for today",
                "What are my nutrition targets?",
                "Suggest high-protein breakfast options"
              ].map((suggestion, i) => (
                <button
                  key={i}
                  onClick={() => setInput(suggestion)}
                  className="text-sm bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 px-3 py-2 rounded-lg transition-colors"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((msg, i) => (
          <div
            key={i}
            className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            <div
              className={`max-w-[85%] p-4 rounded-2xl ${
                msg.role === 'user'
                  ? 'bg-blue-500 text-white rounded-br-md'
                  : 'bg-gray-100 dark:bg-gray-800 text-gray-800 dark:text-gray-200 rounded-bl-md'
              }`}
            >
              {msg.role === 'assistant' ? (
                <div className="prose prose-sm dark:prose-invert max-w-none">
                  <ReactMarkdown>{msg.content}</ReactMarkdown>
                </div>
              ) : (
                <p className="whitespace-pre-wrap">{msg.content}</p>
              )}
            </div>
          </div>
        ))}

        {loading && (
          <div className="flex justify-start">
            <div className="bg-gray-100 dark:bg-gray-800 p-4 rounded-2xl rounded-bl-md">
              <div className="flex items-center gap-2">
                <div className="animate-bounce">🤔</div>
                <span className="text-gray-600 dark:text-gray-300">Thinking...</span>
              </div>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Input */}
      <div className="border-t border-gray-200 dark:border-gray-700 p-4 bg-white dark:bg-gray-900">
        <div className="flex gap-2">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask NutriCoach about meal plans, nutrition..."
            className="flex-1 border border-gray-300 dark:border-gray-600 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent resize-none bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100"
            disabled={loading}
            rows={1}
            style={{ minHeight: '48px', maxHeight: '120px' }}
          />
          <button
            onClick={handleSend}
            disabled={loading || !input.trim()}
            className="bg-blue-500 text-white px-6 py-3 rounded-xl hover:bg-blue-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors font-medium"
          >
            Send
          </button>
        </div>
      </div>
    </div>
  )
}
