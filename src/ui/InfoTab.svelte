<!-- Short explanations for mariners: weather models, which to use, data age, words used. Since 0.39 the plain-text
     chapters are the data file data/help/guide.html (downloaded once, kept; windy/helpLoad.ts): Windy's ~3 MB upload limit.
     The chapters that use the plugin's own data (gears, what's new) stay here. -->
<script lang="ts">
    import { onMount } from 'svelte';
    import { IS_APP } from '../lib/appMode';
    import { RELEASE_NOTES } from '../lib/releaseNotes';
    import { SETTINGS_GROUPS } from './settings/registry';
    import { goScreen } from './nav';
    import Icon from './base/Icon.svelte';
    import { loadGuide, loadOlderNotes, safeGuide } from '../windy/helpLoad';
    let notes = RELEASE_NOTES;
    let q = '';
    let box: HTMLDivElement;
    let chapters: HTMLDivElement;
    let state: 'loading' | 'ok' | 'failed' = 'loading';
    onMount(() => {
        loadGuide().then(
            html => {
                chapters?.replaceChildren(safeGuide(html));
                state = 'ok';
            },
            () => (state = 'failed'),
        );
        loadOlderNotes().then(list => (notes = [...RELEASE_NOTES, ...list]));
    });
    // filter the chapters by the search words (open the ones that match)
    $: if (box && state) {
        const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
        for (const d of Array.from(box.querySelectorAll('details.gd')) as HTMLDetailsElement[]) {
            const t = (d.textContent ?? '').toLowerCase();
            const hit = words.every(w => t.includes(w));
            d.style.display = hit ? '' : 'none';
            if (words.length) d.open = hit;
        }
    }
</script>
<div class="gd-top">
    <div class="g-status g-status--warn">Planning aid only. "No warning" does not mean safe. The master decides.</div>
    <input class="gd-search" type="search" placeholder="Search the guide" bind:value={q} aria-label="Search the guide" />
</div>
<div class="gd-box" class:gd-app={IS_APP} bind:this={box}>
    <details class="gd"><summary>Gears: where is the setting for…?</summary><div class="gd__b">
    <p>A small <b>gear</b> <Icon name="gear" size={14} /> beside a function opens its settings <b>right there</b>, under the card or the line: the table or diagram stays on screen and changes as you change the setting. Close it with <b>Done</b>, the gear again, or <b>Esc</b>. Gears on the ship window, the map keys and the weather bar open one small floating settings window.</p>
    <p><b>The Settings section still has everything</b>, with a search box. "All settings" in a fold-out takes you there, to the same group.</p>
    <table class="tbl">
        <tr><th>Settings group</th><th>Gear beside it in</th></tr>
        {#each SETTINGS_GROUPS as g}
            <tr><td><b>{g.title}</b><br /><span class="pp-note">{g.hint}</span></td><td>{#each g.usedIn as u, i}{i ? ' · ' : ''}<button type="button" class="gd-link" on:click={() => goScreen({ tab: u.tab, seg: u.seg })}>{u.label}</button>{/each}</td></tr>
        {/each}
    </table>
    <p class="pp-note">On the map: right-click on open water for port weather, tides, a waypoint or the SAR datum there. While a click on the map does something (adding waypoints, picking a place) a note at the top of the map says so; Esc stops it.</p>
    </div></details>
    <div bind:this={chapters} data-g="guide-chapters"></div>
    {#if state !== 'ok'}
        <p class="pp-note" data-g="guide-state">{state === 'loading' ? 'Loading the guide…' : "The rest of the guide could not be loaded (it is downloaded once from the plugin's public code page and then kept): try again with internet."}</p>
        {#if state === 'failed' && !IS_APP}<p class="pp-note">Credits for data not from Windy: the Météo-France marine model data (wind sea, currents, sea temperature, tide) and the free backup forecast come through Open-Meteo.com (CC BY 4.0).</p>{/if}
    {/if}
    <details class="gd"><summary>What's new (release notes)</summary><div class="gd__b"><ul>
        {#each notes as r}
            <li><b>{r.version}</b> ({r.date}): {r.notes.join(' ')}</li>
        {/each}
    </ul>
    <p class="pp-note">Versions 0.22.0 and older: RELEASE-HISTORY.md on the plugin's public code page (github.com/nodecentral1990-cell/galenea-windy-plugin). Updates: ⚙ Settings → Updates (check now, or by itself once a day; a green "Update" button appears next to the ⓘ when a new version is out).</p></div></details>
</div>
<style>
    button.gd-link {
        border: 0;
        background: none;
        padding: 0;
        color: var(--g-accent-hover);
        font: inherit;
        cursor: pointer;
        text-decoration: underline;
        text-align: left;
    }
    .gd-top {
        position: sticky;
        top: 52px;
        z-index: 2;
        background: var(--g-bg-0);
        padding-bottom: 8px;
    }
    .gd-search {
        width: 100%;
    }
    /* the downloaded chapters are not this component's own elements: the rules are global under .gd-box */
    .gd-box :global(.gd) {
        border: 1px solid var(--g-border);
        border-radius: 8px;
        background: var(--g-bg-1);
        margin: 0 0 6px;
    }
    .gd-box :global(.gd summary) {
        padding: 9px 12px;
        font-weight: 650;
        cursor: pointer;
        color: var(--g-text-1);
    }
    .gd-box :global(.gd[open] summary) {
        border-bottom: 1px solid var(--g-border);
    }
    .gd-box :global(.gd__b) {
        padding: 6px 12px 10px;
    }
    .gd-box :global(.tbl) {
        border-collapse: collapse;
        font-size: 11px;
        width: 100%;
    }
    .gd-box :global(.tbl th),
    .gd-box :global(.tbl td) {
        padding: 3px 4px;
        border-bottom: 1px solid rgba(255, 255, 255, 0.12);
        text-align: left;
        vertical-align: top;
    }
    .gd-box :global(.tbl th) {
        background: #333;
    }
    .gd-box :global(.tbl tr.use td) {
        background: rgba(46, 204, 113, 0.15);
    }
    .gd-box :global(.words td:first-child) {
        white-space: nowrap;
        width: 80px;
    }
    .gd-box :global(ul) {
        margin: 4px 0;
        padding-left: 18px;
        font-size: 12px;
    }
    .gd-box :global(ul ul) {
        margin-top: 2px;
    }
    .gd-box :global(li) {
        margin-bottom: 3px;
    }
    .gd-box :global([data-only='app']) {
        display: none;
    }
    .gd-box.gd-app :global([data-only='app']) {
        display: inline;
    }
    .gd-box.gd-app :global([data-only='web']) {
        display: none;
    }
</style>
