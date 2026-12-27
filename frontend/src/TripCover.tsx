import { ChevronLeft, ChevronRight, Images } from 'lucide-react'
import { useState, useEffect, useRef, type ReactNode } from 'react'
import { accountRequest } from './firebase'
import './covers.css'

type CoverTrip = {
  gallery?: string[]
  id: number
  title: string
  cover?: string | null
}
function photosOf(trip: CoverTrip) {
  return [...(trip.cover ? [trip.cover] : []), ...(trip.gallery ?? [])]
}

export function PublicCover({
  trip,
  index,
}: {
  trip: CoverTrip
  index?: number
}) {
  const photos = photosOf(trip)
  const version = photos[index ?? 0]
  if (!version) return null
  return (
    <>
      {index === undefined && photos.length > 1 && (
        <span className="photoTotal">
          <Images size={15} />
          {photos.length} photos
        </span>
      )}
      <img
        className="tripCover"
        key={version}
        loading="lazy"
        alt={
          index === undefined
            ? trip.title
            : trip.title + ', photo ' + (index + 1) + ' of ' + photos.length
        }
        src={
          '/api/trips/' + trip.id + '/cover/?v=' + encodeURIComponent(version)
        }
        onError={(e) => {
          e.currentTarget.hidden = true
        }}
      />
    </>
  )
}

// Private photos require a Firebase header. Revoke temporary URLs on change or sign-out.
export function PhotoPreview({
  trip,
  admin = false,
  file,
}: {
  trip?: CoverTrip | null
  admin?: boolean
  file?: File | null
}) {
  const [src, setSrc] = useState('')
  const [failed, setFailed] = useState(false)
  const path = trip?.cover
    ? (admin ? 'admin' : 'operators') +
      '/trips/' +
      trip.id +
      '/cover/?v=' +
      encodeURIComponent(trip.cover)
    : ''
  useEffect(() => {
    let active = true
    let url = ''
    setSrc('')
    setFailed(false)
    function show(blob: Blob) {
      if (!active) return
      url = URL.createObjectURL(blob)
      setSrc(url)
    }
    if (file) show(file)
    else if (path)
      accountRequest<Blob>(path)
        .then(show)
        .catch(() => {
          if (active) setFailed(true)
        })
    return () => {
      active = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [file, path])
  if (!file && !path) return null
  if (failed)
    return (
      <p role="alert">Photo unavailable. Check the file or refresh the list.</p>
    )
  return src ? (
    <img
      className="photoPreview"
      src={src}
      alt="Trip cover preview"
      onError={() => setFailed(true)}
    />
  ) : (
    <p>Loading photo...</p>
  )
}

export function CoverField({ trip }: { trip: CoverTrip | null }) {
  const [file, setFile] = useState<File | null>(null)
  const [remove, setRemove] = useState(false)
  return (
    <div className="wide coverField">
      <label>
        Trip cover (optional)
        <input
          type="file"
          name="cover"
          accept="image/jpeg,image/png,image/webp"
          onChange={(e) => {
            const photo = e.target.files?.[0] ?? null
            const tooLarge = photo && photo.size > 5 * 1024 * 1024
            e.target.setCustomValidity(
              tooLarge ? 'Choose a photo up to 5 MB.' : '',
            )
            if (tooLarge) e.target.reportValidity()
            setFile(tooLarge ? null : photo)
            setRemove(false)
          }}
        />
      </label>
      <small>Landscape JPEG, PNG or WebP, up to 5 MB and 24 megapixels.</small>
      {trip?.cover && !file && (
        <label>
          <input
            type="checkbox"
            name="remove_cover"
            checked={remove}
            onChange={(e) => setRemove(e.target.checked)}
          />{' '}
          Remove current cover
        </label>
      )}
      {!remove && <PhotoPreview trip={trip} file={file} />}
    </div>
  )
}

export function TripGallery({
  trip,
  children,
}: {
  trip: CoverTrip
  children: ReactNode
}) {
  const photos = photosOf(trip)
  const total = photos.length
  const [current, select] = useState(0)
  const index = current < total ? current : 0
  const start = useRef<{ x: number; y: number } | null>(null)
  function move(step: number) {
    if (total > 1) select((index + step + total) % total)
  }
  return (
    <div
      className={'panorama' + (total > 1 ? ' gallery' : '')}
      role="group"
      aria-label="Trip photos"
      tabIndex={total > 1 ? 0 : undefined}
      onKeyDown={(e) => {
        if (total < 2 || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return
        e.preventDefault()
        move(e.key === 'ArrowLeft' ? -1 : 1)
      }}
      onTouchStart={(e) => {
        const touch = e.touches[0]
        start.current =
          e.touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : null
      }}
      onTouchCancel={() => {
        start.current = null
      }}
      onTouchEnd={(e) => {
        // Only horizontal swipes change the photo. Keep vertical scrolling natural.
        const from = start.current
        start.current = null
        if (!from) return
        const touch = e.changedTouches[0]
        const dx = touch.clientX - from.x
        if (
          Math.abs(dx) > 40 &&
          Math.abs(dx) > Math.abs(touch.clientY - from.y) * 1.4
        )
          move(dx < 0 ? 1 : -1)
      }}
    >
      <PublicCover trip={trip} index={index} />
      {children}
      {total > 1 && (
        <>
          <button
            className="galleryPrev"
            aria-label="Previous photo"
            onClick={() => move(-1)}
          >
            <ChevronLeft />
          </button>
          <button
            className="galleryNext"
            aria-label="Next photo"
            onClick={() => move(1)}
          >
            <ChevronRight />
          </button>
          <span className="galleryCount" aria-live="polite">
            {index + 1} / {total}
          </span>
        </>
      )}
    </div>
  )
}

export function ReviewPhotos({ trip }: { trip: CoverTrip }) {
  const photos = photosOf(trip)
  return (
    <div className={photos.length > 1 ? 'reviewPhotos' : ''}>
      {photos.map((cover, i) => (
        <figure key={cover}>
          <PhotoPreview trip={{ ...trip, cover }} admin />
          <figcaption>{i === 0 ? 'Cover' : 'Photo ' + (i + 1)}</figcaption>
        </figure>
      ))}
    </div>
  )
}

export function GalleryField({
  trip,
  files,
  change,
}: {
  trip: CoverTrip | null
  files: File[]
  change: (files: File[]) => void
}) {
  const [removed, setRemoved] = useState<string[]>([])
  const [error, setError] = useState('')
  const saved = trip?.gallery ?? []
  const count = saved.length - removed.length + files.length
  return (
    <div className="wide coverField">
      <label>
        Gallery photos ({count}/5)
        <input
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp"
          disabled={count >= 5}
          onChange={(e) => {
            const added = Array.from(e.target.files ?? [])
            e.target.value = ''
            if (count + added.length > 5)
              return setError('Choose up to five gallery photos.')
            if (
              added.some(
                (f) =>
                  !f.size ||
                  f.size > 5 * 1024 * 1024 ||
                  !['image/jpeg', 'image/png', 'image/webp'].includes(f.type),
              )
            )
              return setError('Use JPEG, PNG or WebP photos up to 5 MB each.')
            setError('')
            change([...files, ...added])
          }}
        />
      </label>
      <small>
        Add photos in display order. Without a cover, the first photo appears on
        the trip card.
      </small>
      {error && <p role="alert">{error}</p>}
      <div className="galleryEditor">
        {trip &&
          saved.map((cover, i) => (
            <div key={cover}>
              <PhotoPreview trip={{ ...trip, cover }} />
              <label>
                <input
                  type="checkbox"
                  name="remove_photos"
                  value={cover}
                  checked={removed.includes(cover)}
                  disabled={removed.includes(cover) && count >= 5}
                  onChange={(e) => {
                    setError('')
                    setRemoved(
                      e.target.checked
                        ? [...removed, cover]
                        : removed.filter((x) => x !== cover),
                    )
                  }}
                />{' '}
                Remove photo {i + 1}
              </label>
            </div>
          ))}
        {files.map((file, i) => (
          <div key={i}>
            <PhotoPreview file={file} />
            <button
              type="button"
              className="danger"
              onClick={() => {
                setError('')
                change(files.filter((_, j) => j !== i))
              }}
            >
              Remove new photo {i + 1}
            </button>
          </div>
        ))}
      </div>
    </div>
  )
}
