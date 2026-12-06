import { expect, test, type Page } from '@playwright/test'
import { readStats, stat } from '../../src/lib/test/utils/statsLine.js'

/**
 * Wheel compensation — corrections during a live wheel gesture
 *
 * tests/other/scroll-compensation.spec.ts proves the reading position holds
 * through measurement and prepends at rest. TanStack virtual-core 3.19.14
 * (#1400) fixed WebKit dropping wheel events, or the reader's place, when
 * those same corrections land between wheel events.
 *
 * The fixture at /tests/other/wheel-compensation records what each scroller
 * does with one scripted wheel gesture: a plain scroller as the control, a
 * list whose rows measure on the way, and a list that is prepended to
 * mid-gesture. Each list must see as many wheel events as the control and
 * move its reading position by the same distance. These specs send the
 * gesture and assert on the fixture's own stats.
 */

const TOLERANCE_PX = 2
// Roughly one wheel event per frame, as a real wheel or trackpad sends.
const TICK_MS = 16

type RunKey = 'control' | 'measure' | 'prepend'

/**
 * Sends the fixture's scripted wheel gesture over one scroller and waits for
 * the fixture to report the gesture as rested.
 *
 * @param page The fixture page.
 * @param key Which scroller to wheel over.
 */
const wheelOver = async (page: Page, key: RunKey) => {
    const { ticks, deltaPx } = await readStats(page, 'gesture')
    const viewport = page.getByTestId(`wc-${key}-viewport`)
    const direction = Number(
        await page.getByTestId(`wc-${key}-section`).getAttribute('data-direction')
    )
    await viewport.scrollIntoViewIfNeeded()
    const box = await viewport.boundingBox()
    if (!box) throw new Error(`wc-${key}-viewport has no box`)
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    for (let tick = 0; tick < ticks; tick += 1) {
        await page.mouse.wheel(0, direction * deltaPx)
        await page.waitForTimeout(TICK_MS)
    }
    // Require a digit: the placeholder before a gesture is a bare dash.
    await expect(page.locator(stat(key))).toContainText(/travelPx=\d/, { timeout: 15000 })
}

test.describe('Wheel compensation', () => {
    // page.mouse.wheel is not available on mobile WebKit, and touch
    // scrolling is a different input path from the one under test.
    test.skip(({ isMobile }) => isMobile, 'wheel input is desktop-only')

    test.beforeEach(async ({ page }) => {
        await page.goto('/tests/other/wheel-compensation', { waitUntil: 'domcontentloaded' })
        await expect(page.locator(stat('gesture'))).toContainText('ready=1', { timeout: 20000 })
        await wheelOver(page, 'control')
        const { ticks, deltaPx } = await readStats(page, 'gesture')
        const control = await readStats(page, 'control')
        // Fixture sanity: the control saw the whole gesture and moved by it.
        // Without this the list assertions would compare against nothing.
        expect(control.events).toBe(ticks)
        expect(control.travelPx).toBe(ticks * deltaPx)
    })

    test.afterEach(async ({ page }, testInfo) => {
        await testInfo.attach('fixture', {
            body: await page.screenshot({ fullPage: true }),
            contentType: 'image/png'
        })
    })

    test('(a) wheeling up through rows that measure keeps every event and the distance', async ({
        page
    }) => {
        await wheelOver(page, 'measure')
        const { droppedEvents, driftPx, correctedPx } = await readStats(page, 'measure')
        // Not vacuous: the list really did rewrite scroll during the gesture.
        expect(correctedPx).toBeGreaterThan(0)
        expect(droppedEvents).toBe(0)
        expect(driftPx).toBeLessThanOrEqual(TOLERANCE_PX)
    })

    test('(b) a prepend mid-wheel keeps every event and the distance', async ({ page }) => {
        await wheelOver(page, 'prepend')
        const { droppedEvents, driftPx, correctedPx } = await readStats(page, 'prepend')
        // Not vacuous: the list really did rewrite scroll during the gesture.
        expect(correctedPx).toBeGreaterThan(0)
        expect(droppedEvents).toBe(0)
        expect(driftPx).toBeLessThanOrEqual(TOLERANCE_PX)
    })
})
