import type { RefObject } from 'react'
import { accountRequest } from './firebase'
import { createPortal } from 'react-dom'
import { useEffect, useRef, useState } from 'react'
import {
  CircleUserRound,
  Eye,
  EyeOff,
  LogOut,
  MountainSnow,
  X,
} from 'lucide-react'
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from 'firebase/auth'
import { FirebaseError } from 'firebase/app'
import { auth as firebaseAuth, loadProfile, type Profile } from './firebase'
import './account.css'

type Stage =
  'login' | 'signup' | 'verify' | 'loading' | 'setup' | 'profile' | 'retry'
const headings = {
  login: 'Welcome back',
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
  openOperator: () => void
  profile: Profile | null
  setProfile: (profile: Profile | null) => void
  dialog: RefObject<HTMLDialogElement | null>
}
export function Account({
  profile,
  setProfile,
  dialog,
  openOperator,
}: AccountProps) {
  const auth = firebaseAuth
  const [editing, setEditing] = useState(false)
  const [stage, setStage] = useState<Stage>('login')

  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [visible, showPassword] = useState(false)
  const [user, setUser] = useState<User | null>(null)
  const version = useRef(0)

  // Ignore an old request if the visitor signs out or switches accounts.
  async function identify(current: User | null, create = false) {
    const request = ++version.current
    setEditing(false)
    setUser(current)
    setProfile(null)
    setNotice('')
    showPassword(false)
    if (!current) return setStage('login')
    if (!current.emailVerified) return setStage('verify')
    setStage('loading')
    try {
      const result = await loadProfile(current, create)
      if (request !== version.current) return
      setProfile(result)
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
              setNotice('')
            }
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) dialog.current?.close()
          }}
        >
          <div className="accountPanel">
            <button
              aria-label="Close account"
              className="close"
              onClick={() => dialog.current?.close()}
            >
              <X size={19} />
            </button>
            <div className="badge">
              <MountainSnow size={29} />
            </div>
            <h2 id="account-heading">{headings[stage]}</h2>
            {!auth ? (
              <p>
                Set the Firebase web configuration in frontend/.env.local to
                sign in.
              </p>
            ) : stage === 'login' || stage === 'signup' ? (
              <>
                <p>
                  {stage === 'login'
                    ? 'Sign in to access your TRAVIO profile.'
                    : 'Verify your email to set up a traveller profile.'}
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
                        await send(result.user)
                      }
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
                          stage === 'login'
                            ? 'current-password'
                            : 'new-password'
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
                  <button className="primary" disabled={busy}>
                    {busy
                      ? 'Please wait...'
                      : stage === 'login'
                        ? 'Sign in'
                        : 'Create account'}
                  </button>
                </form>
                <button
                  className="switch"
                  disabled={busy}
                  onClick={() => {
                    setNotice('')
                    showPassword(false)
                    setStage(stage === 'login' ? 'signup' : 'login')
                  }}
                >
                  {stage === 'login' ? 'Create an account' : 'Back to sign in'}
                </button>
              </>
            ) : null}
            {user && stage === 'verify' && (
              <>
                <p>
                  Open the verification link sent to {user.email}, then return
                  here.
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
                      await identify(user)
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
                <p>Use {user.email} for your traveller profile?</p>
                <button
                  disabled={busy}
                  className="primary"
                  onClick={() => run(() => identify(user, true))}
                >
                  Create traveller profile
                </button>
              </>
            )}
            {stage === 'profile' && profile && (
              <>
                <h3>{profile.name || 'TRAVIO member'}</h3>
                <p>{profile.email}</p>
                <div className="tags">
                  <b>{profile.role}</b>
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
                      const changes: Partial<Pick<Profile, 'name' | 'phone'>> =
                        {}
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
                    {profile.role !== 'admin' && (
                      <button
                        className="switch"
                        onClick={() => {
                          dialog.current?.close()
                          openOperator()
                        }}
                      >
                        Operator dashboard
                      </button>
                    )}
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
                      Continue exploring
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
        </dialog>,
        document.body,
      )}
    </>
  )
}
