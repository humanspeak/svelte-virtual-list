<script lang="ts">
    import {
        CodeReferenceV2,
        ExampleV2,
        formatSheetLabel,
        getSeoContext,
        type ExampleSection
    } from '@humanspeak/docs-kit'
    import { demoCodeSample } from '#lib/demo-loaders.js'
    import VariableHeightDemo from '#lib/examples/variable-height/demos/Default.svelte'

    const seo = getSeoContext()
    if (seo) {
        seo.title = 'Variable Height | Examples | Svelte Virtual List'
        seo.h1 = { title: 'Variable Height' }
        seo.description =
            'Virtual list with automatic handling of variable item heights, supporting dynamic content like accordions and expandable rows.'
        seo.ogTitle = 'Variable Heights'
        seo.ogTagline = 'Auto-measured items with dynamic content.'
        seo.ogFeatures = ['Auto Measurement', 'Dynamic Content', 'Expandable Rows', 'Mixed Sizes']
        seo.ogSlug = 'examples-variable-height'
    }

    const SOURCE_URL =
        'https://github.com/humanspeak/svelte-virtual-list/blob/main/docs/src/lib/examples/variable-height/demos/Default.svelte'

    const sections: ExampleSection[] = [
        {
            figId: 'FIG-001',
            tag: 'MEASUREMENT',
            title: { prefix: 'dynamic ', accent: 'heights', end: '.' },
            description:
                'Rows can grow after initial render. The list observes item heights, updates offsets, and preserves scroll behavior as content expands. Read the [variable heights guide](/docs/variable-heights) for measurement and estimation details.',
            snippet: demo,
            codeSnippet: code,
            barCells: [
                { k: 'items', v: '1,000' },
                { k: 'content', v: 'expandable' },
                { k: 'height', v: 'auto measured' }
            ],
            sourceUrl: SOURCE_URL
        }
    ]
</script>

{#snippet demo()}
    <VariableHeightDemo />
{/snippet}

{#snippet code()}
    <CodeReferenceV2
        samples={[
            demoCodeSample(
                'variable-height/demos/Default.svelte',
                'variable-height',
                'Default.svelte'
            )
        ]}
        columns={1}
    />
{/snippet}

{#each sections as section, i (section.figId)}
    <ExampleV2 {...section} sheetLabel={formatSheetLabel(i, sections.length)} codeLabel="show code">
        {@render section.snippet()}
    </ExampleV2>
{/each}
