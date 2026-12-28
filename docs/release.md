# TRAVIO release checklist

## Reproduce the local checks

Use the project's virtual environment, MySQL setup and frontend dependencies
from the README. Start Django on 127.0.0.1 port 8000 and Vite on 127.0.0.1
port 5173. Install Microsoft Edge and configure the frontend Firebase web
settings. The public smoke test expects at least one approved future trip.

From the repository root in PowerShell run `./check-release.ps1`.
The script stops at the first failing command. It checks installed Python
dependencies, Django settings, migration drift, local MySQL migration state,
backend tests, the frontend build and browser tests. It never applies migrations.

The live public smoke test reads local trips. Browser tests that change bookings
or approvals use simulated Firebase identities and temporary Django SQLite data
or mock API responses. The booking test checks availability before and after
cancellation, group price and the saved record. Neither this suite nor the
health endpoint verifies real Firebase credentials or MySQL concurrency.

## Production configuration

Keep local settings for development. Set the following in the production
service environment before starting Django, including management commands.
The production settings skip the developer .env file and disable debug pages.

| Variable | Value |
| --- | --- |
| DJANGO_SETTINGS_MODULE | config.production |
| DJANGO_SECRET_KEY | Unique random secret, at least 50 characters, stored privately |
| DJANGO_ALLOWED_HOSTS | Exact public hostnames separated by commas, without schemes or ports |
| DB_NAME, DB_USER, DB_PASSWORD | Dedicated production MySQL database and credentials |
| DB_HOST, DB_PORT | Private MySQL endpoint and port |
| FIREBASE_PROJECT_ID | Exact project ID matching the frontend |
| GOOGLE_APPLICATION_CREDENTIALS | Private absolute path outside the web root when using a service account file. Omit when using managed application default credentials. |
| TRAVIO_MEDIA_ROOT | Absolute persistent private upload directory. Defaults to backend/media. |
| TRAVIO_TRUST_HTTPS_PROXY | Leave unset unless the trusted proxy strips incoming X-Forwarded-Proto, sets it from the actual connection and blocks direct access to Django. Then set to true. |

Use a production WSGI server with `config.wsgi:application` from backend.
Serve frontend/dist and /api/ on one HTTPS origin. Forward Authorization to
Django. Serve collected /static/ separately. Keep media private and route trip
images through the API. Serve index.html for frontend routes including the
policy pages and the private sign-in path. Keep the latter out of public
navigation. Restrict Django administration separately. API authorization
remains necessary regardless of which pages are linked.

Supply only VITE_FIREBASE_PROJECT_ID and VITE_FIREBASE_WEB_API_KEY to the
frontend build. Verify authorized domains, email verification and reset links.
Keep service credentials, user tokens and database secrets out of builds,
source control and logs.

## Before accepting real bookings

- Confirm the official business details, public support and grievance contacts,
  retention schedule and privacy request process. Review the draft policies,
  payment arrangements and cancellation terms before removing draft labels.
- Confirm hosting and database costs, backup and restore procedures, private
  network access, database transport security, upload persistence and quotas.
- In the target environment run `python backend/manage.py check --deploy`.
  Review all output. HSTS starts at one hour for the host only. W005 and W021
  remain visible. Confirm HTTPS for every subdomain before considering broader
  coverage or preload. Test redirects and certificate renewal first.
- Back up MySQL and uploads. Review `python backend/manage.py migrate --plan`
  and the rollback plan before applying migrations. Collect static assets
  with `python backend/manage.py collectstatic --noinput` during deployment.
- In isolated staging, test actual Firebase signup, email verification, password
  reset, role separation and suspension. Test competing reservations for the
  last places using MySQL and verify only one group succeeds. Check operator
  approval, ticket download, support replies, cancellation and capacity.
- Verify /api/health/ over HTTPS and separately verify public trips and a
  signed-in profile. Monitor errors and database availability. Keep the
  previous build available for rollback and verify schema compatibility.

See the [Django deployment checklist](https://docs.djangoproject.com/en/5.2/howto/deployment/checklist/).
