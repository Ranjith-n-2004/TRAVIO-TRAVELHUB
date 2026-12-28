import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { connectTestServer } from './browser-server.mjs'

const width = Number(process.argv[3])
const browser = await chromium.launch({ channel: 'msedge' })
try {
  const page = await browser.newPage({ viewport: { width, height: 850 } })
  page.setDefaultTimeout(8000)
  const user = await connectTestServer(
    page,
    new URL(process.argv[2]),
    'buyer' + width,
    'buyer@example.com',
  )
  await page.goto('http://127.0.0.1:5173/')
  const click = (name) =>
    page.getByRole('button', { name, exact: true }).click()
  await click('Sign in')
  const box = page.locator('.accountBox')
  await box.locator('[name=email]').fill(user.email)
  await box.locator('[name=password]').fill('test-only')
  await box.locator('form .primary').click()
  await click('Continue exploring')
  await click('View trip')
  await click('Add traveller')
  await click('Book trip')
  const form = page.locator('.groupContact')
  assert.equal(
    await form.getByLabel('Group contact name').inputValue(),
    'Test Traveller',
  )
  const policy = page.waitForEvent('popup')
  await form.getByText('Cancellation and Refund Policy').click()
  const tab = await policy
  await tab.locator('h1').waitFor()
  await tab.close()
  await click('Confirm booking')
  await page.locator('dialog[open]').getByText('My bookings').click()
  await page.getByText('Download ticket').waitFor()
  await click('Explore trips')
  await page.getByText('3 places left').waitFor()
  await click('My bookings')
  await click('Cancel booking')
  await click('Confirm cancellation')
  await page.getByText(/Booking #.+ cancelled/).waitFor()
  await click('Explore trips')
  await page.getByText('5 places left').waitFor()
  console.log('Group reservation and cancellation passed', width)
} finally {
  await browser.close()
}
