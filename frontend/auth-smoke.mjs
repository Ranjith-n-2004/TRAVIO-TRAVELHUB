import { PDFDocument } from 'pdf-lib'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'

// Exercise Firebase's browser flow without sending credentials or writing a profile.
const browser = await chromium.launch({ channel: 'msedge', headless: true })
try {
  for (const width of [1360, 320]) {
    const page = await browser.newPage({ viewport: { width, height: 780 } })
    page.setDefaultTimeout(5500)
    const resets = []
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
      if (url.includes('accounts:sendOobCode')) {
        const body = route.request().postDataJSON()
        if (body.requestType === 'PASSWORD_RESET') {
          resets.push(body.email)
          if (body.email === 'unknown@example.com')
            return route.fulfill({
              status: 400,
              json: { error: { code: 400, message: 'EMAIL_NOT_FOUND' } },
            })
          return route.fulfill({ json: { email: body.email } })
        }
        sent = true
      }
      if (url.includes('accounts:lookup'))
        return route.fulfill({
          json: { users: [{ ...user, emailVerified: verified }] },
        })
      if (url.includes('securetoken.googleapis.com'))
        return route.fulfill({
          json: {
            access_token: token.idToken,
            refresh_token: 'mock-refresh',
            expires_in: '3600',
          },
        })
      return route.fulfill({ json: token })
    })
    // Intercept every booking write. Browser tests must never reserve real places.
    let agency = null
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
    const questions = []
    await page.route('**/api/bookings/**', (route) => {
      const request = route.request()
      assert.equal(request.headers().authorization, 'Bearer mock-token')
      if (request.url().includes('/7/support/')) {
        if (request.method() === 'POST') {
          const q = {
            id: 1,
            message: request.postDataJSON().message,
            created_at: new Date().toISOString(),
          }
          questions.push(q)
          return route.fulfill({ status: 201, json: q })
        }
        return route.fulfill({
          json: {
            count: questions.length,
            results: questions,
            next: null,
            previous: null,
          },
        })
      }
      if (request.url().endsWith('/bookings/7/'))
        return route.fulfill({ json: booking })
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
      assert.deepEqual(body, {
        trip_id: 22,
        participant_count: 2,
        traveller_name: 'Maya Rao',
        traveller_phone: '9876543210',
      })
      if (++writes === 1)
        return route.fulfill({
          status: 409,
          json: { detail: 'Capacity changed.' },
        })
      places = 3
      booking = {
        id: 7,
        ...body,
        agency_name: 'Forest Tours',
        agency_phone: '9876543210',
        return_at: trip.return_at,
        destination: trip.destination,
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
      assert.equal(
        route.request().headers().authorization,
        'Bearer ' + token.idToken,
      )
      if (route.request().url().endsWith('/register/')) {
        assert(verified)
        assert.deepEqual(route.request().postDataJSON(), {
          signup_type: user.localId === 'agency' ? 'operator' : 'traveller',
        })
        registered = true
        return route.fulfill({
          status: 201,
          json: {
            id: user.localId === 'mock' ? 7 : user.localId === 'agency' ? 9 : 8,
            role: 'traveller',
          },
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
              id:
                user.localId === 'mock' ? 7 : user.localId === 'agency' ? 9 : 8,
              ...profile,
              operator_signup: user.localId === 'agency',
              email: user.email,
              role:
                agency?.approval_status === 'approved'
                  ? 'operator'
                  : 'traveller',
              account_status: 'active',
            },
          })
        : route.fulfill({ status: 403, json: { code: 'profile_missing' } })
    })
    await page.goto('http://127.0.0.1:5173')
    await page.getByRole('button', { name: 'Sign in' }).click()
    const box = page.locator('.accountBox')
    async function resetPassword(container, email) {
      await container.locator('[name=email]').fill(email)
      await container.getByText('Forgot password?').click()
      assert.equal(await container.locator('[name=password]').count(), 0)
      assert.equal(await container.locator('[name=email]').inputValue(), email)
      await container.getByText('Send reset link').click()
      await container.getByText(/If this email is registered/).waitFor()
      await container.getByText('Back to sign in').click()
    }
    await resetPassword(box, user.email)
    await resetPassword(box, 'unknown@example.com')
    assert.deepEqual(resets, [user.email, 'unknown@example.com'])
    if (!verified) {
      await box.getByText('Create an account').click()
      await box.getByRole('radio', { name: /Traveller/ }).check()
    }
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
    const checkout = page.locator('.groupContact')
    assert.equal(
      await checkout.getByLabel('Group contact name').inputValue(),
      'Maya',
    )
    await checkout.getByLabel('Group contact name').fill('Maya Rao')
    await checkout.getByLabel('Contact phone').fill('123')
    await page.getByText('Confirm booking', { exact: true }).click()
    await page.getByText(/7 to 15 digits/).waitFor()
    assert.equal(writes, 0)
    await checkout.getByLabel('Contact phone').fill('9876543210')
    await page.getByText('Confirm booking', { exact: true }).click()
    await page.getByText('Capacity changed.').waitFor()
    await page.getByText('Book trip', { exact: true }).click()
    await page.getByText('Confirm booking', { exact: true }).click()
    await page.getByText('Booking confirmed').waitFor()
    await page.locator('dialog[open]').getByText('3 places left').waitFor()
    await page.locator('dialog[open]').getByText('My bookings').click()
    await page.getByText('Payment pending').waitFor()
    await page.getByText(/Group contact.*Maya Rao/).waitFor()
    assert.equal(writes, 2)
    assert.equal(
      await page
        .getByRole('link', { name: /Call Forest Tours/ })
        .getAttribute('href'),
      'tel:9876543210',
    )
    const downloading = page.waitForEvent('download', { timeout: 12000 })
    await page.getByText('Download ticket').click()
    const pdf = await downloading.catch(async (err) => {
      console.error(
        await page.locator('.reservations > [role=status]').allTextContents(),
      )
      throw err
    })
    assert.equal(pdf.suggestedFilename(), 'TRAVIO-ticket-7.pdf')
    const documentFile = await PDFDocument.load(
      await readFile(await pdf.path()),
    )
    assert.equal(documentFile.getPageCount(), 1)
    assert.equal(documentFile.getTitle(), 'TRAVIO booking #7')
    await page.getByText('TRAVIO support').click()
    await page.getByLabel('How can we help?').fill('Meeting point?')
    await page.getByText('Send question').click()
    await page.getByText('Awaiting reply').waitFor()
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
    assert.equal(await page.getByText('Download ticket').count(), 0)
    await page.getByText('Explore trips', { exact: true }).click()
    await page.getByText('5 places left').waitFor()

    // Simulate an admin decision locally. Never modify a live trip or booking.
    let listing = null
    const customer = {
      ...booking,
      booking_status: 'confirmed',
      traveller_name: 'Demo Customer',
      traveller_phone: '9876543210',
    }
    await page.route('**/api/operators/**', (route) => {
      const req = route.request()
      assert.equal(req.headers().authorization, 'Bearer ' + token.idToken)
      const url = new URL(req.url()).pathname
      if (url.endsWith('/application/'))
        return route.fulfill({
          json: {
            application: agency,
            role:
              agency?.approval_status === 'approved' ? 'operator' : 'traveller',
          },
        })
      if (url.endsWith('/apply/')) {
        agency = {
          ...req.postDataJSON(),
          id: 1,
          approval_status: 'pending',
          created_at: new Date().toISOString(),
        }
        return route.fulfill({ status: 201, json: agency })
      }
      if (url.endsWith('/bookings/7/cancel/')) {
        customer.booking_status = 'cancelled'
        return route.fulfill({ json: customer })
      }
      if (req.method() === 'GET') {
        const results = url.endsWith('/bookings/')
          ? [customer]
          : listing
            ? [
                {
                  ...listing,
                  booked_people:
                    customer.booking_status === 'confirmed' ? 2 : 0,
                  confirmed_groups:
                    customer.booking_status === 'confirmed' ? 1 : 0,
                },
              ]
            : []
        return route.fulfill({
          json: { count: results.length, results, next: null, previous: null },
        })
      }
      if (req.method() !== 'POST') assert(url.endsWith('/trips/22/'))
      if (req.method() === 'DELETE') {
        listing = null
        return route.fulfill({ status: 204 })
      }
      const fields = req.postDataJSON()
      assert.equal(
        Date.parse(fields.departure_at),
        Date.parse(trip.departure_at),
      )
      listing = { ...fields, id: 22, approval_status: 'pending' }
      return route.fulfill({ json: listing })
    })
    const click = (name) =>
      page.getByRole('button', { name, exact: true }).click()
    await click('My account')
    assert.equal(await box.getByText('Operator application').count(), 0)
    await box.getByText('Sign out').click()
    await box.getByText('Welcome back').waitFor()
    verified = false
    registered = false
    user.localId = 'agency'
    user.email = 'agency@example.com'
    user.providerUserInfo[0].email = user.email
    Object.assign(token, user, { idToken: 'agency-token' })
    await box.getByText('Create an account').click()
    await box.getByRole('radio', { name: /Operator/ }).check()
    await box.locator('[name=email]').fill(user.email)
    await box.locator('[name=password]').fill('test-only')
    await box.locator('form .primary').click()
    await box.getByText(/Verification link sent/).waitFor()
    verified = true
    await box.getByText('I verified my email').click()
    await box.getByText('Continue to agency details').click()
    async function checkOperatorOnly() {
      for (const name of [
        'Traveller view',
        'Explore',
        'Saved',
        'My bookings',
      ]) {
        assert.equal(
          await page.getByRole('button', { name, exact: true }).count(),
          0,
        )
      }
      assert.equal(await page.locator('.hero').count(), 0)
    }
    await page.getByLabel('Agency name').waitFor()
    await checkOperatorOnly()
    await page.getByLabel('Agency name').fill('Forest Tours')
    await page.getByLabel('Business details').fill('Walking tours')
    await click('Submit application')
    await page.getByText(/application is under review/).waitFor()
    assert.equal(await page.getByText('Post trip').count(), 0)
    agency.approval_status = 'approved'
    await click('Refresh status')
    await checkOperatorOnly()
    await click('Post trip')
    const picker = page.locator('input[name=cover]')
    await picker.setInputFiles('public/hills.jpg')
    await page.locator('.coverField img').evaluate((img) => img.decode())
    await picker.setInputFiles([])
    await page
      .locator('.galleryEditor')
      .locator('..')
      .locator('input[type=file]')
      .setInputFiles(['public/hills.jpg', 'public/hills.jpg'])
    await page
      .locator('.galleryEditor img')
      .nth(1)
      .evaluate((img) => img.decode())
    await click('Remove new photo 2')
    await click('Remove new photo 1')
    const fields = {
      ...trip,
      capacity: 12,
      departure_at: '2035-05-01T08:00',
      return_at: '2035-05-01T19:00',
    }
    delete fields.id
    for (const [key, value] of Object.entries(fields))
      await page.locator('.operator [name=' + key + ']').fill(String(value))
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    )
    await click('Submit for review')
    await click('Edit trip')
    await page.getByLabel('Trip title').fill('Morning trail')
    await click('Submit for review')
    await page.getByText('Morning trail').waitFor()
    await page.getByText('2 / 12').waitFor()
    const roster = page.waitForRequest((req) =>
      req.url().includes('/operators/bookings/?page=1&trip_id=22'),
    )
    await click('View bookings')
    await roster
    await page.getByText(/Demo Customer/).waitFor()
    await click('Cancel booking')
    await click('Confirm cancellation')
    await page.getByText('Booking #7 cancelled.').waitFor()
    await click('My trips')
    await page.getByText('0 / 12').waitFor()
    await click('Cancel trip')
    await click('Confirm trip cancellation')
    await page.getByText('Trip cancelled.').waitFor()
    await page.getByLabel('My account').click()
    await box.getByText('Sign out').click()
    await box.getByText('Welcome back').waitFor()
    // A returning operator goes directly to trip tracking.
    await box.locator('[name=email]').fill(user.email)
    await box.locator('[name=password]').fill('test-only')
    await box.locator('form .primary').click()
    await page.getByRole('button', { name: 'Post trip' }).waitFor()
    await checkOperatorOnly()
    assert(!(await box.isVisible()))
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    )
    // Switch identities in the same tab after using a real operator screen.
    await click('My account')
    await box.getByText('Sign out').click()
    await box.getByText('Welcome back').waitFor()
    verified = false
    registered = false
    agency = null
    profile = { name: '', phone: '' }
    user.localId = 'new-traveller'
    user.email = 'second@example.com'
    user.providerUserInfo[0].email = user.email
    Object.assign(token, user, { idToken: 'second-token' })
    await box.getByText('Create an account').click()
    await box.getByRole('radio', { name: /Traveller/ }).check()
    await box.locator('[name=email]').fill(user.email)
    await box.locator('[name=password]').fill('test-only')
    await box.locator('form .primary').click()
    await box.getByText(/Verification link sent/).waitFor()
    verified = true
    await box.getByText('I verified my email').click()
    await box.getByText('Create traveller profile').click()
    await box.getByText(user.email).waitFor()
    await box.getByText('traveller', { exact: true }).waitFor()
    assert.equal(await box.getByText('Operator dashboard').count(), 0)
    await box.getByText('Continue exploring').click()
    await page.locator('.hero').waitFor()
    assert.equal(await page.locator('.operator').count(), 0)
    // A valid traveller session must not unlock the private admin dashboard.
    await page.goto('http://127.0.0.1:5173/admin-login')
    const admin = page.locator('.adminCard')
    await admin.getByText('Admin access required').waitFor()
    assert.equal(await page.locator('.adminReview').count(), 0)
    await admin.getByRole('button', { name: 'Sign out' }).click()
    await admin.getByText('Admin sign in').waitFor()
    await resetPassword(admin, user.email)
    assert.equal(resets.length, 3)
    await page.close()
    console.log('Authentication passed', width)
  }
} finally {
  await browser.close()
}
