<script lang="ts">
    import { CompareIndexV2 } from '@humanspeak/docs-kit'
    import { competitors, ours } from '#lib/compare-data.js'
</script>

<CompareIndexV2
    {competitors}
    {ours}
    introHtml="Choose <b>Svelte Virtual List</b> for a Svelte 5 component with automatic row measurement and infinite loading. Choose <b>TanStack Virtual</b> for a headless grid or custom layout. Compare variable heights, scroll controls and SSR before migrating from <b>@sveltejs/svelte-virtual-list</b>."
/>
