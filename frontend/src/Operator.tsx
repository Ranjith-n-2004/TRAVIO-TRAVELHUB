import { useState, useEffect, type FormEvent } from 'react'
import { BriefcaseBusiness, Plus, RefreshCw } from 'lucide-react'
import { accountRequest, type Profile } from './firebase'
import { CoverField, PhotoPreview, GalleryField } from './TripCover'
import { MyBookings, money } from './Bookings'
import './operator.css'

type Review = {
  id: number
  approval_status: 'pending' | 'approved' | 'rejected'
  rejection_reason: string
}
type Application = Review & {
  agency_name: string
  contact_number: string
  business_details: string
  created_at: string
}
type Status = { application: Application | null; role: Profile['role'] }
type Listing = Review & {
  gallery?: string[]
  cover?: string | null
  title: string
  destination: string
  category: string
  description: string
  itinerary: string
  departure_at: string
  return_at: string
  price_per_person: string
  booked_people: number
  confirmed_groups: number
  capacity: number
}
type Listings = {
  count: number
  results: Listing[]
  next: string | null
  previous: string | null
}
type Props = {
  profile: Profile
  setProfile: (p: Profile) => void
  changed: () => void
}
const path = 'operators/trips/'
const message = (e: unknown) =>
  e instanceof Error ? e.message : 'Request failed. Please try again.'

// Ignore delayed responses when switching pages or leaving the dashboard.
function useOperatorData<T>(url: string) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState('')
  const [version, update] = useState(0)
  useEffect(() => {
    let active = true
    setData(null)
    setError('')
    accountRequest<T>(url)
      .then((result) => {
        if (active) setData(result)
      })
      .catch((e) => {
        if (active) setError(message(e))
      })
    return () => {
      active = false
    }
  }, [url, version])
  return { data, error, reload: () => update((x) => x + 1) }
}

export function Operator({ profile, setProfile, changed }: Props) {
  const { data, error, reload } = useOperatorData<Status>(
    'operators/application/',
  )
  const [customers, setCustomers] = useState(false)
  const [departure, track] = useState<Listing | null>(null)
  // Refreshing after approval also updates the role shown in the profile.
  useEffect(() => {
    if (data && profile.role !== data.role)
      setProfile({ ...profile, role: data.role })
  }, [data, profile, setProfile])
  const agency = data?.application
  const approved =
    data?.role === 'operator' && agency?.approval_status === 'approved'
  return (
    <>
      <section className="wrap operator">
        <div className="opHeading">
          <div className="eyebrow">
            <BriefcaseBusiness size={18} />{' '}
            {approved ? 'OPERATOR DASHBOARD' : 'OPERATOR APPLICATION'}
          </div>
          <h2>
            {agency?.agency_name ||
              (profile.role === 'operator'
                ? 'Trip tracking'
                : 'Become a travel operator')}
          </h2>
          {approved && (
            <div className="opTabs">
              <button
                aria-pressed={!customers}
                onClick={() => setCustomers(false)}
              >
                My trips
              </button>
              <button
                aria-pressed={customers}
                onClick={() => {
                  track(null)
                  setCustomers(true)
                }}
              >
                Customer bookings
              </button>
            </div>
          )}
        </div>
        {error ? (
          <p role="alert">
            {error} <button onClick={reload}>Try again</button>
          </p>
        ) : !data ? (
          <p>Checking application...</p>
        ) : !approved ? (
          <Apply agency={agency} refresh={reload} phone={profile.phone} />
        ) : !customers ? (
          <Trips
            changed={changed}
            view={(t) => {
              track(t)
              setCustomers(true)
              window.scrollTo(0, 0)
            }}
          />
        ) : null}
      </section>
      {approved && customers && (
        <MyBookings
          key={departure?.id ?? 'all'}
          operator
          departure={departure}
          explore={() => setCustomers(false)}
          changed={changed}
        />
      )}
    </>
  )
}

function Apply({
  agency,
  refresh,
  phone,
}: {
  agency?: Application | null
  refresh: () => void
  phone: string
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fields = Object.fromEntries(new FormData(e.currentTarget))
    setBusy(true)
    try {
      await accountRequest('operators/apply/', 'POST', fields)
      refresh()
    } catch (err) {
      setError(message(err))
      setBusy(false)
    }
  }
  return (
    <div className="opPanel">
      {agency && (
        <>
          <b className="opStatus">{agency.approval_status}</b> Application #
          {agency.id} &middot;{' '}
          {new Date(agency.created_at).toLocaleDateString('en-IN')}
          <p>
            {agency.rejection_reason ||
              'Your application is under review. Refresh the status here to check for approval.'}
          </p>
        </>
      )}
      {(!agency || agency.approval_status === 'rejected') && (
        <>
          <h3>
            {agency
              ? 'Update your details and reapply'
              : 'Tell us about your agency'}
          </h3>
          <p>
            Once approved, you can publish trips for review and manage customer
            bookings.
          </p>
          <form onSubmit={submit}>
            <label>
              Agency name
              <input
                name="agency_name"
                required
                maxLength={150}
                defaultValue={agency?.agency_name}
              />
            </label>
            <label>
              Contact number
              <input
                name="contact_number"
                type="tel"
                required
                maxLength={32}
                defaultValue={agency?.contact_number || phone}
              />
            </label>
            <label className="wide">
              Business details
              <textarea
                name="business_details"
                rows={4}
                required
                defaultValue={agency?.business_details}
              />
            </label>
            {error && (
              <p className="wide" role="alert">
                {error}
              </p>
            )}
            <button className="primary" disabled={busy}>
              Submit application
            </button>
          </form>
        </>
      )}
      {(agency || error) && (
        <button className="opRefresh" disabled={busy} onClick={refresh}>
          <RefreshCw size={16} /> Refresh status
        </button>
      )}
    </div>
  )
}

// datetime-local has no timezone. Always display and submit India time.
function indiaTime(value?: string) {
  return value
    ? new Date(Date.parse(value) + 330 * 60000).toISOString().slice(0, 19)
    : ''
}
function Trips({
  changed,
  view,
}: {
  changed: () => void
  view: (t: Listing) => void
}) {
  const [page, setPage] = useState(1)
  const { data, error, reload } = useOperatorData<Listings>(
    path + '?page=' + page,
  )
  const [files, setFiles] = useState<File[]>([])
  const [editor, edit] = useState<Listing | 'new' | null>(null)
  const [confirm, ask] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, say] = useState('')
  const trip = editor === 'new' ? null : editor
  function open(value: typeof editor) {
    edit(value)
    setFiles([])
    ask(null)
    say('')
    window.scrollTo(0, 0)
  }
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    for (const key of ['departure_at', 'return_at'])
      form.set(key, String(form.get(key)) + '+05:30')
    const photo = form.get('cover')
    const remove = form.has('remove_cover')
    form.delete('remove_cover')
    // Omit an empty input on edits so the original cover stays intact.
    const removed = form.getAll('remove_photos')
    if (!(photo instanceof File && photo.size)) {
      form.delete('cover')
      if (remove) form.set('cover', '')
    }
    for (const file of files) form.append('photos', file)
    if (files.length || (photo instanceof File && photo.size)) {
      await write(trip ? 'PATCH' : 'POST', trip?.id, form)
    } else {
      form.delete('cover')
      form.delete('remove_photos')
      await write(trip ? 'PATCH' : 'POST', trip?.id, {
        ...Object.fromEntries(form),
        ...(remove ? { cover: null } : {}),
        ...(removed.length ? { remove_photos: removed } : {}),
      })
    }
  }
  async function write(method: string, id?: number, fields?: object) {
    if (busy) return
    setBusy(true)
    say('')
    try {
      await accountRequest(path + (id ? id + '/' : ''), method, fields)
      open(null)
      say(
        method === 'DELETE' ? 'Trip cancelled.' : 'Trip submitted for review.',
      )
      setPage(1)
      reload()
      changed()
    } catch (e) {
      say(message(e))
    } finally {
      setBusy(false)
      ask(null)
    }
  }
  if (editor)
    return (
      <div className="opPanel">
        <h3>{trip ? 'Edit trip' : 'Create trip'}</h3>
        <p>
          {trip
            ? 'Saving sends this trip back for approval and hides it from Explore until approved.'
            : 'Your trip appears in Explore after approval.'}
        </p>
        <form onSubmit={save}>
          <CoverField trip={trip} />
          <GalleryField trip={trip} files={files} change={setFiles} />
          <label className="wide">
            Trip title
            <input
              required
              name="title"
              maxLength={180}
              defaultValue={trip?.title}
            />
          </label>
          <label>
            Destination
            <input
              required
              name="destination"
              maxLength={150}
              defaultValue={trip?.destination}
            />
          </label>
          <label>
            Category
            <input
              required
              name="category"
              maxLength={80}
              defaultValue={trip?.category}
            />
          </label>
          <label>
            Departure (IST)
            <input
              required
              type="datetime-local"
              step="1"
              name="departure_at"
              defaultValue={indiaTime(trip?.departure_at)}
            />
          </label>
          <label>
            Return (IST)
            <input
              required
              type="datetime-local"
              step="1"
              name="return_at"
              defaultValue={indiaTime(trip?.return_at)}
            />
          </label>
          <label>
            Price per person (INR)
            <input
              required
              type="number"
              min="0"
              step="0.01"
              name="price_per_person"
              defaultValue={trip?.price_per_person}
            />
          </label>
          <label>
            Maximum travellers
            <input
              required
              type="number"
              min="1"
              name="capacity"
              defaultValue={trip?.capacity}
            />
          </label>
          <label className="wide">
            Description
            <textarea
              required
              name="description"
              defaultValue={trip?.description}
            />
          </label>
          <label className="wide">
            Itinerary
            <textarea
              required
              name="itinerary"
              defaultValue={trip?.itinerary}
            />
          </label>
          {notice && (
            <p role="alert" className="wide">
              {notice}
            </p>
          )}
          <button disabled={busy} className="primary">
            Submit for review
          </button>
          <button disabled={busy} type="button" onClick={() => open(null)}>
            Discard changes
          </button>
        </form>
      </div>
    )
  return (
    <>
      <div className="opActions">
        <h3>Trips {data && '(' + data.count + ')'}</h3>
        <button disabled={busy} onClick={reload}>
          <RefreshCw size={16} /> Refresh
        </button>
        <button disabled={busy} className="primary" onClick={() => open('new')}>
          <Plus size={17} />
          Post trip
        </button>
      </div>
      <div role="status">{notice}</div>
      {error ? (
        <p role="alert">{error}</p>
      ) : !data ? (
        <p>Loading trips...</p>
      ) : !data.count ? (
        <p className="opPanel">Add your first trip to send it for review.</p>
      ) : (
        data.results.map((t) => (
          <div className="opPanel" key={t.id}>
            <span className="opStatus">{t.approval_status}</span>{' '}
            {t.destination} &middot; {t.category}
            <PhotoPreview trip={{ ...t, cover: t.cover || t.gallery?.[0] }} />
            <h3>{t.title}</h3>
            <p>
              {new Date(t.departure_at).toLocaleString('en-IN', {
                timeZone: 'Asia/Kolkata',
                dateStyle: 'medium',
                timeStyle: 'short',
              })}{' '}
              IST &middot; {money.format(+t.price_per_person)} per person
            </p>
            <div className="opTracking">
              <div>
                <strong>{t.confirmed_groups}</strong> Confirmed bookings
              </div>
              <div>
                <strong>
                  {t.booked_people} / {t.capacity}
                </strong>{' '}
                Travellers booked
                <progress
                  aria-label="Booked places"
                  value={t.booked_people}
                  max={t.capacity}
                />
              </div>
              <div>
                <strong>{t.capacity - t.booked_people}</strong> Unfilled places
              </div>
              <button
                className="primary"
                disabled={busy}
                onClick={() => view(t)}
              >
                View bookings
              </button>
            </div>
            {t.rejection_reason && (
              <p>Review feedback &mdash; {t.rejection_reason}</p>
            )}
            {Date.parse(t.departure_at) <= Date.now() ? (
              <b>Departed</b>
            ) : confirm === t.id ? (
              <>
                <p>
                  Cancel this trip and all confirmed bookings? This cannot be
                  undone.
                </p>
                <div className="opActions">
                  <button disabled={busy} onClick={() => ask(null)}>
                    Keep trip
                  </button>
                  <button
                    disabled={busy}
                    className="danger"
                    onClick={() => write('DELETE', t.id)}
                  >
                    Confirm trip cancellation
                  </button>
                </div>
              </>
            ) : (
              <div className="opActions">
                <button disabled={busy} onClick={() => open(t)}>
                  Edit trip
                </button>
                <button
                  disabled={busy}
                  className="danger"
                  onClick={() => ask(t.id)}
                >
                  Cancel trip
                </button>
              </div>
            )}
          </div>
        ))
      )}
      {data && (data.previous || data.next) && (
        <div className="pages">
          <button
            disabled={busy || !data.previous}
            onClick={() => setPage(page - 1)}
          >
            Previous
          </button>
          {page}
          <button
            disabled={busy || !data.next}
            onClick={() => setPage(page + 1)}
          >
            Next
          </button>
        </div>
      )}
    </>
  )
}
