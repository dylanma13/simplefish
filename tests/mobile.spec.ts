import { expect, test } from '@playwright/test'

test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })

for (const mode of ['normal', 'no GC', 'bad module', 'old cancellation APIs']) {
  test('mobile tap and analysis with ' + mode, async ({ page }) => {
    const errors: string[] = []
    const downloads: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('request', (r) => downloads.push(new URL(r.url()).pathname))
    await page.route('**/', async (route) => {
      const response = await route.fetch()
      await route.fulfill({ response, body: (await response.text()).replace('<meta name=java>', '') })
    })
    if (mode === 'no GC') {
      await page.route('**/simplefish-worker.js', async (route) => {
        const response = await route.fetch()
        await route.fulfill({ response, body: 'WebAssembly.validate = () => false;\n' + await response.text() })
      })
    }
    if (mode === 'bad module') {
      await page.route('**/simplefish.wasm', (route) =>
        route.fulfill({ contentType: 'application/wasm', body: 'broken' }),
      )
    }
    if (mode === 'old cancellation APIs') {
      await page.addInitScript(() => {
        Reflect.deleteProperty(AbortSignal, 'any')
        Reflect.deleteProperty(AbortSignal, 'timeout')
        Reflect.deleteProperty(AbortSignal.prototype, 'throwIfAborted')
      })
    }
    await page.goto('/')
    await expect(page.locator('.pick')).toHaveCount(3)
    expect(downloads.includes('/simplefish-compat.js')).toBe(mode === 'no GC' || mode === 'bad module')
    if (mode === 'no GC') expect(downloads).not.toContain('/simplefish.wasm')
    await page.locator('[data-square=e2]').tap()
    await page.locator('[data-square=e4]').tap()
    await expect(page.locator('.moves')).toContainText('e4')
    await page.getByText('Next moves', { exact: true }).tap()
    await expect(page.locator('.turn')).toContainText('Black to move')
    await expect(page.locator('.pick')).toHaveCount(3)
    await expect(page.locator('.scale span')).toHaveText(/^\d+\.\d$/)
    await expect(page.locator('.positional')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
    expect(errors).toEqual([])
  })
}
