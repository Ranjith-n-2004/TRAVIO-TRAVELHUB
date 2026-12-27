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
      return registered
        ? route.fulfill({
            json: {
              id: 7,
              name: 'Demo Traveller',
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
    await box.getByText('Sign out').click()
    await box.getByText('Welcome back').waitFor()
    await page.close()
    console.log('Authentication passed', width)
  }
} finally {
  await browser.close()
}
