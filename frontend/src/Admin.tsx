import { useEffect, useState } from 'react'
import { ShieldCheck, RefreshCw, Check, X } from 'lucide-react'
import { accountRequest } from './firebase'
import { Overview, AdminBookings } from './AdminBookings'
import { Support } from './Support'
import { AccountDirectory } from './AccountDirectory'
import { ReviewPhotos } from './TripCover'
import { money } from './Bookings'
import './operator.css'
import './admin.css'

const queues = {
  Trips: 'admin/trips/',
  Operators: 'admin/operators/applications/',
}
type Queue = keyof typeof queues
const statuses = ['pending', 'approved', 'rejected'] as const
type Status = (typeof statuses)[number]
type Review = {
  id: number
  created_at: string
  approval_status: Status
  reviewed_at: string | null
  reviewed_by_id: number | null
  rejection_reason: string
}
type Trip = Review & {
  gallery?: string[]
  cover?: string | null
  title: string
  operator_id: number
  destination: string
  category: string
  capacity: number
  price_per_person: string
  departure_at: string
  return_at: string
  description: string
  itinerary: string
}
type Agency = Review & {
  agency_name: string
  applicant_id: number
  applicant_name: string
  contact_number: string
  business_details: string
}
type Item = Trip | Agency
type Page = {
  count: number
  results: Item[]
  previous: string | null
  next: string | null
}
const format = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Kolkata',
})
const date = (iso: string) => format.format(new Date(iso)) + ' IST'
const label = (item: Item) => ('title' in item ? item.title : item.agency_name)
const message = (err: unknown) =>
  err instanceof Error ? err.message : 'Request failed. Please refresh.'

export function Admin({ changed }: { changed: () => void }) {
  const [section, setSection] = useState<
    'Overview' | 'Reviews' | 'Accounts' | 'Bookings' | 'Support'
  >('Overview')
  const [queue, setQueue] = useState<Queue>('Trips')
  const [status, setStatus] = useState<Status>('pending')
  const [page, setPage] = useState(1)
  const [data, setData] = useState<Page | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [reload, refresh] = useState(0)
  const [decision, choose] = useState<{
    id: number
    action: 'approve' | 'reject'
  } | null>(null)
  const [reason, setReason] = useState('')
  const path = queues[queue]
  useEffect(() => {
    if (section !== 'Reviews') return
    // Never render a late response in a different queue.
    let active = true
    accountRequest<Page>(path + '?status=' + status + '&page=' + page)
      .then((result) => {
        if (active) setData(result)
      })
      .catch((e) => {
        if (active) setError(message(e))
      })
    return () => {
      active = false
    }
  }, [path, status, page, reload, section])
  function load(next: Queue, filter: Status, index = 1) {
    setData(null)
    choose(null)
    setReason('')
    setNotice('')
    setError('')
    setSection('Reviews')
    setQueue(next)
    setStatus(filter)
    setPage(index)
    refresh((x) => x + 1)
  }
  async function submit(item: Item) {
    if (busy || !decision || decision.id !== item.id) return
    setBusy(true)
    setError('')
    try {
      // Send the details shown on screen so Django can detect an intervening edit.
      const result = await accountRequest<Review>(
        path + item.id + '/' + decision.action + '/',
        'POST',
        {
          ...('title' in item ? { reviewed_trip: item } : {}),
          ...(decision.action === 'reject'
            ? { rejection_reason: reason.trim() }
            : {}),
        },
      )
      load(
        queue,
        status,
        data?.results.length === 1 ? Math.max(1, page - 1) : page,
      )
      setNotice(label(item) + ' ' + result.approval_status + '.')
      changed()
    } catch (e) {
      setError(message(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <main className="wrap operator adminReview">
      <div className="opHeading">
        <div className="eyebrow">
          <ShieldCheck size={19} /> ADMIN DASHBOARD
        </div>
        <h2>
          {section === 'Support'
            ? 'Customer support'
            : section === 'Accounts'
              ? 'Manage accounts'
              : section === 'Reviews'
                ? 'Review centre'
                : section === 'Bookings'
                  ? 'All bookings'
                  : 'Marketplace overview'}
        </h2>
        <div className="opTabs">
          <button
            disabled={busy}
            aria-pressed={section === 'Overview'}
            onClick={() => setSection('Overview')}
          >
            Overview
          </button>
          {(Object.keys(queues) as Queue[]).map((q) => (
            <button
              key={q}
              disabled={busy}
              aria-pressed={section === 'Reviews' && queue === q}
              onClick={() => load(q, 'pending')}
            >
              {q === 'Operators' ? 'Applications' : q}
            </button>
          ))}
          <button
            disabled={busy}
            aria-pressed={section === 'Accounts'}
            onClick={() => setSection('Accounts')}
          >
            Accounts
          </button>
          <button
            disabled={busy}
            aria-pressed={section === 'Bookings'}
            onClick={() => setSection('Bookings')}
          >
            Bookings
          </button>
          <button
            disabled={busy}
            aria-pressed={section === 'Support'}
            onClick={() => setSection('Support')}
          >
            Support
          </button>
        </div>
      </div>
      {section === 'Support' ? (
        <Support />
      ) : section === 'Overview' ? (
        <Overview
          bookings={() => setSection('Bookings')}
          review={(q) => load(q, 'pending')}
        />
      ) : section === 'Bookings' ? (
        <AdminBookings />
      ) : section === 'Accounts' ? (
        <AccountDirectory changed={changed} setBusy={setBusy} busy={busy} />
      ) : (
        <>
          <div className="reviewFilters">
            {statuses.map((s) => (
              <button
                key={s}
                disabled={busy}
                aria-pressed={status === s}
                onClick={() => load(queue, s)}
              >
                {s.charAt(0).toUpperCase() + s.slice(1)}
                {status === s && data ? ' (' + data.count + ')' : ''}
              </button>
            ))}
            <button disabled={busy} onClick={() => load(queue, status, page)}>
              <RefreshCw size={15} /> Refresh
            </button>
          </div>
          <div role="status">{notice}</div>
          {error && !decision && (
            <p role="alert">
              {error}{' '}
              <button onClick={() => load(queue, status)}>Try again</button>
            </p>
          )}
          {!data && !error && <p>Loading reviews...</p>}
          {data?.count === 0 && (
            <p className="opPanel">
              No {status}{' '}
              {queue === 'Trips' ? 'trips' : 'operator applications'}.
            </p>
          )}
          {data?.results.map((item) => {
            const trip = 'title' in item
            const active = decision?.id === item.id
            return (
              <section className="opPanel" key={item.id}>
                <small>
                  {trip ? 'Trip' : 'Application'} #{item.id} &middot; Submitted{' '}
                  {date(item.created_at)}
                </small>
                <h3>{label(item)}</h3>
                {trip ? (
                  <>
                    <p>
                      {item.destination} &middot; {item.category} &middot;
                      Operator #{item.operator_id}
                    </p>
                    <ReviewPhotos trip={item} />
                    <dl>
                      <div>
                        <dt>Departure</dt>
                        <dd>{date(item.departure_at)}</dd>
                      </div>
                      <div>
                        <dt>Return</dt>
                        <dd>{date(item.return_at)}</dd>
                      </div>
                      <div>
                        <dt>Per traveller</dt>
                        <dd>{money.format(+item.price_per_person)}</dd>
                      </div>
                      <div>
                        <dt>Capacity</dt>
                        <dd>{item.capacity} people</dd>
                      </div>
                    </dl>
                    <strong>Description</strong>
                    <p>{item.description}</p>
                    <strong>Itinerary</strong>
                    <p>{item.itinerary}</p>
                  </>
                ) : (
                  <>
                    <p>
                      {item.applicant_name || 'Applicant'} #{item.applicant_id}{' '}
                      &middot; {item.contact_number}
                    </p>
                    <strong>Business details</strong>
                    <p>{item.business_details}</p>
                  </>
                )}
                {item.approval_status !== 'pending' ? (
                  <>
                    <b>
                      {item.approval_status === 'approved'
                        ? 'Approved'
                        : 'Rejected'}{' '}
                      by admin #{item.reviewed_by_id}
                    </b>{' '}
                    {item.reviewed_at && date(item.reviewed_at)}
                    {item.rejection_reason && <p>{item.rejection_reason}</p>}
                  </>
                ) : active ? (
                  <div className="decision">
                    <b>
                      {decision.action === 'reject' ? 'Reject' : 'Approve'}{' '}
                      {label(item)}?
                    </b>
                    {decision.action === 'reject' ? (
                      <label>
                        Reason for rejection
                        <textarea
                          rows={3}
                          disabled={busy}
                          value={reason}
                          onChange={(e) => setReason(e.target.value)}
                        />
                      </label>
                    ) : (
                      <p>
                        {trip
                          ? 'This publishes the departure to travellers.'
                          : 'This gives the applicant access to operator tools.'}
                      </p>
                    )}
                    {error && <p role="alert">{error}</p>}
                    <div className="opActions">
                      <button
                        className="primary"
                        disabled={
                          busy ||
                          (decision.action === 'reject' && !reason.trim())
                        }
                        onClick={() => submit(item)}
                      >
                        {busy
                          ? 'Saving...'
                          : decision.action === 'approve'
                            ? 'Confirm approval'
                            : 'Confirm rejection'}
                      </button>
                      <button
                        disabled={busy}
                        onClick={() => {
                          choose(null)
                          setError('')
                          setReason('')
                        }}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="opActions">
                    <button
                      className="primary"
                      disabled={!!decision}
                      onClick={() => {
                        setNotice('')
                        choose({ id: item.id, action: 'approve' })
                      }}
                    >
                      <Check size={17} />
                      Approve
                    </button>
                    <button
                      className="danger"
                      disabled={!!decision}
                      onClick={() => {
                        setNotice('')
                        choose({ id: item.id, action: 'reject' })
                      }}
                    >
                      <X size={17} />
                      Reject
                    </button>
                  </div>
                )}
              </section>
            )
          })}
          {data && (data.previous || data.next) && (
            <div className="pages">
              <button
                disabled={busy || !data.previous}
                onClick={() => load(queue, status, page - 1)}
              >
                Previous
              </button>
              {page}
              <button
                disabled={busy || !data.next}
                onClick={() => load(queue, status, page + 1)}
              >
                Next
              </button>
            </div>
          )}
        </>
      )}
    </main>
  )
}
