import { PDFDocument } from 'pdf-lib'
import type { Booking } from './Bookings'

// Use browser fonts so local names and Indian scripts render without a remote font service.
export async function downloadTicket(item: Booking) {
  const pdf = await PDFDocument.create()
  const page = pdf.addPage([540, 720])
  const canvas = document.createElement('canvas')
  canvas.width = 1620
  canvas.height = 2160
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Your browser could not create a PDF.')
  ctx.scale(3, 3)
  const dark = '#103d34',
    teal = '#086653'
  function text(
    value: string,
    x: number,
    y: number,
    size = 14,
    colour = dark,
    bold = false,
    width = 460,
  ) {
    ctx!.fillStyle = colour
    ctx!.font = (bold ? 'bold ' : '') + size + 'px Arial, sans-serif'
    ctx!.fillText(value, x, y, width)
  }
  function field(label: string, value: string, y: number) {
    text(label.toUpperCase(), 40, y, 10, teal, true)
    text(value, 40, y + 22, 16, dark, true)
  }
  const date = (s: string) =>
    new Date(s).toLocaleString('en-IN', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'Asia/Kolkata',
    }) + ' IST'
  const amount = new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
  })
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, 540, 720)
  ctx.fillStyle = dark
  ctx.fillRect(0, 0, 540, 126)
  text('TRAVIO', 40, 47, 24, 'white', true)
  text('GROUP TICKET', 40, 89, 13, '#ffd38a', true)
  text('Booking #' + item.id, 285, 89, 16, 'white', true, 215)
  text('CONFIRMED', 40, 160, 12, teal, true)
  text(item.title, 40, 193, 23, dark, true)
  text(item.destination || 'Trip #' + item.trip_id, 40, 217, 14)
  field('Departure', date(item.departure_at), 253)
  field(
    'Return',
    item.return_at ? date(item.return_at) : 'Check itinerary',
    311,
  )
  field(
    'Group contact',
    [item.traveller_name, item.traveller_phone]
      .filter(Boolean)
      .join('   /   ') || 'See booking profile',
    369,
  )
  field(
    'Operator',
    [item.agency_name, item.agency_phone].filter(Boolean).join('   /   ') ||
      'Contact TRAVIO support',
    427,
  )
  ctx.fillStyle = '#eef6f0'
  ctx.fillRect(28, 475, 484, 110)
  text(
    item.participant_count +
      (item.participant_count === 1 ? ' traveller  x  ' : ' travellers  x  ') +
      amount.format(+item.unit_price),
    40,
    503,
  )
  text(amount.format(+item.total_price), 40, 542, 24, teal, true)
  text('Payment ' + item.payment_status, 40, 567, 13, dark, true)
  text('Check My bookings for current trip details and support.', 40, 621, 13)
  text(
    'Cancelled tickets are invalid. This ticket is not a payment receipt.',
    40,
    645,
    12,
  )
  text('Issued ' + date(new Date().toISOString()), 40, 686, 11, teal)
  const image = await pdf.embedPng(canvas.toDataURL('image/png'))
  page.drawImage(image, { x: 0, y: 0, width: 540, height: 720 })
  pdf.setTitle('TRAVIO booking #' + item.id)
  const bytes = await pdf.save()
  const url = URL.createObjectURL(
    new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }),
  )
  const link = document.createElement('a')
  link.href = url
  link.download = 'TRAVIO-ticket-' + item.id + '.pdf'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
