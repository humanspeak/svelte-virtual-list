import type { Snippet } from 'svelte'

/** The physical axis along which a virtual list lays out and scrolls. */
export type VirtualListOrientation = 'vertical' | 'horizontal'

/**
 * Configuration properties for the SvelteVirtualList component.
 *
 * @typedef {Object} SvelteVirtualListProps
 */
/* trunk-ignore(eslint/@typescript-eslint/no-explicit-any) */
export type SvelteVirtualListProps<TItem = any> = {
    /**
     * Number of items to render outside the visible viewport for smooth scrolling.
     * @default 20
     */
    bufferSize?: number
    /**
     * CSS class to apply to the outer container element.
     */
    containerClass?: string
    /**
     * CSS class to apply to the content wrapper element.
     */
    contentClass?: string
    /**
     * Initial height estimate for each item in pixels. Used for optimization before actual measurements are available.
     * @default 40
     */
    defaultEstimatedItemHeight?: number
    /**
     * Initial estimated size along the active orientation. When supplied it
     * takes precedence over `defaultEstimatedItemHeight`.
     * @default 40
     */
    defaultEstimatedItemSize?: number
    /** Reactive physical axis used to lay out and scroll items. Horizontal mode is LTR-only. */
    orientation?: VirtualListOrientation
    /**
     * When true, enables debug mode with additional logging and information.
     * @default false
     */
    debug?: boolean
    /**
     * Custom callback to handle debug information. Receives a SvelteVirtualListDebugInfo object.
     */
    debugFunction?: (_info: SvelteVirtualListDebugInfo) => void
    /**
     * The complete array of items to be virtualized.
     */
    items: TItem[]
    /**
     * Returns a stable identity for an item. Supplying a key lets cached
     * measurements and DOM nodes follow items through reorder, prepend, and removal.
     */
    itemKey?: (_item: TItem, _index: number) => string | number
    /**
     * CSS class to apply to individual item containers.
     */
    itemsClass?: string
    /**
     * Svelte snippet function that defines how each item should be rendered. Receives the item and its index as arguments.
     */
    renderItem: Snippet<[item: TItem, index: number]>
    /** Always-mounted, measured content before the rows; scrolls with the list. */
    header?: Snippet
    /** Always-mounted, measured content after the rows; scrolls with the list. */
    footer?: Snippet
    /**
     * Base for the DOM `id` attributes of the four structural elements:
     * `{id}-container`, `{id}-viewport`, `{id}-content` and `{id}-items`.
     * Give each list on a page its own `id` so the ids stay unique. A missing
     * or blank value keeps the default base.
     * @default 'virtual-list'
     */
    id?: string
    /**
     * Base test ID for component elements to facilitate testing.
     */
    testId?: string
    /**
     * CSS class to apply to the scrollable viewport element.
     */
    viewportClass?: string
    /**
     * Accessible label announced for the scrollable viewport (rendered as a
     * focusable `role="region"` so keyboard users can operate it directly).
     * @default 'Scrollable list'
     */
    viewportLabel?: string
    /**
     * Callback when more data is needed. Supports sync and async functions.
     * Called when the user scrolls near the end of the list (based on loadMoreThreshold).
     */
    onLoadMore?: () => void | Promise<void>
    /**
     * Number of items from the end to trigger onLoadMore.
     * @default 20
     */
    loadMoreThreshold?: number
    /**
     * Set to false when all data has been loaded to stop triggering onLoadMore.
     * @default true
     */
    hasMore?: boolean
    /**
     * Called whenever the rendered item range or the at-top/at-bottom state
     * changes. Fires once after mount with the initial range. Use for
     * impression tracking, URL sync, or scroll-position persistence.
     */
    onRangeChange?: (_range: SvelteVirtualListRangeInfo) => void
}

/**
 * Snapshot of the rendered range and scroll edges, delivered via `onRangeChange`.
 */
export type SvelteVirtualListRangeInfo = {
    /** Index of the first rendered item (includes buffer). */
    start: number
    /** Index one past the last rendered item (includes buffer). */
    end: number
    /** True when the viewport is scrolled to the very top. */
    atTop: boolean
    /** True when the viewport is scrolled to the very bottom. */
    atBottom: boolean
}

/**
 * Debug information provided by the virtual list during rendering.
 *
 * @typedef {Object} SvelteVirtualListDebugInfo
 * @property {number} endIndex - Index of the last rendered item in the viewport.
 * @property {number} startIndex - Index of the first rendered item in the viewport.
 * @property {number} totalItems - Total number of items in the list.
 * @property {number} visibleItemsCount - Number of items currently visible in the viewport.
 * @property {number} processedItems - Number of items with measured heights in cache.
 * @property {number} averageItemHeight - Current calculated average height per item.
 * @property {boolean} atTop - Whether the list is scrolled to the top position.
 * @property {boolean} atBottom - Whether the list is scrolled to the bottom position.
 * @property {number} totalHeight - Total calculated height of all items in the list.
 */
export type SvelteVirtualListDebugInfo = {
    endIndex: number
    startIndex: number
    totalItems: number
    visibleItemsCount: number
    processedItems: number
    averageItemHeight: number
    atTop: boolean
    atBottom: boolean
    /** Full active-axis content extent, including measured header and footer. */
    totalHeight: number
}

/**
 * Alignment options for programmatic scrolling.
 */
export type SvelteVirtualListScrollAlign =
    'auto' | 'top' | 'bottom' | 'start' | 'end' | 'nearest' | 'center'

/**
 * Options for scrolling to a specific index in the virtual list.
 */
export interface SvelteVirtualListScrollOptions {
    /** The index of the item to scroll to. */
    index: number
    /** Whether to use smooth scrolling animation. Default: true */
    smoothScroll?: boolean
    /** Whether to throw an error if the index is out of bounds. Default: true */
    shouldThrowOnBounds?: boolean
    /** Semantic start/end work on either axis; top/bottom remain vertical compatibility aliases. */
    align?: SvelteVirtualListScrollAlign
}

/**
 * Default options for scrolling.
 */
export const DEFAULT_SCROLL_OPTIONS: Partial<SvelteVirtualListScrollOptions> = {
    smoothScroll: true,
    shouldThrowOnBounds: true,
    align: 'auto' as SvelteVirtualListScrollAlign
}

export type SvelteVirtualListHeightCacheItem = { currentHeight: number; dirty: boolean }
export type SvelteVirtualListHeightCache = Record<number, SvelteVirtualListHeightCacheItem>
export type SvelteVirtualListPreviousVisibleRange = { start: number; end: number }
