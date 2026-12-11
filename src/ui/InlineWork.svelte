<!-- Progress of a weather job inside the panel (owner, 2026-12-10: "instead of a pop up that prevents me working on the plugin,
     can it be done just below that respective tab 'read ***' etc, so that i can keep working"). The panel stays usable; only
     Windy's map and time slider are moved by the plugin while it reads a layer, so the note asks to leave those alone. -->
<div class="iw" data-g="inline-work" role="status" aria-live="polite">
    <div class="iw__head">
        <span class="iw__title"><Icon name="refresh" size={13} /> {job.title}</span>
        <button type="button" class="g-btn g-btn--s" data-g="inline-work-stop" on:click={() => (job.signal.cancelled = true)}>Stop</button>
    </div>
    {#each job.steps as s}
        {@const pct = s.total ? Math.round((100 * s.done) / s.total) : 0}
        <div class="iw__step">
            <span>{s.label}</span><b>{s.total ? `${pct} %` : 'waiting'}</b>
            <div class="iw__bar"><i style="width:{pct}%" /></div>
        </div>
    {/each}
    {#if job.paused}<p class="iw__paused">⏸ {job.paused}</p>{/if}
    {#if reads}<p class="iw__note">You can keep working in the panel. While it reads, leave Windy's map, layers and time slider alone (the plugin moves them and puts them back at the end).</p>{/if}
</div>

<script lang="ts">
    import Icon from './base/Icon.svelte';
    import type { Work } from '../state';

    export let job: Work;
    /** the job moves Windy's map / time (reading a layer) */
    $: reads = job.steps.length > 1 || /Windy's map/.test(job.title);
</script>

<style lang="less">
    .iw {
        margin: 6px 0;
        padding: 8px 10px;
        border: 1px solid var(--g-accent, #4d9cff);
        border-radius: 8px;
        background: var(--g-accent-soft, rgba(77, 156, 255, 0.16));
        font-size: 12px;
    }
    .iw__head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        margin-bottom: 4px;
    }
    .iw__title {
        font-weight: 600;
    }
    .iw__step {
        display: grid;
        grid-template-columns: 1fr auto;
        gap: 2px 8px;
        margin: 4px 0;
    }
    .iw__bar {
        grid-column: 1 / -1;
        height: 5px;
        border-radius: 3px;
        background: rgba(255, 255, 255, 0.15);
        overflow: hidden;
        i {
            display: block;
            height: 100%;
            background: var(--g-accent, #4d9cff);
        }
    }
    .iw__paused {
        background: #ffd28a;
        color: #000;
        border-radius: 4px;
        padding: 4px 6px;
        margin: 6px 0 0;
    }
    .iw__note {
        margin: 6px 0 0;
        opacity: 0.85;
    }
</style>
