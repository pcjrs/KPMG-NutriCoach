# NutriCoach Technical Overview

## System Architecture

NutriCoach is a full-stack web application combining an AI-powered nutrition assistant with comprehensive meal planning capabilities.

### Technology Stack

| Layer | Technology |
|-------|------------|
| **Frontend** | React 18 + TypeScript + Vite |
| **Styling** | Tailwind CSS |
| **Backend** | FastAPI (Python 3.11+) |
| **AI Model** | Google Gemini 2.0 Flash Lite |
| **Database** | Supabase (PostgreSQL) |
| **Authentication** | Supabase Auth + Azure AD (Microsoft SSO) |
| **Nutrition API** | USDA FoodData Central |

---

## Core Features

### 1. AI-Powered Meal Planning

- **Natural language interface** - Users chat with NutriCoach to request meal plans
- **Context-aware responses** - AI remembers conversation history within sessions
- **Tool-calling capability** - AI autonomously retrieves user data, looks up nutrition info, and saves meal plans
- **Bilingual support** - Auto-detects and responds in English or French

### 2. Personalized Nutrition Calculations

- **BMR Calculation** - Uses Mifflin-St Jeor equation (industry standard)
- **TDEE Calculation** - Applies activity multipliers (1.2 to 1.9)
- **Goal-based adjustments** - Modifies calorie targets based on weight loss/gain/maintenance goals
- **Macro distribution** - Calculates protein, carbs, and fat targets

### 3. Food Preference Management

- **Like/Dislike system** - Users indicate food preferences
- **USDA integration** - Automatic nutrition data lookup for added foods
- **Preference-aware planning** - AI prioritizes liked foods and excludes dislikes

### 4. Role-Based Access Control

- **User role** - Standard access to personal data only
- **Admin role** - Can query any user's information via AI chat
- **Server-side enforcement** - Role checked in backend, not frontend

### 5. API Key Fallback System

- **Multiple API keys** - Supports unlimited Gemini API keys
- **Automatic rotation** - Switches to next key on quota exceeded (429 error)
- **Dynamic loading** - Keys loaded from environment at startup
- **Graceful degradation** - Returns friendly message when all keys exhausted

---

## Architecture Trade-offs

| Decision | Benefits | Trade-offs |
|----------|----------|------------|
| **Gemini 2.0 Flash Lite** | Fast responses, low cost, good quality | Free tier has quota limits |
| **Single API call per message** | Simpler architecture | No streaming responses |
| **Admin tools in AI agent** | Flexible natural language queries | Requires careful prompt engineering to prevent misuse |
| **USDA API for nutrition** | Authoritative, accurate data | External dependency, US-centric food database |
| **Supabase for auth + DB** | Easy setup, built-in auth, real-time capabilities | Vendor lock-in, limited customization |
| **JWT stored in localStorage** | Simple implementation | Vulnerable to XSS (mitigated by CSP) |
| **Tool-calling for data access** | AI decides when to fetch data | Multiple API calls per response |

---

## Current Limitations

### Technical Limitations

| Limitation | Impact | Workaround |
|------------|--------|------------|
| No offline support | Requires internet connection | None currently |
| No response streaming | Users wait for full response | Loading indicators |
| Session-based memory | History resets on new session | Supabase stores history |
| USDA-only nutrition data | May lack regional/local foods | Manual approximation via AI |

### Feature Limitations

| Missing Feature | Status |
|-----------------|--------|
| PDF/CSV export of meal plans | Not implemented |
| Grocery list generation | Not implemented |
| Push notifications/reminders | Not implemented |
| Mobile native app | Web-only |
| Multi-language food database | English/French only |
| Recipe suggestions | Basic (text-based) |
| Barcode scanning | Not implemented |
| Wearable/fitness tracker integration | Not implemented |

### Scale Limitations

| Concern | Current State | Scaling Path |
|---------|---------------|--------------|
| API quota | 5 keys with rotation | Add more keys, upgrade to paid tier |
| Concurrent users | Limited by Supabase free tier | Upgrade Supabase plan |
| Response time | ~2-5 seconds | Consider response caching |

---

## Security Considerations

### Implemented Security

| Feature | Implementation |
|---------|----------------|
| **Authentication** | JWT tokens with Supabase Auth |
| **Authorization** | Role checked server-side in `get_user_with_role()` |
| **Admin tools gating** | `execute_tool()` validates `is_admin` before admin operations |
| **User data isolation** | All queries filtered by `user_id` parameter |
| **Environment variables** | Sensitive keys in `.env` (not committed) |

### Security Recommendations

1. **Rate limiting** - Add per-user rate limits to prevent abuse
2. **Input validation** - Sanitize all user inputs before AI processing
3. **Audit logging** - Log admin queries for compliance
4. **Session timeout** - Implement automatic logout after inactivity
5. **CSP headers** - Add Content Security Policy to prevent XSS

---

## API Key Management

### How It Works

```
.env file:
GEMINI_API_KEY_1=xxx
GEMINI_API_KEY_2=xxx
GEMINI_API_KEY_3=xxx
...
```

1. **Startup**: `config.py` scans for `GEMINI_API_KEY_N` (N=1,2,3...)
2. **Initialization**: `api_key_manager.py` creates GeminiKeyManager with all keys
3. **Request**: Agent sends message using current key
4. **Quota exceeded**: Manager rotates to next key, reconfigures genai
5. **All exhausted**: Returns friendly error message to user

### Adding New Keys

1. Add `GEMINI_API_KEY_N="your-key"` to `.env` (increment N)
2. Restart the backend server
3. No code changes required

---

## Suggested Next Steps

### Immediate (Quick Wins)

| Task | Effort | Impact |
|------|--------|--------|
| Add loading skeleton for AI responses | Low | Better UX |
| Implement retry button on chat errors | Low | Better error recovery |
| Add key status endpoint for monitoring | Low | Operations visibility |

### Short-Term (1-2 Sprints)

| Task | Effort | Impact |
|------|--------|--------|
| Grocery list generation from meal plan | Medium | High user value |
| PDF export of weekly meal plans | Medium | Shareable plans |
| Response caching for common queries | Medium | Reduced API costs |
| Activity calendar integration | Medium | Complete existing UI |

### Medium-Term (1-2 Months)

| Task | Effort | Impact |
|------|--------|--------|
| Mobile app (React Native) | High | Mobile users |
| Push notifications for meal reminders | Medium | User engagement |
| Recipe database integration | High | Richer meal suggestions |
| Multi-language food database | High | International users |

### Long-Term (3+ Months)

| Task | Effort | Impact |
|------|--------|--------|
| Fitness tracker integration (Apple Health, Google Fit) | High | Automatic activity data |
| Computer vision for food logging (photo recognition) | Very High | Easier tracking |
| Voice interface for hands-free cooking | High | Accessibility |
| Collaborative meal planning (families/teams) | High | Enterprise use case |

---

## Database Schema Overview

### Key Tables

| Table | Purpose |
|-------|---------|
| `user_profile` | User demographics, goals, settings, `is_admin` flag |
| `food_preferences` | Liked/disliked foods per user |
| `meal_plans` | Saved meal plans with nutrition data |
| `chat_history` | Conversation logs per session |
| `nutrition_cache` | Cached USDA lookups |

### Relationships

```
user_profile (1) ──< (N) food_preferences
user_profile (1) ──< (N) meal_plans
user_profile (1) ──< (N) chat_history
```

---

## Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `SUPABASE_URL` | Yes | Supabase project URL |
| `SUPABASE_ANON_KEY` | Yes | Supabase anonymous key |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | Supabase service role key (bypasses RLS) |
| `SUPABASE_JWT_SECRET` | Yes | JWT secret for token validation |
| `GEMINI_API_KEY_1` | Yes | First Gemini API key |
| `GEMINI_API_KEY_2..N` | No | Additional fallback keys |
| `N8N_BASE_URL` | No | n8n automation server URL |

---

## Deployment Checklist

- [ ] All environment variables set
- [ ] At least one valid Gemini API key
- [ ] Supabase database tables created
- [ ] RLS policies configured
- [ ] Azure AD application registered (for SSO)
- [ ] CORS origins configured for frontend
- [ ] SSL certificates installed

---

## Monitoring Recommendations

| Metric | Tool | Alert Threshold |
|--------|------|-----------------|
| API response time | Application logs | > 10 seconds |
| API key exhaustion rate | Custom endpoint | All keys exhausted |
| Error rate | Supabase logs | > 5% of requests |
| Active users | Supabase analytics | Capacity planning |

---

## Contact & Support

For technical issues or feature requests, please contact the development team or submit an issue through the appropriate channels.

---

*Document Version: 1.0*
*Last Updated: December 2025*
