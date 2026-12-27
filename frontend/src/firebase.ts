import { initializeApp } from 'firebase/app'
import {
  browserSessionPersistence,
  initializeAuth,
  type User,
} from 'firebase/auth'

// Only the public web configuration is bundled. Django holds the Admin SDK key.
const apiKey = import.meta.env.VITE_FIREBASE_WEB_API_KEY
const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID
export const auth =
  apiKey && projectId
    ? initializeAuth(
        initializeApp({
          apiKey,
          projectId,
          authDomain: projectId + '.firebaseapp.com',
        }),
        {
          persistence: browserSessionPersistence,
        },
      )
    : null

export type Profile = {
  id: number
  name: string
  email: string
  phone: string
  role: 'traveller' | 'operator' | 'admin'
  account_status: string
}

// Always ask the SDK for a current token. Never pass the password to Django.
export async function loadProfile(
  user: User,
  create = false,
): Promise<Profile | null> {
  const headers = { Authorization: 'Bearer ' + (await user.getIdToken()) }
  if (create) {
    const result = await fetch('/api/auth/register/', {
      method: 'POST',
      headers,
    })
    if (!result.ok)
      throw new Error('Could not create your profile. Please try again.')
  }
  const response = await fetch('/api/auth/me/', { headers })
  if (response.status === 403) {
    const body = await response.json()
    if (body.code === 'profile_missing') return null
    throw new Error(
      'This account cannot access TRAVIO. Please contact support.',
    )
  }
  if (!response.ok)
    throw new Error('Profile unavailable. Try again or sign in again.')
  return response.json()
}
