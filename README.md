# TRAVIO

TRAVIO will help travellers in Bengaluru compare trips to nearby destinations
and book places with verified travel operators.

## First traveller journey

Imagine planning a weekend in Coorg. You want to compare departure dates,
prices, itineraries and available places without messaging each operator.

1. An admin verifies the operator and approves the trip before it appears in search.
2. A traveller compares trips, chooses a departure and enters the number of people.
3. The backend checks availability and records the booking if enough places remain.
4. The traveller can check booking status. Payment can stay pending in the first release.

Travellers book by participant count. TRAVIO does not select, assign or track
specific seats. Operators manage trips and bookings. Online payments are
outside the first release.

## Current status

The React discovery page loads public trips from Django and supports search,
departure date, maximum price, itinerary details and device-local favourites.
The browser supports email registration, verification, sign-in and profile viewing.
Use **Profile** to edit your name and phone. Open **View trip** to choose a group
size, select **Book trip**, then **Confirm booking**. The confirmation writes
a reservation to MySQL. Payment remains pending. Open **My bookings** (the
ticket icon on mobile) to review reservations or cancel a whole group before
departure. After a network interruption, check history before submitting again.
The trip card uses an illustrative [Munnar landscape by ABHIRAM PH](https://unsplash.com/photos/Z_S1ZdDWxrc)
until trip-specific photos are available.

## Release checks

With both development servers running and a public trip available, run
`./check-release.ps1` from PowerShell. See the [release checklist](docs/release.md)
for test scope, production settings and remaining launch decisions.

## Run the frontend locally

For browser authentication, copy `frontend/.env.example` to
`frontend/.env.local` on a new checkout. Supply the Firebase web project ID
and web API key. Restart Vite after changing either value. Never put an Admin
SDK credential, database password or Django secret in a frontend variable.

Use **Sign in** for an existing profile. New users select **Create an account**,
open the verification link in their email, then return to the same tab and
select **I verified my email** and **Create traveller profile**. Sign-in
persists within the tab. Saved trips are stored per browser, across accounts.

Start Django on port 8000 using the Development instructions below.
In a second PowerShell terminal from the repository root, use Node.js 24.

```powershell
cd frontend
npm ci
npm run dev -- --host 127.0.0.1
```

Visit http://127.0.0.1:5173/. The local Vite proxy forwards /api requests
to Django. Keep private Firebase and database credentials in the backend only.
Run `npm run build` to check types and bundle the frontend. With both servers
running, Edge installed and at least one public trip, run `npm test` to exercise
desktop and mobile trip discovery.

## MVP architecture

| Component | Technology | Hosting |
| --- | --- | --- |
| Web app | React, TypeScript and Vite | Firebase Hosting |
| Sign-in | Email and password | Firebase Authentication |
| API | Python and Django REST Framework | Oracle Cloud Infrastructure (OCI) Compute |
| Database | MySQL through the Django ORM | Oracle MySQL HeatWave |

See the [database design](docs/database.md) for model fields, roles and booking rules.

### How a booking will work

1. A traveller signs in through Firebase Authentication.
2. The React app sends the Firebase ID token with the booking request.
3. Django verifies the token, looks up the traveller by Firebase UID and checks
   their permissions. Django manages traveller, operator and administrator roles.
4. Django checks availability and records the booking in a single MySQL
   transaction so simultaneous requests cannot reserve the same places twice.

### Development and deployment plan

Local development uses MySQL. Cloud deployment is pending.

### Register a traveller profile

Set `FIREBASE_PROJECT_ID` and `GOOGLE_APPLICATION_CREDENTIALS` in your local
`.env`. The second value is the path to a private service account file outside
the repository. Never commit the file or a token.

After email verification, refresh the Firebase ID token and send it over HTTPS
in the `Authorization: Bearer <ID_TOKEN>` header of `POST /api/auth/register/`.
No request body is needed. Django returns the profile ID and role with HTTP 201
on creation or 200 on a repeat request. This endpoint does not create a Firebase
account. It links an existing Firebase identity to a local profile.

We target INR 0 per month using Firebase Spark and OCI Always Free resources.
Before deployment, confirm capacity and usage limits for both providers.
If free resources are unavailable, continue locally and review the budget
before enabling any paid services.

### Check the signed-in profile

Send a Firebase ID token as a Bearer token to `GET /api/auth/me/`. Django
uses its verified UID to read the active profile. This endpoint never creates
an account. Missing or invalid tokens return 401. Unverified emails, missing
profiles and inactive accounts return 403.

For a local check, set `FIREBASE_WEB_API_KEY` in `.env` alongside the Admin SDK
settings. Run `python backend/manage.py check_login` and enter your registered
test account credentials at the prompts. No separate server is needed.

### Edit your profile

Use the same Bearer token with `PATCH /api/auth/me/`. Send a JSON object
with `name`, `phone` or both. For example, `{"name": "Maya Rao"}` preserves
the existing phone number. Other fields cause HTTP 400 and no changes.

A name must contain text. A phone number accepts 7 to 15 digits, an optional
leading +, spaces and hyphens. Send `{"phone": ""}` to remove the number.
The phone is contact information only and is not verified by Firebase.

Run `python backend/manage.py update_profile` to try this locally. The command
asks for confirmation before saving. Press Enter at either field to keep it.

### Apply to become an operator

Only an active account registered with `signup_type=operator` and awaiting approval can send `POST /api/operators/apply/` with the same
Firebase Bearer token and a JSON body like this.

```json
{
  "agency_name": "Coorg Tours",
  "contact_number": "+91 98765 43210",
  "business_details": "Guided weekend walks"
}
```

A successful request returns HTTP 201 with the application ID and a
`pending` approval status. The traveller keeps their current role.
A second active application returns 409. A rejected applicant can reapply.

To try this locally, run `python backend/manage.py apply_operator` and sign in
with a registered operator applicant account. Enter the agency details and confirm with
`y` to save a real application. The command reads back the application status
and traveller role from the configured database.

### Set up the first TRAVIO administrator

Use a separate email/password account in Firebase Authentication. Run
`python backend/manage.py send_verification` and follow the email link.
Skip traveller registration for this account. Run
`python backend/manage.py setup_admin` locally, check the displayed email
and type `CREATE ADMIN` to confirm. Run `python backend/manage.py check_login`
to verify the role.

The command refuses existing TRAVIO profiles and stops if an administrator
already exists. This role does not grant access to Django's staff site.

### List operator applications

Active TRAVIO admins can use `GET /api/admin/operators/applications/` with
a Firebase Bearer token. The response includes all statuses, newest first,
with 20 applications per page. Use `?page=2` for the next page.

Run `python backend/manage.py list_applications` and sign in as the admin
to see application IDs, agency names and statuses. Use `--page 2` for page two.
This command is read-only.

### Review a pending application

Use an active admin account. Replace 1 with the application ID from the list.
Choose one command and confirm with `y` to save the decision.

- `python backend/manage.py review_application 1 approve` grants the operator role.
- `python backend/manage.py review_application 1 reject` requires a reason.
  The applicant keeps their business account and can submit a new application.

The commands call `POST /api/admin/operators/applications/{id}/approve/` or
`POST /api/admin/operators/applications/{id}/reject/` with a Firebase Bearer
token. Rejection requires a JSON body such as `{"rejection_reason":"Please include your service area."}`.
Both actions record the administrator and review time. Repeat decisions return HTTP 409.

### Manage operator trips

Run `python backend/manage.py create_trip` as an approved operator. Enter future
dates in India time using `YYYY-MM-DD HH:MM` and a price per participant in INR.
Confirm with `y` to submit. Capacity is a participant count.

| Method | Endpoint | Result |
| --- | --- | --- |
| POST | `/api/operators/trips/` | Submit a pending trip |
| GET | `/api/operators/trips/` | List your non-cancelled trips, 20 per page |
| GET | `/api/operators/trips/{id}/` | View one of your trips |
| PATCH | `/api/operators/trips/{id}/` | Edit details and return the trip to pending review |
| DELETE | `/api/operators/trips/{id}/` | Cancel the trip and preserve its record |

Use a Firebase Bearer token on all routes. For POST send title, destination,
category, description, itinerary, departure_at, return_at, price_per_person
and capacity as JSON. Include time zone offsets on both timestamps.
### Review trips

Run `python backend/manage.py review_trip` as an administrator to list pending
IDs. Run `python backend/manage.py review_trip 1 approve` or replace `approve`
with `reject`. Substitute the correct trip ID. Review the details before
confirming. A rejection requires a reason the operator can see.

- GET `/api/admin/trips/?status=pending` or `/api/admin/trips/{id}/`
- POST `/api/admin/trips/{id}/approve/`
- POST `/api/admin/trips/{id}/reject/` with `{"rejection_reason":"Include the pickup point."}`

### Find trips without signing in

Open [public trips](http://127.0.0.1:8000/api/trips/) or use
`GET /api/trips/{id}/`. Only upcoming, approved, non-cancelled trips from
active approved operators appear. Results show 20 trips per page, earliest first.

Search titles and destinations with `search`. Combine exact `destination` and
`category` filters with `date` (YYYY-MM-DD in India time), `min_price`
and `max_price` (inclusive INR per person). For example,
`/api/trips/?destination=Coorg&max_price=3000`.

Run the isolated trip flow tests with
`python backend/manage.py test trips.integration --settings=config.test_settings`.

### Tickets and booking support

Open **My bookings** and choose **Download ticket** on a confirmed booking. TRAVIO fetches its latest details before building a PDF locally in the browser. Keep it private because it contains group contact information. The PDF records the booking at download time. Always check the live reservation for cancellations or schedule changes. Payment status is shown separately.

**Call** uses the approved agency's contact number when the operator is active. **TRAVIO support** accepts questions for both confirmed and cancelled bookings. Return to the same booking and use **Refresh** to read replies. Follow-up questions create new requests.

Admins open **Support > Open** to reply. Answered requests remain under **Answered**. Each question accepts a single reply, visible to its owner and administrators. No emails are sent.

### Group reservations

Use the Firebase Bearer token for each request. Only traveller accounts can make personal reservations. Operators use separate accounts to book personal trips. Prices are in INR. One POST creates
one confirmed reservation with payment pending. Each new POST is a new booking.
No online payment is collected.

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/api/bookings/` | Reserve with `{"trip_id":1,"participant_count":2,"traveller_name":"Maya","traveller_phone":"9876543210"}` |
| GET | `/api/bookings/` | Personal history |
| GET | `/api/bookings/{id}/` | One personal booking |
| POST | `/api/bookings/{id}/cancel/` | Cancel before departure |
| GET | `/api/operators/bookings/` | Reservations on your trips |
| GET | `/api/operators/bookings/{id}/` | One reservation on your trip |
| POST | `/api/operators/bookings/{id}/cancel/` | Cancel a reservation on your trip |

Confirm a contact name and phone number for the group at checkout. These details are shared with the trip operator and stored on the reservation. Editing your profile later leaves the booking unchanged. Older bookings still show the profile contact to the operator.

Lists return 20 bookings per page. Public trips show `available_capacity`.
A sold-out trip shows zero places. Insufficient capacity returns HTTP 409.
Cancellation releases places once. Cancelling a future trip also cancels its
remaining reservations. No individual seats are stored or assigned.

Local commands prompt for Firebase sign-in. Confirming a reservation or
cancellation changes MySQL. Replace the example IDs with the actual IDs.

```powershell
# Reserve two places on trip 1
python backend/manage.py booking reserve 1 2
python backend/manage.py booking history
python backend/manage.py booking operator
# Cancel booking 1 using the booking ID, not the trip ID
python backend/manage.py booking cancel 1
```

Run isolated tests with `python backend/manage.py test trips.integration bookings.integration --settings=config.test_settings`.

## Development

Run these PowerShell commands from the repository root with Python 3.14.
Skip the first line if you already have a virtual environment.

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
```

Create a local `.env` once per checkout. Skip this command if the file already
exists. It fills the empty key in `.env.example` with a random value.

```powershell
python -c "import secrets, pathlib; open('.env', 'x').write(pathlib.Path('.env.example').read_text().replace('DJANGO_SECRET_KEY=', 'DJANGO_SECRET_KEY=' + secrets.token_urlsafe(64)))"
```

Use a local MySQL server with a `travio_db` database and a dedicated
`travio_user` account. Set `DB_PASSWORD` in your private `.env` and check
the other `DB_*` values against your setup. Shell variables take priority.
Keep credentials out of `.env.example` and never commit `.env`.

Check the database connection and start the server from the repository root.

```powershell
python backend/manage.py check --database default
# Apply pending schema changes to the configured MySQL database.
python backend/manage.py migrate
python backend/manage.py runserver
```

Open http://127.0.0.1:8000/api/health/ to check that Django responds with
HTTP 200 and `{"status": "ok"}`. The root URL `/` has no route and returns 404.
Press Ctrl+C to stop the server.

Run the tests from the repository root with `python backend/manage.py test backend`.
The health check works without database access, even if Django warns about
pending migrations for its built-in apps.

The template enables debug mode for local development only.

## Operator dashboard

Choose **Traveller** or **Operator** when creating an account. Traveller signups can browse and book trips. Operator signups verify their email, continue to agency details and apply for review. Applicants sign in directly to the application screen to check progress or correct a rejected application. The API defaults to traveller when `signup_type` is omitted. Registration retries preserve the original choice. Operator accounts cannot switch into traveller mode, including during review or after rejection.

Approved operators land on **My trips**. Choose **Post trip** to submit a departure in India time. **Refresh** updates confirmed groups, booked travellers and remaining capacity. **View bookings** shows the lead customer for each group on that departure, including cancellation history. Individual group members are not recorded. Saving a trip sends it for review. Capacity counts travellers without assigning seats. **Customer bookings** manages reservations on your trips. Cancelling a booking affects one group. Cancelling a trip cancels all its confirmed groups.

Run the isolated workflow tests with `python backend/manage.py test operators.integration trips.integration bookings.integration --settings=config.test_settings`.

## Admin dashboard

Open [Admin sign in](http://127.0.0.1:5173/admin-login) with an existing verified TRAVIO administrator account to reach **Overview**. This page has no public registration. Django checks the active administrator role on every protected request. An administrator signing in on the main site continues to the dedicated page.

On either sign-in screen, choose **Forgot password?**, enter the account email and select **Send reset link**. Follow the link in the Firebase email to set a password, then return to sign in. TRAVIO uses the same confirmation for an unknown address. Password reset preserves the existing role and account status.

The dashboard shows active traveller and operator accounts, published upcoming trips, pending reviews and all-time booking totals. Confirmed booking value uses each reservation's original total, excludes cancellations and includes unpaid bookings.

Open **Bookings** to search all reservations by booking number (for example `#12`), trip, destination, agency, name or phone. Filter by confirmed or cancelled status. Records are read-only and include older trips. Use **Refresh** to retrieve the latest results.

To review submissions, choose **Trips** or **Applications**, then **Pending**. Check the details before choosing **Approve** and **Confirm approval**. Trip approval publishes an eligible departure. Operator approval grants operator access. Rejection requires a reason.

Use **Approved** and **Rejected** to check previous decisions. **View trips** opens the public catalogue. If a trip changes during review, refresh the list and check its new details.

Open **Accounts** and select **Travellers** or **Operators**. Search by name, agency, phone or email and filter by status. The list excludes pending applicants, administrators and staff. Suspension requires a reason. Each change records the administrator, status, time and note. The latest change is visible on the account card.

Suspension blocks protected TRAVIO requests, including requests from existing sessions. It does not delete the Firebase identity. Suspended operators' trips disappear from public results. Reactivation restores eligible listings. Reservations and their capacity counts remain unchanged.

Run `python backend/manage.py test accounts.integration --settings=config.test_settings` to test access controls and account changes with temporary data.

With Vite running locally on port 5173, run `python backend/manage.py test trips.admin_browser --settings=config.test_settings` to test approval in Edge on desktop and mobile widths. The test uses a temporary Django database and a simulated Firebase identity.

### Trip cover photos

Use **Post trip** or **Edit trip** to choose an optional cover and up to five additional photos in display order. Each photo must be a JPEG, PNG or WebP (5 MB and 24 megapixels maximum). Submit changes for admin review. Editing without selecting a file preserves the current cover. Select **Remove current cover** to use the first gallery photo as the cover. Trips without photos use the default landscape.

Operators can add or remove individual gallery photos. Changes require a fresh review. Admins can see the full gallery before approval. Travellers can open **View trip** and swipe horizontally, tap the arrows or focus the gallery and use the left and right arrow keys.

Django saves an optimized JPEG under `backend/media/trip-covers/` on the local machine. Keep this directory with your database backups. Git ignores uploaded files. Operators and admins preview photos through authenticated routes. Public cards and trip details show only approved, eligible covers.
