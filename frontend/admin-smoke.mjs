import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'

// Run through trips.admin_browser so every API call goes to the test database.
const server = new URL(process.argv[2])
assert.equal(server.hostname, '127.0.0.1')
assert(server.port && !['5173', '8000'].includes(server.port))
const width = Number(process.argv[3])
const browser = await chromium.launch({ channel: 'msedge', headless: true })
const page = await browser.newPage({ viewport: { width, height: 850 } })
try {
  page.setDefaultTimeout(8000)
  const user = {
    localId: 'reviewer',
    email: 'admin@example.com',
    emailVerified: true,
    providerUserInfo: [{ providerId: 'password', email: 'admin@example.com' }],
  }
  await page.route('https://**/*', (route) =>
    route.fulfill({
      json: route.request().url().includes('accounts:lookup')
        ? { users: [user] }
        : {
            ...user,
            idToken: 'review-test',
            refreshToken: 'test-refresh',
            expiresIn: '3600',
          },
    }),
  )
  // LiveServerTestCase shares one in-memory SQLite connection between requests.
  // Queue test API calls here so concurrent image loads cannot lock that connection.
  let pending = Promise.resolve()
  await page.route('**/api/**', (route) => {
    pending = pending.then(async () => {
      const req = route.request()
      const url = new URL(req.url())
      const response = await route.fetch({
        url: server.origin + url.pathname + url.search,
        maxRedirects: 0,
      })
      if (!response.ok()) console.error(url.pathname, response.status())
      await route.fulfill({ response })
    })
    return pending
  })
  await page.goto('http://127.0.0.1:5173/admin-login')
  const click = (name, root = page) =>
    root.getByRole('button', { name, exact: true }).click()
  const box = page.locator('.adminCard')
  await box.getByText('Admin sign in').waitFor()
  assert.equal(await box.getByText('Create an account').count(), 0)
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  )
  await box.locator('[name=email]').fill(user.email)
  await box.locator('[name=password]').fill('test-only')
  await box.locator('form .primary').click()
  await page.getByText('Marketplace overview').waitFor()
  await click('Trips')
  const forest = 'Forest walk ' + width
  const city = 'City walk ' + width
  const panel = (name) =>
    page.locator('.adminReview .opPanel').filter({ hasText: name })
  await panel(forest).waitFor()
  await panel(forest)
    .locator('img.photoPreview')
    .first()
    .evaluate((img) => img.decode())
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  )
  await panel(forest)
    .locator('img.photoPreview')
    .nth(1)
    .evaluate((img) => img.decode())
  await click('Approve', panel(forest))
  await click('Cancel', panel(forest))
  await click('Approve', panel(forest))
  await click('Confirm approval')
  await page.getByText(forest + ' approved.').waitFor()
  await click('Reject', panel(city))
  assert(await page.getByText('Confirm rejection').isDisabled())
  await page
    .getByLabel('Reason for rejection')
    .fill('Please add the meeting point.')
  await click('Confirm rejection')
  await page.getByText(city + ' rejected.').waitFor()
  await click('Rejected')
  await panel(city).getByText('Please add the meeting point.').waitFor()
  await click('Approved')
  await panel(forest).waitFor()
  await panel(forest)
    .locator('img.photoPreview')
    .first()
    .evaluate((img) => img.decode())
  await click('Applications')
  const agency = 'New Tours ' + width
  await click('Approve', panel(agency))
  await click('Confirm approval')
  await page.getByText(agency + ' approved.').waitFor()
  await page.getByText('No pending operator applications.').waitFor()
  await click('View trips')
  await page.locator('article').getByText(forest).waitFor()
  assert.equal(await page.locator('article').getByText(city).count(), 0)
  const card = page.locator('article').filter({ hasText: forest })
  await card.locator('img.tripCover').evaluate((img) => img.decode())
  await click('View trip', card)
  await page.locator('.panorama img').evaluate((img) => img.decode())
  const gallery = page.locator('.panorama')
  const original = await gallery.locator('img').getAttribute('src')
  await click('Next photo', gallery)
  await gallery.getByText('2 / 2').waitFor()
  await gallery.locator('img').evaluate((img) => img.decode())
  assert.notEqual(await gallery.locator('img').getAttribute('src'), original)
  await page.keyboard.press('ArrowLeft')
  await gallery.getByText('1 / 2').waitFor()
  await gallery.evaluate((element) => {
    const touch = (x) =>
      new Touch({ identifier: 1, target: element, clientX: x, clientY: 100 })
    element.dispatchEvent(
      new TouchEvent('touchstart', { touches: [touch(210)], bubbles: true }),
    )
    element.dispatchEvent(
      new TouchEvent('touchend', {
        changedTouches: [touch(50)],
        bubbles: true,
      }),
    )
  })
  await gallery.getByText('2 / 2').waitFor()
  await click('Previous photo', gallery)
  await gallery.getByText('1 / 2').waitFor()
  await page.keyboard.press('Escape')
  await click('Admin dashboard')
  await click('Trips')
  await page.getByText('No pending trips.').waitFor()
  await click('Overview')
  await page.getByText('Confirmed booking value').waitFor()
  await click('View all bookings')
  const search = page.getByLabel('Search bookings')
  await search.fill('Trail Tours ' + width)
  await click('Search')
  await panel(forest).getByText(/Buyer/).waitFor()
  await page.getByLabel('Booking status').selectOption('cancelled')
  await page.getByText('No matching bookings.').waitFor()
  await page.getByLabel('Booking status').selectOption('confirmed')
  await panel(forest).waitFor()
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  )
  await click('Support')
  await page.getByText('Pickup ' + width + '?').waitFor()
  await click('Reply')
  await page.getByLabel('Your reply').fill('Main gate ' + width)
  await click('Send reply')
  await page.getByText('Reply sent.').waitFor()
  await click('Answered')
  await page.getByText('Main gate ' + width).waitFor()
  await click('Accounts')
  for (const [section, name] of [
    ['Travellers', 'Buyer ' + width],
    ['Operators', 'Trail Tours ' + width],
  ]) {
    await click(section)
    await page.getByLabel('Search accounts').fill(name)
    await click('Search')
    const row = panel(name)
    await row.waitFor()
    await click('Suspend', row)
    assert(await row.getByText('Confirm suspension').isDisabled())
    await click('Cancel', row)
    await click('Suspend', row)
    await row.getByLabel('Suspension reason').fill('Test review')
    await click('Confirm suspension', row)
    await row.getByText('Suspended', { exact: true }).waitFor()
    await page.getByLabel('Account status').selectOption('suspended')
    await click('Reactivate', row)
    await click('Confirm reactivation', row)
    await page.getByText('No matching accounts.').waitFor()
    await page.getByLabel('Account status').selectOption('active')
    await row.getByText('Active', { exact: true }).waitFor()
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    )
  }
  // Restoring an admin session on the marketplace returns it to the admin route.
  await page.goto('http://127.0.0.1:5173/')
  await page.waitForURL('**/admin-login')
  await page.getByText('Marketplace overview').waitFor()
  await click('My account')
  await click('Sign out')
  await box.getByText('Admin sign in').waitFor()
  assert.equal(await page.locator('.adminReview').count(), 0)
  console.log('Admin sign-in, review and account management passed', width)
} finally {
  // Let outstanding test requests finish before disposing the browser.
  await page.unrouteAll({ behavior: 'wait' })
  await browser.close()
}
