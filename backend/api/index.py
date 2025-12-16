"""Vercel serverless entry point"""
from app.main import app

# Vercel will use this as the ASGI handler
handler = app
