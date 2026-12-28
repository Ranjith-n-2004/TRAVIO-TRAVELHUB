import { useEffect, useState } from 'react'
import {
  CalendarDays,
  Users,
  Ticket,
  ChevronRight,
  ChevronLeft,
} from 'lucide-react'
import { accountRequest } from './firebase'
import { Support } from './Support'
import { Download, Phone, MessageCircle } from 'lucide-react'
import './bookings.css'

export type Booking = {
  id: number
  created_at?: string
  traveller_name?: string
  traveller_phone?: string
  agency_name?: string | null
  agency_phone?: string | null
  destination?: string
  return_at?: string
  trip_id: number
  title: string
  departure_at: string
  participant_count: number
  unit_price: string
  total_price: string
  booking_status: 'confirmed' | 'cancelled'
  payment_status: string
}
type HistoryPage = {
  count: number
  results: Booking[]
  previous: string | null
  next: string | null
}
export const money = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 0,
})
const date = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Kolkata',
})

type Props = {
  departure?: { id: number; title: string; departure_at: string } | null
  operator?: boolean
  explore: () => void
  changed: () => void
}

export function MyBookings({
  explore,
  changed,
  departure,
  operator = false,
}: Props) {
  const endpoint = operator ? 'operators/bookings/' : 'bookings/'
  // Filter on the server so every page belongs to the selected departure.
  const filter = operator && departure ? '&trip_id=' + departure.id : ''
  const [page, setPage] = useState(1)
  const [data, setData] = useState<HistoryPage | null>(null)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [pending, ask] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [help, setHelp] = useState<number | null>(null)

  async function download(id: number) {
    setBusy(true)
    setNotice('')
    try {
      // Recheck ownership and current status before creating a ticket from live details.
      const { downloadTicket } = await import('./ticket')
      const latest = await accountRequest<Booking>('bookings/' + id + '/')
      if (latest.booking_status !== 'confirmed') {
        setReload((x) => x + 1)
        setNotice('This reservation is no longer confirmed.')
        return
      }
      await downloadTicket(latest)
    } catch (err) {
      setNotice(
        err instanceof Error ? err.message : 'Could not download the ticket.',
      )
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    // Ignore a previous page response when the user switches pages or signs out.
    let active = true
    setData(null)
    setHelp(null)
    setError('')
    ask(null)
    accountRequest<HistoryPage>(endpoint + '?page=' + page + filter)
      .then((result) => {
        if (active) setData(result)
      })
      .catch(() => {
        if (active) setError('Could not load your bookings.')
      })
    return () => {
      active = false
    }
  }, [page, reload, endpoint, filter])

  async function cancel(id: number) {
    if (busy) return
    setBusy(true)
    setNotice('')
    try {
      // Cancel the entire group by booking ID, never by trip ID.
      const result = await accountRequest<Booking>(
        endpoint + id + '/cancel/',
        'POST',
      )
      setData(
        (old) =>
          old && {
            ...old,
            results: old.results.map((item) =>
              item.id === id ? result : item,
            ),
          },
      )
      setNotice('Booking #' + id + ' cancelled.')
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : 'Check your booking status before retrying.',
      )
      setReload((x) => x + 1)
    } finally {
      ask(null)
      setBusy(false)
      changed()
    }
  }

  return (
    <main className="wrap reservations">
      {operator && (
        <div className="customerHeader">
          <button onClick={explore}>
            <ChevronLeft size={17} /> Back to trips
          </button>
          <h2>{departure ? departure.title : 'All customer bookings'}</h2>
          {departure && (
            <p>{date.format(new Date(departure.departure_at))} IST</p>
          )}
          <div className="opActions">
            <b>{data && data.count + ' bookings including cancellations'}</b>
            <button disabled={busy} onClick={() => setReload((x) => x + 1)}>
              Refresh bookings
            </button>
          </div>
        </div>
      )}
      {!operator && (
        <div className="opHeading journeyHeading">
          <div className="eyebrow">
            <Ticket size={19} />
            TRAVIO JOURNEYS
          </div>
          <div className="sectionTitle">
            <h2>My bookings</h2>
            <button onClick={explore}>
              Explore trips <ChevronRight size={16} />
            </button>
          </div>
        </div>
      )}
      <div role="status">{notice}</div>
      {error ? (
        <div className="notice">
          {error}{' '}
          <button onClick={() => setReload((x) => x + 1)}>Try again</button>
        </div>
      ) : !data ? (
        <p>Loading your bookings...</p>
      ) : !data.count ? (
        <div className="notice">
          No bookings yet.{' '}
          {!operator && <button onClick={explore}>Find a trip</button>}
        </div>
      ) : (
        data.results.map((item) => {
          const cancelled = item.booking_status === 'cancelled'
          const upcoming = Date.parse(item.departure_at) > Date.now()
          return (
            <article className="ticket" key={item.id}>
              <div className="info">
                <div className="tags">
                  <b className={cancelled ? 'void' : ''}>
                    {item.booking_status}
                  </b>
                  <small>Booking #{item.id}</small>
                </div>
                <h3>
                  {operator
                    ? item.traveller_name || 'Name unavailable'
                    : item.title}
                </h3>
                {!operator && item.traveller_name && (
                  <p>
                    Group contact &middot; {item.traveller_name} &middot;{' '}
                    {item.traveller_phone}
                  </p>
                )}
                {operator && (
                  <>
                    <p>
                      {item.traveller_phone || 'Phone unavailable'} &middot;{' '}
                      {item.title}
                    </p>
                    {item.created_at && (
                      <small>
                        Booked {date.format(new Date(item.created_at))} IST
                      </small>
                    )}
                  </>
                )}
                <div className="facts">
                  <span>
                    <CalendarDays />
                    {date.format(new Date(item.departure_at))} IST
                  </span>
                  <span>
                    <Users />
                    {item.participant_count}{' '}
                    {item.participant_count === 1 ? 'traveller' : 'travellers'}
                  </span>
                </div>
              </div>
              <div className="ticketCost">
                <strong>{money.format(+item.total_price)}</strong>
                <small>
                  {cancelled
                    ? 'Original total'
                    : 'Payment ' + item.payment_status}
                </small>
                {!cancelled && upcoming && pending !== item.id && (
                  <button
                    disabled={busy}
                    onClick={() => {
                      setNotice('')
                      ask(item.id)
                    }}
                  >
                    Cancel booking
                  </button>
                )}
              </div>
              {!operator && (
                <div className="bookingTools">
                  {item.agency_phone && (
                    <a href={'tel:' + item.agency_phone}>
                      <Phone size={16} />
                      Call {item.agency_name || 'operator'} &middot;{' '}
                      {item.agency_phone}
                    </a>
                  )}
                  {!cancelled && (
                    <button disabled={busy} onClick={() => download(item.id)}>
                      <Download size={16} />
                      Download ticket
                    </button>
                  )}
                  <button
                    aria-expanded={help === item.id}
                    onClick={() => setHelp(help === item.id ? null : item.id)}
                  >
                    <MessageCircle size={16} />
                    TRAVIO support
                  </button>
                </div>
              )}
              {!operator && help === item.id && <Support booking={item.id} />}
              {pending === item.id && (
                <div className="confirmCancel">
                  <p>Cancel booking #{item.id} for the whole group?</p>
                  <button disabled={busy} onClick={() => ask(null)}>
                    Keep booking
                  </button>
                  <button disabled={busy} onClick={() => cancel(item.id)}>
                    {busy ? 'Cancelling...' : 'Confirm cancellation'}
                  </button>
                </div>
              )}
            </article>
          )
        })
      )}
      {data && (data.next || data.previous) && (
        <div className="pages">
          <button
            disabled={busy || !data.previous}
            onClick={() => setPage(page - 1)}
          >
            <ChevronLeft />
            Previous
          </button>
          {page}
          <button
            disabled={busy || !data.next}
            onClick={() => setPage(page + 1)}
          >
            Next
            <ChevronRight />
          </button>
        </div>
      )}
    </main>
  )
}
