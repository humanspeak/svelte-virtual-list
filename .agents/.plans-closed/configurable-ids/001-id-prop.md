# Plan 001: `<SvelteVirtualList>` accepts an `id` prop that names its four DOM ids

> **Executor instructions**: Follow this plan step by step. Run every
> verification command and confirm the expected result before moving to the
> next step. If anything in the "STOP conditions" section occurs, stop and
> report — do not improvise. When done, update the status row for this plan
> in `.agents/.plans/configurable-ids/README.md` — unless a reviewer
> dispatched you and told you they maintain the index.
>
> **Drift check (run first)**:
> `git diff --stat c8d959a..HEAD -- src/lib/SvelteVirtualList.svelte src/lib/types.ts src/lib/SvelteVirtualList.test.ts src/lib/test/TestWrapper.svelte README.md docs/src/routes/docs/api/props/+page.svx docs/src/routes/docs/api/types/+page.svx`
> If any of those files changed since this plan was written, compare the
> "Current state" excerpts against the live code before proceeding; on a
> mismatch, treat it as a STOP condition.
>
> **Revision 2026-12-06 (guard, pre-dispatch)**: This plan is being run by a
> dispatched executor with a reviewer (guard) who owns git and the index.
> Where this plan says to commit, to update the batch `README.md`, or to work
> on a named branch, the executor does NOT do so: leave all changes
> uncommitted in the working tree you were given, and do not edit the batch
> `README.md`. Everything else stands. In place of the Step 1 commit, the
> executor must paste the verbatim red output of the Step 1 verify commands
> into its final report before starting Step 2. The baseline `c8d959a` is
> still valid: `origin/main` has since moved to `1d55229`, which touched none
> of this plan's in-scope files.

## Status

- **Priority**: P1
- **Effort**: S
- **Risk**: LOW
- **Depends on**: none
- **Wave**: 1
- **Category**: bug
- **Planned at**: commit `c8d959a`, 2026-12-06
- **Issue**: <https://github.com/humanspeak/svelte-virtual-list/issues/455>

## Why this matters

The component hardcodes four DOM ids: `virtual-list-container`,
`virtual-list-viewport`, `virtual-list-content` and `virtual-list-items`. Two
lists on one page therefore produce duplicate ids, which is invalid HTML and
breaks anything that looks an element up by id. An external user reported it
in issue #455 and asked for an `id` prop that prefixes the four parts.

After this plan, `<SvelteVirtualList id="my-list">` renders
`my-list-container`, `my-list-viewport`, `my-list-content` and
`my-list-items`. A list with no `id` renders exactly the ids it renders today.

**Decision already made by the maintainer — do not revisit:**

- No `id` prop (or a blank one) keeps today's four `virtual-list-*` ids.
  Existing consumers who select `#virtual-list-viewport` must not break.
- The component does NOT auto-generate a unique id per instance.
- The component does NOT warn when two lists share ids.

## Current state

Files and their roles:

- `src/lib/types.ts` — the public prop type `SvelteVirtualListProps`. Has no `id` member.
- `src/lib/SvelteVirtualList.svelte` — the component. Props are destructured
  at lines 196–218; the four hardcoded ids are in the template at lines 1627,
  1637, 1652 and 1666.
- `src/lib/test/TestWrapper.svelte` — wrapper the unit tests render. It
  forwards unknown props through `{...restProps}`, so it needs **no change**
  for a new prop.
- `src/lib/SvelteVirtualList.test.ts` — Vitest + Testing Library unit tests for the component.
- `src/routes/tests/issues/` — fixture pages, one folder per GitHub issue. `tests/issues/` holds the Playwright spec for each.
- `src/lib/test/utils/statsLine.ts` — Playwright helpers `stat(name)` and `readStats(page, name)` that read a fixture's on-page stats.

Nothing inside the component reads these ids. Its CSS targets classes
(`.virtual-list-container`) and `data-svl-*` attributes, never `#id`. The ids
exist only as hooks for consumers.

The four ids as they are today (`src/lib/SvelteVirtualList.svelte`):

```svelte
<!-- line 1626 -->
<div
    id="virtual-list-container"
    {...testId ? { 'data-testid': `${testId}-container` } : {}}
    class={containerClass ?? 'virtual-list-container'}
```

```svelte
<!-- line 1636 -->
    <div
        id="virtual-list-viewport"
        {...testId ? { 'data-testid': `${testId}-viewport` } : {}}
        class={viewportClass ?? 'virtual-list-viewport'}
```

```svelte
<!-- line 1651 -->
        <div
            id="virtual-list-content"
            {...testId ? { 'data-testid': `${testId}-content` } : {}}
            class={contentClass ?? 'virtual-list-content'}
```

```svelte
<!-- line 1665 -->
            <div
                id="virtual-list-items"
                {...testId ? { 'data-testid': `${testId}-items` } : {}}
                class={itemsClass ?? 'virtual-list-items'}
```

The prop destructure (`src/lib/SvelteVirtualList.svelte:196-218`), abbreviated:

```ts
const {
    items = [], // Array of items to be rendered in the virtual list
    itemKey, // Stable identity used to preserve measurements through mutations
    // …
    bufferSize = 20, // Number of items to render outside visible area
    testId, // Base test ID for component elements (undefined = no data-testid attributes)
    onLoadMore, // Callback when more data needed (supports sync and async)
    // …
    onRangeChange // Public callback for visible-range / scroll-edge changes
}: SvelteVirtualListProps<TItem> = $props()
```

The existing `testId` member in `src/lib/types.ts:69-72`, which is the pattern to copy:

```ts
    /**
     * Base test ID for component elements to facilitate testing.
     */
    testId?: string
```

Members of `SvelteVirtualListProps` are **not** alphabetical; add `id`
directly above the `testId` doc comment.

Repo conventions that apply:

- **Svelte 5 runes** (`$props`, `$state`, `$derived`). No stores, no `export let`.
- **Arrow functions only** (`const foo = () => {}`), never `function` declarations.
- **Google-style JSDoc** on exported functions and non-trivial helpers, describing behavior.
- **4-space indentation, single quotes, no semicolons.** `trunk fmt` enforces this; do not hand-format.
- **Fixture pages self-report.** Every issue fixture shows a what/why/how
  description block and red/green stat rows, each value inside
  `[data-testid="stat-<name>"]` as `key=value` pairs. The Playwright spec
  asserts on those numbers, so the page a human looks at and CI check the
  same thing. Exemplar: `src/routes/tests/issues/issue-416/+page.svelte` and
  `tests/issues/issue-416.spec.ts`.
- **Wait conditions require a digit.** A stat shows `—` before its probe has
  run, so specs wait on `/duplicateIds=\d/`, never on the bare `duplicateIds=`.

## Commands you will need

| Purpose                 | Command                                                                           | Expected on success                              |
| ----------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------ |
| Install                 | `pnpm install`                                                                    | exit 0                                           |
| Typecheck               | `pnpm run check`                                                                  | `0 ERRORS` (11 pre-existing warnings are normal) |
| One unit file           | `pnpm run test:only src/lib/SvelteVirtualList.test.ts`                            | all pass                                         |
| All unit tests          | `pnpm test`                                                                       | all pass                                         |
| Browsers (once)         | `pnpm exec playwright install chromium firefox webkit`                            | exit 0                                           |
| One e2e spec            | `pnpm exec playwright test tests/issues/issue-455.spec.ts --project=chromium`     | all pass                                         |
| Full e2e, three engines | `pnpm exec playwright test --project=chromium --project=firefox --project=webkit` | all pass                                         |
| Format                  | `trunk fmt <files>`                                                               | exit 0                                           |
| Lint                    | `trunk check <files>`                                                             | `No issues`                                      |

Notes:

- Use `pnpm`. Never run `bun test`, `npm test`, `prettier` or `pnpm run lint` directly.
- Trunk is the format and lint authority (`.trunk/trunk.yaml`).
- **Stale preview server.** Playwright builds the app and serves it on port
  4173, but reuses any server already listening there. Before every e2e run,
  run `lsof -i :4173`. If something is listening, stop it first, or the run
  tests an old build and Step 1/Step 3 results will be wrong.
- The commit hook (`.husky/pre-commit`) runs `trunk fmt`, `trunk check --fix`
  and `pnpm run check`. A commit that does not typecheck is rejected, which
  is why Step 1 adds the type before the behavior.

## Scope

**In scope** (the only files you should modify or create):

- `src/lib/types.ts`
- `src/lib/SvelteVirtualList.svelte`
- `src/lib/SvelteVirtualList.test.ts`
- `src/routes/tests/issues/issue-455/+page.svelte` (create)
- `tests/issues/issue-455.spec.ts` (create)
- `README.md`
- `docs/src/routes/docs/api/props/+page.svx`
- `docs/src/routes/docs/api/types/+page.svx`
- `.agents/.plans/configurable-ids/README.md` (status row only)

**Out of scope** (do NOT touch, even though they look related):

- `tests/issues/issue-300.spec.ts` and `docs/src/routes/perf-test/+page.svelte`
  — both select `#virtual-list-viewport`. They keep working because the
  default ids do not change. Leave them alone.
- `src/lib/test/TestWrapper.svelte` — already forwards `id` through `{...restProps}`.
- The `data-testid`, `class` and `data-svl-*` attributes on the same elements.
- Per-item elements. Rows do not get ids.
- `package.json` version — releases bump it automatically.
- Any other omission you notice in the docs types block (it is missing
  several props). Add `id` only.

## Git workflow

- Branch: `fix/issue-455-configurable-ids`. It already exists locally, cut
  from `origin/main` at `c8d959a`. If it is missing, create it from `origin/main`.
- Two commits, conventional-commit style (example from this repo's log:
  `fix: hold scroll through keyed mutations, stop onLoadMore stall loop (#446)`):
    1. After Step 1: `test: add failing fixture and tests for configurable DOM ids (#455)`
    2. After Step 4: `feat: add an id prop for configurable DOM ids (#455)`
- Do NOT push or open a PR unless the operator instructed it.

## Steps

### Step 1: Declare the type, then write the failing fixture, spec and unit tests

The red state is: the `id` prop exists in the type but the component ignores it.

**1a. Add the type only.** In `src/lib/types.ts`, directly above the
`testId` doc comment, add:

```ts
    /**
     * Base for the DOM `id` attributes of the four structural elements:
     * `{id}-container`, `{id}-viewport`, `{id}-content` and `{id}-items`.
     * Give each list on a page its own `id` so the ids stay unique. A missing
     * or blank value keeps the default base.
     * @default 'virtual-list'
     */
    id?: string
```

Do not touch the component in this step.

**1b. Create the fixture** `src/routes/tests/issues/issue-455/+page.svelte`.
Model the structure and the `<style>` block on
`src/routes/tests/issues/issue-416/+page.svelte` (description block, stat
rows, a re-run button). Copy that file's `<style>` block and delete any rule
whose selector your page does not use.

The page renders three lists inside one root element
`<div data-testid="issue-455-lists">`, each in its own fixed-height wrapper
(for example `height: 240px`), each with 200 simple items:

| Wrapper `data-testid` | List props                     | Purpose                               |
| --------------------- | ------------------------------ | ------------------------------------- |
| `default-wrap`        | `testId="default"`, no `id`    | The default ids must stay as they are |
| `alpha-wrap`          | `testId="alpha"`, `id="alpha"` | Custom ids                            |
| `beta-wrap`           | `testId="beta"`, `id="beta"`   | A second list with custom ids         |

Rendered rows must NOT carry an `id` attribute of their own.

Compute the stats shortly after mount (300ms timeout, like the exemplar) and
again from a "Re-run" button. Target logic:

```ts
const PARTS = ['container', 'viewport', 'content', 'items'] as const
const DEFAULT_BASE = 'virtual-list'
const CUSTOM_BASES = ['alpha', 'beta'] as const

const measure = () => {
    const root = document.querySelector('[data-testid="issue-455-lists"]') as HTMLElement

    // (a) The list with no id prop keeps the four default ids.
    const defaultWrap = root.querySelector('[data-testid="default-wrap"]') as HTMLElement
    const present = PARTS.filter((part) =>
        defaultWrap.querySelector(`#${DEFAULT_BASE}-${part}`)
    ).length

    // (b) Each part of a list with an id prop carries `{id}-{part}`. The
    // element is found by its data-testid, so this does not depend on the
    // id it is checking.
    let matched = 0
    for (const base of CUSTOM_BASES) {
        for (const part of PARTS) {
            const el = root.querySelector(`[data-testid="${base}-${part}"]`)
            if (el?.id === `${base}-${part}`) matched += 1
        }
    }

    // (c) No id value appears twice across the three lists.
    const counts = new Map<string, number>()
    for (const el of root.querySelectorAll<HTMLElement>('[id]')) {
        counts.set(el.id, (counts.get(el.id) ?? 0) + 1)
    }
    const duplicateIds = [...counts.values()].filter((n) => n > 1).length

    return { present, matched, duplicateIds }
}
```

Render three stat rows. Before the probe runs, each value shows `—` in place
of the numbers:

| `data-testid`  | Text                           | Green when           |
| -------------- | ------------------------------ | -------------------- |
| `stat-default` | `present={present} expected=4` | `present === 4`      |
| `stat-custom`  | `matched={matched} expected=8` | `matched === 8`      |
| `stat-unique`  | `duplicateIds={duplicateIds}`  | `duplicateIds === 0` |

The description block must say, in plain words: what the bug is (hardcoded
ids, so two lists duplicate them), why it is bad (invalid HTML; id lookups
hit the wrong list), and how it is measured (the three rows above).

**1c. Create the spec** `tests/issues/issue-455.spec.ts`, modeled on
`tests/issues/issue-416.spec.ts`:

```ts
import { expect, test } from '@playwright/test'
import { readStats, stat } from '../../src/lib/test/utils/statsLine.js'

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
```

Add a header comment like the exemplar's, describing the issue and the fixture.

**1d. Add unit tests** to `src/lib/SvelteVirtualList.test.ts`: a new
`describe('DOM ids (issue #455)', …)` block inside the top-level
`describe('SvelteVirtualList Component', …)`. Model each test on the
existing one at lines 69–88, which renders through `TestWrapper`, awaits
`vi.runAllTimersAsync()`, then queries with `screen.findByTestId`:

```ts
        test('renders with empty items array', async () => {
            render(TestWrapper, {
                props: {
                    testId: 'test-list',
                    items: []
                }
            })

            await vi.runAllTimersAsync()

            const viewport = await screen.findByTestId('test-list-viewport')
            expect(viewport).toBeInTheDocument()
```

Write these five tests (use `toHaveAttribute('id', …)` from jest-dom):

1. **No `id` prop** → the elements with test ids `x-container`,
   `x-viewport`, `x-content`, `x-items` have ids `virtual-list-container`,
   `virtual-list-viewport`, `virtual-list-content`, `virtual-list-items`.
2. **`id: 'alpha'`** → the same four elements have ids `alpha-container`,
   `alpha-viewport`, `alpha-content`, `alpha-items`.
3. **Blank `id`** (`''` and `'   '`, one render each) → the default four ids.
4. **Two lists, `id: 'alpha'` and `id: 'beta'`**, rendered in the same test
   → collect every `[id]` under `document.body` and assert no value repeats.
5. **`id` changes at runtime** → render with `id: 'alpha'`, `rerender` with
   `id: 'beta'` (pass the full props again, as the existing rerender tests
   at lines 180–215 do), assert the viewport's id is now `beta-viewport`.

**Verify (red)**:

- `pnpm run check` → `0 ERRORS`.
- `pnpm run test:only src/lib/SvelteVirtualList.test.ts` → tests 1 and 3
  PASS; tests 2, 4 and 5 FAIL. Test 2 fails with a message like
  `Expected the element to have attribute: id="alpha-container"` /
  `Received: id="virtual-list-container"`.
- `lsof -i :4173` shows nothing listening, then
  `pnpm exec playwright test tests/issues/issue-455.spec.ts --project=chromium`
  → the "keeps the default ids" test PASSES; the other two FAIL with
  `matched` received `0` (expected 8) and `duplicateIds` received `4`
  (expected 0).

If the red numbers differ from these, see STOP conditions.

Format, lint, then commit the red state:
`trunk fmt` and `trunk check` on the files you changed, then commit with
`test: add failing fixture and tests for configurable DOM ids (#455)`.

### Step 2: Make the component derive its ids from the prop

In `src/lib/SvelteVirtualList.svelte`:

1. Add `id` to the prop destructure, directly above `testId`:

    ```ts
        id, // Base for the four structural DOM ids (undefined or blank = 'virtual-list')
    ```

2. Directly below the destructure's closing `}: SvelteVirtualListProps<TItem> = $props()` line, add:

    ```ts
    // The ids exist only as hooks for consumers; nothing in this component
    // reads them. A blank id falls back to the default base so the four
    // ids stay what they have always been (issue #455).
    const DEFAULT_ID_BASE = 'virtual-list'
    const idBase = $derived(id?.trim() || DEFAULT_ID_BASE)
    ```

3. Replace the four hardcoded ids in the template:

    | Line (approx.) | Before                        | After                     |
    | -------------- | ----------------------------- | ------------------------- |
    | 1627           | `id="virtual-list-container"` | `id="{idBase}-container"` |
    | 1637           | `id="virtual-list-viewport"`  | `id="{idBase}-viewport"`  |
    | 1652           | `id="virtual-list-content"`   | `id="{idBase}-content"`   |
    | 1666           | `id="virtual-list-items"`     | `id="{idBase}-items"`     |

Change nothing else on those elements. Do not change the `class` fallbacks
(`'virtual-list-container'` and so on): those are class names, not ids.

**Verify (green)**:

- `pnpm run check` → `0 ERRORS`.
- `pnpm run test:only src/lib/SvelteVirtualList.test.ts` → all pass, including the five new tests.
- `lsof -i :4173` shows nothing listening, then
  `pnpm exec playwright test tests/issues/issue-455.spec.ts --project=chromium`
  → 3 passed.
- `grep -n 'id="virtual-list-' src/lib/SvelteVirtualList.svelte` → no matches.

### Step 3: Document the prop

1. `README.md` — in the Props table, add a row directly above the `testId` row:

    ```markdown
    | `id` | `string` | `'virtual-list'` | Base for the DOM ids `{id}-container`, `{id}-viewport`, `{id}-content`, `{id}-items`; set one per list so ids stay unique |
    ```

    `trunk fmt README.md` realigns the table columns; let it.

2. `docs/src/routes/docs/api/props/+page.svx` — add a new `### id` section
   as the last subsection under `## Optional Props` (after
   `### defaultEstimatedItemHeight`, before `## Infinite Scroll Props`).
   Model it on the existing `### testId` section at the bottom of the file:

    ````markdown
    ### id

    Base for the DOM `id` attributes of the list's four structural elements.

    ```typescript
    id?: string
    ```

    - **Default**: `'virtual-list'`

    The component renders these ids:

    - `{id}-container`
    - `{id}-viewport`
    - `{id}-content`
    - `{id}-items`

    Ids must be unique in a document. When a page has more than one list, give each its own `id`. A missing or blank value uses the default, so a single list keeps the ids `virtual-list-container`, `virtual-list-viewport`, `virtual-list-content` and `virtual-list-items`.
    ````

3. `docs/src/routes/docs/api/types/+page.svx` — in the
   `type SvelteVirtualListProps<TItem = any>` code block, add `id?: string`
   on the line directly above `testId?: string`. Add nothing else.

**Verify**: `trunk check README.md docs/src/routes/docs/api/props/+page.svx docs/src/routes/docs/api/types/+page.svx` → `No issues`.

### Step 4: Run the full gate and commit

1. `trunk fmt` on every file you changed, then `trunk check` on them → `No issues`.
2. `pnpm run check` → `0 ERRORS`.
3. `pnpm test` → all pass.
4. `lsof -i :4173` shows nothing listening, then
   `pnpm exec playwright test --project=chromium --project=firefox --project=webkit`
   → all pass. This is the whole e2e suite on three engines and takes
   several minutes.
5. `git status --short` → only in-scope files are listed.
6. Commit: `feat: add an id prop for configurable DOM ids (#455)`.
7. Update the status row in `.agents/.plans/configurable-ids/README.md` to `DONE`.

## Test plan

- **Red-first anchor**: the Step 1 fixture spec and unit tests 2, 4 and 5.
  Against the current component they fail because every list renders the
  hardcoded `virtual-list-*` ids: `matched=0` of 8, `duplicateIds=4`. After
  Step 2 they pass: `matched=8`, `duplicateIds=0`.
- **Backward-compatibility guards** (green before and after, and must stay
  green): unit tests 1 and 3, and the "keeps the default ids" e2e test.
  These are what stop a later change from silently dropping the default ids.
- **New tests**: 5 unit tests in `src/lib/SvelteVirtualList.test.ts`
  (pattern: the test at lines 69–88 of that file); 3 e2e tests in
  `tests/issues/issue-455.spec.ts` (pattern: `tests/issues/issue-416.spec.ts`).
- **Existing tests that prove nothing regressed**: `tests/issues/issue-300.spec.ts`
  selects `#virtual-list-viewport` on a list with no `id` prop and must still pass.

## Done criteria

ALL must hold:

- [ ] `pnpm run check` reports `0 ERRORS`
- [ ] `pnpm test` exits 0, including the 5 new `DOM ids (issue #455)` tests
- [ ] `pnpm exec playwright test tests/issues/issue-455.spec.ts --project=chromium --project=firefox --project=webkit` → 9 passed
- [ ] `pnpm exec playwright test tests/issues/issue-300.spec.ts --project=chromium` passes
- [ ] The Step 1 tests existed and failed before Step 2 (recorded by the first commit)
- [ ] `grep -n 'id="virtual-list-' src/lib/SvelteVirtualList.svelte` returns no matches
- [ ] `grep -n "DEFAULT_ID_BASE = 'virtual-list'" src/lib/SvelteVirtualList.svelte` returns exactly one match
- [ ] `grep -c 'id?: string' src/lib/types.ts` returns `1`
- [ ] `trunk check` on the changed files reports `No issues`
- [ ] `git status --short` lists no file outside the in-scope list
- [ ] Status row updated in `.agents/.plans/configurable-ids/README.md`

## STOP conditions

Stop and report back (do not improvise) if:

- The code at lines 196–218 or at the four id lines does not match the
  excerpts in "Current state".
- In Step 1, the red numbers are not `matched=0` and `duplicateIds=4`, or
  the "keeps the default ids" test fails. Either the fixture is wrong or the
  component already handles `id`; do not adjust assertions to fit.
- In Step 1, unit test 1 or 3 fails. That means the default ids are not what
  this plan says they are.
- After Step 2, `tests/issues/issue-300.spec.ts` fails. The default ids changed, which this plan forbids.
- Any e2e result looks stale (for example Step 2 changes nothing). Check
  `lsof -i :4173` for a leftover preview server before concluding anything.
- A step's verification fails twice after a reasonable fix attempt.
- The fix appears to need a file outside the in-scope list.

## Maintenance notes

- **Reviewer focus**: the diff to the component should be one destructured
  prop, two declarations, and four attribute changes. Anything more is out of scope.
- **Invalid id strings are the consumer's problem.** The value is trimmed
  and otherwise used as given. An `id` containing a space produces an
  invalid id; the component does not validate or sanitize it.
- **Two lists that both omit `id` still collide.** That is the accepted cost
  of keeping the defaults. Two follow-ups were considered and deferred:
  a dev-mode warning when two mounted lists share an id base, and removing
  the default ids in a future major version.
- **If the component later wires ARIA relationships by id** (for example
  `aria-controls` or `aria-activedescendant`), it will need ids that are
  unique without consumer help. Use Svelte's `$props.id()` then; that needs
  Svelte 5.20 and a peer-dependency bump from `^5.0.0`.
- **`data-svl-container`, `data-svl-viewport`, `data-svl-content` and
  `data-svl-items`** remain the id-independent way to select the parts.
