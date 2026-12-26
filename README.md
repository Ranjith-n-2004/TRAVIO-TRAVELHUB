# TRIVO

TRIVO will help travellers in Bengaluru compare trips to nearby destinations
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

## Planned architecture

- React, TypeScript and Vite will power the web interface.
- Firebase Authentication will handle sign-in.
- Django REST Framework will verify identity, check permissions and apply booking rules.
- Cloud Firestore will store users, trips and bookings.

## Development

This repository currently contains the project brief and Git ignore rules.
There is no application to run yet.

The proposed first coding step is a Django endpoint at `GET /api/health/`.
An automated test will check for HTTP 200 and `{"status":"ok"}`. This will
let us verify that the API responds locally before connecting Firebase.
