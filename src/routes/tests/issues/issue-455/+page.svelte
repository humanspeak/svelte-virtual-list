<script lang="ts">
    import { onMount } from 'svelte'
    import SvelteVirtualList from '$lib/index.js'

    type Item = {
        id: number
        text: string
    }

    const ITEM_COUNT = 200
    const ITEM_HEIGHT_PX = 40

    const PARTS = ['container', 'viewport', 'content', 'items'] as const
    const DEFAULT_BASE = 'virtual-list'
    const CUSTOM_BASES = ['alpha', 'beta'] as const

    const items: Item[] = Array.from({ length: ITEM_COUNT }, (_, i) => ({
        id: i,
        text: `Item ${i}`
    }))

    let present = $state<number | null>(null)
    let matched = $state<number | null>(null)
    let duplicateIds = $state<number | null>(null)

    const defaultPass = $derived(present === 4)
    const customPass = $derived(matched === 8)
    const uniquePass = $derived(duplicateIds === 0)

    /**
     * Probes the three rendered lists for their structural DOM ids.
     *
     * @returns How many default ids the id-less list kept, how many custom
     *     ids match `{id}-{part}`, and how many id values appear more than once.
     */
    const measure = () => {
        const root = document.querySelector('[data-testid="issue-455-lists"]') as HTMLElement

        // (a) The list with no id prop keeps the four default ids.
        const defaultWrap = root.querySelector('[data-testid="default-wrap"]') as HTMLElement
        const presentCount = PARTS.filter((part) =>
            defaultWrap.querySelector(`#${DEFAULT_BASE}-${part}`)
        ).length

        // (b) Each part of a list with an id prop carries `{id}-{part}`. The
        // element is found by its data-testid, so this does not depend on the
        // id it is checking.
        let matchedCount = 0
        for (const base of CUSTOM_BASES) {
            for (const part of PARTS) {
                const el = root.querySelector(`[data-testid="${base}-${part}"]`)
                if (el?.id === `${base}-${part}`) matchedCount += 1
            }
        }

        // (c) No id value appears twice across the three lists.
        // trunk-ignore(eslint/svelte/prefer-svelte-reactivity): transient probe tally, not reactive state
        const counts = new Map<string, number>()
        for (const el of root.querySelectorAll<HTMLElement>('[id]')) {
            counts.set(el.id, (counts.get(el.id) ?? 0) + 1)
        }
        const duplicateCount = [...counts.values()].filter((n) => n > 1).length

        return { present: presentCount, matched: matchedCount, duplicateIds: duplicateCount }
    }

    const runProbe = () => {
        const result = measure()
        present = result.present
        matched = result.matched
        duplicateIds = result.duplicateIds
    }

    onMount(() => {
        const timer = setTimeout(runProbe, 300)
        return () => clearTimeout(timer)
    })
</script>

<div class="page">
    <h1>Issue #455 — two lists on one page duplicate their DOM ids</h1>

    <div class="description">
        <p>
            <strong>What:</strong> the component hardcodes four DOM ids on its structural elements:
            <code>virtual-list-container</code>, <code>virtual-list-viewport</code>,
            <code>virtual-list-content</code> and <code>virtual-list-items</code>. Every list on a
            page renders the same four ids, so two lists duplicate them.
        </p>
        <p>
            <strong>Why it's bad:</strong> duplicate ids are invalid HTML. Anything that looks an
            element up by id (<code>getElementById</code>, <code>#id</code> selectors, label and ARIA
            references) finds the first list and silently hits the wrong one for every other list.
        </p>
        <p>
            <strong>How it's measured:</strong> the page renders three lists. One has no
            <code>id</code> prop and must keep the four default ids. Two have
            <code>id="alpha"</code>
            and <code>id="beta"</code>; each of their four parts, found by <code>data-testid</code>,
            must carry <code>{'{id}-{part}'}</code>. Finally, every <code>[id]</code> under the lists
            is counted and no value may appear twice.
        </p>
    </div>

    <div class="stats" data-testid="issue-455-stats">
        <div class="stat" class:pass={defaultPass} class:fail={present !== null && !defaultPass}>
            <span class="light">{present === null ? '…' : defaultPass ? '✓' : '✗'}</span>
            <span class="label">list without id keeps defaults</span>
            <span class="value" data-testid="stat-default">
                {present === null ? '—' : `present=${present} expected=4`}
            </span>
            <span class="expected">all four virtual-list-* ids on the list with no id prop</span>
        </div>

        <div class="stat" class:pass={customPass} class:fail={matched !== null && !customPass}>
            <span class="light">{matched === null ? '…' : customPass ? '✓' : '✗'}</span>
            <span class="label">lists with id derive their ids</span>
            <span class="value" data-testid="stat-custom">
                {matched === null ? '—' : `matched=${matched} expected=8`}
            </span>
            <span class="expected">alpha-* and beta-* on all four parts of both lists</span>
        </div>

        <div class="stat" class:pass={uniquePass} class:fail={duplicateIds !== null && !uniquePass}>
            <span class="light">{duplicateIds === null ? '…' : uniquePass ? '✓' : '✗'}</span>
            <span class="label">no id appears twice</span>
            <span class="value" data-testid="stat-unique">
                {duplicateIds === null ? '—' : `duplicateIds=${duplicateIds}`}
            </span>
            <span class="expected">must be 0 across the three lists</span>
        </div>

        <button class="remeasure" onclick={runProbe}>Re-run probe</button>
    </div>

    <div data-testid="issue-455-lists">
        <div class="test-container" data-testid="default-wrap">
            <SvelteVirtualList defaultEstimatedItemHeight={ITEM_HEIGHT_PX} {items} testId="default">
                {#snippet renderItem(item)}
                    <div class="fixed-item" style="height: {ITEM_HEIGHT_PX}px;">
                        {item.text}
                    </div>
                {/snippet}
            </SvelteVirtualList>
        </div>

        <div class="test-container" data-testid="alpha-wrap">
            <SvelteVirtualList
                defaultEstimatedItemHeight={ITEM_HEIGHT_PX}
                {items}
                testId="alpha"
                id="alpha"
            >
                {#snippet renderItem(item)}
                    <div class="fixed-item" style="height: {ITEM_HEIGHT_PX}px;">
                        {item.text}
                    </div>
                {/snippet}
            </SvelteVirtualList>
        </div>

        <div class="test-container" data-testid="beta-wrap">
            <SvelteVirtualList
                defaultEstimatedItemHeight={ITEM_HEIGHT_PX}
                {items}
                testId="beta"
                id="beta"
            >
                {#snippet renderItem(item)}
                    <div class="fixed-item" style="height: {ITEM_HEIGHT_PX}px;">
                        {item.text}
                    </div>
                {/snippet}
            </SvelteVirtualList>
        </div>
    </div>
</div>

<style>
    .page {
        max-width: 860px;
        margin: 0 auto;
        padding: 16px;
        font-family:
            system-ui,
            -apple-system,
            sans-serif;
    }

    h1 {
        font-size: 18px;
        margin: 0 0 12px;
    }

    .description {
        font-size: 13px;
        line-height: 1.5;
        color: #333;
        background: #fafafa;
        border: 1px solid #eee;
        border-radius: 8px;
        padding: 4px 14px;
        margin-bottom: 12px;
    }

    .description code {
        background: #eef2f7;
        padding: 1px 4px;
        border-radius: 3px;
    }

    .stats {
        display: flex;
        flex-direction: column;
        gap: 4px;
        margin-bottom: 12px;
        font-size: 13px;
    }

    .stat {
        display: grid;
        grid-template-columns: 22px 230px minmax(120px, auto) 1fr;
        gap: 8px;
        align-items: baseline;
        padding: 6px 10px;
        border-radius: 6px;
        border: 1px solid #e5e5e5;
        background: #f6f6f6;
    }

    .stat.pass {
        background: #e9f7ee;
        border-color: #b7e2c4;
    }

    .stat.fail {
        background: #fdeaea;
        border-color: #f2b8b8;
    }

    .light {
        font-weight: 700;
    }

    .stat.pass .light {
        color: #1a7f37;
    }

    .stat.fail .light {
        color: #c62828;
    }

    .label {
        font-weight: 600;
    }

    .value {
        font-variant-numeric: tabular-nums;
        font-weight: 600;
    }

    .stat.pass .value {
        color: #1a7f37;
    }

    .stat.fail .value {
        color: #c62828;
    }

    .expected {
        color: #777;
        font-size: 12px;
    }

    .remeasure {
        align-self: flex-start;
        margin-top: 4px;
        padding: 6px 14px;
        border: 1px solid #ccc;
        border-radius: 6px;
        background: #fff;
        cursor: pointer;
        font-size: 13px;
    }

    .test-container {
        width: 100%;
        height: 240px;
        margin-bottom: 12px;
        transition: none;
    }

    .fixed-item {
        box-sizing: border-box;
        padding: 8px 12px;
        border-bottom: 1px solid #eee;
        background: #fff;
        font-size: 14px;
    }
</style>
