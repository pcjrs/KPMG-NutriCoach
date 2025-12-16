'use client'

import { useState, useEffect } from 'react'
import { Session } from '@supabase/supabase-js'
import {
  getProfile,
  updateProfile,
  getPreferences,
  addPreference,
  deletePreference,
  FoodPreference
} from '@/lib/api'

interface Props {
  session: Session
}

export default function ProfileEditor({ session }: Props) {
  const [profile, setProfile] = useState<any>(null)
  const [preferences, setPreferences] = useState<FoodPreference[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  // New preference form
  const [newFood, setNewFood] = useState('')
  const [newType, setNewType] = useState<'like' | 'dislike'>('like')
  const [addingPreference, setAddingPreference] = useState(false)

  // Collapsible sections
  const [showLikes, setShowLikes] = useState(true)
  const [showDislikes, setShowDislikes] = useState(true)

  // Profile edit form
  const [editProfile, setEditProfile] = useState({
    display_name: '',
    age: '',
    weight_lbs: '',
    height_inches: '',
    sex: '',
    goal: ''
  })

  useEffect(() => {
    loadData()
  }, [session])

  const loadData = async (showLoading = true) => {
    try {
      if (showLoading) setLoading(true)
      setError(null)

      const [profileData, prefsData] = await Promise.all([
        getProfile(session.access_token),
        getPreferences(session.access_token)
      ])

      setProfile(profileData)
      setPreferences(prefsData.preferences || [])

      if (profileData && profileData.profile_exists !== false) {
        setEditProfile({
          display_name: profileData.display_name || '',
          age: profileData.age?.toString() || '',
          weight_lbs: profileData.weight_lbs?.toString() || '',
          height_inches: profileData.height_inches?.toString() || '',
          sex: profileData.sex || '',
          goal: profileData.goal || ''
        })
      }
    } catch (err: any) {
      setError(err.message)
    } finally {
      if (showLoading) setLoading(false)
    }
  }

  const handleProfileUpdate = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setError(null)
    setSuccess(null)

    try {
      const updates: Record<string, any> = {}

      if (editProfile.display_name) updates.display_name = editProfile.display_name
      if (editProfile.age) updates.age = parseInt(editProfile.age)
      if (editProfile.weight_lbs) updates.weight_lbs = parseFloat(editProfile.weight_lbs)
      if (editProfile.height_inches) updates.height_inches = parseFloat(editProfile.height_inches)
      if (editProfile.sex) updates.sex = editProfile.sex
      if (editProfile.goal) updates.goal = editProfile.goal

      await updateProfile(updates, session.access_token)
      await loadData(false)
      setSuccess('Profile saved successfully!')
      setTimeout(() => setSuccess(null), 3000)
    } catch (err: any) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  const handleAddPreference = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newFood.trim()) return

    setAddingPreference(true)
    setError(null)

    try {
      await addPreference(
        { food_name: newFood.trim(), preference_type: newType },
        session.access_token
      )
      setNewFood('')
      await loadData(false)
    } catch (err: any) {
      setError(err.message)
    } finally {
      setAddingPreference(false)
    }
  }

  const handleDeletePreference = async (id: number) => {
    if (!confirm('Remove this food preference?')) return

    try {
      await deletePreference(id, session.access_token)
      setPreferences(preferences.filter(p => p.id !== id))
    } catch (err: any) {
      setError(err.message)
    }
  }

  const getGoalLabel = (goal: string) => {
    const labels: Record<string, { label: string; color: string }> = {
      'perte_de_poids': { label: 'Weight Loss', color: 'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-300' },
      'maintien': { label: 'Maintenance', color: 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300' },
      'prise_de_masse': { label: 'Muscle Gain', color: 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300' },
      'performance_sportive': { label: 'Athletic', color: 'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300' }
    }
    return labels[goal] || { label: goal, color: 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-300' }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center p-8">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-500"></div>
      </div>
    )
  }

  const likes = preferences.filter(p => p.preference_type === 'like')
  const dislikes = preferences.filter(p => p.preference_type === 'dislike')
  const goalInfo = getGoalLabel(editProfile.goal)

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Notifications */}
      {error && (
        <div className="bg-red-50 dark:bg-red-900/30 text-red-600 dark:text-red-400 p-4 rounded-xl border border-red-200 dark:border-red-800">
          {error}
        </div>
      )}
      {success && (
        <div className="bg-green-50 dark:bg-green-900/30 text-green-600 dark:text-green-400 p-4 rounded-xl border border-green-200 dark:border-green-800">
          {success}
        </div>
      )}

      {/* Two Column Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

        {/* Left Column - Profile Card */}
        <div className="lg:col-span-1">
          <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-100 dark:border-gray-700 p-6 sticky top-6">
            {/* Avatar */}
            <div className="flex flex-col items-center mb-6">
              <div className="w-20 h-20 rounded-full bg-gradient-to-br from-blue-500 to-blue-600 flex items-center justify-center text-white text-2xl font-bold shadow-lg">
                {editProfile.display_name ? editProfile.display_name.charAt(0).toUpperCase() : '?'}
              </div>
              <h3 className="mt-3 text-lg font-semibold text-gray-900 dark:text-white">
                {editProfile.display_name || 'Your Name'}
              </h3>
              {editProfile.goal && (
                <span className={`mt-2 px-3 py-1 rounded-full text-xs font-medium ${goalInfo.color}`}>
                  {goalInfo.label}
                </span>
              )}
            </div>

            {/* Quick Stats */}
            <div className="space-y-3 pt-4 border-t border-gray-100 dark:border-gray-700">
              <div className="flex justify-between text-sm">
                <span className="text-gray-500 dark:text-gray-400">Age</span>
                <span className="font-medium text-gray-900 dark:text-white">{editProfile.age || '-'} years</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-gray-500 dark:text-gray-400">Weight</span>
                <span className="font-medium text-gray-900 dark:text-white">{editProfile.weight_lbs || '-'} lbs</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-gray-500 dark:text-gray-400">Height</span>
                <span className="font-medium text-gray-900 dark:text-white">{editProfile.height_inches || '-'} in</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-gray-500 dark:text-gray-400">Preferences</span>
                <span className="font-medium text-gray-900 dark:text-white">{preferences.length} foods</span>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column - Forms */}
        <div className="lg:col-span-2 space-y-6">

          {/* Biometrics Card */}
          <section className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-100 dark:border-gray-700 overflow-hidden">
            <div className="px-6 py-4 bg-gray-50 dark:bg-gray-750 border-b border-gray-100 dark:border-gray-700">
              <h2 className="text-lg font-semibold text-gray-900 dark:text-white flex items-center gap-2">
                <svg className="w-5 h-5 text-blue-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                </svg>
                Profile Information
              </h2>
            </div>

            <form onSubmit={handleProfileUpdate} className="p-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                    Display Name
                  </label>
                  <input
                    type="text"
                    value={editProfile.display_name}
                    onChange={(e) => setEditProfile({ ...editProfile, display_name: e.target.value })}
                    className="w-full border border-gray-200 dark:border-gray-600 rounded-lg px-4 py-2.5 bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-shadow"
                    placeholder="Your name"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                    Age
                  </label>
                  <input
                    type="number"
                    value={editProfile.age}
                    onChange={(e) => setEditProfile({ ...editProfile, age: e.target.value })}
                    className="w-full border border-gray-200 dark:border-gray-600 rounded-lg px-4 py-2.5 bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-shadow"
                    placeholder="25"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                    Sex
                  </label>
                  <select
                    value={editProfile.sex}
                    onChange={(e) => setEditProfile({ ...editProfile, sex: e.target.value })}
                    className="w-full border border-gray-200 dark:border-gray-600 rounded-lg px-4 py-2.5 bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-shadow"
                  >
                    <option value="">Select...</option>
                    <option value="homme">Male</option>
                    <option value="femme">Female</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                    Weight (lbs)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    value={editProfile.weight_lbs}
                    onChange={(e) => setEditProfile({ ...editProfile, weight_lbs: e.target.value })}
                    className="w-full border border-gray-200 dark:border-gray-600 rounded-lg px-4 py-2.5 bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-shadow"
                    placeholder="150"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                    Height (inches)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    value={editProfile.height_inches}
                    onChange={(e) => setEditProfile({ ...editProfile, height_inches: e.target.value })}
                    className="w-full border border-gray-200 dark:border-gray-600 rounded-lg px-4 py-2.5 bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-shadow"
                    placeholder="68"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                    Goal
                  </label>
                  <select
                    value={editProfile.goal}
                    onChange={(e) => setEditProfile({ ...editProfile, goal: e.target.value })}
                    className="w-full border border-gray-200 dark:border-gray-600 rounded-lg px-4 py-2.5 bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-shadow"
                  >
                    <option value="">Select your goal...</option>
                    <option value="perte_de_poids">Weight Loss</option>
                    <option value="maintien">Maintenance</option>
                    <option value="prise_de_masse">Muscle Gain</option>
                    <option value="performance_sportive">Athletic Performance</option>
                  </select>
                </div>
              </div>

              <div className="mt-6 flex justify-end">
                <button
                  type="submit"
                  disabled={saving}
                  className="bg-blue-500 text-white px-6 py-2.5 rounded-lg hover:bg-blue-600 disabled:opacity-50 transition-all font-medium shadow-sm hover:shadow-md"
                >
                  {saving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </section>

          {/* Food Preferences Card */}
          <section className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-100 dark:border-gray-700 overflow-hidden">
            <div className="px-6 py-4 bg-gray-50 dark:bg-gray-750 border-b border-gray-100 dark:border-gray-700">
              <h2 className="text-lg font-semibold text-gray-900 dark:text-white flex items-center gap-2">
                <svg className="w-5 h-5 text-green-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
                </svg>
                Food Preferences
              </h2>
            </div>

            <div className="p-6">
              {/* Add new preference */}
              <form onSubmit={handleAddPreference} className="flex gap-2 mb-6">
                <input
                  type="text"
                  value={newFood}
                  onChange={(e) => setNewFood(e.target.value)}
                  placeholder="Add a food (e.g., chicken, broccoli)"
                  className="flex-1 border border-gray-200 dark:border-gray-600 rounded-lg px-4 py-2.5 bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-shadow"
                />
                <select
                  value={newType}
                  onChange={(e) => setNewType(e.target.value as 'like' | 'dislike')}
                  className="border border-gray-200 dark:border-gray-600 rounded-lg px-3 py-2.5 bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-shadow"
                >
                  <option value="like">Like</option>
                  <option value="dislike">Dislike</option>
                </select>
                <button
                  type="submit"
                  disabled={addingPreference || !newFood.trim()}
                  className="bg-green-500 text-white px-5 py-2.5 rounded-lg hover:bg-green-600 disabled:opacity-50 transition-all font-medium"
                >
                  {addingPreference ? '...' : 'Add'}
                </button>
              </form>

              {/* Likes Section */}
              <div className="mb-4">
                <button
                  onClick={() => setShowLikes(!showLikes)}
                  className="w-full flex items-center justify-between py-2 text-left"
                >
                  <span className="text-sm font-medium text-gray-700 dark:text-gray-300 flex items-center gap-2">
                    <span className="w-6 h-6 rounded-full bg-green-100 dark:bg-green-900/30 flex items-center justify-center text-sm">
                      👍
                    </span>
                    Foods I Like ({likes.length})
                  </span>
                  <svg className={`w-5 h-5 text-gray-400 transition-transform ${showLikes ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                  </svg>
                </button>
                {showLikes && (
                  <div className="mt-2 p-4 bg-green-50 dark:bg-green-900/10 rounded-lg">
                    {likes.length === 0 ? (
                      <p className="text-gray-400 dark:text-gray-500 text-sm italic">No liked foods added yet</p>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {likes.map((pref) => (
                          <span
                            key={pref.id}
                            className="inline-flex items-center gap-1 bg-white dark:bg-gray-700 text-green-700 dark:text-green-300 px-3 py-1.5 rounded-lg text-sm shadow-sm border border-green-200 dark:border-green-800"
                          >
                            {pref.food_name}
                            <button
                              onClick={() => handleDeletePreference(pref.id)}
                              className="ml-1 text-gray-400 hover:text-red-500 transition-colors"
                            >
                              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                              </svg>
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Dislikes Section */}
              <div>
                <button
                  onClick={() => setShowDislikes(!showDislikes)}
                  className="w-full flex items-center justify-between py-2 text-left"
                >
                  <span className="text-sm font-medium text-gray-700 dark:text-gray-300 flex items-center gap-2">
                    <span className="w-6 h-6 rounded-full bg-red-100 dark:bg-red-900/30 flex items-center justify-center text-sm">
                      👎
                    </span>
                    Foods I Dislike ({dislikes.length})
                  </span>
                  <svg className={`w-5 h-5 text-gray-400 transition-transform ${showDislikes ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                  </svg>
                </button>
                {showDislikes && (
                  <div className="mt-2 p-4 bg-red-50 dark:bg-red-900/10 rounded-lg">
                    {dislikes.length === 0 ? (
                      <p className="text-gray-400 dark:text-gray-500 text-sm italic">No disliked foods added yet</p>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {dislikes.map((pref) => (
                          <span
                            key={pref.id}
                            className="inline-flex items-center gap-1 bg-white dark:bg-gray-700 text-red-700 dark:text-red-300 px-3 py-1.5 rounded-lg text-sm shadow-sm border border-red-200 dark:border-red-800"
                          >
                            {pref.food_name}
                            <button
                              onClick={() => handleDeletePreference(pref.id)}
                              className="ml-1 text-gray-400 hover:text-red-500 transition-colors"
                            >
                              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                              </svg>
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}
