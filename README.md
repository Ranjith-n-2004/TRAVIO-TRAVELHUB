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

Operators will manage trips and bookings. Online payments and individual seat
selection are outside the first release.

## Current status

The Django REST Framework backend serves `GET /api/health/` and includes
automated tests for that endpoint. Django currently uses SQLite. You can
run the health check locally without MySQL or a cloud account.

## Planned architecture

| Component | Technology and purpose |
| --- | --- |
| Web interface | React, TypeScript and Vite for trip search, bookings and dashboards |
| API | Django REST Framework for trip availability, booking rules and access checks |
| Accounts | Django authentication and permissions for travellers, operators and administrators |
| Database | MySQL 8.4 LTS through the Django ORM for users, trips, departures and bookings |

The next backend step is to connect Django to a local MySQL database.
Account registration, sign-in and booking APIs are still planned.

We aim to keep the initial hosting budget at INR 0. Options to evaluate before
deployment include Cloudflare Pages for the frontend and Oracle Cloud
Infrastructure for Django and MySQL. Deployment depends on free-tier capacity
and usage limits.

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

Keep `.env` private. Commit only the blank template. Shell variables take
priority over the file. Without a file, set `DJANGO_SECRET_KEY` and
`DJANGO_ALLOWED_HOSTS` in the environment. Debug mode defaults to off.

```powershell
python backend/manage.py check
python backend/manage.py runserver
```

Open http://127.0.0.1:8000/api/health/ to check that Django responds with
HTTP 200 and `{"status": "ok"}`. The root URL `/` has no route and returns 404.
Press Ctrl+C to stop the server.

Run the tests from the repository root with `python backend/manage.py test backend`.
The health check works without database access, even if Django warns about
pending migrations for its built-in apps.

The template enables debug mode for local development only.
