import { useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { accountRequest } from './firebase'
type Question = {
  id: number
  booking_id: number
  title: string
  message: string
  created_at: string
  reply: string
  replied_at: string | null
}
type Page = {
  count: number
  results: Question[]
  next: string | null
  previous: string | null
}
const when = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Kolkata',
  }) + ' IST'
const message = (e: unknown) =>
  e instanceof Error ? e.message : 'Please refresh and try again.'

// The server checks booking ownership and admin permissions on each request.
export function Support({ booking }: { booking?: number }) {
  const admin = booking === undefined
  const [filter, setFilter] = useState('open')
  const [page, setPage] = useState(1)
  const [data, setData] = useState<Page | null>(null)
  const [error, setError] = useState('')
  const [notice, say] = useState('')
  const [draft, setDraft] = useState('')
  const [target, select] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [reload, refresh] = useState(0)
  const base = admin ? 'admin/support/' : 'bookings/' + booking + '/support/'
  useEffect(() => {
    let active = true
    setData(null)
    setError('')
    accountRequest<Page>(
      base + '?page=' + page + (admin ? '&status=' + filter : ''),
    )
      .then((result) => {
        if (active) setData(result)
      })
      .catch((e) => {
        if (active) setError(message(e))
      })
    return () => {
      active = false
    }
  }, [base, page, filter, reload, admin])
  function load(next = 1, status = filter) {
    setPage(next)
    setFilter(status)
    select(null)
    say('')
    setError('')
    refresh((x) => x + 1)
    if (admin) setDraft('')
  }
  async function send() {
    if (!draft.trim() || busy || (admin && !target)) return
    setBusy(true)
    setError('')
    say('')
    try {
      await accountRequest(admin ? base + target + '/reply/' : base, 'POST', {
        message: draft.trim(),
      })
      setDraft('')
      load()
      say(admin ? 'Reply sent.' : 'Question sent. Check back here for a reply.')
    } catch (e) {
      setError(message(e))
    } finally {
      setBusy(false)
    }
  }
  const form = (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        void send()
      }}
    >
      <label>
        {admin ? 'Your reply' : 'How can we help?'}
        <textarea
          required
          maxLength={1500}
          rows={3}
          value={draft}
          disabled={busy}
          onChange={(e) => setDraft(e.target.value)}
        />
      </label>
      <small>Do not share passwords, verification codes or card details.</small>
      <div className="supportButtons">
        <button className="primary" disabled={busy || !draft.trim()}>
          {busy ? 'Sending...' : admin ? 'Send reply' : 'Send question'}
        </button>
        {admin && (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setDraft('')
              select(null)
            }}
          >
            Cancel
          </button>
        )}
      </div>
    </form>
  )
  return (
    <section className="supportThread">
      <div className="supportButtons">
        {admin ? (
          ['open', 'answered'].map((s) => (
            <button
              key={s}
              disabled={busy}
              aria-pressed={filter === s}
              onClick={() => load(1, s)}
            >
              {s === 'open' ? 'Open' : 'Answered'}
            </button>
          ))
        ) : (
          <b>Booking #{booking} &middot; Help</b>
        )}
        <button disabled={busy} onClick={() => load(page)}>
          <RefreshCw size={16} />
          Refresh
        </button>
      </div>
      <div role="status">{notice}</div>
      {error && <p role="alert">{error}</p>}
      {!admin && form}
      {!data && !error && <p>Loading messages...</p>}
      {admin && data?.count === 0 && <p>No {filter} requests.</p>}
      {data?.results.map((q) => (
        <div className="supportMessage" key={q.id}>
          <small>
            Request #{q.id} &middot; {when(q.created_at)}
          </small>
          {admin && (
            <h3>
              {q.title} &middot; Booking #{q.booking_id}
            </h3>
          )}
          <p>{q.message}</p>
          {q.replied_at ? (
            <div className="supportAnswer">
              <b>TRAVIO support</b> &middot; {when(q.replied_at)}
              <p>{q.reply}</p>
            </div>
          ) : admin ? (
            target === q.id ? (
              form
            ) : (
              <button
                disabled={busy || target !== null}
                onClick={() => {
                  select(q.id)
                  say('')
                }}
              >
                Reply
              </button>
            )
          ) : (
            <small>Awaiting reply</small>
          )}
        </div>
      ))}
      {data && (data.next || data.previous) && (
        <div className="pages">
          <button
            disabled={busy || !data.previous}
            onClick={() => load(page - 1)}
          >
            Previous
          </button>
          {page}
          <button disabled={busy || !data.next} onClick={() => load(page + 1)}>
            Next
          </button>
        </div>
      )}
    </section>
  )
}
