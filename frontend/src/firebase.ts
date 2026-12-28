import { initializeApp } from 'firebase/app'
import {
  browserSessionPersistence,
  initializeAuth,
  type User,
} from 'firebase/auth'

// Keep the marketplace sign-in route separate from Django's /admin/ site.
export const adminLogin = /^\/admin-login\/?$/.test(window.location.pathname)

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

export type SignupType = 'traveller' | 'operator'
export type Profile = {
  operator_signup: boolean
  id: number
  name: string
  email: string
  phone: string
  role: 'traveller' | 'operator' | 'admin'
  account_status: string
}

// Operator applicants stay in the business workspace throughout review.
export function isOperatorAccount(profile: Profile | null) {
  return (
    profile?.role === 'operator' ||
    (profile?.role === 'traveller' && profile.operator_signup)
  )
}

// Always ask the SDK for a current token. Never pass the password to Django.
export async function loadProfile(
  user: User,
  signup?: SignupType,
): Promise<Profile | null> {
  const headers = { Authorization: 'Bearer ' + (await user.getIdToken()) }
  if (signup) {
    const result = await fetch('/api/auth/register/', {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ signup_type: signup }),
    })
    if (!result.ok)
      throw new Error('Could not create your profile. Please try again.')
  }
  const response = await fetch('/api/auth/me/', { headers, cache: 'no-store' })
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

// Reuse the signed-in browser session. Only send the token to our own API.
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
  }
}

export async function accountRequest<T>(
  path: string,
  method = 'GET',
  body?: object,
): Promise<T> {
  const current = auth?.currentUser
  if (!current) throw new ApiError('Please sign in again.', 401)
  const token = await current.getIdToken()
  const response = await fetch('/api/' + path, {
    method,
    cache: 'no-store',
    headers: {
      Authorization: 'Bearer ' + token,
      // The browser adds the multipart boundary when a trip has a cover file.
      ...(body instanceof FormData
        ? {}
        : { 'Content-Type': 'application/json' }),
    },
    body:
      body instanceof FormData ? body : body ? JSON.stringify(body) : undefined,
  })
  const result =
    response.status === 204
      ? null
      : response.ok && response.headers.get('Content-Type') === 'image/jpeg'
        ? await response.blob()
        : await response.json()
  if (current !== auth?.currentUser)
    throw new ApiError('Your session changed. Please refresh.', 401)
  if (!response.ok) {
    const message = result.detail || Object.values(result).flat().join(' ')
    throw new ApiError(message || 'Request failed.', response.status)
  }
  return result
}
