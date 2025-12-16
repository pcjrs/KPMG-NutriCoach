const API_URL = process.env.NEXT_PUBLIC_API_URL

// ============== Chat API ==============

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
    const error = await response.json().catch(() => ({ detail: 'Unknown error' }))
    throw new Error(error.detail || 'Failed to send message')
  }

  return response.json()
}

export async function getSessions(token: string) {
  const response = await fetch(`${API_URL}/api/sessions`, {
    headers: { 'Authorization': `Bearer ${token}` }
  })

  if (!response.ok) {
    throw new Error('Failed to get sessions')
  }

  return response.json()
}

export async function deleteSession(sessionId: string, token: string) {
  const response = await fetch(`${API_URL}/api/sessions/${sessionId}`, {
    method: 'DELETE',
    headers: { 'Authorization': `Bearer ${token}` }
  })

  if (!response.ok) {
    throw new Error('Failed to delete session')
  }

  return response.json()
}

// ============== Profile API ==============

export async function getProfile(token: string) {
  const response = await fetch(`${API_URL}/api/profile`, {
    headers: { 'Authorization': `Bearer ${token}` }
  })

  if (!response.ok) {
    throw new Error('Failed to get profile')
  }

  return response.json()
}

export async function updateProfile(data: Record<string, any>, token: string) {
  const response = await fetch(`${API_URL}/api/profile`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify(data)
  })

  if (!response.ok) {
    throw new Error('Failed to update profile')
  }

  return response.json()
}

// ============== Food Preferences API ==============

export interface FoodPreference {
  id: number
  food_name: string
  preference_type: 'like' | 'dislike'
  fdc_id?: number
  calories?: number
  protein_g?: number
  fat_g?: number
  carbs_g?: number
}

export async function getPreferences(token: string): Promise<{ preferences: FoodPreference[] }> {
  const response = await fetch(`${API_URL}/api/preferences`, {
    headers: { 'Authorization': `Bearer ${token}` }
  })

  if (!response.ok) {
    throw new Error('Failed to get preferences')
  }

  return response.json()
}

export async function addPreference(
  data: Omit<FoodPreference, 'id'>,
  token: string
) {
  const response = await fetch(`${API_URL}/api/preferences`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify(data)
  })

  if (!response.ok) {
    throw new Error('Failed to add preference')
  }

  return response.json()
}

export async function updatePreference(
  id: number,
  data: Partial<FoodPreference>,
  token: string
) {
  const response = await fetch(`${API_URL}/api/preferences/${id}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify(data)
  })

  if (!response.ok) {
    throw new Error('Failed to update preference')
  }

  return response.json()
}

export async function deletePreference(id: number, token: string) {
  const response = await fetch(`${API_URL}/api/preferences/${id}`, {
    method: 'DELETE',
    headers: { 'Authorization': `Bearer ${token}` }
  })

  if (!response.ok) {
    throw new Error('Failed to delete preference')
  }

  return response.json()
}

// ============== Nutrition Targets API ==============

export interface NutritionTargets {
  bmr: {
    value: number
    formula: string
    calculation: string
  }
  tdee: {
    value: number
    activity_multiplier: number
    activity_level: string
  }
  calorie_target: {
    value: number
    goal: string
    adjustment: number
  }
  macros: {
    protein: { grams: number; percentage: number }
    carbs: { grams: number; percentage: number }
    fat: { grams: number; percentage: number }
  }
}

export async function getNutritionTargets(token: string): Promise<NutritionTargets> {
  const response = await fetch(`${API_URL}/api/nutrition-targets`, {
    headers: { 'Authorization': `Bearer ${token}` }
  })

  if (!response.ok) {
    const error = await response.json().catch(() => ({ detail: 'Unknown error' }))
    throw new Error(error.detail || 'Failed to get nutrition targets')
  }

  return response.json()
}

// ============== Meal Plan API ==============

export interface MealItem {
  id: number
  food_item: string
  calories: number
  protein_g: number
  carbs_g: number
  fat_g: number
  serving_size?: string
}

export interface MealPlanDay {
  date: string
  day_of_week: string
  meals: {
    breakfast: MealItem[]
    lunch: MealItem[]
    dinner: MealItem[]
    snack: MealItem[]
  }
  totals: {
    calories: number
    protein_g: number
    carbs_g: number
    fat_g: number
  }
}

export async function getMealPlan(token: string, date?: string): Promise<MealPlanDay> {
  const url = date
    ? `${API_URL}/api/meal-plan?date=${date}`
    : `${API_URL}/api/meal-plan`

  const response = await fetch(url, {
    headers: { 'Authorization': `Bearer ${token}` }
  })

  if (!response.ok) {
    const error = await response.json().catch(() => ({ detail: 'Unknown error' }))
    throw new Error(error.detail || 'Failed to get meal plan')
  }

  return response.json()
}

export async function getMealLog(token: string, date?: string): Promise<MealPlanDay> {
  const url = date
    ? `${API_URL}/api/meal-log?date=${date}`
    : `${API_URL}/api/meal-log`

  const response = await fetch(url, {
    headers: { 'Authorization': `Bearer ${token}` }
  })

  if (!response.ok) {
    const error = await response.json().catch(() => ({ detail: 'Unknown error' }))
    throw new Error(error.detail || 'Failed to get meal log')
  }

  return response.json()
}

export interface MealLogEntry {
  date: string
  meal_type: 'breakfast' | 'lunch' | 'dinner' | 'snack'
  food_item: string
  calories?: number
  protein_g?: number
  carbs_g?: number
  fat_g?: number
  serving_size?: string
}

export async function logMeal(entry: MealLogEntry, token: string) {
  const response = await fetch(`${API_URL}/api/meal-log`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify(entry)
  })

  if (!response.ok) {
    const error = await response.json().catch(() => ({ detail: 'Unknown error' }))
    throw new Error(error.detail || 'Failed to log meal')
  }

  return response.json()
}

export async function deleteMealLog(logId: number, token: string) {
  const response = await fetch(`${API_URL}/api/meal-log/${logId}`, {
    method: 'DELETE',
    headers: { 'Authorization': `Bearer ${token}` }
  })

  if (!response.ok) {
    throw new Error('Failed to delete meal log')
  }

  return response.json()
}
