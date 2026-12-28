import { ArrowLeft, ShieldCheck, FileText, CalendarX2 } from 'lucide-react'
import { BrandMark } from './Brand'

// Keep the reading pages independent of sign-in and live trip availability.
const policies = [
  {
    path: '/privacy',
    title: 'Privacy Policy',
    icon: ShieldCheck,
    summary: 'What we store when you use TRAVIO and who can see it.',
    sections: [
      [
        'Your account',
        'Google Firebase Authentication handles your email, password, verification and sign-in session. TRAVIO uses your Firebase identifier, email, name, phone, role and account status to identify you and manage access.',
      ],
      [
        'Group bookings',
        "We record your trip, group size, contact name and phone, price and booking and payment status. The trip operator can see the group contact to coordinate travel. Get permission before entering another person's details. You do not need to list every traveller.",
      ],
      [
        'Operators and administrators',
        'We store agency details, applications, trip photos, listings and review decisions. Approved trip details can appear publicly. Travellers can see the active agency contact on their booking. Administrators can review accounts, reservations, applications and support messages.',
      ],
      [
        'On your device',
        'Saved trip IDs and your theme stay in this browser until you remove them or clear site data. They may be visible to others using the same browser. Your sign-in session and unfinished signup use tab storage. Sign out on shared devices. Downloaded tickets contain contact information and remain on your device until you delete them.',
      ],
      [
        'Changes and retention',
        'Edit your name and phone in Profile. Existing booking contacts stay on the reservation. We retain cancelled bookings for history and support. Account suspension keeps the underlying records. A retention schedule and a general privacy request channel are still being prepared.',
      ],
      [
        'Booking questions',
        'Open My bookings, select TRAVIO support on the relevant reservation and describe the issue. You and administrators can read the conversation. Keep passwords, payment credentials and identity documents out of messages.',
      ],
    ],
  },
  {
    path: '/terms',
    title: 'Terms and Conditions',
    icon: FileText,
    summary: 'How travellers and operators use TRAVIO to arrange group trips.',
    sections: [
      [
        'Using your account',
        'Provide accurate details, protect your sign-in and use only your own account. Travellers can book after completing signup. Operators must complete agency review before publishing trips.',
      ],
      [
        'Before booking',
        'Check the itinerary, departure time, group size and total price in Indian rupees. Operators organise the trips and provide the listing details. Some listings use illustrative photos. Check transport, meeting points and inclusions with the operator before travelling.',
      ],
      [
        'Your reservation',
        'A confirmed booking reserves places for your group without assigning specific seats. Each confirmation creates a separate booking. If a request is interrupted, check My bookings before trying again. Payment status is separate from reservation status.',
      ],
      [
        'Operator responsibilities',
        'Keep dates, prices, capacity and itinerary accurate. Use group contact details only to manage the relevant trip. Submit only photos you have permission to publish. Trip changes can require review.',
      ],
      [
        'Changes and support',
        'Check My bookings for the latest status before leaving. A downloaded ticket reflects the time it was created. Read the cancellation policy before confirming. For booking issues, use TRAVIO support on the reservation. These terms do not limit your rights under applicable law.',
      ],
    ],
  },
  {
    path: '/cancellations',
    title: 'Cancellation and Refund Policy',
    icon: CalendarX2,
    summary: 'You can cancel your entire group before the scheduled departure.',
    sections: [
      [
        'How to cancel',
        'Go to My bookings, find your reservation, choose Cancel booking and then Confirm cancellation. Complete both steps before departure. Check that the status changes to Cancelled. Sending a support message alone does not cancel a booking.',
      ],
      [
        'Changing group size',
        'Cancellation releases all places in that booking. Individual places cannot be cancelled separately. Check availability before cancelling. A new booking depends on the current price and remaining places.',
      ],
      [
        'If an operator cancels',
        'An operator can cancel a reservation or a departure. Cancelling a departure cancels all confirmed groups on that trip. Check My bookings before you travel. A previously downloaded ticket cannot restore a cancelled booking.',
      ],
      [
        'Payments and refunds',
        'TRAVIO currently collects no online payments or cancellation fees. Cancelling a reservation does not move money. If you paid an operator directly, contact the operator with your receipt to request a refund. Keep a copy of any agreed terms. Your rights under applicable law still apply.',
      ],
      [
        'After departure or if you need help',
        'Self-service cancellation closes at departure. Open TRAVIO support on the booking, including a cancelled booking, to ask for help. Use Refresh to see replies.',
      ],
    ],
  },
]

export const currentPolicy = policies.find(
  (p) => p.path === location.pathname.replace(/\/$/, ''),
)

export function PolicyLinks({ inForm = false }: { inForm?: boolean }) {
  // Open a separate tab from forms so the current booking or signup stays intact.
  return (
    <div className="policyLinks">
      {inForm && <small>Review before continuing (opens in a new tab)</small>}
      {policies.map((p) => (
        <a
          key={p.path}
          href={p.path}
          target={inForm ? '_blank' : undefined}
          rel="noopener"
          aria-current={currentPolicy === p ? 'page' : undefined}
        >
          {p.title}
        </a>
      ))}
    </div>
  )
}

export function PolicyPage() {
  if (!currentPolicy) return null
  const { title, summary, icon: Icon, sections } = currentPolicy
  return (
    <>
      <header>
        <div className="wrap policyHeader">
          <a className="brand" href="/">
            <BrandMark />
            TRAVIO
          </a>
          <a href="/">
            <ArrowLeft size={16} /> Back to TRAVIO
          </a>
        </div>
      </header>
      <main className="wrap policyPage">
        <div className="opHeading">
          <div className="eyebrow">
            <Icon /> DRAFT &middot; 28 DEC 2026
          </div>
          <h1>{title}</h1>
          <p>{summary}</p>
        </div>
        <div className="policyBody">
          <aside>
            <PolicyLinks />
          </aside>
          <div>
            {sections.map(([heading, copy]) => (
              <section key={heading}>
                <h2>{heading}</h2>
                <p>{copy}</p>
              </section>
            ))}
          </div>
        </div>
      </main>
    </>
  )
}
