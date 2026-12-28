// Fallback image hills.jpg: Munnar by ABHIRAM PH, https://unsplash.com/photos/Z_S1ZdDWxrc
import { PublicCover, TripGallery } from './TripCover'
import { adminLogin } from './firebase'
import { Admin } from './Admin'
import { Operator } from './Operator'
import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowRight,
  CalendarDays,
  CalendarCheck,
  ChevronLeft,
  ChevronRight,
  Heart,
  IndianRupee,
  MapPin,
  LayoutGrid,
  List,
  Compass,
  Search,
  Sun,
  Moon,
  Plus,
  Minus,
  Clock3,
  Users,
  X,
} from 'lucide-react'
import '@fontsource-variable/manrope'
import '@fontsource-variable/dm-sans'
import {
  isOperatorAccount,
  type Profile,
  accountRequest,
  ApiError,
} from './firebase'
import { MyBookings, type Booking, money } from './Bookings'
import { Ticket, CircleCheck } from 'lucide-react'
import { PolicyLinks, PolicyPage, currentPolicy } from './Policies'
import { BrandMark } from './Brand'
import { Account } from './Account'
import './style.css'
import './design.css'

type Trip = {
  gallery?: string[]
  cover?: string | null
  id: number
  title: string
  destination: string
  category: string
  description: string
  itinerary: string
  departure_at: string
  return_at: string
  price_per_person: string
  available_capacity: number
}
type Page = {
  count: number
  results: Trip[]
  previous: string | null
  next: string | null
}
const dates = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})
const price = money
const storageKey = 'travio.saved'

function savedIds(): number[] {
  try {
    const list = JSON.parse(localStorage.getItem(storageKey) || '[]')
    return Array.isArray(list) ? list.filter(Number.isSafeInteger) : []
  } catch {
    return []
  }
}

// Django decides which departures are visible. Saved trips use the same visibility rules.
async function loadTrips(
  query: string,
  ids: number[] | null,
  signal: AbortSignal,
): Promise<Page> {
  if (!ids) {
    const result = await fetch('/api/trips/?' + query, { signal })
    if (!result.ok) throw Error()
    return result.json()
  }
  const trips = await Promise.all(
    ids.map(async (id) => {
      const result = await fetch('/api/trips/' + id + '/', { signal })
      if (result.status === 404) return null
      if (!result.ok) throw Error()
      return result.json()
    }),
  )
  const results = trips.filter(Boolean)
  return { results, count: results.length, next: null, previous: null }
}

function TripInfo({ trip }: { trip: Trip }) {
  return (
    <>
      <div className="tags">
        <span>
          <MapPin />
          {trip.destination}
        </span>
        <b>{trip.category}</b>
      </div>
      <h3>{trip.title}</h3>
      <div className="facts">
        <span>
          <CalendarDays />
          {dates.formatRange(
            new Date(trip.departure_at),
            new Date(trip.return_at),
          )}
        </span>
        <span>
          <Users />
          {trip.available_capacity
            ? trip.available_capacity + ' places left'
            : 'Sold out'}
        </span>
      </div>
    </>
  )
}

// Count local calendar nights, including journeys that cross midnight in India.
function duration(trip: Trip) {
  const day = (value: string) =>
    Math.floor((Date.parse(value) + 330 * 60000) / 86400000)
  const nights = day(trip.return_at) - day(trip.departure_at)
  return nights === 0
    ? 'Day trip'
    : nights + 1 + ' days · ' + nights + (nights === 1 ? ' night' : ' nights')
}

type ReservationProps = {
  trip: Trip
  profile: Profile | null
  signIn: () => void
  onChange: () => void
  history: () => void
  setLocked: (locked: boolean) => void
}

function GroupEstimate({
  trip,
  profile,
  signIn,
  onChange,
  history,
  setLocked,
}: ReservationProps) {
  const [phase, setPhase] = useState<
    'choose' | 'review' | 'sending' | 'uncertain'
  >('choose')
  const [booking, setBooking] = useState<Booking | null>(null)
  const [error, setError] = useState('')

  const [count, setCount] = useState(1)
  // Keep checkout edits separate from the account profile.
  const [contact, setContact] = useState(profile?.name ?? '')
  const [phone, setPhone] = useState(profile?.phone ?? '')
  useEffect(() => {
    setContact(profile?.name ?? '')
    setPhone(profile?.phone ?? '')
    setPhase('choose')
    setBooking(null)
    setError('')
  }, [profile?.id])
  useEffect(() => {
    // Another traveller may have taken some of the remaining places.
    setCount((previous) =>
      Math.max(1, Math.min(previous, trip.available_capacity)),
    )
  }, [trip.available_capacity])
  // Never automatically repeat a reservation POST after an interrupted response.
  async function confirm() {
    if (phase !== 'review') return
    if (
      !contact.trim() ||
      !/^\+?[0-9]{7,15}$/.test(phone.trim().replace(/[ -]/g, ''))
    ) {
      setError('Enter a contact name and a phone number with 7 to 15 digits.')
      return
    }
    setLocked(true)
    setPhase('sending')
    setError('')
    try {
      const result = await accountRequest<Booking>('bookings/', 'POST', {
        trip_id: trip.id,
        participant_count: count,
        traveller_name: contact.trim(),
        traveller_phone: phone.trim(),
      })
      setBooking(result)
    } catch (err) {
      if (err instanceof ApiError && err.status < 500) {
        setPhase(err.status === 400 ? 'review' : 'choose')
        setError(err.message)
      } else {
        setPhase('uncertain')
        setError(
          'The result is unclear. Check My bookings before trying again.',
        )
      }
    } finally {
      setLocked(false)
      onChange()
    }
  }
  if (booking)
    return (
      <div className="estimate" role="status">
        <h4>
          <CircleCheck /> Booking confirmed
        </h4>
        <p>
          Booking #{booking.id} &middot; {booking.participant_count} travelling
        </p>
        <strong>{price.format(+booking.total_price)}</strong> &middot; Payment
        pending
        <button className="primary" onClick={history}>
          My bookings
        </button>
      </div>
    )
  if (!trip.available_capacity && phase !== 'uncertain')
    return <p>All places are booked for this departure.</p>
  const paise = Math.round(Number(trip.price_per_person) * 100)
  return (
    <div className="estimate">
      <div className="estimateRow">
        <b>Travellers</b>
        <div className="stepper">
          <button
            disabled={phase !== 'choose' || count <= 1}
            aria-label="Remove traveller"
            onClick={() => setCount(count - 1)}
          >
            <Minus size={16} />
          </button>
          <b>{count}</b>
          <button
            disabled={phase !== 'choose' || count >= trip.available_capacity}
            aria-label="Add traveller"
            onClick={() => setCount(count + 1)}
          >
            <Plus size={16} />
          </button>
        </div>
      </div>
      <div className="estimateRow">
        <small>
          {price.format(paise / 100)} × {count}
        </small>
        <output aria-label="Estimated total">
          {price.format((paise * count) / 100)}
        </output>
      </div>
      {error && <p role="alert">{error}</p>}
      {!profile ? (
        <button className="primary" onClick={signIn}>
          Sign in to book
        </button>
      ) : profile.role !== 'traveller' || profile.operator_signup ? (
        <small>Use a traveller account to book.</small>
      ) : phase === 'uncertain' ? (
        <button className="primary" onClick={history}>
          My bookings
        </button>
      ) : phase === 'choose' ? (
        <button
          className="primary"
          onClick={() => {
            setError('')
            setPhase('review')
          }}
        >
          Book trip
        </button>
      ) : (
        <form
          className="groupContact"
          onSubmit={(e) => {
            e.preventDefault()
            void confirm()
          }}
        >
          <label>
            Group contact name
            <input
              required
              maxLength={150}
              autoComplete="name"
              value={contact}
              disabled={phase === 'sending'}
              onChange={(e) => setContact(e.target.value)}
            />
          </label>
          <label>
            Contact phone
            <input
              required
              maxLength={32}
              type="tel"
              autoComplete="tel"
              value={phone}
              disabled={phase === 'sending'}
              onChange={(e) => setPhone(e.target.value)}
            />
          </label>
          <PolicyLinks inForm />
          <p>The trip operator will receive these details for this booking.</p>
          <p>
            Confirm for {count} {count === 1 ? 'person' : 'people'}? No payment
            is collected online.
          </p>
          <button
            className="primary"
            disabled={phase === 'sending'}
            type="submit"
          >
            {phase === 'sending' ? 'Booking...' : 'Confirm booking'}
          </button>
          <button
            className="back"
            type="button"
            disabled={phase === 'sending'}
            onClick={() => setPhase('choose')}
          >
            Change group size
          </button>
        </form>
      )}
    </div>
  )
}

function App() {
  const [night, setNight] = useState(() => {
    try {
      return localStorage.getItem('travio.theme') === 'night'
    } catch {
      return false
    }
  })
  useEffect(() => {
    document.documentElement.dataset.theme = night ? 'night' : 'day'
    try {
      localStorage.setItem('travio.theme', night ? 'night' : 'day')
    } catch {
      /* Theme still works without storage. */
    }
  }, [night])
  const [profile, setProfile] = useState<Profile | null>(null)
  const operatorMode = isOperatorAccount(profile)
  const [preview, setPreview] = useState(false)
  const adminGate = adminLogin && profile?.role !== 'admin'
  const adminMode = adminLogin && profile?.role === 'admin' && !preview
  const account = useRef<HTMLDialogElement>(null)
  const [bookings, showBookings] = useState(false)
  const [locked, setLocked] = useState(false)
  const [saved, setSaved] = useState(savedIds)
  // Keep the same results and filters when changing the card layout.
  const [compact, setCompact] = useState(false)
  const [onlySaved, setOnlySaved] = useState(false)
  const [selected, select] = useState<Trip | null>(null)
  const [data, setData] = useState<Page | null>(null)
  const [error, setError] = useState(false)
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [reload, refresh] = useState(0)
  const form = useRef<HTMLFormElement>(null)
  const modal = useRef<HTMLDialogElement>(null)
  const ids = onlySaved ? saved : null
  useEffect(() => {
    if (operatorMode || adminMode || adminGate) return
    // Cancel the previous request so a slow response cannot replace a newer search.
    const controller = new AbortController()
    setError(false)
    setData(null)
    loadTrips(query + '&page=' + page, ids, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return
        setData(result)
        // Keep the open dialog in sync with the refreshed trip card.
        select((current) =>
          current
            ? (result.results.find((t) => t.id === current.id) ?? current)
            : null,
        )
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true)
      })
    return () => controller.abort()
  }, [query, ids, page, reload, operatorMode, adminMode, adminGate])

  function toggle(id: number) {
    const next = saved.includes(id)
      ? saved.filter((x) => x !== id)
      : [...saved, id]
    setSaved(next)
    try {
      localStorage.setItem(storageKey, JSON.stringify(next))
    } catch {
      /* Session only in private mode. */
    }
  }
  function reset() {
    showBookings(false)

    form.current?.reset()
    setQuery('')
    setPage(1)
    setOnlySaved(false)
    refresh((x) => x + 1)
  }
  return (
    <>
      <header hidden={adminGate}>
        <nav className="wrap">
          <button
            className="brand"
            onClick={operatorMode ? () => window.scrollTo(0, 0) : reset}
          >
            <BrandMark />
            TRAVIO
          </button>
          {profile?.role === 'admin' ? (
            <button
              className="travellerSwitch"
              onClick={() => {
                reset()
                setPreview(!preview)
                window.scrollTo(0, 0)
              }}
            >
              {adminMode ? 'View trips' : 'Admin dashboard'}
            </button>
          ) : operatorMode ? (
            <span className="city">Operator account</span>
          ) : (
            <>
              <button
                className={
                  !onlySaved && !bookings && !operatorMode ? 'active' : ''
                }
                onClick={reset}
              >
                <Compass size={18} />
                Explore
              </button>
              <button
                className={onlySaved ? 'active' : ''}
                onClick={() => {
                  showBookings(false)
                  setOnlySaved(true)
                  setPage(1)
                }}
              >
                <Heart size={18} />
                Saved{saved.length ? ' (' + saved.length + ')' : ''}
              </button>
              {profile && (
                <button
                  className={'bookingNav ' + (bookings ? 'active' : '')}
                  aria-label="My bookings"
                  onClick={() => {
                    setOnlySaved(false)
                    showBookings(true)
                  }}
                >
                  <Ticket size={19} />
                  <span>My bookings</span>
                </button>
              )}
              <span className="city">
                <MapPin size={17} />
                Bengaluru, IN
              </span>
            </>
          )}
          <button
            className="themeSwitch"
            aria-label={night ? 'Switch to day mode' : 'Switch to night mode'}
            onClick={() => setNight(!night)}
          >
            {night ? <Sun size={20} /> : <Moon size={19} />}
          </button>
          <Account
            profile={profile}
            dialog={account}
            setProfile={(value) => {
              setProfile(value)
              if (!value || value.id !== profile?.id) setPreview(false)
              // Approved operators land on their own departures when signing in.
              // Reset the previous account's screen before showing a different profile.
              if (value && value.id !== profile?.id) {
                showBookings(false)
                setOnlySaved(false)
                select(null)
                modal.current?.close()
              }
              if (!value) {
                showBookings(false)
              }
            }}
          />
        </nav>
      </header>
      {bookings && profile && !operatorMode && (
        <MyBookings
          key={profile.id}
          explore={reset}
          changed={() => refresh((x) => x + 1)}
        />
      )}
      {operatorMode && profile && (
        <Operator
          key={profile.id}
          profile={profile}
          setProfile={setProfile}
          changed={() => refresh((x) => x + 1)}
        />
      )}
      {adminMode && (
        <Admin key={profile.id} changed={() => refresh((x) => x + 1)} />
      )}
      {!operatorMode && !adminGate && (
        <>
          <main hidden={bookings || adminMode}>
            <section className="hero">
              <div className="wrap intro">
                <div className="eyebrow">Trips from Bengaluru</div>
                <h1>
                  Find your next
                  <br />
                  <em>great escape.</em>
                </h1>
                <p>Discover group trips with local operators.</p>
              </div>
            </section>
            <div className="wrap">
              <form
                className="searchForm"
                ref={form}
                onSubmit={(e) => {
                  e.preventDefault()
                  const params = new URLSearchParams()
                  new FormData(e.currentTarget).forEach((v, k) => {
                    if (String(v).trim()) params.set(k, String(v).trim())
                  })
                  setQuery(params.toString())
                  setPage(1)
                  setOnlySaved(false)
                  refresh((x) => x + 1)
                }}
              >
                <label>
                  <MapPin />
                  <span>
                    Destination
                    <input
                      name="search"
                      placeholder="Where do you want to go?"
                      maxLength={180}
                    />
                  </span>
                </label>
                <label>
                  <CalendarDays />
                  <span>
                    Departure date
                    <input name="date" type="date" />
                  </span>
                </label>
                <label>
                  <IndianRupee />
                  <span>
                    Budget per person
                    <input
                      name="max_price"
                      type="number"
                      min="0"
                      max="99999999"
                      placeholder="Any budget"
                    />
                  </span>
                </label>
                <button className="primary">
                  <Search size={20} />
                  Search trips
                </button>
              </form>
              <div className="sectionTitle discoveryTitle">
                <h2>
                  {onlySaved
                    ? 'Saved trips'
                    : query
                      ? 'Search results'
                      : 'Upcoming trips'}
                </h2>
                {query && !onlySaved ? (
                  <button onClick={reset}>
                    Clear filters <X size={16} />
                  </button>
                ) : (
                  <small>
                    {onlySaved
                      ? 'Saved on this device'
                      : data &&
                        data.count +
                          ' ' +
                          (data.count === 1 ? 'trip' : 'trips') +
                          ' available'}
                  </small>
                )}
                <div
                  className="viewOptions"
                  role="group"
                  aria-label="Trip layout"
                >
                  <button
                    aria-label="Grid view"
                    title="Grid view"
                    aria-pressed={!compact}
                    onClick={() => setCompact(false)}
                  >
                    <LayoutGrid size={18} />
                  </button>
                  <button
                    aria-label="List view"
                    title="List view"
                    aria-pressed={compact}
                    onClick={() => setCompact(true)}
                  >
                    <List size={20} />
                  </button>
                </div>
              </div>
              <div
                className={compact ? 'tripList' : 'tripGrid'}
                aria-live="polite"
              >
                {error ? (
                  <div className="notice">
                    Couldn’t load trips.{' '}
                    <button onClick={() => refresh((x) => x + 1)}>
                      Try again
                    </button>
                  </div>
                ) : !data ? (
                  <div className="notice">Loading trips…</div>
                ) : !data.results.length ? (
                  <div className="notice">
                    {onlySaved
                      ? 'No upcoming trips saved. Select a heart to save one.'
                      : query
                        ? 'No trips found for this search.'
                        : 'No upcoming trips are available yet.'}{' '}
                    <button onClick={reset}>Explore all trips</button>
                  </div>
                ) : (
                  data.results.map((t) => (
                    <article key={t.id}>
                      <div className="photo">
                        <PublicCover trip={t} />
                        <span className="duration">
                          <Clock3 size={14} />
                          {duration(t)}
                        </span>
                        <button
                          aria-label={'Save ' + t.title}
                          aria-pressed={saved.includes(t.id)}
                          onClick={() => toggle(t.id)}
                        >
                          <Heart
                            size={20}
                            fill={
                              saved.includes(t.id) ? 'currentColor' : 'none'
                            }
                          />
                        </button>
                      </div>
                      <div className="info">
                        <TripInfo trip={t} />
                        <p>{t.description}</p>
                      </div>
                      <div className="cost">
                        <div>
                          <strong>{price.format(+t.price_per_person)}</strong>{' '}
                          <small>per person</small>
                        </div>
                        <button
                          className="primary"
                          onClick={() => {
                            select(t)
                            modal.current?.showModal()
                          }}
                        >
                          View trip <ArrowRight size={17} />
                        </button>
                      </div>
                    </article>
                  ))
                )}
              </div>
              {data && (data.next || data.previous) ? (
                <div className="pages">
                  <button
                    disabled={!data.previous}
                    onClick={() => setPage(page - 1)}
                  >
                    <ChevronLeft />
                    Previous
                  </button>
                  {page}
                  <button
                    disabled={!data.next}
                    onClick={() => setPage(page + 1)}
                  >
                    Next
                    <ChevronRight />
                  </button>
                </div>
              ) : null}
            </div>
          </main>
          <dialog
            ref={modal}
            onCancel={(e) => {
              if (locked) e.preventDefault()
            }}
            onClose={() => select(null)}
            aria-label="Trip details"
            onClick={(e) => {
              if (!locked && e.target === e.currentTarget)
                modal.current?.close()
            }}
          >
            {selected && (
              <div className="detailBody">
                <TripGallery key={selected.id} trip={selected}>
                  <span className="duration">
                    <Clock3 size={14} />
                    {duration(selected)}
                  </span>
                  <button
                    className="close"
                    aria-label="Close"
                    disabled={locked}
                    onClick={() => modal.current?.close()}
                  >
                    <X />
                  </button>
                </TripGallery>
                <div className="details">
                  <TripInfo trip={selected} />
                  <p>{selected.description}</p>
                  <h4>
                    <CalendarCheck size={19} /> Itinerary
                  </h4>
                  <p>{selected.itinerary}</p>
                  <GroupEstimate
                    key={selected.id}
                    trip={selected}
                    profile={profile}
                    setLocked={setLocked}
                    signIn={() => account.current?.showModal()}
                    history={() => {
                      modal.current?.close()
                      setOnlySaved(false)
                      showBookings(true)
                    }}
                    onChange={() => refresh((x) => x + 1)}
                  />
                  <button className="back" onClick={() => toggle(selected.id)}>
                    <Heart size={18} />
                    {saved.includes(selected.id)
                      ? 'Remove from saved'
                      : 'Save this trip'}
                  </button>
                </div>
              </div>
            )}
          </dialog>
        </>
      )}
      {!adminLogin && (
        <footer className="wrap travelFooter">
          <strong>TRAVIO</strong>
          <PolicyLinks />
          <button onClick={() => window.scrollTo(0, 0)}>
            Back to top &uarr;
          </button>
        </footer>
      )}
    </>
  )
}

if (currentPolicy) {
  document.title = currentPolicy.title + ' | TRAVIO'
  try {
    if (localStorage.getItem('travio.theme') === 'night')
      document.documentElement.dataset.theme = 'night'
  } catch {
    // Policy pages remain readable when browser storage is blocked.
  }
}
createRoot(document.getElementById('root')!).render(
  currentPolicy ? <PolicyPage /> : <App />,
)
