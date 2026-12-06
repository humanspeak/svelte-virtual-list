<script lang="ts">
    import { onMount } from 'svelte'
    import SvelteVirtualList from '$lib/index.js'
    import { nextFrame } from '$lib/utils/raf.js'
    import {
        ESTIMATE_PX,
        heightFor,
        makeItems,
        readingPosition,
        trueTop,
        type Item
    } from './rows.js'

    // Rows are 40–160px against a 40px estimate (see ./rows.ts), so every
    // correction the component makes mid-gesture is nonzero and non-uniform.
    const LIST_LENGTH = 200
    const READ_INDEX = 80
    const BATCH = 20
    const TOLERANCE_PX = 2
    // Sentinel for "no item is rendered at the top edge at all".
    const MISSING = 9999

    // The scripted gesture. The spec reads these from the page's own
    // `gesture` stat, so the gesture a human reads about and the one CI
    // sends cannot diverge.
    const WHEEL_TICKS = 20
    const WHEEL_DELTA_PX = 30
    const PREPEND_AT_TICK = 5
    // A gesture is over once no wheel or scroll event arrives for this long.
    const IDLE_MS = 400

    type RunKey = 'control' | 'measure' | 'prepend'
    // correctedPx is how far the scroller's scrollTop moved beyond the
    // reading position's own travel: the scroll correction applied
    // mid-gesture. Zero means nothing was corrected and the run proves
    // nothing.
    type Run = { events: number; travelPx: number | null; correctedPx: number }

    const emptyRuns = (): Record<RunKey, Run> => ({
        control: { events: 0, travelPx: null, correctedPx: 0 },
        measure: { events: 0, travelPx: null, correctedPx: 0 },
        prepend: { events: 0, travelPx: null, correctedPx: 0 }
    })

    let runs = $state(emptyRuns())
    let ready = $state(false)
    // Bumped per run: {#key} remounts every list so each run starts from a
    // cold measurement cache (a warm cache would make the estimates correct
    // and the measure probe vacuous).
    let generation = $state(0)

    const controlItems = makeItems(0, LIST_LENGTH)
    let measureItems = $state.raw(makeItems(0, LIST_LENGTH))
    let prependItems = $state.raw(makeItems(0, LIST_LENGTH))

    let measureList = $state<SvelteVirtualList<Item>>()
    let prependList = $state<SvelteVirtualList<Item>>()

    // Wall-clock time AND a few rendered frames: the component corrects on
    // animation frames, and an unfocused or occluded window throttles those,
    // so a timeout alone reads too early.
    const SETTLE_FRAMES = 4
    const settle = async (ms: number) => {
        await new Promise<void>((r) => setTimeout(r, ms))
        for (let frame = 0; frame < SETTLE_FRAMES; frame += 1) await nextFrame()
    }

    const viewportOf = (key: RunKey): HTMLElement =>
        document.querySelector(`[data-testid="wc-${key}-viewport"]`) as HTMLElement

    /**
     * Records one wheel gesture over a scroller: counts the wheel events
     * that reach it and, once the gesture rests, reports how far the reading
     * position travelled.
     *
     * @param key Which run the gesture belongs to.
     * @param position Reads the scroller's current reading position.
     * @param onTick Called with the running wheel-event count, for probes
     *   that mutate mid-gesture.
     */
    const arm = (key: RunKey, position: () => number | null, onTick?: (_tick: number) => void) => {
        const viewport = viewportOf(key)
        const token = generation
        const start = position()
        const startScrollTop = viewport.scrollTop
        let idle: ReturnType<typeof setTimeout> | undefined

        const finish = async () => {
            await settle(0)
            if (token !== generation) return
            const end = position()
            if (start === null || end === null) {
                runs[key].travelPx = MISSING
                return
            }
            runs[key].correctedPx = Math.round(
                Math.abs(viewport.scrollTop - startScrollTop - (end - start))
            )
            runs[key].travelPx = Math.round(Math.abs(end - start))
        }
        const rest = () => {
            clearTimeout(idle)
            idle = setTimeout(finish, IDLE_MS)
        }

        viewport.addEventListener(
            'wheel',
            () => {
                if (token !== generation || runs[key].travelPx !== null) return
                runs[key].events += 1
                onTick?.(runs[key].events)
                rest()
            },
            { passive: true }
        )
        // Compensation writes scroll events of their own; the gesture has
        // not rested while those are still arriving.
        viewport.addEventListener(
            'scroll',
            () => {
                if (token !== generation) return
                if (runs[key].events > 0 && runs[key].travelPx === null) rest()
            },
            { passive: true }
        )
    }

    const setup = async () => {
        ready = false
        runs = emptyRuns()
        measureItems = makeItems(0, LIST_LENGTH)
        prependItems = makeItems(0, LIST_LENGTH)
        generation += 1
        await settle(600)

        const control = viewportOf('control')
        control.scrollTop = trueTop(READ_INDEX)
        // Jumping to the reading index leaves the rows above it unmeasured,
        // which is what the measure probe wheels back up through.
        await measureList!.scroll({ index: READ_INDEX, smoothScroll: false, align: 'top' })
        await prependList!.scroll({ index: READ_INDEX, smoothScroll: false, align: 'top' })
        await settle(400)

        arm('control', () => control.scrollTop)
        arm('measure', () => readingPosition(viewportOf('measure')))
        arm(
            'prepend',
            () => readingPosition(viewportOf('prepend')),
            (tick) => {
                if (tick !== PREPEND_AT_TICK) return
                prependItems = [...makeItems(prependItems[0].id - BATCH, BATCH), ...prependItems]
            }
        )
        ready = true
    }

    onMount(() => {
        const timer = setTimeout(setup, 300)
        return () => clearTimeout(timer)
    })

    type Row = {
        key: RunKey
        label: string
        expected: string
        line: string
        done: boolean
        pass: boolean
    }

    /** Stats for a list run, judged against what the plain scroller did. */
    const judged = (run: Run, control: Run) => {
        if (run.travelPx === null) return { line: run.events ? `events=${run.events}` : '—' }
        if (control.travelPx === null) {
            return { line: `events=${run.events} travelPx=${run.travelPx}` }
        }
        const droppedEvents = Math.max(0, control.events - run.events)
        const driftPx = Math.abs(run.travelPx - control.travelPx)
        return {
            line: `events=${run.events} droppedEvents=${droppedEvents} travelPx=${run.travelPx} correctedPx=${run.correctedPx} driftPx=${driftPx}`,
            pass: droppedEvents === 0 && driftPx <= TOLERANCE_PX && run.correctedPx > 0
        }
    }

    const rows = $derived.by((): Row[] => {
        const { control, measure, prepend } = runs
        const controlDone = control.travelPx !== null
        const measured = judged(measure, control)
        const prepended = judged(prepend, control)
        return [
            {
                key: 'control',
                label: '(control) plain scroller',
                expected: 'what the engine does with the gesture when nothing corrects scroll',
                line: controlDone
                    ? `events=${control.events} travelPx=${control.travelPx}`
                    : control.events
                      ? `events=${control.events}`
                      : '—',
                done: controlDone,
                pass: controlDone && control.events > 0 && (control.travelPx ?? 0) > 0
            },
            {
                key: 'measure',
                label: '(a) wheel up, rows measure',
                expected: `same travel as the control while rows above resolve from ${ESTIMATE_PX}px (≤${TOLERANCE_PX}px, 0 dropped)`,
                line: measured.line,
                done: measured.pass !== undefined,
                pass: measured.pass ?? false
            },
            {
                key: 'prepend',
                label: '(b) wheel down, prepend',
                expected: `same travel as the control with ${BATCH} items prepended at tick ${PREPEND_AT_TICK} (≤${TOLERANCE_PX}px, 0 dropped)`,
                line: prepended.line,
                done: prepended.pass !== undefined,
                pass: prepended.pass ?? false
            }
        ]
    })
</script>

<div class="page">
    <h1>Wheel compensation — corrections during a live wheel gesture</h1>

    <div class="description">
        <p>
            <strong>What:</strong> the component rewrites the scroll position when rows above the reader
            change size or are prepended. The scroll-compensation fixture checks that at rest. This one
            checks it while a wheel gesture is in flight, which is where TanStack virtual-core 3.19.14
            (#1400) found WebKit dropping wheel events or the reader's place.
        </p>
        <p>
            <strong>Why it's bad:</strong> a correction written between two wheel events can cancel the
            scroll the engine was about to apply, or be overwritten by it. The reader either stalls mid-scroll
            or lands somewhere other than where the wheel sent them.
        </p>
        <p>
            <strong>How it's measured:</strong> a test driver sends {WHEEL_TICKS} wheel ticks of {WHEEL_DELTA_PX}px
            over each scroller. The plain scroller shows what the engine does with that gesture.
            Each list must receive as many wheel events and move its reading position (true content
            offset at the top edge, from the known row heights) by the same distance.
            <code>correctedPx</code>
            is the scroll correction the list applied mid-gesture; at 0 the run corrected nothing and
            counts as a failure. The numbers only mean something when all three get the same gesture,
            so a hand-driven trackpad scroll will read red. {MISSING}
            means no row was rendered at the top edge.
        </p>
    </div>

    <div class="stats" data-testid="wheel-compensation-stats">
        <div class="stat" class:pass={ready}>
            <span class="light">{ready ? '✓' : '⟳'}</span>
            <span class="label">gesture</span>
            <span class="value" data-testid="stat-gesture"
                >ticks={WHEEL_TICKS} deltaPx={WHEEL_DELTA_PX} ready={ready ? 1 : 0}</span
            >
            <span class="expected">lists settled at #{READ_INDEX} and listening for the wheel</span>
        </div>
        {#each rows as row (row.key)}
            <div class="stat" class:pass={row.done && row.pass} class:fail={row.done && !row.pass}>
                <span class="light">{!row.done ? '…' : row.pass ? '✓' : '✗'}</span>
                <span class="label">{row.label}</span>
                <span class="value" data-testid="stat-{row.key}">{row.line}</span>
                <span class="expected">{row.expected}</span>
            </div>
        {/each}

        <button class="remeasure" onclick={setup} disabled={!ready}>
            {ready ? 'Reset lists' : 'settling…'}
        </button>
    </div>

    {#snippet renderRow(item: Item)}
        <div class="row" data-item-id={item.id} style="height: {heightFor(item.id)}px;">
            #{item.id} · {heightFor(item.id)}px
        </div>
    {/snippet}

    {#key generation}
        <div class="grid">
            <section data-testid="wc-control-section" data-direction="1">
                <h2>(control) plain scroller · wheel down</h2>
                <div class="test-container plain" data-testid="wc-control-viewport">
                    {#each controlItems as item (item.id)}
                        {@render renderRow(item)}
                    {/each}
                </div>
            </section>
            <section data-testid="wc-measure-section" data-direction="-1">
                <h2>(a) rows measure · wheel up</h2>
                <div class="test-container">
                    <SvelteVirtualList
                        bind:this={measureList}
                        items={measureItems}
                        itemKey={(item) => item.id}
                        defaultEstimatedItemHeight={ESTIMATE_PX}
                        testId="wc-measure"
                        renderItem={renderRow}
                    />
                </div>
            </section>
            <section data-testid="wc-prepend-section" data-direction="1">
                <h2>(b) prepend · wheel down</h2>
                <div class="test-container">
                    <SvelteVirtualList
                        bind:this={prependList}
                        items={prependItems}
                        itemKey={(item) => item.id}
                        defaultEstimatedItemHeight={ESTIMATE_PX}
                        testId="wc-prepend"
                        renderItem={renderRow}
                    />
                </div>
            </section>
        </div>
    {/key}
</div>

<style>
    .page {
        max-width: 1100px;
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

    h2 {
        font-size: 13px;
        margin: 0 0 6px;
        color: #555;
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

    .stats {
        display: flex;
        flex-direction: column;
        gap: 4px;
        margin-bottom: 12px;
        font-size: 13px;
    }

    .stat {
        display: grid;
        grid-template-columns: 22px 210px minmax(220px, auto) 1fr;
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

    .stat.pass .light,
    .stat.pass .value {
        color: #1a7f37;
    }

    .stat.fail .light,
    .stat.fail .value {
        color: #c62828;
    }

    .label {
        font-weight: 600;
    }

    .value {
        font-variant-numeric: tabular-nums;
        font-weight: 600;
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

    .remeasure:disabled {
        opacity: 0.6;
        cursor: wait;
    }

    .grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
        gap: 12px;
    }

    /* Behind the items: any red showing inside a list is viewport the
       rendered items fail to cover. */
    .test-container {
        height: 320px;
        background: #ffc2c2;
    }

    .test-container.plain {
        overflow-y: auto;
    }

    .row {
        box-sizing: border-box;
        padding: 6px 10px;
        border-bottom: 1px solid #eee;
        background: #fff;
        font-size: 13px;
    }
</style>
