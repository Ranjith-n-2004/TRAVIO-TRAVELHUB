# TRAVIO database design

This is the proposed MySQL schema for the MVP. The names below are Django
models. Each row has a numeric primary key (`id`) and a creation time
(`created_at`). A foreign key links a row to the ID of an existing row.

## How the records fit together

```mermaid
erDiagram
    User ||--o{ OperatorApplication : submits
    User ||--o{ Trip : operates
    User ||--o{ Booking : makes
    Trip ||--o{ Booking : receives
    User ||--o{ SupportRequest : opens
```

Read the booking links together. One traveller can make many bookings.
One trip can receive many bookings. Each booking has one traveller and one trip.
The trip identifies the operator, so Booking needs no duplicate operator ID.

## Accounts and permissions

Use a custom Django `accounts.User` from the first migration. Set
`AUTH_USER_MODEL` before migrating. Other apps reference that setting.

Firebase handles sign-in. Django verifies the ID token and looks up the
account by `firebase_uid`. Store that UID as a unique, case-sensitive string
of up to 128 characters. Use a binary collation such as `utf8mb4_bin` on this
column so MySQL distinguishes uppercase and lowercase letters.

Keep the email for contact. Never link accounts by matching email alone.
Use an unusable Django password for Firebase accounts. Keep passwords and
Firebase tokens out of profile data.

| Role | What an active account can do |
| --- | --- |
| Traveller | Book a trip, view personal bookings and apply to operate trips |
| Operator | Keep traveller booking access, submit trips and manage their own trips and related bookings |
| Administrator | Review applications and trips, manage accounts and resolve support requests |

Public registration assigns the traveller role. Rejection leaves that role unchanged. The API must ignore role
claims supplied by the browser. Approving an application and granting the
operator role happen in one transaction. Only a trusted administrator can
grant elevated permissions. Suspended or pending accounts cannot book or
manage trips. Django admin site access is a separate staff permission.

## Model fields

| Model | Fields in addition to ID and creation time |
| --- | --- |
| User | firebase_uid, name, email, phone, role, account_status |
| OperatorApplication | applicant_id, agency_name, contact_number, business_details, approval_status, rejection_reason, reviewed_by_id, reviewed_at |
| Trip | operator_id, title, destination, category, description, itinerary, departure_at, return_at, price_per_person, capacity, approval_status, rejection_reason, reviewed_by_id, reviewed_at, cancelled_at |
| Booking | traveller_id, trip_id, participant_count, unit_price, total_price, booking_status, payment_status, cancelled_at |
| SupportRequest | user_id, subject, message, status |

- Each `reviewed_by_id` points to the administrator who decided the review.
  Reviewer and review time stay empty until a decision. Keep rejected
  applications so a later application preserves the earlier decision.
- Each applicant can have one pending or approved application at a time.
  MySQL calculates `active_slot` as 1 for either state and NULL for rejected
  rows. The unique index on applicant and slot prevents duplicate submissions
  while allowing reapplication after rejection. Applicants cannot review
  themselves. Only the admin approval workflow will grant a role.
- One trip represents one dated departure on any day of the week. A second
  departure gets its own row. Store times in UTC and display them in local time.
- Use positive integers for capacity and participant count. Require return
  after departure. Store nonnegative INR amounts as decimals with two places.
- Protect trips and users referenced by bookings from deletion. Cancellation
  and suspension preserve the history.

## What happens when someone books

A booking reserves places for a group on one departure. The traveller provides
the trip and participant count. TRAVIO does not offer a seat map, assign seats
or store seat numbers. A group of three creates one booking with
`participant_count = 3` and uses three places from the trip capacity.

Suppose a Coorg trip has 12 places and confirmed bookings already cover 9.
A group of 3 can book the remaining places for INR 2,000 each. The booking
stores INR 2,000 per person and INR 6,000 total, even if the trip price changes.

1. Inside a Django `transaction.atomic()` block, lock the trip row with
   `select_for_update()`. Every booking, cancellation and capacity edit must
   acquire this same lock before reading availability.
2. Check that the operator is active and approved, the trip is approved,
   departure is in the future and the trip has not been cancelled. Apply
   the same visibility rules in public searches.
3. Subtract the sum of confirmed participant counts from capacity. Reject
   a request larger than the remaining places. Reject capacity reductions
   below the confirmed count. Derive availability instead of storing a
   second counter that could drift.
4. Calculate the total on the server using the locked price. Save the
   booking and commit. Another request waiting for the same trip then sees
   the new count. If both groups requested the final 3 places, only one wins.

### Proposed MVP defaults

- A successful reservation is confirmed immediately with payment pending.
  Pending booking requests, if introduced, do not reserve places. Cancelling
  a confirmed booking releases its places exactly once.
- Approval moves from pending to approved or rejected. Support requests
  move from open to in progress to resolved.
- Add indexes for trip searches by approval, destination and departure,
  and for booking counts by trip and booking status.

## Checks before launch

- Two concurrent requests for the last places cannot overbook a trip.
- A repeated cancellation leaves availability unchanged after the first one.
- A different operator cannot edit the trip or read its bookings.
- A suspended account cannot regain access with a valid Firebase token.
- Changing a trip price leaves the original booking total unchanged.
