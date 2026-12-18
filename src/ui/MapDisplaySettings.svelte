<!-- Settings: how the ship and route are shown on the map, and the ship window. -->
{#if !part || part === 'ships'}
<div class="grid">
    <label
        >Ship symbols every
        <select bind:value={$shipStepH}>
            <option value={0}>off</option>
            {#each [1, 2, 3, 6, 12, 24] as h}<option value={h}>{h} h</option>{/each}
        </select>
    </label>
    <label
        >Ship symbol
        <span class="sym">
            <select bind:value={$shipStyle}>
                {#each SHIP_STYLES as s}<option value={s.id}>{s.label}</option>{/each}
            </select>
            <span class="sym__preview" title="Seen from above, bow up. Turns red on an IMO roll/broaching warning">{@html shipSymbolSvg($shipStyle, 34)}</span>
        </span>
    </label>
</div>
{/if}
{#if !part || part === 'windows'}
<label class="check" title="A bar at the top of the map with the weather where the mouse rests, at Windy's map time (computer only)">
    <input type="checkbox" checked={$cursorBar.on} on:change={e => cursorBar.update(b => ({ ...b, on: e.currentTarget.checked }))} />
    Weather under the cursor (bar at the top of the map)
</label>
<label class="check" title="Three rings around the ship at the map time; their spacing follows the map scale (10 / 20 / 30 nm … 100 / 200 / 300 nm)">
    <input type="checkbox" bind:checked={$rangeRings} />
    Range rings around the ship (3 rings, spacing follows the map scale)
</label>
<label class="check" title="Colours of the Passagewise panel and windows, like an ECDIS palette: Day, Dusk (softer text) or Night (near-black, dim; also the header button with the moon)">
    Screen colours
    <select data-g="palette" value={$nightMode ? 'night' : $panelDim ? 'dusk' : 'day'} on:change={e => setPalette(e.currentTarget.value === 'night' ? 'night' : e.currentTarget.value === 'dusk' ? 'dusk' : 'day')}>
        <option value="day">Day</option>
        <option value="dusk">Dusk (softer text)</option>
        <option value="night">Night (dark)</option>
    </select>
</label>
<!-- screen language (owner, 2026-12-17: "start wiring in the languages"); drafts only when picked here (src/lib/i18n.ts) -->
<label class="check" data-g="set-lang" title="Language of the Passagewise screens. Automatic = Windy's language once that translation has been checked by a native seafarer, else English. The activity log, PDFs and route files stay in English.">
    {$_('Screen language')}
    <select bind:value={$langPref}>
        <option value="auto">{$_('Automatic (English until your language is checked)')}</option>
        {#each LANGS as l}<option value={l.code}>{l.name}{l.status === 'draft' ? ' (draft)' : ''}</option>{/each}
    </select>
</label>
{#if LANGS.find(l => l.code === $langPref)?.status === 'draft'}
    <p class="pp-note g-hl" data-g="lang-draft">⚠ {LANGS.find(l => l.code === $langPref)?.name}: draft translation, not yet checked by a native seafarer. Some screens are still in English. If a warning or limit reads oddly, switch to English: the English text is the one that counts.{#if $lang !== $langPref} <b>Not loaded (no internet?): English shown.</b>{/if}</p>
{/if}
{#if $nightMode}
    <label class="check" title="At night, also darken Windy's map (and the route and ships on it) while Passagewise is open">
        <input type="checkbox" data-g="night-map" bind:checked={$nightMap} />
        At night, also darken the map
    </label>
{/if}
<label class="check" title="Windy's pressure lines (isobars). Windy's own isolines menu can still change or hide them.">
    <input type="checkbox" bind:checked={$showIsobars} on:change={() => $showIsobars && showPressureLines()} />
    Show isobars (pressure lines) when the plugin opens
</label>
{#if !IS_APP}
<label class="check" title="When the panel is closed (on a phone also when it is pulled all the way down), a small Passagewise button stays on the map and the route, ships, charts, graph and ship windows keep working; one click opens the panel again. On a computer the button can be dragged. Its ✕ closes Passagewise fully.">
    <input type="checkbox" bind:checked={$reopenTab} />
    Leave a "Passagewise" button on the map when the panel is closed, and keep the route and windows on screen (click it to open again)
</label>
{/if}
{/if}
{#if !part || part === 'ships'}
<label class="check" title="One ring round the ship: an arrow head per wave from where it comes, height / period outside, wind barb on the ship. Amber = alert, red = limit or IMO warning.">
    <input type="checkbox" bind:checked={$shipWeather} />
    Show SWH, sea, swell 1, swell 2 and wind on the ship symbols (after "Get forecast" in the Weather tab)
</label>
<div class="check sub gstyle" data-g="glyph-style">
    <label for="pp-glyph-style">Drawn as</label>
    <select id="pp-glyph-style" bind:value={$glyphStyle}>
        {#each GLYPH_STYLES as o}<option value={o.id}>{o.no}. {o.name}</option>{/each}
    </select>
    <Hint title="How the weather is drawn on the ships"><p>The eleven designs of the PDF "Ship weather symbol: 10 ways to show it" (0 = the rings used before 0.29, 1 = one ring, the default). All show where the wind and waves come FROM, heights as plain numbers and periods as "7s"; red = a limit broken, amber = an alert. The card and bar styles need more room, so fewer ships carry weather on the map.</p></Hint>
</div>
<div class="swatches">
        <span class="pp-note">Flag colours (map symbols, polar diagram and ship window):</span>
        {#each FLAG_KINDS as [k, label]}
            <div class="swrow">
                <span class="swlabel">{label}</span>
                {#each FLAG_PALETTE as c}
                    <button
                        class="sw"
                        class:on={$flagColors[k] === c}
                        style="background:{c}"
                        title={c}
                        on:click={() => flagColors.update(f => ({ ...f, [k]: c }))}
                    />
                {/each}
            </div>
        {/each}
        <span class="pp-note">Amber and red are kept for warnings (your limits), so they are not offered here.</span>
    </div>
{/if}
{#if !part || part === 'windows'}
<label class="check" title="Grey dashed lines in the graph window where the ocean current forecast ends (about 8-10 days) and where the weather forecast ends (the usual weather of the month, C, after)" data-g="set-graph-marks">
    <input type="checkbox" checked={$graphState.marks} on:change={e => graphState.update(g => ({ ...g, marks: e.currentTarget.checked }))} />
    Graphs: mark where the current forecast and the weather forecast end
</label>
<label class="check" title="The map pans so the ship at Windy's slider time stays in the middle. The map stays north up.">
    <input type="checkbox" bind:checked={$followShip} />
    Keep the ship centred on the map (the map follows the ship, north up)
</label>
<label class="check" data-g="set-simple" title="For vessels with no ECDIS (small ships, yachts, sailing and rowing boats): fewer settings, no RPM / fuel, no ECDIS route files, its own colours. Also the sail button in the header.">
    <input type="checkbox" bind:checked={$simpleView} />
    Simplified view: small craft, no ECDIS (sailing and rowing boats, small ships)
</label>
<label class="check" title="Route name, times in UTC, the ship and swell / sea / wind / current at the slider time">
    <input type="checkbox" bind:checked={$showShipBox} />
    Show the ship info window on the map (top left, drag to move)
</label>
<div class="fw-row">
    <span>Floating windows: drag the title bar to move, any edge or corner to resize; – minimise, ↺ original size, ✕ close.</span>
    <button class="pp-btn pp-btn--ghost small" title="Ship window, graphs, weather bar and the map keys closed earlier come back" on:click={showAll}>Show closed windows again</button>
    <button class="pp-btn pp-btn--ghost small" title="Every floating window back to its original size and place" on:click={resetAll}>All windows to original size</button>
</div>
{/if}
{#if !part || part === 'ships'}
<div class="grid colors">
    <label class="col">Track colour <input type="color" value={$route.color || '#ff2d95'} on:change={e => setColor('color', e)} /></label>
    <label class="col">Sailed part colour (voyage) <input type="color" value={$route.doneColor || '#9e9e9e'} on:change={e => setColor('doneColor', e)} /></label>
</div>
{/if}

<script lang="ts">
    import { IS_APP } from '../lib/appMode';
    import Hint from './base/Hint.svelte';
    import { GLYPH_STYLES } from '../lib/glyphStyles';
    /** Show only this piece of the group (a gear beside a function); null = all of it */
    export let part: string | null = null;
    import { FLAG_PALETTE, type FlagColors } from '../lib/shipGlyph';
    const FLAG_KINDS: [keyof FlagColors, string][] = [
        ['swh', 'SWH'],
        ['sea', 'Wind sea'],
        ['swell', 'Swell 1'],
        ['swell2', 'Swell 2'],
    ];
    import { SHIP_STYLES, shipSymbolSvg } from '../lib/shipSymbols';
    import { showPressureLines } from '../windy/weatherJobs';
    import { reopenWindows, resetAllWindows } from './floatWin';
    import { graphState } from './graphState';
    import { logEvent } from '../lib/activityLog';
    import { _, LANGS, lang } from '../lib/i18n';
    import { langPref, simpleView, cursorBar, glyphStyle, rangeRings, flagColors, followShip, nightMap, nightMode, panelDim, reopenTab, setPalette, route, shipStepH, shipStyle, shipWeather, showIsobars, showShipBox, updateRoute } from '../state';

    function showAll() {
        reopenWindows();
        showShipBox.set(true);
        cursorBar.update(b => ({ ...b, on: true }));
        graphState.update(s => ({ ...s, open: true }));
        logEvent('settings', 'Closed floating windows shown again');
    }
    function resetAll() {
        resetAllWindows();
        logEvent('settings', 'All floating windows back to their original size and place');
    }
    function setColor(k: 'color' | 'doneColor', e: Event) {
        const v = (e.target as HTMLInputElement).value;
        updateRoute(r => (r[k] = v));
    }
</script>

<style lang="less">
    .fw-row {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        align-items: center;
        margin: 6px 0;
        font-size: 11.5px;
        color: var(--g-text-2);
        span {
            flex: 1 1 100%;
        }
    }
    .grid {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 6px 10px;
        margin-bottom: 4px;
        label {
            display: flex;
            flex-direction: column;
            font-size: 11px;
        }
    }
    .check {
        display: flex;
        gap: 4px;
        align-items: center;
        margin: 3px 0;
    }
    .sym {
        display: flex;
        align-items: center;
        gap: 6px;
        select {
            flex: 1;
        }
    }
    .sym__preview {
        line-height: 0;
        background: rgba(255, 255, 255, 0.12);
        border-radius: 4px;
        padding: 1px;
    }
    .swatches {
        margin: 2px 0 6px 22px;
    }
    .swrow {
        display: flex;
        align-items: center;
        gap: 3px;
        margin-bottom: 3px;
    }
    .swlabel {
        width: 70px;
        font-size: 11px;
    }
    .sw {
        width: 18px;
        height: 14px;
        border: 1px solid rgba(0, 0, 0, 0.6);
        border-radius: 3px;
        cursor: pointer;
        padding: 0;
        &.on {
            outline: 2px solid #fff;
            outline-offset: 1px;
        }
    }
    .colors {
        margin-top: 6px;
    }
    input[type='color'] {
        width: 60px;
        height: 24px;
        padding: 0;
        border: 1px solid rgba(255, 255, 255, 0.3);
        background: none;
    }
</style>
