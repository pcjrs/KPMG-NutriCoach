'use client'

import { useState, useEffect } from 'react'
import { Session } from '@supabase/supabase-js'
import {
  getMealPlan,
  getMealLog,
  getNutritionTargets,
  logMeal,
  deleteMealLog,
  MealPlanDay,
  MealItem,
  NutritionTargets
} from '@/lib/api'

interface Props {
  session: Session
}

type ViewType = 'planned' | 'actual'
type DateView = 'today' | 'tomorrow'

export default function MealPlanView({ session }: Props) {
  const [viewType, setViewType] = useState<ViewType>('planned')
  const [dateView, setDateView] = useState<DateView>('today')
  const [mealPlan, setMealPlan] = useState<MealPlanDay | null>(null)
  const [mealLog, setMealLog] = useState<MealPlanDay | null>(null)
  const [targets, setTargets] = useState<NutritionTargets | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [showLegend, setShowLegend] = useState(false)

  // Log meal form
  const [showLogForm, setShowLogForm] = useState(false)
  const [logMealType, setLogMealType] = useState<'breakfast' | 'lunch' | 'dinner' | 'snack'>('breakfast')
  const [logFoodItem, setLogFoodItem] = useState('')
  const [logCalories, setLogCalories] = useState('')
  const [logProtein, setLogProtein] = useState('')
  const [logCarbs, setLogCarbs] = useState('')
  const [logFat, setLogFat] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const getDateString = (view: DateView) => {
    const date = new Date()
    if (view === 'tomorrow') {
      date.setDate(date.getDate() + 1)
    }
    return date.toISOString().split('T')[0]
  }

  const loadData = async () => {
    setLoading(true)
    setError(null)

    try {
      const dateStr = getDateString(dateView)

      const [planData, logData, targetData] = await Promise.all([
        getMealPlan(session.access_token, dateStr).catch(() => null),
        getMealLog(session.access_token, dateStr).catch(() => null),
        getNutritionTargets(session.access_token).catch(() => null)
      ])

      setMealPlan(planData)
      setMealLog(logData)
      setTargets(targetData)
    } catch (err: any) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [dateView, session])

  const handleLogMeal = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!logFoodItem.trim()) return

    setSubmitting(true)
    try {
      await logMeal({
        date: getDateString(dateView),
        meal_type: logMealType,
        food_item: logFoodItem.trim(),
        calories: logCalories ? parseFloat(logCalories) : undefined,
        protein_g: logProtein ? parseFloat(logProtein) : undefined,
        carbs_g: logCarbs ? parseFloat(logCarbs) : undefined,
        fat_g: logFat ? parseFloat(logFat) : undefined
      }, session.access_token)

      setLogFoodItem('')
      setLogCalories('')
      setLogProtein('')
      setLogCarbs('')
      setLogFat('')
      setShowLogForm(false)
      await loadData()
    } catch (err: any) {
      setError(err.message)
    } finally {
      setSubmitting(false)
    }
  }

  const handleDeleteLog = async (logId: number) => {
    if (!confirm('Remove this logged meal?')) return
    try {
      await deleteMealLog(logId, session.access_token)
      await loadData()
    } catch (err: any) {
      setError(err.message)
    }
  }

  const currentData = viewType === 'planned' ? mealPlan : mealLog
  const totals = currentData?.totals || { calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0 }

  // Calculate achievement percentages
  const calorieTarget = targets?.calorie_target.value || 2000
  const proteinTarget = targets?.macros.protein.grams || 150
  const carbsTarget = targets?.macros.carbs.grams || 250
  const fatTarget = targets?.macros.fat.grams || 70

  const caloriePercent = Math.min(100, Math.round((totals.calories / calorieTarget) * 100))
  const proteinPercent = Math.min(100, Math.round((totals.protein_g / proteinTarget) * 100))
  const carbsPercent = Math.min(100, Math.round((totals.carbs_g / carbsTarget) * 100))
  const fatPercent = Math.min(100, Math.round((totals.fat_g / fatTarget) * 100))

  const overallPercent = Math.round((caloriePercent + proteinPercent + carbsPercent + fatPercent) / 4)

  const getAchievementColor = (percent: number) => {
    if (percent >= 80) return { ring: 'text-emerald-500', bg: 'bg-emerald-500', label: 'Great!' }
    if (percent >= 50) return { ring: 'text-amber-500', bg: 'bg-amber-500', label: 'On Track' }
    return { ring: 'text-rose-500', bg: 'bg-rose-500', label: 'Needs Attention' }
  }

  const achievementStyle = getAchievementColor(overallPercent)

  if (loading) {
    return (
      <div className="flex items-center justify-center p-12">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-500"></div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Error Message */}
      {error && (
        <div className="bg-red-50 dark:bg-red-900/30 text-red-600 dark:text-red-400 p-4 rounded-xl border border-red-200 dark:border-red-800">
          {error}
        </div>
      )}

      {/* Date & View Selector */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        {/* Date Toggle */}
        <div className="flex bg-white dark:bg-gray-800 rounded-xl p-1 shadow-sm border border-gray-200 dark:border-gray-700">
          <button
            onClick={() => setDateView('today')}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${
              dateView === 'today'
                ? 'bg-blue-500 text-white shadow-sm'
                : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700'
            }`}
          >
            Today
          </button>
          <button
            onClick={() => setDateView('tomorrow')}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${
              dateView === 'tomorrow'
                ? 'bg-blue-500 text-white shadow-sm'
                : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700'
            }`}
          >
            Tomorrow
          </button>
        </div>

        {/* View Type Toggle */}
        <div className="flex bg-white dark:bg-gray-800 rounded-xl p-1 shadow-sm border border-gray-200 dark:border-gray-700">
          <button
            onClick={() => setViewType('planned')}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${
              viewType === 'planned'
                ? 'bg-blue-500 text-white shadow-sm'
                : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700'
            }`}
          >
            Planned
          </button>
          <button
            onClick={() => setViewType('actual')}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${
              viewType === 'actual'
                ? 'bg-blue-500 text-white shadow-sm'
                : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700'
            }`}
          >
            Actual
          </button>
        </div>
      </div>

      {/* Hero Card - Achievement Ring */}
      <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-sm border border-gray-200 dark:border-gray-700 p-6">
        <div className="flex flex-col md:flex-row items-center gap-6">
          {/* Circular Progress */}
          <div className="relative">
            <svg className="w-32 h-32 transform -rotate-90">
              <circle
                cx="64"
                cy="64"
                r="56"
                stroke="currentColor"
                strokeWidth="12"
                fill="none"
                className="text-gray-200 dark:text-gray-700"
              />
              <circle
                cx="64"
                cy="64"
                r="56"
                stroke="currentColor"
                strokeWidth="12"
                fill="none"
                strokeDasharray={`${overallPercent * 3.52} 352`}
                strokeLinecap="round"
                className={achievementStyle.ring}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-3xl font-bold text-gray-900 dark:text-white">{overallPercent}%</span>
              <span className="text-xs text-gray-500 dark:text-gray-400">{achievementStyle.label}</span>
            </div>
          </div>

          {/* Stats */}
          <div className="flex-1 w-full">
            <div className="mb-4">
              <h2 className="text-xl font-bold text-gray-900 dark:text-white">
                {currentData?.day_of_week || 'No Data'} - {currentData?.date || getDateString(dateView)}
              </h2>
              <p className="text-sm text-gray-500 dark:text-gray-400">
                {viewType === 'planned' ? 'AI-Generated Meal Plan' : 'Logged Consumption'}
              </p>
            </div>

            {/* Calorie Summary */}
            <div className="bg-gray-50 dark:bg-gray-700/50 rounded-xl p-4">
              <div className="flex justify-between items-center mb-2">
                <span className="text-sm text-gray-600 dark:text-gray-300">Calories</span>
                <span className="font-semibold text-gray-900 dark:text-white">
                  {totals.calories} / {calorieTarget} kcal
                </span>
              </div>
              <div className="w-full bg-gray-200 dark:bg-gray-600 rounded-full h-2">
                <div
                  className={`h-2 rounded-full transition-all ${achievementStyle.bg}`}
                  style={{ width: `${caloriePercent}%` }}
                />
              </div>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                {calorieTarget - totals.calories > 0
                  ? `${calorieTarget - totals.calories} kcal remaining`
                  : `${totals.calories - calorieTarget} kcal over target`
                }
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Macro Progress Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Protein */}
        <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 p-4">
          <div className="flex items-center justify-between mb-3">
            <span className="text-sm font-medium text-gray-600 dark:text-gray-300">Protein</span>
            <span className="text-xs text-blue-500 font-medium">{proteinPercent}%</span>
          </div>
          <div className="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-2 mb-2">
            <div className="h-2 rounded-full bg-blue-500 transition-all" style={{ width: `${proteinPercent}%` }} />
          </div>
          <div className="flex justify-between text-sm">
            <span className="text-2xl font-bold text-blue-600 dark:text-blue-400">{totals.protein_g}g</span>
            <span className="text-gray-400 self-end">/ {proteinTarget}g</span>
          </div>
        </div>

        {/* Carbs */}
        <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 p-4">
          <div className="flex items-center justify-between mb-3">
            <span className="text-sm font-medium text-gray-600 dark:text-gray-300">Carbs</span>
            <span className="text-xs text-amber-500 font-medium">{carbsPercent}%</span>
          </div>
          <div className="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-2 mb-2">
            <div className="h-2 rounded-full bg-amber-500 transition-all" style={{ width: `${carbsPercent}%` }} />
          </div>
          <div className="flex justify-between text-sm">
            <span className="text-2xl font-bold text-amber-600 dark:text-amber-400">{totals.carbs_g}g</span>
            <span className="text-gray-400 self-end">/ {carbsTarget}g</span>
          </div>
        </div>

        {/* Fat */}
        <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 p-4">
          <div className="flex items-center justify-between mb-3">
            <span className="text-sm font-medium text-gray-600 dark:text-gray-300">Fat</span>
            <span className="text-xs text-rose-500 font-medium">{fatPercent}%</span>
          </div>
          <div className="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-2 mb-2">
            <div className="h-2 rounded-full bg-rose-500 transition-all" style={{ width: `${fatPercent}%` }} />
          </div>
          <div className="flex justify-between text-sm">
            <span className="text-2xl font-bold text-rose-600 dark:text-rose-400">{totals.fat_g}g</span>
            <span className="text-gray-400 self-end">/ {fatTarget}g</span>
          </div>
        </div>
      </div>

      {/* Log Meal Button (only for actual view) */}
      {viewType === 'actual' && (
        <div className="flex justify-end">
          <button
            onClick={() => setShowLogForm(!showLogForm)}
            className="bg-blue-500 text-white px-4 py-2 rounded-lg hover:bg-blue-600 transition-colors font-medium flex items-center gap-2"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
            Log Meal
          </button>
        </div>
      )}

      {/* Log Meal Form */}
      {showLogForm && (
        <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 p-6">
          <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">Log a Meal</h3>
          <form onSubmit={handleLogMeal} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Meal Type</label>
                <select
                  value={logMealType}
                  onChange={(e) => setLogMealType(e.target.value as any)}
                  className="w-full border border-gray-200 dark:border-gray-600 rounded-lg px-4 py-2.5 bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                >
                  <option value="breakfast">Breakfast</option>
                  <option value="lunch">Lunch</option>
                  <option value="dinner">Dinner</option>
                  <option value="snack">Snack</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Food Item</label>
                <input
                  type="text"
                  value={logFoodItem}
                  onChange={(e) => setLogFoodItem(e.target.value)}
                  placeholder="e.g., Grilled chicken salad"
                  className="w-full border border-gray-200 dark:border-gray-600 rounded-lg px-4 py-2.5 bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Calories (optional)</label>
                <input
                  type="number"
                  value={logCalories}
                  onChange={(e) => setLogCalories(e.target.value)}
                  placeholder="350"
                  className="w-full border border-gray-200 dark:border-gray-600 rounded-lg px-4 py-2.5 bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Protein (g)</label>
                <input
                  type="number"
                  value={logProtein}
                  onChange={(e) => setLogProtein(e.target.value)}
                  placeholder="30"
                  className="w-full border border-gray-200 dark:border-gray-600 rounded-lg px-4 py-2.5 bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Carbs (g)</label>
                <input
                  type="number"
                  value={logCarbs}
                  onChange={(e) => setLogCarbs(e.target.value)}
                  placeholder="25"
                  className="w-full border border-gray-200 dark:border-gray-600 rounded-lg px-4 py-2.5 bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Fat (g)</label>
                <input
                  type="number"
                  value={logFat}
                  onChange={(e) => setLogFat(e.target.value)}
                  placeholder="12"
                  className="w-full border border-gray-200 dark:border-gray-600 rounded-lg px-4 py-2.5 bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                />
              </div>
            </div>
            <div className="flex gap-2 justify-end">
              <button
                type="button"
                onClick={() => setShowLogForm(false)}
                className="px-4 py-2 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || !logFoodItem.trim()}
                className="bg-blue-500 text-white px-4 py-2 rounded-lg hover:bg-blue-600 disabled:opacity-50 transition-colors"
              >
                {submitting ? 'Logging...' : 'Log Meal'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Meal Timeline */}
      <div className="space-y-4">
        {(['breakfast', 'lunch', 'dinner', 'snack'] as const).map((mealType) => {
          const meals = currentData?.meals[mealType] || []
          const mealColors = {
            breakfast: 'border-l-amber-500 bg-amber-50 dark:bg-amber-900/10',
            lunch: 'border-l-green-500 bg-green-50 dark:bg-green-900/10',
            dinner: 'border-l-blue-500 bg-blue-50 dark:bg-blue-900/10',
            snack: 'border-l-purple-500 bg-purple-50 dark:bg-purple-900/10'
          }
          const mealIcons = {
            breakfast: '🌅',
            lunch: '☀️',
            dinner: '🌙',
            snack: '🍎'
          }

          return (
            <div
              key={mealType}
              className={`bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 overflow-hidden`}
            >
              <div className={`border-l-4 ${mealColors[mealType]} p-4`}>
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-lg font-semibold text-gray-900 dark:text-white flex items-center gap-2">
                    <span>{mealIcons[mealType]}</span>
                    {mealType.charAt(0).toUpperCase() + mealType.slice(1)}
                    <span className="text-sm font-normal text-gray-500">({meals.length} items)</span>
                  </h3>
                </div>

                {meals.length === 0 ? (
                  <p className="text-gray-400 dark:text-gray-500 text-sm italic">No items</p>
                ) : (
                  <div className="space-y-2">
                    {meals.map((item: MealItem, idx: number) => (
                      <div
                        key={item.id || idx}
                        className="flex items-center justify-between py-2 border-b border-gray-100 dark:border-gray-700 last:border-0"
                      >
                        <div className="flex-1">
                          <p className="font-medium text-gray-900 dark:text-white">{item.food_item}</p>
                          {item.serving_size && (
                            <p className="text-xs text-gray-500">{item.serving_size}</p>
                          )}
                        </div>
                        <div className="flex items-center gap-4 text-sm">
                          <span className="text-gray-600 dark:text-gray-300">{item.calories} kcal</span>
                          <div className="flex gap-2 text-xs">
                            <span className="text-blue-500">P: {item.protein_g}g</span>
                            <span className="text-amber-500">C: {item.carbs_g}g</span>
                            <span className="text-rose-500">F: {item.fat_g}g</span>
                          </div>
                          {viewType === 'actual' && (
                            <button
                              onClick={() => handleDeleteLog(item.id)}
                              className="text-gray-400 hover:text-red-500 transition-colors"
                            >
                              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                              </svg>
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )
        })}
      </div>

      {/* Legend Panel */}
      <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 overflow-hidden">
        <button
          onClick={() => setShowLegend(!showLegend)}
          className="w-full flex items-center justify-between p-4 text-left"
        >
          <span className="font-semibold text-gray-900 dark:text-white flex items-center gap-2">
            <svg className="w-5 h-5 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            Understanding Your Nutrition Targets
          </span>
          <svg
            className={`w-5 h-5 text-gray-400 transition-transform ${showLegend ? 'rotate-180' : ''}`}
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
          </svg>
        </button>

        {showLegend && (
          <div className="px-4 pb-4 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 bg-blue-50 dark:bg-blue-900/20 rounded-lg">
                <h4 className="font-semibold text-blue-700 dark:text-blue-300 mb-2">BMR (Basal Metabolic Rate)</h4>
                <p className="text-sm text-gray-600 dark:text-gray-400 mb-2">
                  Calories your body burns at rest, using the Mifflin-St Jeor formula.
                </p>
                <div className="bg-white/60 dark:bg-gray-800/60 rounded p-2 font-mono text-xs text-gray-500 dark:text-gray-400">
                  <div className="mb-1"><span className="text-blue-600 dark:text-blue-400">Men:</span> (10 x weight<sub>kg</sub>) + (6.25 x height<sub>cm</sub>) - (5 x age) + 5</div>
                  <div><span className="text-pink-600 dark:text-pink-400">Women:</span> (10 x weight<sub>kg</sub>) + (6.25 x height<sub>cm</sub>) - (5 x age) - 161</div>
                </div>
                {targets?.bmr && (
                  <p className="text-xs text-blue-600 dark:text-blue-400 mt-2 font-medium">
                    Your BMR: {targets.bmr.value} kcal/day
                  </p>
                )}
              </div>
              <div className="p-4 bg-green-50 dark:bg-green-900/20 rounded-lg">
                <h4 className="font-semibold text-green-700 dark:text-green-300 mb-2">TDEE (Total Daily Energy Expenditure)</h4>
                <p className="text-sm text-gray-600 dark:text-gray-400 mb-2">
                  Total calories burned daily, including physical activity.
                </p>
                <div className="bg-white/60 dark:bg-gray-800/60 rounded p-2 font-mono text-xs text-gray-500 dark:text-gray-400">
                  <div>TDEE = BMR x Activity Factor</div>
                  <div className="mt-1 text-[10px] space-y-0.5">
                    <div>Sedentary: 1.2 | Light: 1.375 | Moderate: 1.55</div>
                    <div>Active: 1.725 | Very Active: 1.9</div>
                  </div>
                </div>
                {targets?.tdee && (
                  <p className="text-xs text-green-600 dark:text-green-400 mt-2 font-medium">
                    Your TDEE: {targets.tdee.value} kcal/day (x{targets.tdee.activity_multiplier})
                  </p>
                )}
              </div>
              <div className="p-4 bg-purple-50 dark:bg-purple-900/20 rounded-lg">
                <h4 className="font-semibold text-purple-700 dark:text-purple-300 mb-2">Calorie Target</h4>
                <p className="text-sm text-gray-600 dark:text-gray-400 mb-2">
                  TDEE adjusted based on your fitness goal.
                </p>
                <div className="bg-white/60 dark:bg-gray-800/60 rounded p-2 font-mono text-xs text-gray-500 dark:text-gray-400 space-y-0.5">
                  <div><span className="text-red-500">Weight Loss:</span> TDEE - 500 kcal</div>
                  <div><span className="text-gray-500">Maintenance:</span> TDEE + 0 kcal</div>
                  <div><span className="text-green-500">Muscle Gain:</span> TDEE + 300 kcal</div>
                </div>
                {targets?.calorie_target && (
                  <p className="text-xs text-purple-600 dark:text-purple-400 mt-2 font-medium">
                    Your Target: {targets.calorie_target.value} kcal/day ({targets.calorie_target.goal})
                  </p>
                )}
              </div>
              <div className="p-4 bg-gray-50 dark:bg-gray-700/30 rounded-lg">
                <h4 className="font-semibold text-gray-700 dark:text-gray-300 mb-2">Macro Distribution</h4>
                <p className="text-sm text-gray-600 dark:text-gray-400 mb-2">
                  How your calories are split between macronutrients.
                </p>
                <div className="bg-white/60 dark:bg-gray-800/60 rounded p-2 text-xs space-y-1">
                  <div className="flex justify-between">
                    <span className="text-blue-500 font-medium">Protein (25%)</span>
                    <span className="text-gray-500 font-mono">4 kcal/g | {proteinTarget}g</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-amber-500 font-medium">Carbs (45%)</span>
                    <span className="text-gray-500 font-mono">4 kcal/g | {carbsTarget}g</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-rose-500 font-medium">Fat (30%)</span>
                    <span className="text-gray-500 font-mono">9 kcal/g | {fatTarget}g</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="p-4 bg-gray-100 dark:bg-gray-700/50 rounded-lg">
              <h4 className="font-semibold text-gray-700 dark:text-gray-300 mb-2">Achievement Colors</h4>
              <div className="flex flex-wrap gap-4 text-sm">
                <div className="flex items-center gap-2">
                  <div className="w-3 h-3 rounded-full bg-emerald-500"></div>
                  <span className="text-gray-600 dark:text-gray-400">80%+ Great progress!</span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="w-3 h-3 rounded-full bg-amber-500"></div>
                  <span className="text-gray-600 dark:text-gray-400">50-79% On track</span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="w-3 h-3 rounded-full bg-rose-500"></div>
                  <span className="text-gray-600 dark:text-gray-400">&lt;50% Needs attention</span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
