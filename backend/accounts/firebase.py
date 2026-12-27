from threading import Lock
from time import sleep

import firebase_admin
from django.conf import settings
from django.core.exceptions import ImproperlyConfigured
from firebase_admin import auth
from google.auth.exceptions import TransportError


_app = None
_lock = Lock()


def get_firebase_app():
    """Start the Admin SDK only when a sign-in request needs it."""
    global _app
    project_id = settings.FIREBASE_PROJECT_ID
    if not project_id:
        raise ImproperlyConfigured("Set FIREBASE_PROJECT_ID in your local .env file.")

    # Two simultaneous requests must not register the same app twice.
    with _lock:
        if _app is None:
            # The SDK discovers Google Application Default Credentials locally.
            # Never copy a private key into this file.
            _app = firebase_admin.initialize_app(
                options={"projectId": project_id}, name="travio"
            )
        return _app


def verify_firebase_token(id_token):
    """Return verified claims or let the SDK raise a verification error."""
    # Firebase checks the signature, expiry and intended project. Only use
    # the returned UID for account lookup, never a UID sent by the browser.
    # Ask Firebase to reject revoked sessions and disabled users too.
    app = get_firebase_app()
    try:
        return auth.verify_id_token(id_token, app=app, check_revoked=True)
    except TransportError:
        # A dropped connection during Google's credential refresh can be temporary.
        # Retry only this read, never a rejected token or a database write.
        sleep(1)
        return auth.verify_id_token(id_token, app=app, check_revoked=True)
