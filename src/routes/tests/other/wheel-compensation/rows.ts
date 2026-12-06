/**
 * Row model shared by the wheel-compensation fixtures: the scripted page
 * Playwright drives and the hand-driven trace page under ./trace.
 */

export type Item = {
    id: number
}

/** The estimate every list is given; real rows are 40–160px. */
export const ESTIMATE_PX = 40

/**
 * Deterministic row height (40–160px), the same shape as the
 * scroll-compensation fixture: every correction the component makes is
 * nonzero and non-uniform.
 *
 * @param id The item id; negative for prepended items.
 * @returns The row's height in px.
 */
export const heightFor = (id: number): number => 40 + (Math.abs(id * 37) % 5) * 30

/**
 * Builds a run of consecutive items.
 *
 * @param from The first id.
 * @param count How many items to build.
 * @returns Items with ids `from` to `from + count - 1`.
 */
export const makeItems = (from: number, count: number): Item[] =>
    Array.from({ length: count }, (_, i) => ({ id: from + i }))

/**
 * True content offset of an item's top edge, measured from item 0 and
 * computed from the known row heights rather than from the list's own
 * layout. Prepended items have negative ids and negative offsets, so the
 * offsets of the original items never change.
 *
 * @param id The item id.
 * @returns The offset in px from the top of item 0.
 */
export const trueTop = (id: number): number => {
    let sum = 0
    for (let i = 0; i < id; i += 1) sum += heightFor(i)
    for (let i = id; i < 0; i += 1) sum -= heightFor(i)
    return sum
}

/**
 * The row straddling a scroller's top edge — what a reader is looking at.
 *
 * @param viewport The scroller whose rows carry `data-item-id`.
 * @returns The row's id and its painted top relative to the scroller's top
 *   edge, or null when no row is rendered there.
 */
export const readingAnchor = (viewport: HTMLElement): { id: number; top: number } | null => {
    const vpTop = viewport.getBoundingClientRect().top
    let best: { id: number; top: number } | null = null
    for (const el of viewport.querySelectorAll<HTMLElement>('[data-item-id]')) {
        const rect = el.getBoundingClientRect()
        if (rect.bottom <= vpTop + 1) continue
        if (!best || rect.top - vpTop < best.top) {
            best = { id: Number(el.dataset.itemId), top: rect.top - vpTop }
        }
    }
    return best
}

/**
 * True content offset showing at a scroller's top edge — where the reader
 * is. Read from whichever row straddles that edge, so it stays valid after
 * an earlier anchor has scrolled out and unmounted.
 *
 * @param viewport The scroller whose rows carry `data-item-id`.
 * @returns The offset in px from the top of item 0, or null when no row is
 *   rendered at the top edge.
 */
export const readingPosition = (viewport: HTMLElement): number | null => {
    const anchor = readingAnchor(viewport)
    return anchor ? trueTop(anchor.id) - anchor.top : null
}
