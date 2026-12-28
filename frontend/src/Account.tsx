import { PolicyLinks } from './Policies'
import { BrandMark } from './Brand'
import type { RefObject } from 'react'
import { accountRequest } from './firebase'
import { createPortal } from 'react-dom'
import { useEffect, useRef, useState } from 'react'
import {
  ShieldCheck,
  BriefcaseBusiness,
  Backpack,
  CircleUserRound,
  Eye,
  EyeOff,
  LogOut,
  X,
} from 'lucide-react'
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from 'firebase/auth'
import { FirebaseError } from 'firebase/app'
import {
  adminLogin,
  auth as firebaseAuth,
  loadProfile,
  type Profile,
  type SignupType,
} from './firebase'
import './account.css'

function SignupChoice({
  value,
  choose,
  disabled,
}: {
  value: SignupType | null
  choose: (value: SignupType) => void
  disabled: boolean
}) {
  return (
    <fieldset className="signupChoice" disabled={disabled}>
      <legend>Choose an account type</legend>
      {(['traveller', 'operator'] as const).map((kind) => (
        <label key={kind}>
          <input
            type="radio"
            required
            name="signup_type"
            checked={value === kind}
            onChange={() => choose(kind)}
            value={kind}
          />
          {kind === 'traveller' ? (
            <Backpack size={22} />
          ) : (
            <BriefcaseBusiness size={22} />
          )}
          <span>
            {kind === 'traveller' ? 'Traveller' : 'Operator'}
            <small>
              {kind === 'traveller'
                ? 'Explore and book trips'
                : 'List trips after admin approval'}
            </small>
          </span>
        </label>
      ))}
    </fieldset>
  )
}

type Stage =
  | 'denied'
  | 'reset'
  | 'login'
  | 'signup'
  | 'verify'
  | 'loading'
  | 'setup'
  | 'profile'
  | 'retry'
const headings = {
  denied: 'Admin access required',
  reset: 'Reset your password',
  login: adminLogin ? 'Admin sign in' : 'Welcome back',
  signup: 'Create an account',
  verify: 'Check your inbox',
  loading: 'Loading your profile',
  setup: 'Finish joining TRAVIO',
  profile: 'Your profile',
  retry: 'Profile unavailable',
}

function message(error: unknown) {
  if (error instanceof FirebaseError) {
    switch (error.code) {
      case 'auth/invalid-credential':
        return 'Check your email and password and try again.'
      case 'auth/email-already-in-use':
        return 'This email is registered. Try signing in.'
      case 'auth/weak-password':
        return 'Choose a stronger password with at least six characters.'
      case 'auth/too-many-requests':
        return 'Please wait a few minutes before trying again.'
      case 'auth/invalid-email':
        return 'Enter a valid email address.'
      case 'auth/network-request-failed':
        return 'Check your internet connection and try again.'
      default:
        return 'Firebase could not complete that request. Please try again.'
    }
  }
  return error instanceof Error ? error.message : 'Please try again.'
}

type AccountProps = {
  profile: Profile | null
  setProfile: (profile: Profile | null) => void
  dialog: RefObject<HTMLDialogElement | null>
}
export function Account({ profile, setProfile, dialog }: AccountProps) {
  const auth = firebaseAuth
  const [editing, setEditing] = useState(false)
  const [stage, setStage] = useState<Stage>(
    adminLogin && auth ? 'loading' : 'login',
  )
  const [resetEmail, setResetEmail] = useState('')
  const loginEmail = useRef<HTMLInputElement>(null)

  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [visible, showPassword] = useState(false)
  const [user, setUser] = useState<User | null>(null)
  const version = useRef(0)
  const [choice, choose] = useState<SignupType | null>(null)

  // Ignore an old request if the visitor signs out or switches accounts.
  async function identify(current: User | null, create = false) {
    const request = ++version.current
    setEditing(false)
    setUser(current)
    setProfile(null)
    setNotice('')
    showPassword(false)
    if (!current) {
      choose(null)
      setResetEmail('')
      return setStage('login')
    }
    if (!current.emailVerified)
      return setStage(adminLogin ? 'denied' : 'verify')
    setStage('loading')
    try {
      const result = await loadProfile(
        current,
        create && choice ? choice : undefined,
      )
      if (request !== version.current || auth?.currentUser !== current) return
      // The verified Django profile decides access. The URL grants no permissions.
      if (adminLogin && result?.role !== 'admin') return setStage('denied')
      if (!adminLogin && result?.role === 'admin') {
        window.location.replace('/admin-login')
        return
      }
      setProfile(result)
      // Resume the correct signup after verification, even after a page reload.
      const key = 'travio.signup.' + current.uid
      if (!result) {
        const saved = sessionStorage.getItem(key)
        choose(saved === 'operator' || saved === 'traveller' ? saved : null)
      } else {
        sessionStorage.removeItem(key)
        choose(null)
        if (
          result.role === 'admin' ||
          result.role === 'operator' ||
          (result.role === 'traveller' && result.operator_signup)
        )
          dialog.current?.close()
      }
      setStage(result ? 'profile' : 'setup')
    } catch (error) {
      if (request === version.current) {
        setStage('retry')
        setNotice(message(error))
      }
    }
  }
  useEffect(() => {
    if (auth)
      return onAuthStateChanged(auth, (current) => {
        void identify(current)
      })
  }, [])

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setNotice('')
    try {
      await action()
    } catch (error) {
      setNotice(message(error))
    } finally {
      setBusy(false)
    }
  }

  async function send(user: User) {
    await sendEmailVerification(user)
    setNotice('Verification link sent. Check your inbox and spam folder.')
  }
  const signedIn = profile !== null
  const standalone = adminLogin && !signedIn
  const panel = (
    <div className="accountPanel">
      {!standalone && (
        <button
          aria-label="Close account"
          className="close"
          onClick={() => dialog.current?.close()}
        >
          <X size={19} />
        </button>
      )}
      <div className="badge">
        {standalone ? <ShieldCheck size={29} /> : <BrandMark size={29} />}
      </div>
      <h2 id="account-heading">{headings[stage]}</h2>
      {!auth ? (
        <p>
          Set the Firebase web configuration in frontend/.env.local to sign in.
        </p>
      ) : stage === 'denied' ? (
        <p>
          Only verified TRAVIO administrators can use this page. Sign out to
          switch accounts or return to TRAVIO.
        </p>
      ) : stage === 'reset' ? (
        <>
          <p>Enter your account email to receive a password reset link.</p>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              const email = resetEmail.trim()
              void run(async () => {
                try {
                  await sendPasswordResetEmail(auth, email)
                } catch (error) {
                  // Avoid revealing whether this address has a Firebase account.
                  if (!(
                    error instanceof FirebaseError &&
                    error.code === 'auth/user-not-found'
                  ))
                    throw error
                }
                setNotice(
                  'If this email is registered, check your inbox and spam folder for a reset link.',
                )
              })
            }}
          >
            <label>
              Email address
              <input
                name="email"
                type="email"
                required
                autoComplete="email"
                disabled={busy}
                value={resetEmail}
                onChange={(e) => {
                  setResetEmail(e.target.value)
                  setNotice('')
                }}
              />
            </label>
            <button className="primary" disabled={busy}>
              {busy ? 'Sending...' : 'Send reset link'}
            </button>
          </form>
          <button
            className="switch"
            disabled={busy}
            onClick={() => {
              setNotice('')
              setStage('login')
            }}
          >
            Back to sign in
          </button>
        </>
      ) : stage === 'login' || stage === 'signup' ? (
        <>
          <p>
            {stage === 'login'
              ? standalone
                ? 'Use your verified administrator account.'
                : 'Sign in to access your TRAVIO profile.'
              : 'Verify your email to finish setting up your account.'}
          </p>
          <form
            key={stage}
            onSubmit={(e) => {
              e.preventDefault()
              const values = new FormData(e.currentTarget)
              const email = String(values.get('email')).trim()
              const password = String(values.get('password'))
              void run(async () => {
                if (stage === 'login')
                  await signInWithEmailAndPassword(auth, email, password)
                else {
                  const result = await createUserWithEmailAndPassword(
                    auth,
                    email,
                    password,
                  )
                  // Keep the choice scoped to this Firebase identity until registration.
                  if (choice)
                    sessionStorage.setItem(
                      'travio.signup.' + result.user.uid,
                      choice,
                    )
                  await send(result.user)
                }
              })
            }}
          >
            {stage === 'signup' && (
              <SignupChoice value={choice} choose={choose} disabled={busy} />
            )}
            <label>
              Email address
              <input
                ref={loginEmail}
                defaultValue={stage === 'login' ? resetEmail : ''}
                name="email"
                type="email"
                required
                autoComplete="email"
                placeholder="you@example.com"
              />
            </label>
            <label>
              Password
              <div className="password">
                <input
                  name="password"
                  required
                  minLength={6}
                  type={visible ? 'text' : 'password'}
                  autoComplete={
                    stage === 'login' ? 'current-password' : 'new-password'
                  }
                  placeholder={
                    stage === 'login'
                      ? 'Your password'
                      : 'At least 6 characters'
                  }
                />
                <button
                  type="button"
                  aria-label={visible ? 'Hide password' : 'Show password'}
                  onClick={() => showPassword(!visible)}
                >
                  {visible ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </label>
            {stage === 'signup' && <PolicyLinks inForm />}
            <button className="primary" disabled={busy}>
              {busy
                ? 'Please wait...'
                : stage === 'login'
                  ? 'Sign in'
                  : 'Create account'}
            </button>
          </form>
          {stage === 'login' && (
            <button
              className="switch"
              disabled={busy}
              onClick={() => {
                setResetEmail(loginEmail.current?.value ?? '')
                setNotice('')
                showPassword(false)
                setStage('reset')
              }}
            >
              Forgot password?
            </button>
          )}
          {!adminLogin && (
            <button
              className="switch"
              disabled={busy}
              onClick={() => {
                setNotice('')
                showPassword(false)
                choose(null)
                setStage(stage === 'login' ? 'signup' : 'login')
              }}
            >
              {stage === 'login' ? 'Create an account' : 'Back to sign in'}
            </button>
          )}
        </>
      ) : null}
      {user && stage === 'verify' && (
        <>
          <p>
            Open the verification link sent to {user.email}, then return here.
          </p>
          <button
            className="primary"
            disabled={busy}
            onClick={() =>
              run(async () => {
                // Reload the email flag and force a new token after opening the link.
                await user.reload()
                if (!user.emailVerified)
                  return setNotice(
                    'Your email is still unverified. Open the link and try again.',
                  )
                await user.getIdToken(true)
                if (auth?.currentUser === user) await identify(user)
              })
            }
          >
            I verified my email
          </button>
          <button
            className="switch"
            disabled={busy}
            onClick={() => run(() => send(user))}
          >
            Resend email
          </button>
        </>
      )}
      {user && stage === 'setup' && (
        <>
          <p>{user.email}</p>
          {choice ? (
            <p>
              {choice === 'operator'
                ? 'Next, submit your agency details for admin review.'
                : 'Create your traveller profile to explore and book trips.'}
            </p>
          ) : (
            <SignupChoice value={choice} choose={choose} disabled={busy} />
          )}
          <button
            disabled={busy || !choice}
            className="primary"
            onClick={() => run(() => identify(user, true))}
          >
            {choice === 'operator'
              ? 'Continue to agency details'
              : choice
                ? 'Create traveller profile'
                : 'Continue'}
          </button>
        </>
      )}
      {stage === 'profile' && profile && (
        <>
          <h3>{profile.name || 'TRAVIO member'}</h3>
          <p>{profile.email}</p>
          <div className="tags">
            <b>
              {profile.role === 'traveller' && profile.operator_signup
                ? 'Operator applicant'
                : profile.role}
            </b>
            <span>{profile.account_status}</span>
          </div>
          {editing ? (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                const form = new FormData(e.currentTarget)
                const name = String(form.get('name')).trim()
                const phone = String(form.get('phone')).trim()
                // PATCH only changed fields. Empty phone removes the saved number.
                const changes: Partial<Pick<Profile, 'name' | 'phone'>> = {}
                if (name !== profile.name) changes.name = name
                if (phone !== profile.phone) changes.phone = phone
                if (!Object.keys(changes).length) {
                  setEditing(false)
                  return
                }
                void run(async () => {
                  const updated = await accountRequest<Profile>(
                    'auth/me/',
                    'PATCH',
                    changes,
                  )
                  setProfile(updated)
                  setEditing(false)
                  setNotice('Profile saved.')
                })
              }}
            >
              <label>
                Full name
                <input
                  name="name"
                  autoComplete="name"
                  maxLength={150}
                  defaultValue={profile.name}
                />
              </label>
              <label>
                Phone number
                <input
                  name="phone"
                  type="tel"
                  autoComplete="tel"
                  maxLength={32}
                  defaultValue={profile.phone}
                />
              </label>
              <button className="primary" disabled={busy}>
                {busy ? 'Saving...' : 'Save changes'}
              </button>
              <button
                type="button"
                className="switch"
                disabled={busy}
                onClick={() => {
                  setEditing(false)
                  setNotice('')
                }}
              >
                Discard changes
              </button>
            </form>
          ) : (
            <>
              {profile.phone && <p>{profile.phone}</p>}
              <button
                className="primary"
                onClick={() => {
                  setNotice('')
                  setEditing(true)
                }}
              >
                Edit profile
              </button>
              <button
                className="switch"
                onClick={() => dialog.current?.close()}
              >
                {profile.role !== 'traveller' || profile.operator_signup
                  ? 'Close profile'
                  : 'Continue exploring'}
              </button>
            </>
          )}
        </>
      )}
      {stage === 'retry' && user && (
        <button
          disabled={busy}
          className="primary"
          onClick={() => run(() => identify(user))}
        >
          Try again
        </button>
      )}
      <div role="status">{notice}</div>
      {auth && user && (
        <button
          className="switch"
          disabled={busy}
          onClick={() => run(() => signOut(auth))}
        >
          <LogOut size={16} />
          Sign out
        </button>
      )}
    </div>
  )
  // Use the same Firebase session observer for the regular dialog and admin page.
  if (standalone)
    return createPortal(
      <main className="adminEntry">
        <div className="adminCard">
          <div className="entryBrand">
            <BrandMark size={28} /> TRAVIO
          </div>
          {panel}
          <a href="/">Back to TRAVIO</a>
        </div>
      </main>,
      document.body,
    )

  return (
    <>
      <button
        className="accountButton"
        aria-label={user ? 'My account' : 'Sign in'}
        onClick={() => dialog.current?.showModal()}
      >
        <CircleUserRound size={19} />
        <span>{signedIn ? 'Profile' : user ? 'Account' : 'Sign in'}</span>
      </button>
      {createPortal(
        <dialog
          className="accountBox"
          ref={dialog}
          aria-labelledby="account-heading"
          onClose={() => {
            setEditing(false)
            setNotice('')
            dialog.current?.querySelector('form')?.reset()
            showPassword(false)
            if (!auth?.currentUser) {
              setStage('login')
              setResetEmail('')
              setNotice('')
            }
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) dialog.current?.close()
          }}
        >
          {panel}
        </dialog>,
        document.body,
      )}
    </>
  )
}
