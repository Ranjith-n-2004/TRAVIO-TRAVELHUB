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
  MountainSnow,
  Search,
  Sun,
  Users,
  X,
} from 'lucide-react'
import '@fontsource-variable/manrope'
import '@fontsource-variable/dm-sans'
import { Landscape } from './Landscape'
import './style.css'

type Trip = {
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
const price = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 0,
})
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

function App() {
  const [saved, setSaved] = useState(savedIds)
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
    // Cancel the previous request so a slow response cannot replace a newer search.
    const controller = new AbortController()
    setError(false)
    setData(null)
    loadTrips(query + '&page=' + page, ids, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setData(result)
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true)
      })
    return () => controller.abort()
  }, [query, ids, page, reload])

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
    form.current?.reset()
    setQuery('')
    setPage(1)
    setOnlySaved(false)
    refresh((x) => x + 1)
  }
  return (
    <>
      <header>
        <nav className="wrap">
          <button className="brand" onClick={reset}>
            <MountainSnow size={33} strokeWidth={2.6} />
            TRAVIO
          </button>
          <button className={!onlySaved ? 'active' : ''} onClick={reset}>
            Explore
          </button>
          <button
            className={onlySaved ? 'active' : ''}
            onClick={() => {
              setOnlySaved(true)
              setPage(1)
            }}
          >
            <Heart size={18} />
            Saved{saved.length ? ' (' + saved.length + ')' : ''}
          </button>
          <span className="city">
            <MapPin size={17} />
            Bengaluru, IN
          </span>
        </nav>
      </header>
      <main>
        <section className="hero">
          <Landscape />
          <div className="wrap intro">
            <div className="eyebrow">
              <Sun size={18} /> TRIPS FROM BENGALURU
            </div>
            <h1>
              Where to <em>next?</em>
            </h1>
            <p>Explore nearby escapes with verified local operators.</p>
          </div>
        </section>
        <div className="wrap">
          <form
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
          <div className="sectionTitle">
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
          </div>
          <div aria-live="polite">
            {error ? (
              <div className="notice">
                Couldn’t load trips.{' '}
                <button onClick={() => refresh((x) => x + 1)}>Try again</button>
              </div>
            ) : !data ? (
              <div className="notice">Loading trips…</div>
            ) : !data.results.length ? (
              <div className="notice">
                {onlySaved
                  ? 'No upcoming trips saved. Select a heart to save one.'
                  : 'No trips found for this search.'}{' '}
                <button onClick={reset}>Explore all trips</button>
              </div>
            ) : (
              data.results.map((t) => (
                <article key={t.id}>
                  <div className="photo">
                    <button
                      aria-label={'Save ' + t.title}
                      aria-pressed={saved.includes(t.id)}
                      onClick={() => toggle(t.id)}
                    >
                      <Heart
                        size={20}
                        fill={saved.includes(t.id) ? 'currentColor' : 'none'}
                      />
                    </button>
                  </div>
                  <div className="info">
                    <TripInfo trip={t} />
                    <p>{t.description}</p>
                  </div>
                  <div className="cost">
                    <strong>{price.format(+t.price_per_person)}</strong>
                    <small>per person</small>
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
              <button disabled={!data.next} onClick={() => setPage(page + 1)}>
                Next
                <ChevronRight />
              </button>
            </div>
          ) : null}
          <footer>
            Illustrative landscape · Munnar by{' '}
            <a href="https://unsplash.com/photos/Z_S1ZdDWxrc">
              ABHIRAM PH on Unsplash
            </a>
          </footer>
        </div>
      </main>
      <dialog
        ref={modal}
        aria-label="Trip details"
        onClick={(e) => {
          if (e.target === e.currentTarget) modal.current?.close()
        }}
      >
        {selected && (
          <div className="details">
            <button
              className="close"
              aria-label="Close"
              onClick={() => modal.current?.close()}
            >
              <X />
            </button>
            <TripInfo trip={selected} />
            <p>{selected.description}</p>
            <h4>
              <CalendarCheck size={19} /> Itinerary
            </h4>
            <p>{selected.itinerary}</p>
            <strong>{price.format(+selected.price_per_person)}</strong> per
            person
            <button className="primary" onClick={() => toggle(selected.id)}>
              <Heart size={18} />
              {saved.includes(selected.id)
                ? 'Remove from saved'
                : 'Save this trip'}
            </button>
          </div>
        )}
      </dialog>
    </>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
