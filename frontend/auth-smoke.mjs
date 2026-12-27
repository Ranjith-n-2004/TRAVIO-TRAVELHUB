import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'

// Exercise Firebase's browser flow without sending credentials or writing a profile.
const browser = await chromium.launch({ channel: 'msedge', headless: true })
try {
  for (const width of [1360, 320]) {
    const page = await browser.newPage({ viewport: { width, height: 780 } })
    page.setDefaultTimeout(5500)
    let verified = width === 1360,
      registered = verified,
      sent = false
    const user = {
      localId: 'mock',
      email: 'demo@example.com',
      providerUserInfo: [{ providerId: 'password', email: 'demo@example.com' }],
    }
    const token = {
      ...user,
      idToken: 'mock-token',
      expiresIn: '3600',
      refreshToken: 'mock-refresh',
    }
    await page.route('https://**/*', (route) => {
      const url = route.request().url()
      if (url.includes('accounts:sendOobCode')) sent = true
      if (url.includes('accounts:lookup'))
        return route.fulfill({
          json: { users: [{ ...user, emailVerified: verified }] },
        })
      if (url.includes('securetoken.googleapis.com'))
        return route.fulfill({
          json: {
            access_token: 'mock-token',
            refresh_token: 'mock-refresh',
            expires_in: '3600',
          },
        })
      return route.fulfill({ json: token })
    })
    // Intercept every booking write. Browser tests must never reserve real places.
    let profile = { name: 'Demo Traveller', phone: '' }
    let places = 5,
      booking = null,
      writes = 0
    const trip = {
      id: 22,
      title: 'Forest walks',
      category: 'Adventure',
      destination: 'Coorg',
      description: 'Walk',
      itinerary: 'Day trip',
      departure_at: '2035-05-01T02:30:00Z',
      return_at: '2035-05-01T13:30:00Z',
      price_per_person: '2499.50',
    }
    await page.route('**/api/trips/**', (route) =>
      route.fulfill({
        json: {
          count: 1,
          next: null,
          previous: null,
          results: [{ ...trip, available_capacity: places }],
        },
      }),
    )
    await page.route('**/api/bookings/**', (route) => {
      const request = route.request()
      assert.equal(request.headers().authorization, 'Bearer mock-token')
      if (request.method() === 'GET')
        return route.fulfill({
          json: {
            count: booking ? 1 : 0,
            results: booking ? [booking] : [],
            next: null,
            previous: null,
          },
        })
      if (request.url().endsWith('/cancel/')) {
        assert(request.url().endsWith('/7/cancel/'))
        booking.booking_status = 'cancelled'
        places = 5
        return route.fulfill({ json: booking })
      }
      const body = request.postDataJSON()
      assert.deepEqual(body, { trip_id: 22, participant_count: 2 })
      if (++writes === 1)
        return route.fulfill({
          status: 409,
          json: { detail: 'Capacity changed.' },
        })
      places = 3
      booking = {
        id: 7,
        ...body,
        title: trip.title,
        departure_at: trip.departure_at,
        unit_price: trip.price_per_person,
        total_price: '4999.00',
        booking_status: 'confirmed',
        payment_status: 'pending',
      }
      return route.fulfill({ status: 201, json: booking })
    })
    await page.route('**/api/auth/**', (route) => {
      assert.equal(route.request().headers().authorization, 'Bearer mock-token')
      if (route.request().url().endsWith('/register/')) {
        assert(verified)
        registered = true
        return route.fulfill({
          status: 201,
          json: { id: 7, role: 'traveller' },
        })
      }
      if (route.request().method() === 'PATCH') {
        const changes = route.request().postDataJSON()
        assert.deepEqual(changes, { name: 'Maya', phone: '9876543210' })
        profile = changes
      }
      return registered
        ? route.fulfill({
            json: {
              id: 7,
              ...profile,
              email: user.email,
              role: 'traveller',
              account_status: 'active',
            },
          })
        : route.fulfill({ status: 403, json: { code: 'profile_missing' } })
    })
    await page.goto('http://127.0.0.1:5173')
    await page.getByRole('button', { name: 'Sign in' }).click()
    const box = page.locator('.accountBox')
    if (!verified) await box.getByText('Create an account').click()
    if (process.env.CAPTURE)
      await page.screenshot({ path: process.env.CAPTURE + width + '.png' })
    await box.locator('[name=email]').fill(user.email)
    await box.locator('[name=password]').fill('test-only')
    await box.locator('form .primary').click()
    if (!verified) {
      await box.getByText(/Verification link sent/).waitFor()
      assert(sent)
      verified = true
      await box.getByText('I verified my email').click()
      await box.getByText('Create traveller profile').click()
    }
    await box.getByText('Demo Traveller').waitFor()
    await box.getByText('Edit profile').click()
    await box.getByLabel('Full name').fill('Maya')
    await box.getByLabel('Phone number').fill('9876543210')
    await box.getByText('Save changes').click()
    await box.getByText('Profile saved.').waitFor()
    await box.getByText('Continue exploring').click()
    await page.getByText('View trip').click()
    await page.getByLabel('Add traveller').click()
    await page.getByText('Book trip', { exact: true }).click()
    await page.getByText('Confirm booking', { exact: true }).click()
    await page.getByText('Capacity changed.').waitFor()
    await page.getByText('Book trip', { exact: true }).click()
    await page.getByText('Confirm booking', { exact: true }).click()
    await page.getByText('Booking confirmed').waitFor()
    await page.locator('dialog[open]').getByText('3 places left').waitFor()
    await page.locator('dialog[open]').getByText('My bookings').click()
    await page.getByText('Payment pending').waitFor()
    assert.equal(writes, 2)
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    )
    if (process.env.CAPTURE)
      await page.screenshot({
        path: process.env.CAPTURE + width + 'history.png',
      })
    await page.getByText('Cancel booking', { exact: true }).click()
    await page.getByText('Keep booking').click()
    assert.equal(places, 3)
    await page.getByText('Cancel booking', { exact: true }).click()
    await page.getByText('Confirm cancellation').click()
    await page.getByText('Booking #7 cancelled.').waitFor()
    await page.getByText('Explore trips', { exact: true }).click()
    await page.getByText('5 places left').waitFor()
    await page.getByLabel('My account').click()
    await box.getByText('Sign out').click()
    await box.getByText('Welcome back').waitFor()
    await page.close()
    console.log('Authentication passed', width)
  }
} finally {
  await browser.close()
}
