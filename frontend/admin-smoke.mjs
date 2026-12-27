import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'

// Run through trips.admin_browser so every API call goes to the test database.
const server = new URL(process.argv[2])
assert.equal(server.hostname, '127.0.0.1')
assert(server.port && !['5173', '8000'].includes(server.port))
const width = Number(process.argv[3])
const browser = await chromium.launch({ channel: 'msedge', headless: true })
try {
  const page = await browser.newPage({ viewport: { width, height: 850 } })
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
  await page.route('**/api/**', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const response = await route.fetch({
      url: server.origin + url.pathname + url.search,
      maxRedirects: 0,
    })
    if (!response.ok()) console.error(url.pathname, response.status())
    await route.fulfill({ response })
  })
  await page.goto('http://127.0.0.1:5173/')
  const click = (name, root = page) =>
    root.getByRole('button', { name, exact: true }).click()
  await click('Sign in')
  const box = page.locator('.accountBox')
  await box.locator('[name=email]').fill(user.email)
  await box.locator('[name=password]').fill('test-only')
  await box.locator('form .primary').click()
  const forest = 'Forest walk ' + width
  const city = 'City walk ' + width
  const panel = (name) =>
    page.locator('.adminReview .opPanel').filter({ hasText: name })
  await panel(forest).waitFor()
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  )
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
  await click('Operators')
  const agency = 'New Tours ' + width
  await click('Approve', panel(agency))
  await click('Confirm approval')
  await page.getByText(agency + ' approved.').waitFor()
  await page.getByText('No pending operator applications.').waitFor()
  await click('View trips')
  await page.locator('article').getByText(forest).waitFor()
  assert.equal(await page.locator('article').getByText(city).count(), 0)
  await click('Admin dashboard')
  await page.getByText('No pending trips.').waitFor()
  console.log('Admin review passed', width)
} finally {
  await browser.close()
}
