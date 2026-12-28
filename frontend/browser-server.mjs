import assert from 'node:assert/strict'

// Only use the temporary Django server created by LiveServerTestCase.
export async function connectTestServer(page, server, uid, email) {
  assert.equal(server.protocol, 'http:')
  assert.equal(server.hostname, '127.0.0.1')
  assert(server.port && !['5173', '8000'].includes(server.port))
  const user = {
    localId: uid,
    email: email,
    emailVerified: true,
    providerUserInfo: [{ providerId: 'password', email: email }],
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
  return user
}
