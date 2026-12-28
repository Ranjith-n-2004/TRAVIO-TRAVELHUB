import { useEffect, useState } from 'react'
import {
  RefreshCw,
  Search,
  Users,
  Ticket,
  MapPin,
  BriefcaseBusiness,
  ArrowRight,
} from 'lucide-react'
import { accountRequest } from './firebase'
import { money, type Booking } from './Bookings'

type Totals = {
  bookings: number
  confirmed: number
  cancelled: number
  participants: number
  booking_value: string
  travellers: number
  operators: number
  published: number
  pending_trips: number
  pending_applications: number
}
type RecordRow = Booking & {
  created_at: string
  cancelled_at: string | null
  destination: string
  agency: string | null
  operator_id: number
  traveller_id: number
}
type Results = {
  results: RecordRow[]
  count: number
  next: string | null
  previous: string | null
}
const date = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  dateStyle: 'medium',
  timeStyle: 'short',
})
function stamp(iso: string) {
  return date.format(new Date(iso)) + ' IST'
}

function useReport<T>(path: string) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState('')
  const [version, reload] = useState(0)
  useEffect(() => {
    // If the admin changes filters, discard responses for earlier searches.
    let active = true
    setData(null)
    setError('')
    accountRequest<T>(path)
      .then((result) => {
        if (active) setData(result)
      })
      .catch((err) => {
        if (active)
          setError(
            err instanceof Error ? err.message : 'Could not load report.',
          )
      })
    return () => {
      active = false
    }
  }, [path, version])
  return { data, error, refresh: () => reload((x) => x + 1) }
}

export function Overview({
  bookings,
  review,
}: {
  bookings: () => void
  review: (q: 'Trips' | 'Operators') => void
}) {
  const { data, error, refresh } = useReport<Totals>('admin/overview/')
  return (
    <>
      <div className="opActions">
        <h3>Marketplace activity</h3>
        <button onClick={refresh}>
          <RefreshCw size={16} /> Refresh
        </button>
      </div>
      {error ? (
        <p role="alert">{error}</p>
      ) : !data ? (
        <p>Loading overview...</p>
      ) : (
        <>
          <div className="marketMetrics">
            {(
              [
                [Users, 'Active travellers', data.travellers],
                [BriefcaseBusiness, 'Active operators', data.operators],
                [MapPin, 'Published upcoming trips', data.published],
                [Ticket, 'Total bookings', data.bookings],
              ] as const
            ).map(([Icon, label, value]) => (
              <div className="opPanel" key={label}>
                <Icon size={21} />
                <strong>{value}</strong>
                {label}
              </div>
            ))}
          </div>
          <section className="opPanel">
            <div className="accountLine">
              <h3>All-time bookings</h3>
              <button onClick={bookings}>
                View all bookings <ArrowRight size={17} />
              </button>
            </div>
            <dl>
              <div>
                <dt>Confirmed groups</dt>
                <dd>{data.confirmed}</dd>
              </div>
              <div>
                <dt>Cancelled groups</dt>
                <dd>{data.cancelled}</dd>
              </div>
              <div>
                <dt>Confirmed participants</dt>
                <dd>{data.participants}</dd>
              </div>
              <div>
                <dt>Confirmed booking value</dt>
                <dd>{money.format(+data.booking_value)}</dd>
              </div>
            </dl>
            <small>
              Booking value includes pending payments. It excludes cancelled
              reservations.
            </small>
          </section>
          <h3>Awaiting review</h3>
          <div className="pendingLinks">
            <button onClick={() => review('Trips')}>
              Trips ({data.pending_trips}) <ArrowRight size={17} />
            </button>
            <button onClick={() => review('Operators')}>
              Operator applications ({data.pending_applications}){' '}
              <ArrowRight size={17} />
            </button>
          </div>
        </>
      )}
    </>
  )
}

export function AdminBookings() {
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(1)
  const params = new URLSearchParams({ page: String(page) })
  if (status) params.set('status', status)
  if (query) params.set('search', query)
  const { data, error, refresh } = useReport<Results>(
    'admin/bookings/?' + params,
  )
  function apply(term: string, filter: string) {
    setSearch(term)
    setQuery(term.trim())
    setStatus(filter)
    setPage(1)
  }
  return (
    <>
      <div className="opActions">
        <h3>Reservations {data && '(' + data.count + ')'}</h3>
        <button onClick={refresh}>
          <RefreshCw size={16} />
          Refresh
        </button>
      </div>
      <form
        className="directorySearch"
        onSubmit={(e) => {
          e.preventDefault()
          apply(search, status)
        }}
      >
        <input
          type="search"
          aria-label="Search bookings"
          placeholder="#ID, trip, agency, name or phone"
          maxLength={150}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          aria-label="Booking status"
          value={status}
          onChange={(e) => apply(search, e.target.value)}
        >
          <option value="">All bookings</option>
          <option value="confirmed">Confirmed</option>
          <option value="cancelled">Cancelled</option>
        </select>
        <button className="primary">
          <Search size={16} />
          Search
        </button>
        {(status || query) && (
          <button type="button" onClick={() => apply('', '')}>
            Clear filters
          </button>
        )}
      </form>
      {error ? (
        <p role="alert">
          {error}{' '}
          <button
            onClick={() => {
              setPage(1)
              refresh()
            }}
          >
            Try again
          </button>
        </p>
      ) : !data ? (
        <p>Loading bookings...</p>
      ) : !data.count ? (
        <p className="opPanel">No matching bookings.</p>
      ) : (
        <>
          {data.results.map((row) => (
            <section key={row.id} className="opPanel accountRow">
              <div className="accountLine">
                <small>
                  Booking #{row.id} &middot; {stamp(row.created_at)}
                </small>
                <span
                  className={
                    'opStatus ' +
                    (row.booking_status === 'confirmed'
                      ? 'active'
                      : 'suspended')
                  }
                >
                  {row.booking_status}
                </span>
              </div>
              <h3>{row.title}</h3>
              <p>
                {row.destination} &middot; Trip #{row.trip_id} &middot;{' '}
                {row.agency || 'Operator'} #{row.operator_id}
              </p>
              <dl>
                <div>
                  <dt>Group contact</dt>
                  <dd>
                    {row.traveller_name || 'Name unavailable'} &middot; Account
                    #{row.traveller_id}
                    <br />
                    {row.traveller_phone || 'Phone unavailable'}
                  </dd>
                </div>
                <div>
                  <dt>Departure</dt>
                  <dd>{stamp(row.departure_at)}</dd>
                </div>
                <div>
                  <dt>Travellers</dt>
                  <dd>
                    {row.participant_count} &times;{' '}
                    {money.format(+row.unit_price)}
                  </dd>
                </div>
                <div>
                  <dt>
                    {row.cancelled_at ? 'Original total' : 'Booking total'}
                  </dt>
                  <dd>{money.format(+row.total_price)}</dd>
                </div>
              </dl>
              <small>
                {row.cancelled_at
                  ? 'Cancelled ' + stamp(row.cancelled_at)
                  : 'Payment ' + row.payment_status}
              </small>
            </section>
          ))}
          {(data.previous || data.next) && (
            <div className="pages">
              <button
                disabled={!data.previous}
                onClick={() => setPage(page - 1)}
              >
                Previous
              </button>
              {page}
              <button disabled={!data.next} onClick={() => setPage(page + 1)}>
                Next
              </button>
            </div>
          )}
        </>
      )}
    </>
  )
}
