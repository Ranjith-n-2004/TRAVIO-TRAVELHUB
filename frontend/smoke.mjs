import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'

// Run with Django and Vite listening locally and at least one public trip.
const browser = await chromium.launch({ channel: 'msedge', headless: true })
try {
  const page = await browser.newPage()
  // The policy pages also work before signup and on a direct reload.
  for (const width of [320, 1360]) {
    await page.setViewportSize({ width, height: 850 })
    await page.goto('http://127.0.0.1:5173/')
    const links = page.locator('footer a')
    assert.equal(await links.count(), 3)
    for (const link of await links.all()) {
      const title = await link.innerText()
      await link.click()
      await page.getByRole('heading', { name: title, exact: true }).waitFor()
      await page.reload()
      await page.locator('h1').waitFor()
      assert.equal(await page.locator('h1').innerText(), title)
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      )
      await page.getByText('Back to TRAVIO').click()
      await page.locator('footer').waitFor()
    }
  }
  page.setDefaultTimeout(5500)
  for (const width of [1360, 820, 390, 320]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('http://127.0.0.1:5173/')
    const first = page.locator('article').first()
    await first.waitFor()
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    )
    // Both views should show the same trips and fit on a phone.
    const title = await first.locator('h3').innerText()
    for (const view of ['List view', 'Grid view']) {
      const button = page.getByRole('button', { name: view })
      await button.click()
      assert.equal(await button.getAttribute('aria-pressed'), 'true')
      assert.equal(await first.locator('h3').innerText(), title)
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      )
    }
    if (process.env.CAPTURE)
      await page.screenshot({
        path: process.env.CAPTURE + width + '.png',
        fullPage: true,
      })
    await page.getByLabel('Switch to night mode').click()
    await page.reload()
    await page.getByLabel('Switch to day mode').waitFor()
    await first.waitFor()
    if (process.env.CAPTURE)
      await page.screenshot({
        path: process.env.CAPTURE + width + 'night.png',
        fullPage: true,
      })
    await page.getByLabel('Switch to day mode').click()
    await page.locator('[name=max_price]').fill('99999999')
    await page.getByText('Search trips').click()
    await page.getByText('Search results').waitFor()
    await first.getByText('View trip').click()
    await page.getByText('Itinerary').waitFor()
    const plus = page.getByLabel('Add traveller')
    if ((await plus.count()) && (await plus.isEnabled())) {
      const total = page.getByLabel('Estimated total')
      const before = await total.innerText()
      await plus.click()
      assert.notEqual(before, await total.innerText())
      await page.getByLabel('Remove traveller').click()
      assert.equal(before, await total.innerText())
    }
    if (process.env.CAPTURE)
      await page.screenshot({
        path: process.env.CAPTURE + width + 'dialog.png',
      })
    await page.getByText('Save this trip').click()
    await page.keyboard.press('Escape')
    await page.reload()
    await page.getByRole('button', { name: /^Saved/ }).click()
    await first.locator('[aria-pressed=true]').click()
    await page.getByText(/No upcoming trips/).waitFor()
    await page.locator('[name=search]').fill('no-such-trip-9234')
    await page.getByText('Search trips').click()
    await page.getByText(/No trips found/).waitFor()
    await page.getByText('Clear filters').click()
    await first.waitFor()
    console.log('Passed at', width)
  }
} finally {
  await browser.close()
}
