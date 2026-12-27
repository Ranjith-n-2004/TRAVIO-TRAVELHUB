import json
import os
import sys
from getpass import getpass
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from django.core.management.base import CommandError


def firebase_request(action, payload):
    # Only send credentials to Firebase. Keep passwords and tokens out of logs.
    key = os.getenv("FIREBASE_WEB_API_KEY")
    if not key:
        raise CommandError("Set FIREBASE_WEB_API_KEY in .env first.")
    url = "https://identitytoolkit.googleapis.com/v1/accounts:" + action
    request = Request(
        url + "?" + urlencode({"key": key}),
        data=json.dumps(payload).encode(),
        headers={"Content-Type": "application/json"},
    )
    try:
        with urlopen(request, timeout=20) as response:
            return json.load(response)
    except HTTPError as error:
        raise CommandError(
            f"Firebase declined {action} (HTTP {error.code}). Check the test account and API key."
        ) from None
    except (OSError, ValueError):
        raise CommandError("Could not reach Firebase or read its response.") from None


def sign_in():
    """Get a fresh token so recent email verification is reflected in its claims."""
    if not sys.stdin.isatty():
        raise CommandError("Run this command in an interactive terminal.")
    email = input("Firebase test email: ").strip()
    # Prompt privately so the password never appears in PowerShell history.
    login = firebase_request("signInWithPassword", {
        "email": email,
        "password": getpass("Firebase test password: "),
        "returnSecureToken": True,
    })
    return login
