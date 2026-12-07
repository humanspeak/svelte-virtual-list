<!--
    @component SvelteVirtualList

    A high-performance, memory-efficient virtualized list component for Svelte 5.
    Renders only visible items plus a buffer, supporting dynamic item heights
    and programmatic control.

    =============================
    ==  Key Features           ==
    =============================
    - Dynamic item height support (no fixed height required)
    - Programmatic scrolling with flexible alignment (top, bottom, auto)
    - Smooth scrolling and buffer size configuration
    - SSR compatible and hydration-friendly
    - TypeScript and Svelte 5 runes/snippets support
    - Customizable styling via class props
    - Debug mode for development and testing
    - Optimized for large lists (10k+ items)
    - Comprehensive test coverage (unit and E2E)

    =============================
    ==  Usage Example          ==
    =============================
    ```svelte
    <SvelteVirtualList
        items={data}
        bind:this={listRef}
    >
        {#snippet renderItem(item)}
            <div>{item.text}</div>
        {/snippet}
    </SvelteVirtualList>
    ```

    =============================
    ==  Architecture Notes      ==
    =============================
    - Uses a four-layer DOM structure for optimal performance
    - Only visible items + buffer are mounted in the DOM
    - Height caching and estimation for dynamic content
    - Handles resize events and dynamic content changes
    - Optimized for very large lists through virtualization
    - Modular architecture with extracted utility functions
    - Designed for extensibility and easy debugging

    =============================
    ==  For Contributors        ==
    =============================
    - Complex logic is extracted to dedicated utility files in src/lib/utils/
    - Scroll positioning logic is in scrollCalculation.ts (well-tested)
    - Add new features behind feature flags or as optional props
    - Write tests for all new features (see /test and /tests/scroll)
    - Use TypeScript and Svelte 5 runes for all new code
    - Document all exported functions and props with JSDoc
    - See README.md for API and usage details
    - For questions, open an issue or discussion on GitHub

    MIT License © Humanspeak, Inc.
-->

<script lang="ts" generics="TItem = unknown">
    /**
     * SvelteVirtualList Implementation Journey
     *
     * Evolution & Architecture:
     * 1. Initial Implementation ✓
     *    - Basic virtual scrolling with fixed height items
     *    - Single direction scrolling (top-to-bottom)
     *    - Simple viewport calculations
     *
     * 2. Dynamic Height Enhancement ✓
     *    - Added dynamic height calculation system
     *    - Implemented debounced measurements
     *    - Created height averaging mechanism for performance
     *
     * 3. Performance Optimizations ✓
     *    - Added element recycling through keyed each blocks
     *    - Implemented RAF for smooth animations
     *    - Optimized DOM updates with transform translations
     *
     * 4. Stability Improvements ✓
     *    - Added ResizeObserver for responsive updates
     *    - Implemented proper cleanup on component destruction
     *    - Added debug mode for development assistance
     *
     * 5. Large Dataset Optimizations ✓
     *    - Implemented chunked processing for 10k+ items
     *    - Added progressive initialization system
     *    - Deferred height calculations for better initial load
     *    - Optimized memory usage for large lists
     *    - Added progress tracking for initialization
     *
     * 6. Size Management Improvements ✓
     *    - Implemented height caching system for measured items
     *    - Added smart height estimation for unmeasured items
     *    - Optimized resize handling with debouncing
     *    - Added height recalculation on content changes
     *    - Implemented progressive height adjustments
     *
     * 7. Code Quality & Maintainability ✓
     *    - Extracted debug utilities for better testing
     *    - Improved type safety throughout
     *    - Added comprehensive documentation
     *    - Optimized debug output to reduce noise
     *
     * 8. Architecture Refactoring ✓
     *    - Extracted scroll calculation logic to scrollCalculation.ts utility
     *    - Extracted ResizeObserver utilities to resizeObserver.ts
     *    - Added comprehensive test coverage for extracted utilities
     *    - Improved separation of concerns and maintainability
     *    - Simplified initialization (removed unnecessary chunked processing)
     *
     * 9. Axis Support ✓
     *    - Added horizontal scrolling and reactive orientation switching
     *    - Implement variable-sized item caching
     *    - Extend keyboard navigation with item-level focus management
     *    - Support for dynamic item updates
     *    - Add accessibility enhancements
     *
     * Technical Challenges Solved:
     * - Dynamic height calculations without layout thrashing
     * - Smooth scrolling on various devices
     * - Memory management for large lists
     * - Browser compatibility issues
     * - Performance optimization for 10k+ items
     * - Progressive initialization for large datasets
     * - Debug output optimization
     * - Accurate size calculations with caching
     * - Responsive size adjustments
     * - Modular architecture with testable utility functions
     *
     * Current Architecture:
     * - Four-layer DOM structure for optimal performance
     * - State management using Svelte 5's $state
     * - Reactive height and scroll calculations
     * - Configurable buffer zones for smooth scrolling
     * - Modular utility system with dedicated helper files:
     *   * scrollCalculation.ts: Complex scroll positioning logic
     *   * virtualList.ts: Core virtual list calculations
     *   * virtualListDebug.ts: Debug information utilities
     * - Measurement is ResizeObserver-driven: items are measured and
     *   compensated synchronously in the RO callback (see issue #413)
     * - Height caching and estimation system
     * - Progressive size adjustment system
     */

    import {
        DEFAULT_SCROLL_OPTIONS,
        type SvelteVirtualListPreviousVisibleRange,
        type SvelteVirtualListProps,
        type SvelteVirtualListRangeInfo,
        type SvelteVirtualListScrollOptions
    } from '$lib/types.js'
    import { createRafScheduler, nextFrame } from '$lib/utils/raf.js'
    import {
        accumulateResizeOffset,
        contentGeometry,
        projectRowViewport
    } from '$lib/utils/contentGeometry.js'
    import { getAxisAdapter } from '$lib/utils/axis.js'
    import {
        buildKeyIndex,
        calculateTransformY,
        calculateVisibleRange,
        clampValue,
        collectPitchChanges,
        findViewportAnchorElement,
        getItemKeyAtIndex,
        getScrollOffsetForIndex
    } from '$lib/utils/virtualList.js'
    import { createDebugInfo, shouldShowDebugInfo } from '$lib/utils/virtualListDebug.js'
    import {
        calculateKeyboardScrollTarget,
        calculateScrollTarget,
        isHeldPastStart,
        resolveAnchorScrollTarget,
        resolveKeyedAnchorIndex
    } from '$lib/utils/scrollCalculation.js'
    import { shouldReassertScrollOffset, waitForScrollEnd } from '$lib/utils/scrollEnd.js'
    import { ReactiveListManager } from '$lib/index.js'
    import { BROWSER, DEV } from 'esm-env'
    import { onMount, tick, untrack } from 'svelte'

    const rafSchedule = createRafScheduler()
    // Package-specific debug flag - safe for library distribution
    // Enable with: PUBLIC_SVELTE_VIRTUAL_LIST_DEBUG=true (preferred) or SVELTE_VIRTUAL_LIST_DEBUG=true
    // Avoid SvelteKit-only $env imports so library works in non-Kit/Vitest contexts
    const INTERNAL_DEBUG = Boolean(
        typeof process !== 'undefined' &&
        (process?.env?.PUBLIC_SVELTE_VIRTUAL_LIST_DEBUG === 'true' ||
            process?.env?.SVELTE_VIRTUAL_LIST_DEBUG === 'true')
    )
    /**
     * Core configuration props with default values
     * @type {SvelteVirtualListProps<TItem>}
     */
    const {
        items = [], // Array of items to be rendered in the virtual list
        itemKey, // Stable identity used to preserve measurements through mutations
        defaultEstimatedItemHeight, // Compatibility alias for the initial size estimate
        defaultEstimatedItemSize, // Axis-neutral initial size estimate
        orientation = 'vertical',
        debug = false, // Enable debug logging
        header,
        footer,
        renderItem, // Function to render each item
        containerClass, // Custom class for the container element
        viewportClass, // Custom class for the viewport element
        viewportLabel = 'Scrollable list', // Accessible label for the focusable viewport region
        contentClass, // Custom class for the content wrapper
        itemsClass, // Custom class for the items wrapper
        debugFunction, // Custom debug logging function
        bufferSize = 20, // Number of items to render outside visible area
        id, // Base for the four structural DOM ids (undefined or blank = 'virtual-list')
        testId, // Base test ID for component elements (undefined = no data-testid attributes)
        onLoadMore, // Callback when more data needed (supports sync and async)
        loadMoreThreshold = 20, // Items from end to trigger load
        hasMore = true, // Set false when all data loaded
        onRangeChange // Public callback for visible-range / scroll-edge changes
    }: SvelteVirtualListProps<TItem> = $props()

    // The ids exist only as hooks for consumers; nothing in this component
    // reads them. A blank id falls back to the default base so the four
    // ids stay what they have always been (issue #455).
    const DEFAULT_ID_BASE = 'virtual-list'
    const idBase = $derived(id?.trim() || DEFAULT_ID_BASE)

    let activeOrientation = $state(orientation)
    const axis = $derived(getAxisAdapter(activeOrientation))
    let headerElement = $state<HTMLElement>()
    let footerElement = $state<HTMLElement>()
    let headerSize = $state(0)
    let footerSize = $state(0)
    const initialEstimatedItemSize = defaultEstimatedItemSize ?? defaultEstimatedItemHeight ?? 40

    if (
        (DEV || debug) &&
        defaultEstimatedItemSize !== undefined &&
        defaultEstimatedItemHeight !== undefined &&
        defaultEstimatedItemSize !== defaultEstimatedItemHeight
    ) {
        console.warn(
            'SvelteVirtualList: defaultEstimatedItemSize takes precedence over defaultEstimatedItemHeight.'
        )
    }

    /**
     * DOM References and Core State
     */
    const itemElements = $state<HTMLElement[]>([]) // Array of rendered item element references

    /**
     * Scroll and Height Management
     */
    let height = $state(0) // Container height

    /**
     * State Flags and Control
     */

    let isLoadingMore = $state(false) // Prevents concurrent onLoadMore calls

    /**
     * Timers and Observers
     */
    let resizeObserver: ResizeObserver | null = null // Watches for container size changes
    let itemResizeObserver: ResizeObserver | null = null // Watches for individual item size changes
    let scrollAbortController: AbortController | null = null // Cancels an in-flight programmatic scroll wait

    // Scroll delta threshold optimization - track last scroll position used for range calculation
    let lastProcessedScrollTop = $state(0)

    let prevVisibleRange = $state<SvelteVirtualListPreviousVisibleRange | null>(null)
    let prevHeight = $state<number>(0)

    /**
     * Reactive Height Manager - O(1) height calculation system
     * Replaces O(n) totalHeight loop with incremental updates
     */
    const heightManager = new ReactiveListManager({
        itemLength: items.length,
        itemHeight: initialEstimatedItemSize,
        internalDebug: INTERNAL_DEBUG
    })
    const instanceId = Math.random().toString(36).slice(2, 7)
    let previousItems: TItem[] = []
    let previousKeys: (string | number)[] | null = null
    let hasReconciledItems = false
    // Bumped whenever reconcileItems sees items that actually changed — new,
    // removed, replaced, or moved. Keyed lists compare keys, so rows rebuilt
    // as new objects with the same keys do not count.
    let itemsRevision = 0
    let orientationGeneration = 0
    let orientationTransitioning = false

    type OrientationAnchor = {
        index: number
        key: string | number | null
        inset: number
    }

    const captureOrientationAnchor = (): OrientationAnchor | null => {
        if (!heightManager.viewportElement) return null
        const viewportRect = heightManager.viewport.getBoundingClientRect()
        const element = findViewportAnchorElement(itemElements, axis, viewportRect)
        if (!element) return null
        const index = Number(element.dataset.originalIndex)
        if (!Number.isInteger(index) || index < 0) return null
        return {
            index,
            key: itemKey ? getItemKeyAtIndex(items, index, itemKey) : null,
            inset: axis.getStart(element.getBoundingClientRect()) - axis.getStart(viewportRect)
        }
    }

    const resolveOrientationAnchorIndex = (anchor: OrientationAnchor): number => {
        if (!itemKey || anchor.key === null) return Math.min(anchor.index, items.length - 1)
        const index = items.findIndex((item, itemIndex) => itemKey(item, itemIndex) === anchor.key)
        return index < 0 ? Math.min(anchor.index, items.length - 1) : index
    }

    const switchOrientation = async (nextOrientation: typeof activeOrientation) => {
        if (nextOrientation === activeOrientation) return
        const generation = ++orientationGeneration
        pendingAnchorCorrection = null
        const oldAxis = axis
        const anchor = captureOrientationAnchor()
        scrollAbortController?.abort()
        programmaticScrollDepth = 0
        orientationTransitioning = true

        try {
            if (wheelHoldTimer !== null) clearTimeout(wheelHoldTimer)
            wheelHoldTimer = null
            heldScrollOffset = 0
            if (heightManager.viewportElement) oldAxis.setScrollOffset(heightManager.viewport, 0)
            heightManager.reset()
            heightManager.flushDerivedHeights()
            lastVisibleRange = null
            lastProcessedScrollTop = 0
            heightManager.scrollTop = 0
            activeOrientation = nextOrientation
            height = 0
            await tick()
            if (generation !== orientationGeneration || !heightManager.viewportElement) return
            syncContainerHeight()
            measureNonItemContent()

            if (anchor && items.length > 0) {
                const index = resolveOrientationAnchorIndex(anchor)
                const estimatedOffset = getScrollOffsetForIndex(
                    heightManager.getHeightCache(),
                    heightManager.averageHeight,
                    index,
                    heightManager.getBlockSums()
                )
                syncScrollTop(Math.max(0, headerSize + estimatedOffset - anchor.inset), true)
                for (let pass = 0; pass < 10; pass++) {
                    lastVisibleRange = null
                    await tick()
                    await nextFrame()
                    if (generation !== orientationGeneration || !heightManager.viewportElement)
                        return
                    heightManager.flushDerivedHeights()
                    const measuredOffset = getScrollOffsetForIndex(
                        heightManager.getHeightCache(),
                        heightManager.averageHeight,
                        index,
                        heightManager.getBlockSums()
                    )
                    syncScrollTop(Math.max(0, headerSize + measuredOffset - anchor.inset), true)
                    if (heightManager.measuredCount > 0 && pass >= 2) break
                }
                let stableFrames = 0
                for (let pass = 0; pass < 10; pass++) {
                    await tick()
                    await nextFrame()
                    if (generation !== orientationGeneration || !heightManager.viewportElement)
                        return
                    const anchorElement = itemElements.find(
                        (element) =>
                            element?.isConnected && Number(element.dataset.originalIndex) === index
                    )
                    if (!anchorElement) continue
                    const viewportStart = axis.getStart(
                        heightManager.viewport.getBoundingClientRect()
                    )
                    const currentInset =
                        axis.getStart(anchorElement.getBoundingClientRect()) - viewportStart
                    syncScrollTop(readScrollOffset() + currentInset - anchor.inset, true)
                    stableFrames =
                        Math.abs(currentInset - anchor.inset) <= 0.5 ? stableFrames + 1 : 0
                    if (stableFrames >= 2) break
                }
            }
        } finally {
            if (generation === orientationGeneration) orientationTransitioning = false
        }
    }

    $effect.pre(() => {
        const requestedOrientation = orientation
        untrack(() => {
            if (BROWSER && requestedOrientation !== activeOrientation) {
                void switchOrientation(requestedOrientation).catch((error: unknown) => {
                    console.error('SvelteVirtualList: orientation switch failed.', error)
                })
            }
        })
    })

    // Centralized debug logger gated by flags
    const log = (tag: string, payload?: unknown) => {
        if (!debug && !INTERNAL_DEBUG) return
        try {
            const ts = new Date().toISOString().split('T')[1]?.replace('Z', '')
            console.info(`[SVL][${instanceId}] ${ts} ${tag}`, payload ?? '')
        } catch {
            // no-op
        }
    }

    // Wheel hold.
    //
    // Engines that animate wheel input throw away the rest of the tick in
    // flight when a script writes the scroll offset: measured in Linux
    // WebKit, a list whose rows measure on the way up lost about 4% of the
    // wheel's distance to its own anchor corrections. So while wheel input
    // is active a correction is HELD instead of written. The list position
    // moves on (`heightManager.scrollTop`), the element's offset does not,
    // and the content is translated by the difference so the rows paint
    // where the list says they are. The hold is written to the element when
    // the wheel rests, when the element reaches the start, or when anything
    // else writes the offset.
    //
    // `heldScrollOffset` is list position minus element offset.
    const WHEEL_HOLD_MS = 150
    let heldScrollOffset = $state(0)
    let wheelHoldTimer: ReturnType<typeof setTimeout> | null = null

    /** The list's scroll position: the element's offset plus the held part. */
    const readScrollOffset = () =>
        axis.getScrollOffset(heightManager.viewport) + untrack(() => heldScrollOffset)

    /**
     * Synchronizes the scroll position between the viewport element and internal state.
     *
     * This helper consolidates the repeated pattern of updating both
     * heightManager.viewport.scrollTop and heightManager.scrollTop together,
     * ensuring they stay in sync.
     *
     * @param {number} value - The scroll position to set
     * @param {boolean} round - Whether to round the value to the nearest integer (default: false)
     */
    const syncScrollTop = (value: number, round = false) => {
        if (!heightManager.viewportElement) return
        const scrollValue = round ? Math.round(value) : value
        // A direct write supersedes whatever the wheel hold was carrying:
        // callers pass list positions, which already include the held part.
        heldScrollOffset = 0
        axis.setScrollOffset(heightManager.viewport, scrollValue)
        heightManager.scrollTop = scrollValue
    }

    /**
     * Writes the held correction to the viewport and ends the hold, so the
     * element's scroll offset is the list position again. Paints the same
     * pixels: the content's hold transform and the scroll offset change
     * together.
     */
    const flushHeldScroll = () => {
        if (heldScrollOffset === 0 || !heightManager.viewportElement) return
        const target = Math.round(clampValue(readScrollOffset(), 0, currentMaxScrollTop()))
        syncScrollTop(target)
        // Until Svelte removes the hold transform the scroll extent is still
        // short by the held amount, so a write near the end can clamp. Write
        // again once the extent is back, still before paint.
        tick().then(() => {
            if (!heightManager.viewportElement || programmaticScrollDepth > 0) return
            if (heldScrollOffset !== 0 || heightManager.scrollTop !== target) return
            if (Math.abs(axis.getScrollOffset(heightManager.viewport) - target) > 1) {
                syncScrollTop(target)
            }
        })
    }

    const endWheelHold = () => {
        if (wheelHoldTimer !== null) clearTimeout(wheelHoldTimer)
        wheelHoldTimer = null
        flushHeldScroll()
    }

    const extendWheelHold = () => {
        if (wheelHoldTimer !== null) clearTimeout(wheelHoldTimer)
        wheelHoldTimer = setTimeout(endWheelHold, WHEEL_HOLD_MS)
    }

    // A held list has run out of element to scroll before it ran out of
    // rows (or the reverse). Wheel input that never pauses would park the
    // reader there, so the hold is written early.
    const flushHoldAtStart = () => {
        if (!heightManager.viewportElement) return
        if (isHeldPastStart(axis.getScrollOffset(heightManager.viewport), heldScrollOffset)) {
            flushHeldScroll()
        }
    }

    const handleWheel = () => {
        extendWheelHold()
        // At the start the element no longer moves, so no scroll event comes.
        flushHoldAtStart()
    }

    $effect(() => {
        const viewport = heightManager.viewportElement
        if (!BROWSER || !viewport) return
        // Passive: the hold only watches the wheel, it never cancels it.
        viewport.addEventListener('wheel', handleWheel, { passive: true })
        return () => {
            viewport.removeEventListener('wheel', handleWheel)
            if (wheelHoldTimer !== null) clearTimeout(wheelHoldTimer)
            wheelHoldTimer = null
        }
    })

    /**
     * Keyboard scrolling for the focusable viewport (issue #414). Native
     * keyboard scrolling of an overflow div is engine-dependent (Safari
     * does not even focus it), so the component owns the standard scroll
     * keys itself — the key→target math lives in
     * {@link calculateKeyboardScrollTarget}. Only fires when the viewport
     * itself is focused — keys pressed inside interactive item content
     * (buttons, inputs) keep their native behavior.
     */
    const handleViewportKeydown = (event: KeyboardEvent) => {
        if (event.target !== event.currentTarget) return
        if (event.ctrlKey || event.metaKey || event.altKey) return
        if (!heightManager.viewportElement) return
        // Gate BEFORE the layout reads below: unhandled keys must not force
        // a reflow on every press.
        if (!axis.isScrollKey(event.key)) return

        // The key math reads the element's own offset and extent.
        endWheelHold()
        const viewport = heightManager.viewport
        const target = calculateKeyboardScrollTarget({
            key: event.key,
            shiftKey: event.shiftKey,
            scrollTop: axis.getScrollOffset(viewport),
            clientHeight: axis.getViewportSize(viewport),
            scrollHeight: axis.getScrollSize(viewport)
        })
        if (target === null) return
        event.preventDefault()
        pendingAnchorCorrection = null
        // User input supersedes a programmatic scroll() the same way a newer
        // scroll() call would — abort it so its completion machinery cannot
        // re-assert a stale target over the keyboard position.
        scrollAbortController?.abort()
        syncScrollTop(target, true)
    }

    // Counts in-flight programmatic scroll() waits. Anchor preservation must
    // not write scrollTop while one is animating: a scrollTop write cancels
    // an in-progress smooth scroll, and scroll() re-verifies its own target
    // when it lands anyway. A counter (not a boolean) because a new scroll()
    // aborts the previous one whose teardown settles asynchronously.
    let programmaticScrollDepth = 0

    /**
     * Captures the visual anchor before a measurement correction mutates the
     * height cache: the first rendered item whose bottom edge sits below the
     * viewport's top edge, and its current cache offset.
     *
     * Estimate corrections shift all content below the measured item by the
     * full estimate error. Restoring this anchor's position after the
     * correction (see {@link restoreViewportAnchor}) makes the correction
     * invisible mid-list — the at-bottom path keeps its own end-stable
     * correction instead (issue #413).
     *
     * The anchor is recorded as a cache offset, not a DOM measurement: a
     * large correction batch can shift offsets so far that the re-render
     * unmounts the anchor element entirely, so a DOM-based restore would
     * silently bail exactly when the jump is worst.
     */
    type ViewportAnchor =
        | { kind: 'bottom' }
        | { kind: 'item'; index: number; oldOffset: number }
        | { kind: 'physical'; oldOffset: number; newOffset: number }

    // Computed on demand, not hoisted: callers read it at different times
    // relative to the cache mutation (pre- vs post-correction totals).
    const currentMaxScrollTop = () =>
        contentGeometry(headerSize, heightManager.totalHeight, footerSize, height || 0).maxOffset

    const canAnchorViewport = () =>
        heightManager.isReady && !orientationTransitioning && programmaticScrollDepth === 0

    // End intent lasts only through the current layout flush. A second geometry
    // change must see it even when the first DOM write hit the old scroll extent.
    let pendingAnchorCorrection: { kind: ViewportAnchor['kind']; applied: number } | null = null
    const hasPendingEndAnchor = () =>
        pendingAnchorCorrection?.kind === 'bottom' &&
        Math.abs(readScrollOffset() - pendingAnchorCorrection.applied) <= 1

    // Within a few px of the bottom — where a scroll-to-bottom lands.
    const isPinnedToEnd = () => Math.abs(readScrollOffset() - currentMaxScrollTop()) <= 2

    /** Index of the first rendered item at or below the viewport's top edge. */
    const findViewportAnchorIndex = (): number | null => {
        const element = findViewportAnchorElement(
            itemElements,
            axis,
            heightManager.viewport.getBoundingClientRect()
        )
        if (!element) return null
        const index = parseInt(element.dataset.originalIndex || '-1', 10)
        return index < 0 ? null : index
    }

    const cacheOffsetForIndex = (index: number) =>
        getScrollOffsetForIndex(
            heightManager.getHeightCache(),
            heightManager.averageHeight,
            index,
            heightManager.getBlockSums()
        )

    const captureViewportAnchor = (): ViewportAnchor | null => {
        if (!canAnchorViewport()) return null
        // Exactly at the bottom, corrections must be END-stable: keep the
        // view pinned to the bottom rather than pinning the top edge.
        // Skipping compensation here is not an option — an uncompensated
        // at-bottom batch leaves scroll state inconsistent with the new
        // totals, and the first scroll step away from the bottom then paints
        // the difference as a jump.
        if (hasPendingEndAnchor() || isPinnedToEnd()) return { kind: 'bottom' }
        const index = findViewportAnchorIndex()
        if (index === null) return null
        return { kind: 'item', index, oldOffset: cacheOffsetForIndex(index) }
    }

    /**
     * Captures the anchor for a keyed mutation that moves items to new
     * indexes (prepend, trim, insert, reorder). Must run BEFORE the DOM
     * re-renders and before the cache is reconciled: the anchor is found in
     * the pre-mutation DOM, its offset comes from the pre-mutation cache, and
     * its index is re-targeted at wherever its key lands afterwards — so
     * {@link restoreViewportAnchor} holds the same ITEM still, not the same
     * index. When the anchor itself was removed, its surviving neighbour
     * takes its place (see {@link resolveKeyedAnchorIndex}).
     *
     * Edge positions keep their own meaning instead of an item anchor:
     * - At the start nothing is anchored, so content added above shows
     *   (the platform's scroll anchoring makes the same exception).
     * - At the end the view stays pinned to the end, so a list trimmed and
     *   appended in one update keeps following its newest items. Infinite
     *   loaders are excluded: their end is a loading edge, and re-pinning to
     *   it after each page would skip the page and request the next.
     */
    const captureKeyedMutationAnchor = (
        previousKeys: readonly (string | number)[],
        currentIndexes: ReadonlyMap<string | number, number>
    ): ViewportAnchor | null => {
        if (!canAnchorViewport()) return null
        if (readScrollOffset() <= 0) return null
        if (!onLoadMore && (hasPendingEndAnchor() || isPinnedToEnd())) return { kind: 'bottom' }
        const anchorIndex = findViewportAnchorIndex()
        if (anchorIndex === null) return null
        const index = resolveKeyedAnchorIndex(previousKeys, currentIndexes, anchorIndex)
        if (index === null) return null
        return { kind: 'item', index, oldOffset: cacheOffsetForIndex(anchorIndex) }
    }

    /**
     * Restores the anchor captured by {@link captureViewportAnchor} after the
     * cache mutation: the anchor's offset drift is applied to scrollTop so
     * the anchor keeps its painted position through the correction.
     *
     * The reactive scrollTop state is set synchronously so the same flush
     * derives the visible range from consistent scrollTop + offsets (no
     * transient wrong-window render); the viewport DOM write is deferred to
     * post-tick — still pre-paint — because the element's scrollHeight only
     * reflects the new totals after the flush, and an early write would
     * clamp against the stale height.
     */
    const restoreViewportAnchor = (anchor: ViewportAnchor) => {
        if (!heightManager.viewportElement) return
        if (programmaticScrollDepth > 0) return
        // Pure cache math, deliberately NOT DOM-measured: by the time the
        // ResizeObserver fires, freshly mounted items already sit in the DOM
        // at their real heights — the lurch has already happened in layout —
        // so any painted position read here is polluted by the very shift we
        // are hiding. The last stable frame's geometry is reconstructible
        // from the old cache instead, which is what anchor.oldOffset
        // captured. maxScrollTop likewise comes from the NEW totals (cache
        // math) — the element's scrollHeight is stale until the flush.
        const target = resolveAnchorScrollTarget(
            anchor.kind === 'bottom'
                ? anchor
                : anchor.kind === 'physical'
                  ? {
                        kind: 'item' as const,
                        oldOffset: anchor.oldOffset,
                        newOffset: anchor.newOffset
                    }
                  : {
                        kind: 'item',
                        oldOffset: anchor.oldOffset,
                        newOffset: getScrollOffsetForIndex(
                            heightManager.getHeightCache(),
                            heightManager.averageHeight,
                            anchor.index,
                            heightManager.getBlockSums()
                        )
                    },
            readScrollOffset(),
            currentMaxScrollTop()
        )
        if (target === null) return
        // End-pinned corrections are written at once: the hold has no rows
        // to show below the end, and following the end is the point.
        if (anchor.kind !== 'bottom' && wheelHoldTimer !== null) {
            pendingAnchorCorrection = null
            heldScrollOffset = target - axis.getScrollOffset(heightManager.viewport)
            heightManager.scrollTop = target
            flushHoldAtStart()
            return
        }
        syncScrollTop(target, true)
        const correction = {
            kind: anchor.kind,
            applied: readScrollOffset()
        }
        pendingAnchorCorrection = correction
        // Every restore supersedes its predecessor, including successful writes.
        // Bottom targets are computed again after the flush: another measurement
        // in this flush can shrink or grow the extent after this restore ran.
        tick().then(() => {
            if (pendingAnchorCorrection !== correction) return
            pendingAnchorCorrection = null
            if (!heightManager.viewportElement || !canAnchorViewport()) return
            if (Math.abs(readScrollOffset() - correction.applied) > 1) return
            if (anchor.kind === 'bottom') {
                syncScrollTop(currentMaxScrollTop(), true)
            } else if (Math.abs(correction.applied - target) > 1) {
                syncScrollTop(Math.min(target, currentMaxScrollTop()), true)
            }
        })
    }

    let nonItemScrollRemainder = 0

    // Non-item measurements have their own coordinate boundary and never enter
    // the row manager. Capture the previous physical geometry before replacing it.
    const updateNonItemSizes = (nextHeader: number, nextFooter: number) => {
        if (nextHeader === headerSize && nextFooter === footerSize) return
        const oldHeader = headerSize
        let anchor: ViewportAnchor | null = null
        if (!canAnchorViewport()) nonItemScrollRemainder = 0
        if (canAnchorViewport()) {
            const offset = readScrollOffset()
            if (offset <= 0) {
                nonItemScrollRemainder = 0
                anchor = { kind: 'physical', oldOffset: 0, newOffset: 0 }
            } else if (hasPendingEndAnchor() || isPinnedToEnd()) {
                nonItemScrollRemainder = 0
                anchor = { kind: 'bottom' }
            } else {
                const rect = heightManager.viewport.getBoundingClientRect()
                const visible = itemElements.some((element) => {
                    if (!element?.isConnected) return false
                    const row = element.getBoundingClientRect()
                    return (
                        axis.getEnd(row) > axis.getStart(rect) &&
                        axis.getStart(row) < axis.getEnd(rect)
                    )
                })
                if (visible) {
                    const correction = accumulateResizeOffset(
                        offset,
                        nextHeader - oldHeader,
                        nonItemScrollRemainder,
                        contentGeometry(
                            nextHeader,
                            heightManager.totalHeight,
                            nextFooter,
                            height || 0
                        ).maxOffset
                    )
                    nonItemScrollRemainder = correction.remainder
                    anchor = { kind: 'physical', oldOffset: offset, newOffset: correction.target }
                } else {
                    nonItemScrollRemainder = 0
                    anchor = { kind: 'physical', oldOffset: 0, newOffset: 0 }
                }
            }
        }
        headerSize = nextHeader
        footerSize = nextFooter
        lastVisibleRange = null
        if (anchor) {
            // With no visible row preserve/clamp the physical position. Start
            // wins over end for content that did not previously overflow.
            if (
                anchor.kind === 'physical' &&
                anchor.oldOffset === 0 &&
                anchor.newOffset === 0 &&
                heightManager.viewportElement
            ) {
                const offset = readScrollOffset()
                anchor.newOffset = Math.min(offset, currentMaxScrollTop()) - offset
            }
            restoreViewportAnchor(anchor)
        }
    }

    const measureNonItemContent = () => {
        if (!BROWSER) return
        updateNonItemSizes(
            header && headerElement ? axis.getSize(headerElement.getBoundingClientRect()) : 0,
            footer && footerElement ? axis.getSize(footerElement.getBoundingClientRect()) : 0
        )
    }

    // Measure binding/removal after keyed pre-effects have restored their row
    // anchor. Rows still use the previous leading extent until this update,
    // so simultaneous snippet removal and reorder cannot change the captured key.
    $effect(() => {
        const leading = headerElement
        const trailing = footerElement
        const currentOrientation = activeOrientation
        if (!BROWSER) return
        untrack(() => {
            // Force an axis re-read even when the border box itself did not resize.
            void currentOrientation
            measureNonItemContent()
        })
        const observer = new ResizeObserver(() => untrack(measureNonItemContent))
        if (leading) observer.observe(leading, { box: 'border-box' })
        if (trailing) observer.observe(trailing, { box: 'border-box' })
        return () => observer.disconnect()
    })

    const assertUniqueItemKeys = (keys: readonly (string | number)[]) => {
        // Plain Set on purpose: a SvelteSet creates a reactive source per key,
        // and in dev each source captures a stack trace — ~10s of main-thread
        // stall for a 10k-item list before hydration can finish.
        // eslint-disable-next-line svelte/prefer-svelte-reactivity -- transient validation, never observed by Svelte
        const seen = new Set<string | number>()
        for (const key of keys) {
            if (seen.has(key)) {
                throw new Error(`SvelteVirtualList: duplicate itemKey value "${String(key)}"`)
            }
            seen.add(key)
        }
    }

    const itemIdentities = $derived.by(() => {
        if (!itemKey) return null
        const keys = items.map(itemKey)
        if (DEV) assertUniqueItemKeys(keys)
        else if (debug) {
            try {
                assertUniqueItemKeys(keys)
            } catch (error) {
                console.warn(error)
            }
        }
        return keys
    })

    // Keep the manager synchronized with item identity as well as length. A
    // shared prefix is the O(1) append/suffix-removal path; all ambiguous
    // unkeyed mutations discard measurements rather than applying stale sizes.
    const reconcileItems = (currentItems: TItem[], currentKeys: (string | number)[] | null) => {
        let unchanged = false
        if (!hasReconciledItems) {
            heightManager.updateItemLength(currentItems.length)
        } else if (currentKeys && previousKeys) {
            const sharesPrefix = previousKeys.every((key, index) => currentKeys[index] === key)
            const hasIdenticalKeys = sharesPrefix && currentKeys.length === previousKeys.length
            const isAppendOnly = sharesPrefix && currentKeys.length >= previousKeys.length
            if (hasIdenticalKeys) {
                // Measurements and length are already synchronized.
                unchanged = true
            } else if (isAppendOnly) heightManager.updateItemLength(currentItems.length)
            else {
                const currentIndexes = buildKeyIndex(currentKeys)
                const anchor = captureKeyedMutationAnchor(previousKeys, currentIndexes)
                heightManager.reconcileItemKeys(previousKeys, currentKeys, currentIndexes)
                // Offsets moved under the same indexes: the visible-range
                // memo must not serve the pre-mutation window for a small
                // compensating scroll delta.
                lastVisibleRange = null
                if (anchor) restoreViewportAnchor(anchor)
            }
        } else if (!currentKeys && !previousKeys) {
            const commonLength = Math.min(previousItems.length, currentItems.length)
            let hasStablePrefix = true
            for (let index = 0; index < commonLength; index += 1) {
                if (previousItems[index] !== currentItems[index]) {
                    hasStablePrefix = false
                    break
                }
            }

            if (hasStablePrefix) {
                unchanged = currentItems.length === previousItems.length
                heightManager.updateItemLength(currentItems.length)
            } else {
                const anchor = captureViewportAnchor()
                heightManager.reset()
                heightManager.updateItemLength(currentItems.length)
                if (anchor) restoreViewportAnchor(anchor)
            }
        } else {
            const anchor = captureViewportAnchor()
            heightManager.reset()
            heightManager.updateItemLength(currentItems.length)
            if (anchor) restoreViewportAnchor(anchor)
        }

        if (!unchanged) itemsRevision += 1
        previousItems = currentKeys ? [] : currentItems.slice()
        previousKeys = currentKeys
        hasReconciledItems = true
    }

    // Runs BEFORE the DOM updates: anchors are captured from the rendered
    // pre-mutation list, and the render that follows derives its window from
    // the reconciled cache and restored scroll position in one pass — a
    // post-render effect would first render the new items through the old
    // cache. Untracked so only the items themselves re-run it.
    $effect.pre(() => {
        const currentItems = items
        const currentKeys = itemIdentities
        untrack(() => reconcileItems(currentItems, currentKeys))
    })

    // Keep the estimate for unmeasured items synchronized with its reactive
    // prop. Invalid estimates are ignored so runtime updates cannot poison
    // total-size and scroll calculations; the last positive finite value
    // remains active.
    $effect(() => {
        const nextEstimatedHeight = defaultEstimatedItemSize ?? defaultEstimatedItemHeight ?? 40
        if (!Number.isFinite(nextEstimatedHeight) || nextEstimatedHeight <= 0) return
        if (nextEstimatedHeight === heightManager.itemHeight) return

        const anchor = captureViewportAnchor()
        heightManager.updateEstimatedHeight(nextEstimatedHeight)
        // Anchor restoration and content geometry must observe the new total
        // in the same reactive turn rather than waiting for the scheduler.
        heightManager.flushDerivedHeights()
        lastVisibleRange = null
        if (anchor) restoreViewportAnchor(anchor)
    })

    // Where the list stood when the last load added nothing: the items
    // revision and the range end. Plain `let`, not $state: only the effect
    // below reads it, and it re-runs on the isLoadingMore reset that follows
    // every write.
    let loadStall: { revision: number; end: number } | null = null

    // Infinite scroll: trigger onLoadMore when approaching end of list
    $effect(() => {
        if (!BROWSER || !onLoadMore) return
        // hasMore going false ends any stall, so toggling it back on is an
        // explicit retry.
        if (!hasMore) {
            loadStall = null
            return
        }
        if (isLoadingMore) return

        const range = visibleItems
        // Also covers short lists: with items.length < loadMoreThreshold the
        // right side is negative, so any range.end qualifies and more data
        // loads until the list can fill the viewport.
        const atLoadingEdge = range.end >= items.length - loadMoreThreshold
        // Leaving the edge ends a stall: scrolling back to it is a retry.
        if (!atLoadingEdge) {
            loadStall = null
            return
        }

        // A load that added nothing (an empty page, a failed request) leaves
        // the range where it was, so asking again at once would repeat
        // forever — a microtask loop that freezes the page for a sync or fast
        // loader. Wait until the items change or the range moves.
        if (loadStall && loadStall.revision === itemsRevision && loadStall.end === range.end) {
            return
        }
        loadStall = null

        const requestedRevision = itemsRevision
        isLoadingMore = true
        Promise.resolve(onLoadMore()).finally(() => {
            // Unchanged revision: the load added nothing. If the items effect
            // has not run yet, it bumps the revision before this effect's
            // next pass, which then asks again as it should.
            if (itemsRevision === requestedRevision) {
                loadStall = { revision: requestedRevision, end: range.end }
            }
            isLoadingMore = false
        })
    })

    /**
     * CRITICAL: O(1) Reactive Total Height Calculation
     * ===============================================
     *
     * Uses ReactiveListManager for O(1) height calculations instead of O(n) loops.
     *
     * Problem with Previous O(n) Approach:
     * - Looped through ALL items on every reactive update
     * - Used simple: items.length * calculatedItemHeight
     * - When 1 item changes from 20px to 100px in 10,000 items:
     *   - calculatedItemHeight jumps from 20 to 22.35 (+2.35px)
     *   - Total height jumps from 200,000px to 223,500px (+23,500px!)
     *   - This 23,500px error caused massive scroll position overshoots
     *
     * Solution with ReactiveListManager:
     * - O(1) reactive calculations using incremental updates
     * - Uses actual measured heights from heightCache where available
     * - Only estimates heights for items that haven't been measured yet
     * - Processes only dirty/changed heights instead of all items
     *
     * Example with O(1) Approach:
     * - 20 items measured: 19 × 20px + 1 × 100px = 460px measured
     * - 9,980 unmeasured: 9,980 × 23px (avg of measured) = 229,540px estimated
     * - Total: 460px + 229,540px = 230,000px (only +30,000px vs +23,500px error)
     * - Much smaller error that doesn't cause massive scroll jumps
     * - Updates incrementally using processDirtyHeights() instead of recalculating all
     *
     * This getter is reactive and updates whenever heightManager's internal state changes.
     * Used by scroll corrections and maxScrollTop calculations.
     */
    const rowTotal = $derived(heightManager.totalHeight)
    const geometry = $derived(contentGeometry(headerSize, rowTotal, footerSize, height || 0))
    const totalHeight = $derived(geometry.total)

    let lastVisibleRange: SvelteVirtualListPreviousVisibleRange | null = null

    function updateDebugTailDistance() {
        if (!heightManager.viewportElement) return
        const last = heightManager.viewport.querySelector(
            `[data-original-index="${items.length - 1}"]`
        ) as HTMLElement | null
        if (!last) return
        const v = heightManager.viewport.getBoundingClientRect()
        const r = last.getBoundingClientRect()
        const bottomDistance = Math.round(Math.abs(axis.getEnd(r) - axis.getEnd(v)))
        if (INTERNAL_DEBUG) {
            console.info('[SVL] bottomDistance(px):', bottomDistance)
        }
    }

    // no UI export; rely on console logs when debug=true

    /**
     * Sync the internal viewport height from the container's laid-out size.
     * The render window (visible range, buffers, max-scroll math) is derived
     * from this value, so it must track the container through resizes.
     */
    const syncContainerHeight = () => {
        if (!heightManager.isReady) return
        const h = axis.getSize(heightManager.container.getBoundingClientRect())
        if (!Number.isFinite(h) || h <= 0 || h === height) return
        height = h
        // The visible-range memo reuses the cached range for small nonzero
        // scroll deltas without consulting height — drop it so a resize can
        // never be served a window sized for the old height.
        lastVisibleRange = null
    }

    // Re-sync when the container element (re)binds. Not a continuous poll:
    // getBoundingClientRect is not reactive, so this effect's only reactive
    // dependencies are the manager's element bindings. Ongoing resizes are
    // the container ResizeObserver's job.
    $effect(() => {
        if (BROWSER) syncContainerHeight()
    })

    /**
     * Calculates the range of items that should be rendered based on current scroll position.
     *
     * This derived calculation determines which items should be visible in the viewport,
     * including the buffer zone. It takes into account:
     * - Current scroll position
     * - Viewport height
     * - Item height estimates
     * - Buffer size
     *
     * @example
     * ```typescript
     * const range = visibleItems
     * console.info(`Rendering items from ${range.start} to ${range.end}`)
     * ```
     *
     * @returns {SvelteVirtualListPreviousVisibleRange} Object containing start and end indices of visible items
     */
    const visibleItems = $derived.by((): SvelteVirtualListPreviousVisibleRange => {
        if (!items.length) return { start: 0, end: 0 } as SvelteVirtualListPreviousVisibleRange
        const projected = projectRowViewport(
            heightManager.scrollTop,
            height || 0,
            headerSize,
            rowTotal
        )
        // Read both non-item dimensions so their changes invalidate this derived window.
        void footerSize

        // Scroll delta threshold optimization: skip recalculation if scroll delta is less than
        // half the average item height and we have a cached range. This reduces unnecessary
        // calculations during smooth scrolling.
        // Note: We use lastProcessedScrollTop read-only here; it's updated in the scroll handler
        {
            const scrollDelta = Math.abs(heightManager.scrollTop - lastProcessedScrollTop)
            const threshold = heightManager.averageHeight * 0.5
            if (lastVisibleRange && scrollDelta < threshold && scrollDelta > 0) {
                // Reuse cached range for small scroll movements
                return lastVisibleRange
            }
        }

        lastVisibleRange = calculateVisibleRange({
            scrollTop: projected.start,
            viewportHeight: projected.size,
            itemHeight: heightManager.averageHeight,
            totalItems: items.length,
            bufferSize,
            totalContentHeight: rowTotal,
            heightCache: heightManager.getHeightCache(),
            blockSums: heightManager.getBlockSums()
        })

        return lastVisibleRange
    })

    /**
     * Computed content height for the virtual list.
     * Uses the maximum of container height and total content height to ensure
     * proper scrolling behavior.
     */
    const contentHeight = $derived(geometry.laidOut)

    /**
     * Computed transform Y value for positioning the visible items.
     * Extracted from inline IIFE for better performance and readability.
     */
    const transformY = $derived.by(() => {
        const visibleRange = visibleItems

        // Use precise offset using measured heights when available.
        return (
            headerSize +
            Math.round(
                calculateTransformY(
                    items.length,
                    visibleRange.start,
                    heightManager.averageHeight,
                    heightManager.getHeightCache(),
                    heightManager.getBlockSums()
                )
            )
        )
    })

    const displayItems = $derived.by(() => {
        const visibleRange = visibleItems
        const slice = items.slice(visibleRange.start, visibleRange.end)

        return slice.map((item, sliceIndex) => ({
            item,
            originalIndex: visibleRange.start + sliceIndex,
            sliceIndex
        }))
    })

    /**
     * Handles scroll events in the viewport using requestAnimationFrame for performance.
     *
     * This function debounces scroll events and updates the scrollTop state only when
     * necessary to prevent excessive re-renders. It uses RAF scheduling to ensure
     * smooth scrolling performance.
     *
     * Implementation details:
     * - Updates scrollTop state through RAF scheduling
     * - Browser-only functionality
     *
     * @example
     * ```svelte
     * <div onscroll={handleScroll}>
     *   <!-- scrollable content -->
     * </div>
     * ```
     *
     * @returns {void}
     */
    const handleScroll = () => {
        if (!BROWSER || !heightManager.viewportElement) return
        // A wheel tick can keep animating after its last wheel event.
        if (wheelHoldTimer !== null) extendWheelHold()

        rafSchedule(() => {
            flushHoldAtStart()
            const current = readScrollOffset()
            heightManager.scrollTop = current
            // Update last processed scroll position for delta threshold optimization
            // Only update when we actually process a scroll (i.e., recalculate visible range)
            const scrollDelta = Math.abs(current - lastProcessedScrollTop)
            const threshold = heightManager.averageHeight * 0.5
            if (scrollDelta >= threshold || lastVisibleRange === null) {
                lastProcessedScrollTop = current
            }
            if (INTERNAL_DEBUG) updateDebugTailDistance()
            if (INTERNAL_DEBUG) {
                const vr = visibleItems
                log('[SVL] scroll', {
                    scrollTop: heightManager.scrollTop,
                    height,
                    totalHeight: totalHeight,
                    averageItemHeight: heightManager.averageHeight,
                    visibleRange: vr
                })
            }
        })
    }

    // Create itemResizeObserver immediately when in browser
    if (BROWSER) {
        // Watch for individual item size changes.
        //
        // Runs SYNCHRONOUSLY in the ResizeObserver callback — post-layout,
        // pre-paint — so a measurement (including an item's very first, on
        // mount) and its scroll compensation land in the frame the size
        // change would have painted. The previous pipeline (rAF batch →
        // debounce → setTimeout) compensated 1-2 frames late: a 700px item
        // mounting against a ~300px estimate painted a ~400px lurch before
        // the correction arrived (issue #413).
        itemResizeObserver = new ResizeObserver((entries) => {
            const changes = collectPitchChanges(
                entries.map((entry) => entry.target as HTMLElement),
                heightManager.getHeightCache(),
                undefined,
                axis
            )
            if (changes.length === 0) return
            log('item-resize-sync', { changes: changes.length })

            const anchor = captureViewportAnchor()
            heightManager.processDirtyHeights(changes)
            // Derived totals normally recompute next frame; the anchor math
            // and this frame's contentHeight need them now.
            heightManager.flushDerivedHeights()
            if (anchor) restoreViewportAnchor(anchor)
        })
    }

    // Setup and cleanup
    onMount(() => {
        if (BROWSER) {
            log('onMount-enter', { items: items.length })

            // Watch for container size changes (#416). Initial sizing comes
            // from the element-binding $effect plus the observer's mandatory
            // initial delivery; syncContainerHeight gates on isReady itself.
            resizeObserver = new ResizeObserver(() => {
                log('container-resize')
                syncContainerHeight()
            })

            // If the container is somehow not bound by mount, resizes are
            // never observed — same silent-drop shape as the initialized
            // gate this fix removed. In practice bind:this runs before
            // onMount; log loudly if that assumption ever breaks.
            if (heightManager.isReady) {
                resizeObserver.observe(heightManager.container)
            } else {
                log('container-resize-unobserved', 'container not bound at mount')
            }

            // A mid-scroll refresh can hand us a viewport whose offset the
            // browser already restored onto the SSR DOM (Firefox does this
            // before hydration, so the restore's scroll event fired before
            // our listener attached). Adopt the pre-existing offset so the
            // rendered window matches where the viewport actually sits
            // (issue #427).
            if (heightManager.viewportElement && readScrollOffset() !== heightManager.scrollTop) {
                handleScroll()
            }

            // Cleanup on component destruction
            return () => {
                pendingAnchorCorrection = null
                if (resizeObserver) {
                    resizeObserver.disconnect()
                }
                if (itemResizeObserver) {
                    itemResizeObserver.disconnect()
                }
                // Abort any pending scroll wait so its timers/listeners are torn down.
                scrollAbortController?.abort()
            }
        }
    })

    // Add the effect in the script section
    $effect(() => {
        if (INTERNAL_DEBUG) {
            prevVisibleRange = visibleItems
            prevHeight = heightManager.averageHeight
        }
    })

    let previousDebugGeometry: { total: number; atTop: boolean; atBottom: boolean } | null = null

    // Call debugFunction in an effect to avoid state_unsafe_mutation when
    // the callback writes to $state (which is forbidden during render effects)
    $effect(() => {
        if (!debug) return
        const currentVisibleRange = visibleItems
        const currentDebugGeometry = {
            total: totalHeight,
            atTop: heightManager.scrollTop <= 1,
            atBottom: heightManager.scrollTop >= totalHeight - (height || 0) - 1
        }
        if (
            previousDebugGeometry?.total === currentDebugGeometry.total &&
            previousDebugGeometry.atTop === currentDebugGeometry.atTop &&
            previousDebugGeometry.atBottom === currentDebugGeometry.atBottom &&
            !shouldShowDebugInfo(
                prevVisibleRange,
                currentVisibleRange,
                prevHeight,
                heightManager.averageHeight
            )
        )
            return

        previousDebugGeometry = currentDebugGeometry
        const info = createDebugInfo(
            currentVisibleRange,
            items.length,
            Object.keys(heightManager.getHeightCache()).length,
            heightManager.averageHeight,
            heightManager.scrollTop,
            height || 0,
            totalHeight
        )

        if (debugFunction) {
            debugFunction(info)
        } else {
            console.info('Virtual List Debug:', info)
        }
    })

    // Public range/scroll-edge callback. Mirrors the debug effect's shape but
    // delivers a trimmed, first-class payload (no debug gating, no console
    // noise). lastRangeInfo is a plain `let` — NOT $state — because writing
    // $state inside an effect that also reads it would loop.
    let lastRangeInfo: SvelteVirtualListRangeInfo | null = null

    $effect(() => {
        if (!onRangeChange) return
        const range = visibleItems
        const viewportHeight = height || 0
        // atTop/atBottom math intentionally matches createDebugInfo
        // (virtualListDebug.ts) so the two channels can never disagree.
        const atTop = heightManager.scrollTop <= 1
        const atBottom = heightManager.scrollTop >= totalHeight - viewportHeight - 1
        if (
            lastRangeInfo &&
            lastRangeInfo.start === range.start &&
            lastRangeInfo.end === range.end &&
            lastRangeInfo.atTop === atTop &&
            lastRangeInfo.atBottom === atBottom
        )
            return
        lastRangeInfo = { start: range.start, end: range.end, atTop, atBottom }
        onRangeChange(lastRangeInfo)
    })

    /**
     * Scrolls the virtual list to the item at the given index.
     *
     * @deprecated This function is deprecated and will be removed in a future version.
     * Use the new scroll method from the component instance instead.
     *
     * @function scrollToIndex
     * @param index The index of the item to scroll to.
     * @param smoothScroll (default: true) Whether to use smooth scrolling.
     * @param shouldThrowOnBounds (default: true) Whether to throw an error if the index is out of bounds.
     *
     * @example
     * // Svelte usage:
     * // In your <script> block:
     * import SvelteVirtualList from '@humanspeak/svelte-virtual-list';
     * let virtualList;
     * const items = Array.from({ length: 10000 }, (_, i) => ({ id: i, text: `Item ${i}` }));
     *
     * // In your markup:
     * <button onclick={() => virtualList.scrollToIndex(5000)}>
     *    Scroll to 5000
     * </button>
     * <SvelteVirtualList {items} bind:this={virtualList}>
     *   {#snippet renderItem(item)}
     *     <div>{item.text}</div>
     *   {/snippet}
     * </SvelteVirtualList>
     *
     * @returns {Promise<void>} Promise that resolves when scrolling is complete
     * @throws {Error} If the index is out of bounds and shouldThrowOnBounds is true
     */
    export const scrollToIndex = (
        index: number,
        smoothScroll = true,
        shouldThrowOnBounds = true
    ): Promise<void> => {
        // Deprecation warning
        console.warn(
            'SvelteVirtualList: scrollToIndex is deprecated and will be removed in a future version. ' +
                'Use the new scroll method from the component instance instead.'
        )

        // Call the new scroll function with the provided parameters
        return scroll({ index, smoothScroll, shouldThrowOnBounds })
    }

    const executeScrollToTarget = (
        scrollTarget: number,
        smoothScroll: boolean,
        signal: AbortSignal,
        resolve: () => void,
        reject: (_reason?: unknown) => void
    ) => {
        // Suspend anchor preservation while this scroll animates — a
        // scrollTop write would cancel the smooth scroll mid-flight.
        pendingAnchorCorrection = null
        // The command takes over from the wheel: write the hold first so the
        // scroll starts from, and lands in, the element's own coordinates.
        endWheelHold()
        programmaticScrollDepth++

        // `auto` follows the viewport's computed `scroll-behavior`; use
        // `instant` so smoothScroll: false cannot be overridden by page CSS.
        axis.scrollTo(heightManager.viewport, scrollTarget, smoothScroll ? 'smooth' : 'instant')

        // Update scrollTop state in next frame to avoid synchronous re-renders
        requestAnimationFrame(() => {
            // Superseded by a newer programmatic scroll or keyboard input: don't
            // clobber the newer position with this scroll's stale target.
            if (signal.aborted) return
            heightManager.scrollTop = scrollTarget
            if (INTERNAL_DEBUG && heightManager.viewportElement) {
                const domMax = Math.max(
                    0,
                    axis.getScrollSize(heightManager.viewport) -
                        axis.getViewportSize(heightManager.viewport)
                )
                console.info('[SVL] scroll-after-call', {
                    scrollTop: heightManager.scrollTop,
                    domMaxScrollTop: domMax
                })
            }
        })

        // Resolve only once the scroll has visually finished AND the virtual
        // list has re-rendered for the new position.
        waitForScrollEnd(
            heightManager.viewport,
            scrollTarget,
            smoothScroll,
            signal,
            axis.getScrollOffset
        )
            .then(async () => {
                await tick()
                resolve()
            }, reject)
            .finally(() => {
                programmaticScrollDepth = Math.max(0, programmaticScrollDepth - 1)
            })
    }

    /**
     * Scrolls the virtual list to the item at the given index using a type-based options approach.
     *
     * @function scroll
     * @param options Configuration options for scrolling behavior.
     *
     * @example
     * // Svelte usage:
     * // In your <script> block:
     *   import SvelteVirtualList from '$lib/index.js';
     *   let virtualList;
     *   const items = Array.from({ length: 10000 }, (_, i) => ({ id: i, text: `Item ${i}` }));
     *
     * <button onclick={() => virtualList.scroll({ index: 5000 })}>
     *   Scroll to 5000
     * </button>
     * <SvelteVirtualList {items} bind:this={virtualList}>
     *   {#snippet renderItem(item)}
     *     <div>{item.text}</div>
     *   {/snippet}
     * </SvelteVirtualList>
     *
     * @returns {Promise<void>} Promise that resolves when scrolling is complete
     * @throws {Error} If the index is out of bounds and shouldThrowOnBounds is true
     */
    export const scroll = (options: SvelteVirtualListScrollOptions): Promise<void> => {
        const { index, smoothScroll, shouldThrowOnBounds, align } = {
            ...DEFAULT_SCROLL_OPTIONS,
            ...options
        }

        // Cancel any scroll wait still in progress so its promise can't resolve
        // against a stale target, and start a fresh cancellation scope.
        scrollAbortController?.abort()
        const abortController = new AbortController()
        scrollAbortController = abortController
        const { signal } = abortController

        return new Promise<void>((resolve, reject) => {
            if (!items.length) {
                resolve()
                return
            }

            // Viewport not mounted yet: retry on the next tick and chain the result.
            if (!heightManager.viewportElement) {
                tick().then(() => {
                    // A newer scroll() may have superseded this one while we waited;
                    // bail out instead of re-invoking and clobbering the newer target.
                    if (signal.aborted) {
                        resolve()
                        return
                    }
                    if (!heightManager.viewportElement) {
                        resolve()
                        return
                    }
                    scroll({ index, smoothScroll, shouldThrowOnBounds, align }).then(
                        resolve,
                        reject
                    )
                })
                return
            }

            // Bounds checking
            let targetIndex = index
            if (targetIndex < 0 || targetIndex >= items.length) {
                if (shouldThrowOnBounds) {
                    reject(
                        new Error(
                            `scroll: index ${targetIndex} is out of bounds (0-${items.length - 1})`
                        )
                    )
                    return
                } else {
                    targetIndex = clampValue(targetIndex, 0, items.length - 1)
                }
            }

            const { start: firstVisibleIndex, end: lastVisibleIndex } = visibleItems

            // Use extracted scroll calculation utility
            const scrollTarget = calculateScrollTarget({
                align: align || 'auto',
                targetIndex,
                itemsLength: items.length,
                calculatedItemHeight: heightManager.averageHeight, // Use dynamic average from ReactiveListManager
                height,
                scrollTop: heightManager.scrollTop,
                firstVisibleIndex,
                lastVisibleIndex,
                heightCache: heightManager.getHeightCache(),
                blockSums: heightManager.getBlockSums(),
                maxScrollTop: currentMaxScrollTop(),
                contentStartOffset: headerSize
            })

            // Handle early return for 'nearest' alignment when item is already visible
            if (scrollTarget === null) {
                resolve()
                return
            }

            if (INTERNAL_DEBUG && heightManager.viewportElement) {
                const domMax = Math.max(
                    0,
                    axis.getScrollSize(heightManager.viewport) -
                        axis.getViewportSize(heightManager.viewport)
                )
                console.info('[SVL] scroll-intent', {
                    targetIndex,
                    align: align || 'auto',
                    firstVisibleIndex,
                    lastVisibleIndex,
                    currentScrollTop: heightManager.scrollTop,
                    scrollTarget,
                    domMaxScrollTop: domMax
                })
            }

            const finishAfterMeasurement = async () => {
                // The target window was initially positioned from estimates.
                // Let its ResizeObserver measurements land, then perform one
                // exact re-alignment so end/center do not retain estimate error.
                await tick()
                await nextFrame()
                await nextFrame()
                if (signal.aborted || !heightManager.viewportElement) {
                    resolve()
                    return
                }
                const correctedRange = visibleItems
                const correctedTarget = calculateScrollTarget({
                    align: align || 'auto',
                    targetIndex,
                    itemsLength: items.length,
                    calculatedItemHeight: heightManager.averageHeight,
                    height,
                    scrollTop: readScrollOffset(),
                    firstVisibleIndex: correctedRange.start,
                    lastVisibleIndex: correctedRange.end,
                    heightCache: heightManager.getHeightCache(),
                    blockSums: heightManager.getBlockSums(),
                    maxScrollTop: currentMaxScrollTop(),
                    contentStartOffset: headerSize
                })
                if (
                    correctedTarget !== null &&
                    Math.abs(correctedTarget - readScrollOffset()) > 1
                ) {
                    syncScrollTop(correctedTarget, true)
                    await tick()
                }
                resolve()
            }

            executeScrollToTarget(
                scrollTarget,
                smoothScroll ?? true,
                signal,
                finishAfterMeasurement,
                reject
            )
        })
    }

    /**
     * Scrolls the viewport to a raw pixel offset. Complements {@link scroll}
     * (index-based): use this to restore a persisted scroll position.
     *
     * @returns Promise that resolves when scrolling has visually finished.
     */
    export const scrollToOffset = (options: {
        offset: number
        smoothScroll?: boolean
    }): Promise<void> => {
        const { offset, smoothScroll = true } = options
        scrollAbortController?.abort()
        const abortController = new AbortController()
        scrollAbortController = abortController
        const { signal } = abortController

        return new Promise<void>((resolve, reject) => {
            if (!heightManager.viewportElement) {
                tick().then(() => {
                    if (signal.aborted || !heightManager.viewportElement) {
                        resolve()
                        return
                    }
                    scrollToOffset({ offset, smoothScroll }).then(resolve, reject)
                })
                return
            }
            const target = Math.round(clampValue(offset, 0, currentMaxScrollTop()))
            const finishAfterMeasurement = async () => {
                const settledOffset = readScrollOffset()
                await tick()
                await nextFrame()
                await nextFrame()
                if (!signal.aborted && heightManager.viewportElement) {
                    const currentOffset = readScrollOffset()
                    const correctedTarget = Math.round(clampValue(offset, 0, currentMaxScrollTop()))
                    if (shouldReassertScrollOffset(settledOffset, currentOffset, correctedTarget)) {
                        syncScrollTop(correctedTarget, true)
                        await tick()
                    }
                }
                resolve()
            }
            executeScrollToTarget(target, smoothScroll, signal, finishAfterMeasurement, reject)
        })
    }

    /**
     * Custom Svelte action to automatically observe item elements for size changes.
     * This action is applied to each item element to detect when its dimensions change.
     *
     * @param element - The HTML element to observe
     * @returns {{ destroy: () => void }} Object with destroy method for cleanup
     */
    function autoObserveItemResize(element: HTMLElement) {
        if (itemResizeObserver) {
            itemResizeObserver.observe(element)
        }

        return {
            destroy() {
                if (itemResizeObserver) {
                    itemResizeObserver.unobserve(element)
                }
            }
        }
    }
</script>

<!--
    The template uses a four-layer structure:
    1. Container - Overall boundary
    2. Viewport - Scrollable area
    3. Content - Full height container
    4. Items - Translated list of visible items
-->
<div
    id="{idBase}-container"
    {...testId ? { 'data-testid': `${testId}-container` } : {}}
    class={containerClass ?? 'virtual-list-container'}
    data-orientation={activeOrientation}
    data-svl-container
    bind:this={heightManager.containerElement}
>
    <!-- Viewport handles scrolling. Focusable labeled region so keyboard
         users can operate the scroll area directly (issue #414). -->
    <div
        id="{idBase}-viewport"
        {...testId ? { 'data-testid': `${testId}-viewport` } : {}}
        class={viewportClass ?? 'virtual-list-viewport'}
        data-orientation={activeOrientation}
        data-svl-viewport
        bind:this={heightManager.viewportElement}
        role="region"
        aria-label={viewportLabel}
        tabindex="0"
        onscroll={handleScroll}
        onkeydown={handleViewportKeydown}
        style:overflow-anchor="none"
    >
        <!-- Content provides full scrollable height -->
        <div
            id="{idBase}-content"
            {...testId ? { 'data-testid': `${testId}-content` } : {}}
            class={contentClass ?? 'virtual-list-content'}
            data-orientation={activeOrientation}
            data-svl-content
            style={axis.contentSizeStyle(contentHeight)}
            style:transform={heldScrollOffset ? axis.transform(-heldScrollOffset) : null}
        >
            {#if header}
                <div data-svl-header data-orientation={activeOrientation} bind:this={headerElement}>
                    {@render header()}
                </div>
            {/if}
            <!-- Items container is translated to show correct items -->
            <div
                id="{idBase}-items"
                {...testId ? { 'data-testid': `${testId}-items` } : {}}
                class={itemsClass ?? 'virtual-list-items'}
                data-orientation={activeOrientation}
                data-svl-items
                style:transform={axis.transform(transformY)}
            >
                {#each displayItems as currentItemWithIndex, _i (itemIdentities ? itemIdentities[currentItemWithIndex.originalIndex] : currentItemWithIndex.originalIndex)}
                    <!-- Render each visible item -->
                    <div
                        bind:this={itemElements[currentItemWithIndex.sliceIndex]}
                        use:autoObserveItemResize
                        data-original-index={currentItemWithIndex.originalIndex}
                        data-svl-item
                        {...testId
                            ? {
                                  'data-testid': `${testId}-item-${currentItemWithIndex.originalIndex}`
                              }
                            : {}}
                    >
                        {@render renderItem(
                            currentItemWithIndex.item,
                            currentItemWithIndex.originalIndex
                        )}
                    </div>
                {/each}
            </div>
            {#if footer}
                <div
                    data-svl-footer
                    data-orientation={activeOrientation}
                    bind:this={footerElement}
                    style:transform={axis.transform(geometry.footerOffset)}
                >
                    {@render footer()}
                </div>
            {/if}
        </div>
    </div>
</div>

<style>
    [data-svl-header],
    [data-svl-footer] {
        position: absolute;
        top: 0;
        left: 0;
        display: flow-root;
        width: 100%;
    }
    [data-svl-header][data-orientation='horizontal'],
    [data-svl-footer][data-orientation='horizontal'] {
        width: max-content;
        height: 100%;
    }

    /* Container establishes positioning context */
    .virtual-list-container {
        position: relative;
        width: 100%;
        height: 100%;
        overflow: hidden;
    }

    /* Viewport handles scrolling with iOS momentum scroll */
    .virtual-list-viewport {
        position: absolute;
        top: 0;
        left: 0;
        right: 0;
        bottom: 0;
        overflow-y: scroll;
        -webkit-overflow-scrolling: touch;
    }

    /* Keyboard-focus ring, drawn INSIDE the box: the viewport fills a
       container with overflow: hidden, so the default outside outline is
       clipped away entirely and keyboard users get no focus indicator.

       Keyed off the always-present role/tabindex attributes — NOT the
       .virtual-list-viewport class, which a consumer's viewportClass
       replaces (the ring must not be opt-out-by-accident). :where() keeps
       specificity low so consumer stylesheets can still restyle it. */
    :where(div[role='region'][tabindex='0']):focus-visible {
        outline: 2px solid currentColor;
        outline-offset: -2px;
    }

    /* Content wrapper maintains full scrollable height */
    .virtual-list-content {
        position: relative;
        width: 100%;
        min-height: 100%;
    }

    /* Items wrapper is translated for virtual scrolling */
    .virtual-list-items {
        position: absolute;
        width: 100%;
        left: 0;
        top: 0;
    }

    /* Item wrapper divs should size to their content */
    .virtual-list-items > div {
        width: 100%;
        display: block;
    }

    /* Required axis layout uses stable internal attributes because consumer
       class props replace (rather than extend) the default class names. */
    [data-svl-viewport][data-orientation='horizontal'] {
        overflow-x: auto;
        overflow-y: hidden;
    }

    [data-svl-content][data-orientation='horizontal'] {
        height: 100%;
        min-height: 0;
    }

    [data-svl-items][data-orientation='horizontal'] {
        display: flex;
        width: max-content;
        height: 100%;
    }

    [data-svl-items][data-orientation='horizontal'] > [data-svl-item] {
        display: block;
        flex: 0 0 auto;
        width: max-content;
        height: 100%;
    }
</style>
