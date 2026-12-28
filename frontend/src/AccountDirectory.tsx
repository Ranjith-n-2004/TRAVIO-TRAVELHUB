import { useEffect, useState } from 'react'
import { Search, RefreshCw } from 'lucide-react'
import { accountRequest } from './firebase'

type Role = 'traveller' | 'operator'
type Status = 'active' | 'suspended'
type Account = {
  id: number
  name: string
  email: string
  phone: string
  role: Role
  agency_name: string | null
  account_status: Status
  created_at: string
  last_reason: string | null
  changed_by: number | null
  changed_at: string | null
}
type Results = {
  count: number
  results: Account[]
  next: string | null
  previous: string | null
}
type Filters = { role: Role; status: Status | ''; search: string; page: number }
const initial: Filters = { role: 'traveller', status: '', search: '', page: 1 }
const dates = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeZone: 'Asia/Kolkata',
})
const message = (e: unknown) =>
  e instanceof Error
    ? e.message
    : 'Unable to reach TRAVIO. Refresh and try again.'

export function AccountDirectory({
  busy,
  setBusy,
  changed,
}: {
  busy: boolean
  setBusy: (v: boolean) => void
  changed: () => void
}) {
  const [filters, setFilters] = useState(initial)
  const [search, setSearch] = useState('')
  const [data, setData] = useState<Results | null>(null)
  const [error, setError] = useState('')
  const [notice, say] = useState('')
  const [selected, select] = useState<number | null>(null)
  const [reason, setReason] = useState('')
  const { role, status, page } = filters
  useEffect(() => {
    // Keep late search results from replacing the current list.
    let active = true
    const params = new URLSearchParams({
      role: filters.role,
      page: String(filters.page),
    })
    if (filters.search) params.set('search', filters.search)
    if (filters.status) params.set('status', filters.status)
    accountRequest<Results>('admin/accounts/?' + params)
      .then((result) => {
        if (active) setData(result)
      })
      .catch((e) => {
        if (active) setError(message(e))
      })
    return () => {
      active = false
    }
  }, [filters])
  function resetDecision() {
    select(null)
    setReason('')
    setError('')
  }
  function load(next: Partial<Filters> = {}) {
    const updated = { ...filters, page: 1, ...next }
    setSearch(updated.search)
    setFilters(updated)
    setData(null)
    say('')
    resetDecision()
  }
  async function save(user: Account) {
    if (busy || selected !== user.id) return
    setBusy(true)
    setError('')
    const action = user.account_status === 'active' ? 'suspend' : 'reactivate'
    try {
      const result = await accountRequest<{ account_status: Status }>(
        'admin/accounts/' + user.id + '/status/',
        'POST',
        { action, reason: reason.trim() },
      )
      // A filtered page may lose its last row after a status change.
      load({
        page:
          status && data?.results.length === 1 ? Math.max(1, page - 1) : page,
      })
      say('Account #' + user.id + ' is now ' + result.account_status + '.')
      changed()
    } catch (e) {
      setError(message(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <div className="reviewFilters">
        <button
          disabled={busy}
          aria-pressed={role === 'traveller'}
          onClick={() => load({ ...initial })}
        >
          Travellers
        </button>
        <button
          disabled={busy}
          aria-pressed={role === 'operator'}
          onClick={() => load({ ...initial, role: 'operator' })}
        >
          Operators
        </button>
        <button disabled={busy} onClick={() => load({ page })}>
          <RefreshCw size={16} />
          Refresh
        </button>
      </div>
      <form
        className="directorySearch"
        onSubmit={(e) => {
          e.preventDefault()
          load({ search: search.trim() })
        }}
      >
        <input
          type="search"
          aria-label="Search accounts"
          maxLength={150}
          placeholder={
            role === 'operator'
              ? 'Agency, name, email or phone'
              : 'Name, email or phone'
          }
          value={search}
          disabled={busy}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          aria-label="Account status"
          disabled={busy}
          value={status}
          onChange={(e) =>
            load({
              status: e.target.value as Filters['status'],
              search: search.trim(),
            })
          }
        >
          <option value="">All statuses</option>
          <option value="active">Active</option>
          <option value="suspended">Suspended</option>
        </select>
        <button className="primary" disabled={busy}>
          <Search size={16} />
          Search
        </button>
        {(status || filters.search) && (
          <button
            type="button"
            disabled={busy}
            onClick={() => load({ ...initial, role })}
          >
            Clear filters
          </button>
        )}
      </form>
      <div role="status">{notice}</div>
      {!data ? (
        error ? (
          <p role="alert">
            {error} <button onClick={() => load()}>Try again</button>
          </p>
        ) : (
          <p>Loading accounts...</p>
        )
      ) : (
        <>
          <p>
            {data.count} {role} {data.count === 1 ? 'account' : 'accounts'}
          </p>
          {!data.count && <p className="opPanel">No matching accounts.</p>}
          {data.results.map((user) => {
            const suspend = user.account_status === 'active'
            const title =
              user.agency_name ||
              user.name ||
              user.email ||
              'Account #' + user.id
            return (
              <section className="opPanel accountRow" key={user.id}>
                <div className="accountLine">
                  <div>
                    <small>
                      #{user.id} &middot; Joined{' '}
                      {dates.format(new Date(user.created_at))}
                    </small>
                    <h3>{title}</h3>
                  </div>
                  <span className={'opStatus ' + user.account_status}>
                    {suspend ? 'Active' : 'Suspended'}
                  </span>
                </div>
                <p>
                  {[
                    user.agency_name && user.name,
                    title !== user.email && user.email,
                    user.phone,
                  ]
                    .filter(Boolean)
                    .join(' \u00b7 ')}
                </p>
                {user.changed_at && (
                  <p>
                    <small>
                      Last changed by admin #{user.changed_by} on{' '}
                      {dates.format(new Date(user.changed_at))}
                    </small>
                    {user.last_reason && (
                      <>
                        <br />
                        {user.last_reason}
                      </>
                    )}
                  </p>
                )}
                {selected === user.id ? (
                  <form
                    className="decision"
                    onSubmit={(e) => {
                      e.preventDefault()
                      void save(user)
                    }}
                  >
                    <b>
                      {suspend ? 'Suspend' : 'Reactivate'} {title}?
                    </b>
                    <p>
                      {suspend
                        ? 'This blocks account access. '
                        : 'This restores account access. '}
                      {role === 'operator' &&
                        (suspend
                          ? 'Their trips will disappear from search. '
                          : 'Eligible approved trips will reappear. ')}
                      Existing bookings stay unchanged.
                    </p>
                    <label className="wide">
                      {suspend
                        ? 'Suspension reason'
                        : 'Reactivation note (optional)'}
                      <textarea
                        disabled={busy}
                        rows={2}
                        maxLength={500}
                        required={suspend}
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                      />
                    </label>
                    {error && (
                      <p role="alert" className="wide">
                        {error}
                      </p>
                    )}
                    <button
                      className="primary"
                      disabled={busy || (suspend && !reason.trim())}
                    >
                      {busy
                        ? 'Saving...'
                        : suspend
                          ? 'Confirm suspension'
                          : 'Confirm reactivation'}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={resetDecision}
                    >
                      Cancel
                    </button>
                  </form>
                ) : (
                  <button
                    disabled={busy || selected !== null}
                    className={suspend ? 'danger' : 'opRefresh'}
                    onClick={() => {
                      say('')
                      select(user.id)
                    }}
                  >
                    {suspend ? 'Suspend' : 'Reactivate'}
                  </button>
                )}
              </section>
            )
          })}
          {(data.previous || data.next) && (
            <div className="pages">
              <button
                disabled={busy || !data.previous}
                onClick={() => load({ page: page - 1 })}
              >
                Previous
              </button>
              {page}
              <button
                disabled={busy || !data.next}
                onClick={() => load({ page: page + 1 })}
              >
                Next
              </button>
            </div>
          )}
        </>
      )}
    </>
  )
}
