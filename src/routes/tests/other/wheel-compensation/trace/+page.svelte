<script lang="ts">
    import { onMount } from 'svelte'
    import SvelteVirtualList from '$lib/index.js'
    import { nextFrame } from '$lib/utils/raf.js'
    import {
        ESTIMATE_PX,
        heightFor,
        makeItems,
        readingAnchor,
        trueTop,
        type Item
    } from '../rows.js'

    // Long lists: a trackpad fling travels thousands of px.
    const LIST_LENGTH = 2000
    // The measure list starts deep, with everything above it unmeasured.
    const MEASURE_START_INDEX = 1500
    const PREPEND_START_INDEX = 300
    const BATCH = 20
    // While a gesture is live over the prepend list, a batch lands this often.
    const PREPEND_FIRST_MS = 150
    const PREPEND_EVERY_MS = 700
    // A gesture is over once no wheel or scroll event arrives for this long.
    // Safari keeps sending wheel events through momentum, so the fling is
    // part of the gesture.
    const IDLE_MS = 400
    const BACKSTEP_TOLERANCE_PX = 2
    const RATIO_TOLERANCE = 0.1
    // A stall is this many wheel events arriving while the reader stands still.
    const STALL_MIN_WHEELS = 3
    const STALL_TOLERANCE_MS = 100
    // Wheel input this far back decides which way a frame's step should go.
    const DIRECTION_WINDOW_MS = 50
    // A momentum cut: a wheel delta of at least CUT_MIN_PX followed by one
    // under CUT_RATIO of it.
    const CUT_MIN_PX = 100
    const CUT_RATIO = 0.3
    const CUT_AFTER_PREPEND_MS = 100

    type ScrollerKey = 'control' | 'measure' | 'prepend'

    /**
     * One trace entry, kept as a tuple so a long fling stays small:
     * - `['w', t, deltaY, deltaMode]` a wheel event
     * - `['s', t]` a scroll event
     * - `['f', t, scrollTop, readingPx, topRowId]` a frame where either moved
     * - `['x', t, value]` a scroll position written by script (the list)
     * - `['m', t, count]` rows prepended
     * `t` is ms since the gesture's first wheel event.
     */
    type Entry =
        | ['w', number, number, number]
        | ['s', number]
        | ['f', number, number, number | null, number | null]
        | ['x', number, number]
        | ['m', number, number]

    type Summary = {
        durationMs: number
        wheelEvents: number
        wheelSumPx: number
        travelPx: number
        ratio: number
        correctedPx: number
        maxBackstepPx: number
        maxStepPx: number
        stallMs: number
        writes: number
        prepends: number
        momentumCuts: number
        cutsAfterPrepend: number
        atEdge: boolean
    }

    type Gesture = {
        session: string
        n: number
        scroller: ScrollerKey
        startedAt: string
        userAgent: string
        summary: Summary
        entries: Entry[]
    }

    // One log file per page load.
    const session = new Date().toISOString().replace(/[^\d]/g, '').slice(0, 14)

    let gestures = $state.raw<Gesture[]>([])
    let ready = $state(false)
    let autoPrepend = $state(true)
    let saveStatus = $state('no gestures yet')
    // Bumped per reset: {#key} remounts the lists so each run starts from a
    // cold measurement cache.
    let generation = $state(0)

    const controlItems = makeItems(0, LIST_LENGTH)
    let measureItems = $state.raw(makeItems(0, LIST_LENGTH))
    let prependItems = $state.raw(makeItems(0, LIST_LENGTH))

    let measureList = $state<SvelteVirtualList<Item>>()
    let prependList = $state<SvelteVirtualList<Item>>()

    const settle = async (ms: number) => {
        await new Promise<void>((r) => setTimeout(r, ms))
        for (let frame = 0; frame < 4; frame += 1) await nextFrame()
    }

    const viewportOf = (key: ScrollerKey): HTMLElement =>
        document.querySelector(`[data-testid="wt-${key}-viewport"]`) as HTMLElement

    const round1 = (n: number) => Math.round(n * 10) / 10

    /**
     * Reduces a gesture's trace to the numbers that show a dropped wheel or
     * a lost reading position.
     *
     * @param entries The gesture's trace, in arrival order.
     * @param atEdge Whether the scroller ended against its start or end.
     * @returns The gesture summary.
     */
    const summarize = (entries: Entry[], atEdge: boolean): Summary => {
        const frames = entries.filter((e) => e[0] === 'f' && e[3] !== null) as [
            'f',
            number,
            number,
            number,
            number | null
        ][]
        const wheels = entries.filter((e) => e[0] === 'w') as ['w', number, number, number][]
        const wheelSumPx = wheels.reduce((sum, w) => sum + w[2], 0)
        const first = frames[0]
        const last = frames[frames.length - 1]
        const travelPx = first && last ? last[3] - first[3] : 0
        const scrollTopDelta = first && last ? last[2] - first[2] : 0

        // Steps of the reading position between consecutive sampled frames,
        // judged against the wheel input around that frame so a gesture
        // that changes direction is not read as the reader being thrown
        // back. A backstep is movement against the wheel.
        let maxBackstepPx = 0
        let maxStepPx = 0
        // Frames where the reader actually moved, for stall detection.
        const movedAt: number[] = first ? [first[1]] : []
        for (let i = 1; i < frames.length; i += 1) {
            const moved = frames[i][3] - frames[i - 1][3]
            if (moved === 0) continue
            movedAt.push(frames[i][1])
            const from = frames[i - 1][1] - DIRECTION_WINDOW_MS
            const input = wheels
                .filter((w) => w[1] > from && w[1] <= frames[i][1])
                .reduce((sum, w) => sum + w[2], 0)
            if (input === 0) continue
            const step = moved * Math.sign(input)
            maxStepPx = Math.max(maxStepPx, step)
            maxBackstepPx = Math.max(maxBackstepPx, -step)
        }
        // A momentum cut is the wheel delta collapsing between two events.
        // A finger landing on the trackpad does this too, so only cuts
        // right after a prepend point at the list.
        const prependedAt = entries.filter((e) => e[0] === 'm').map((e) => e[1])
        let momentumCuts = 0
        let cutsAfterPrepend = 0
        for (let i = 1; i < wheels.length; i += 1) {
            const before = Math.abs(wheels[i - 1][2])
            if (before < CUT_MIN_PX || Math.abs(wheels[i][2]) >= before * CUT_RATIO) continue
            momentumCuts += 1
            const at = wheels[i][1]
            if (prependedAt.some((t) => at > t && at - t <= CUT_AFTER_PREPEND_MS)) {
                cutsAfterPrepend += 1
            }
        }
        // Longest stretch where wheel input kept arriving and the reader
        // did not move. The stretch after the last movement counts too.
        const end = entries.length ? entries[entries.length - 1][1] : 0
        let stallMs = 0
        for (let i = 0; i < movedAt.length; i += 1) {
            const from = movedAt[i]
            const to = movedAt[i + 1] ?? end
            const live = wheels.filter((w) => w[2] !== 0 && w[1] > from && w[1] < to)
            if (live.length >= STALL_MIN_WHEELS) {
                stallMs = Math.max(stallMs, live[live.length - 1][1] - from)
            }
        }

        return {
            durationMs: Math.round(end),
            wheelEvents: wheels.length,
            wheelSumPx: Math.round(wheelSumPx),
            travelPx: Math.round(travelPx),
            ratio: wheelSumPx ? Math.round((travelPx / wheelSumPx) * 100) / 100 : 0,
            correctedPx: Math.round(scrollTopDelta - travelPx),
            maxBackstepPx: Math.round(maxBackstepPx),
            maxStepPx: Math.round(maxStepPx),
            stallMs: Math.round(stallMs),
            writes: entries.filter((e) => e[0] === 'x').length,
            prepends: prependedAt.length,
            momentumCuts,
            cutsAfterPrepend,
            atEdge
        }
    }

    /** Sends a finished gesture to the dev server's log file. */
    const save = async (gesture: Gesture) => {
        try {
            const response = await fetch(`${location.pathname.replace(/\/$/, '')}/log`, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify(gesture)
            })
            if (!response.ok) throw new Error(`HTTP ${response.status}`)
            const { file } = await response.json()
            saveStatus = `gesture ${gesture.n} saved to ${file}`
        } catch (cause) {
            saveStatus = `not saved (${cause instanceof Error ? cause.message : cause}) — run under "pnpm dev", or use Copy log`
        }
    }

    // The live recording per scroller, or null between gestures. Not
    // reactive: it is written on every wheel event and frame.
    const live: Record<ScrollerKey, { t0: number; entries: Entry[] } | null> = {
        control: null,
        measure: null,
        prepend: null
    }

    const record = (key: ScrollerKey, entry: (_t: number) => Entry) => {
        const recording = live[key]
        if (recording) recording.entries.push(entry(round1(performance.now() - recording.t0)))
    }

    const prepend = () => {
        prependItems = [...makeItems(prependItems[0].id - BATCH, BATCH), ...prependItems]
        record('prepend', (t) => ['m', t, BATCH])
    }

    /**
     * Logs every scroll position script writes to a list's viewport, so the
     * trace shows when a correction landed relative to the wheel events.
     */
    const traceWrites = (key: ScrollerKey, viewport: HTMLElement) => {
        const native = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTop')!
        Object.defineProperty(viewport, 'scrollTop', {
            configurable: true,
            get: () => native.get!.call(viewport),
            set: (value: number) => {
                record(key, (t) => ['x', t, round1(value)])
                native.set!.call(viewport, value)
            }
        })
        const scrollTo = viewport.scrollTo.bind(viewport) as (..._args: unknown[]) => void
        viewport.scrollTo = ((...args: unknown[]) => {
            const top =
                typeof args[0] === 'object' ? (args[0] as { top?: number } | null)?.top : args[1]
            if (typeof top === 'number') record(key, (t) => ['x', t, round1(top)])
            scrollTo(...args)
        }) as typeof viewport.scrollTo
    }

    /**
     * Records each wheel gesture over a scroller from its first wheel event
     * until input rests, then summarizes and saves it.
     *
     * Wheel and scroll handlers only note that the event happened. Layout is
     * read once per animation frame, so the tracing does not force layout
     * between the engine's scroll and the list's correction.
     */
    const arm = (key: ScrollerKey) => {
        const viewport = viewportOf(key)
        const token = generation
        let lastInput = 0
        let nextPrependAt = 0
        let lastFrame: [number, number | null] | null = null

        const finish = () => {
            const recording = live[key]
            live[key] = null
            if (!recording || token !== generation) return
            const atEdge =
                viewport.scrollTop <= 0 ||
                viewport.scrollTop >= viewport.scrollHeight - viewport.clientHeight - 1
            const gesture: Gesture = {
                session,
                n: gestures.length + 1,
                scroller: key,
                startedAt: new Date(performance.timeOrigin + recording.t0).toISOString(),
                userAgent: navigator.userAgent,
                summary: summarize(recording.entries, atEdge),
                entries: recording.entries
            }
            gestures = [...gestures, gesture]
            void save(gesture)
        }

        const sample = () => {
            const recording = live[key]
            if (!recording || token !== generation) return
            const now = performance.now()
            if (now - lastInput > IDLE_MS) {
                finish()
                return
            }
            const scrollTop = round1(viewport.scrollTop)
            const anchor = key === 'control' ? null : readingAnchor(viewport)
            const readingPx =
                key === 'control'
                    ? scrollTop
                    : anchor
                      ? round1(trueTop(anchor.id) - anchor.top)
                      : null
            if (!lastFrame || lastFrame[0] !== scrollTop || lastFrame[1] !== readingPx) {
                lastFrame = [scrollTop, readingPx]
                record(key, (t) => ['f', t, scrollTop, readingPx, anchor?.id ?? null])
            }
            if (key === 'prepend' && autoPrepend && now >= nextPrependAt) {
                nextPrependAt = now + PREPEND_EVERY_MS
                prepend()
            }
            requestAnimationFrame(sample)
        }

        viewport.addEventListener(
            'wheel',
            (event) => {
                if (token !== generation) return
                lastInput = performance.now()
                if (!live[key]) {
                    live[key] = { t0: lastInput, entries: [] }
                    lastFrame = null
                    nextPrependAt = lastInput + PREPEND_FIRST_MS
                    // Sample before this wheel event's scroll is applied.
                    sample()
                }
                record(key, (t) => ['w', t, round1(event.deltaY), event.deltaMode])
            },
            { passive: true }
        )
        viewport.addEventListener(
            'scroll',
            () => {
                if (token !== generation || !live[key]) return
                lastInput = performance.now()
                record(key, (t) => ['s', t])
            },
            { passive: true }
        )
        if (key !== 'control') traceWrites(key, viewport)
    }

    const reset = async () => {
        ready = false
        live.control = live.measure = live.prepend = null
        measureItems = makeItems(0, LIST_LENGTH)
        prependItems = makeItems(0, LIST_LENGTH)
        generation += 1
        await settle(600)

        viewportOf('control').scrollTop = trueTop(PREPEND_START_INDEX)
        // Jumping deep leaves every row above unmeasured, which is what a
        // wheel back up has to correct for.
        await measureList!.scroll({ index: MEASURE_START_INDEX, smoothScroll: false, align: 'top' })
        await prependList!.scroll({ index: PREPEND_START_INDEX, smoothScroll: false, align: 'top' })
        await settle(400)

        arm('control')
        arm('measure')
        arm('prepend')
        ready = true
    }

    onMount(() => {
        const timer = setTimeout(reset, 300)
        return () => clearTimeout(timer)
    })

    const copyLog = async () => {
        await navigator.clipboard.writeText(JSON.stringify(gestures))
        saveStatus = `copied ${gestures.length} gestures to the clipboard`
    }

    const scrollers: { key: ScrollerKey; label: string; how: string }[] = [
        {
            key: 'control',
            label: '(control) plain scroller',
            how: 'scroll this first: its ratio is what this device does when nothing corrects scroll'
        },
        {
            key: 'measure',
            label: '(a) rows measure',
            how: `scroll UP: every row above resolves from the ${ESTIMATE_PX}px estimate as it arrives`
        },
        {
            key: 'prepend',
            label: '(b) prepend',
            how: `scroll either way: ${BATCH} rows are prepended every ${PREPEND_EVERY_MS}ms while you scroll`
        }
    ]

    const latest = (key: ScrollerKey) => gestures.findLast((g) => g.scroller === key) ?? null

    const line = (s: Summary) =>
        `wheels=${s.wheelEvents} wheelPx=${s.wheelSumPx} travelPx=${s.travelPx} ratio=${s.ratio} backstepPx=${s.maxBackstepPx} maxStepPx=${s.maxStepPx} stallMs=${s.stallMs} correctedPx=${s.correctedPx} writes=${s.writes} prepends=${s.prepends} cuts=${s.momentumCuts} cutsAfterPrepend=${s.cutsAfterPrepend}${s.atEdge ? ' atEdge=1' : ''}`

    /**
     * Whether a list gesture looks clean: the reader was never thrown
     * backwards, never stood still under live wheel input, and travelled as
     * far per wheel px as the plain scroller did.
     */
    const clean = (s: Summary, control: Summary | null) =>
        s.maxBackstepPx <= BACKSTEP_TOLERANCE_PX &&
        s.cutsAfterPrepend === 0 &&
        (s.atEdge || s.stallMs <= STALL_TOLERANCE_MS) &&
        (s.atEdge || !control || Math.abs(s.ratio - control.ratio) <= RATIO_TOLERANCE)
</script>

<div class="page">
    <h1>Wheel trace — drive it by hand, read the log</h1>

    <div class="description">
        <p>
            <strong>What:</strong> the scripted wheel-compensation fixture is green on every engine, but
            a test driver's wheel has no momentum. This page records real trackpad and mouse-wheel gestures
            so the WebKit bug TanStack fixed in virtual-core 3.19.14 (#1400) can be looked for where it
            lives.
        </p>
        <p>
            <strong>How to drive it:</strong> put the pointer over a scroller and scroll, including
            hard flings. Do the control first, then (a) upwards, then (b). A gesture ends {IDLE_MS}ms
            after the last wheel or scroll event and is appended to
            <code>test-results/wheel-trace/{session}.jsonl</code> by the dev server.
        </p>
        <p>
            <strong>What the numbers mean:</strong> <code>ratio</code> is distance travelled by the
            reading position per px of wheel input, and should match the control.
            <code>backstepPx</code>
            is the furthest the reader was thrown against the wheel between two frames.
            <code>stallMs</code>
            is the longest stretch where wheel events arrived and the reader did not move.
            <code>cutsAfterPrepend</code> counts wheel deltas collapsing within {CUT_AFTER_PREPEND_MS}ms
            of a prepend; a finger landing on the trackpad does the same, so flick once and lift.
            <code>correctedPx</code> is how much scroll the list rewrote, and <code>writes</code> how
            many times. Red is a lead to read in the log, not a verdict.
        </p>
    </div>

    <div class="stats" data-testid="wheel-trace-stats">
        {#each scrollers as scroller (scroller.key)}
            {@const gesture = latest(scroller.key)}
            {@const control = latest('control')?.summary ?? null}
            {@const pass = gesture
                ? scroller.key === 'control' || clean(gesture.summary, control)
                : false}
            <div class="stat" class:pass={gesture && pass} class:fail={gesture && !pass}>
                <span class="light">{!gesture ? '…' : pass ? '✓' : '✗'}</span>
                <span class="label">{scroller.label}</span>
                <span class="value" data-testid="stat-{scroller.key}"
                    >{gesture ? line(gesture.summary) : '—'}</span
                >
                <span class="expected">{scroller.how}</span>
            </div>
        {/each}

        <div class="controls">
            <button onclick={reset} disabled={!ready}>{ready ? 'Reset lists' : 'settling…'}</button>
            <button onclick={prepend} disabled={!ready}>Prepend {BATCH} now</button>
            <label><input type="checkbox" bind:checked={autoPrepend} /> auto-prepend on (b)</label>
            <button onclick={copyLog} disabled={!gestures.length}>Copy log</button>
            <span class="status" data-testid="stat-save">{saveStatus}</span>
        </div>
    </div>

    {#snippet renderRow(item: Item)}
        <div class="row" data-item-id={item.id} style="height: {heightFor(item.id)}px;">
            #{item.id} · {heightFor(item.id)}px
        </div>
    {/snippet}

    {#key generation}
        <div class="grid">
            <section>
                <h2>(control) plain scroller</h2>
                <div class="test-container plain" data-testid="wt-control-viewport">
                    {#each controlItems as item (item.id)}
                        {@render renderRow(item)}
                    {/each}
                </div>
            </section>
            <section>
                <h2>(a) rows measure · scroll up</h2>
                <div class="test-container">
                    <SvelteVirtualList
                        bind:this={measureList}
                        items={measureItems}
                        itemKey={(item) => item.id}
                        defaultEstimatedItemHeight={ESTIMATE_PX}
                        testId="wt-measure"
                        renderItem={renderRow}
                    />
                </div>
            </section>
            <section>
                <h2>(b) prepend · scroll either way</h2>
                <div class="test-container">
                    <SvelteVirtualList
                        bind:this={prependList}
                        items={prependItems}
                        itemKey={(item) => item.id}
                        defaultEstimatedItemHeight={ESTIMATE_PX}
                        testId="wt-prepend"
                        renderItem={renderRow}
                    />
                </div>
            </section>
        </div>
    {/key}

    {#if gestures.length}
        <table class="gestures">
            <thead>
                <tr><th>#</th><th>scroller</th><th>ms</th><th>summary</th></tr>
            </thead>
            <tbody>
                {#each gestures.toReversed() as gesture (gesture.n)}
                    <tr>
                        <td>{gesture.n}</td>
                        <td>{gesture.scroller}</td>
                        <td>{gesture.summary.durationMs}</td>
                        <td>{line(gesture.summary)}</td>
                    </tr>
                {/each}
            </tbody>
        </table>
    {/if}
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
        grid-template-columns: 22px 170px minmax(220px, 1fr) 260px;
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

    .controls {
        display: flex;
        flex-wrap: wrap;
        gap: 10px;
        align-items: center;
        margin-top: 4px;
    }

    .controls button {
        padding: 6px 14px;
        border: 1px solid #ccc;
        border-radius: 6px;
        background: #fff;
        cursor: pointer;
        font-size: 13px;
    }

    .controls button:disabled {
        opacity: 0.6;
        cursor: default;
    }

    .status {
        color: #555;
        font-size: 12px;
    }

    .grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
        gap: 12px;
    }

    /* Behind the items: any red showing inside a list is viewport the
       rendered items fail to cover. */
    .test-container {
        height: 420px;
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

    .gestures {
        margin-top: 16px;
        width: 100%;
        border-collapse: collapse;
        font-size: 12px;
        font-variant-numeric: tabular-nums;
    }

    .gestures th,
    .gestures td {
        text-align: left;
        padding: 4px 8px;
        border-bottom: 1px solid #eee;
    }
</style>
