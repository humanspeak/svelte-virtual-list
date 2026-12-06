import { expect, test } from '@playwright/test'
import { readStats, stat } from '../../src/lib/test/utils/statsLine.js'

/**
 * Issue #455 — Two lists on one page duplicate their DOM ids
 *
 * The component hardcoded four DOM ids on its structural elements
 * (virtual-list-container, -viewport, -content and -items), so every list
 * on a page rendered the same four ids. Duplicate ids are invalid HTML and
 * make id lookups hit the first list instead of the intended one. The fix
 * adds an `id` prop that names the four ids `{id}-{part}`; a list with no
 * `id` keeps the defaults.
 *
 * The fixture at /tests/issues/issue-455 renders three lists: one with no
 * `id` prop, and two with `id="alpha"` and `id="beta"`. It reports how many
 * default ids the id-less list kept, how many custom ids match their
 * `{id}-{part}` form (found by data-testid), and how many id values repeat
 * across all three lists. These specs assert on the fixture's own stats.
 */

test.describe('Issue 455 - configurable DOM ids', () => {
    test.beforeEach(async ({ page }) => {
        await page.goto('/tests/issues/issue-455', { waitUntil: 'domcontentloaded' })
        // Require a digit: the pre-probe placeholder is a bare dash.
        await expect(page.locator(stat('unique'))).toContainText(/duplicateIds=\d/, {
            timeout: 15000
        })
    })

    test('a list without an id prop keeps the default ids', async ({ page }) => {
        const { present } = await readStats(page, 'default')
        expect(present).toBe(4)
    })

    test('a list with an id prop derives its four ids from it', async ({ page }) => {
        const { matched } = await readStats(page, 'custom')
        expect(matched).toBe(8)
    })

    test('lists with their own id props share no id', async ({ page }) => {
        const { duplicateIds } = await readStats(page, 'unique')
        expect(duplicateIds).toBe(0)
    })
})
