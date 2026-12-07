<!-- Route › Distances (owner, 2026-11-02, point 8): port-to-port distances (great circle, rhumb line, along the sea
     lanes, canals passed) and the ports / canals / straits near the planned route, all shown on the map. -->
<div class="g-card">
    <div class="g-card__head">
        <span class="g-card__title">Port to port</span>
        <Hint title="Port-to-port distances">
            <p><b>Great circle</b> = shortest on the globe; <b>rhumb line</b> = constant course. Both straight from place to place, over land if it is in the way.</p>
            <p><b>Sea lanes</b> = along a network of shipping lanes (Eurostat SeaRoute / MARNET, EUPL-1.2), with canals and straits, so it goes round land. <b>Approximate</b>: built for statistics, not for navigation; real distances depend on the routeing, pilot stations and the berth.</p>
            <p>Port positions are approximate (open "sea-ports" list, MIT licence; about 1,600 ports). Pilot boarding places and traffic separation schemes: switch on the OpenSeaMap seamarks (Settings → Nautical charts and places).</p>
        </Hint>
        <div class="g-card__actions">
            <button class="g-btn g-btn--s" disabled={!rows.length} on:click={() => exportRows('xlsx')} title="Download as Excel"><Icon name="download" size={14} /> Excel</button>
            <button class="g-btn g-btn--s" disabled={!rows.length} on:click={() => exportRows('csv')}>CSV</button>
        </div>
    </div>
    <div class="ds-pick">
        <PlacePicker label="From" bind:place={from} {routeEnds} />
        <button class="g-ibtn ds-swap" title="Swap" aria-label="Swap from and to" on:click={swap}>⇄</button>
        <PlacePicker label="To" bind:place={to} {routeEnds} />
        <button class="g-btn g-btn--primary ds-add" disabled={!from || !to || busy} on:click={add}><Icon name="plus" size={15} /> Add</button>
    </div>
    {#if status}<div class="g-status" class:g-status--warn={statusWarn}>{status}</div>{/if}
    {#if rows.length}
        <div class="pp-scroll ds-tw">
            <table class="ds-tbl">
                <thead>
                    <tr>
                        <th><input type="checkbox" checked={sel.size === rows.length} on:change={allSel} title="Select all" aria-label="Select all" /></th>
                        <th>From</th><th>To</th>
                        <th class="g num" title="Great circle">GC nm</th><th class="num" title="Rhumb line">RL nm</th>
                        <th class="g num" title="Along the sea lanes (approximate)">Sea lanes nm</th><th>Via</th>
                        <th class="g num" title="Days at {speed} kn along the sea lanes">Days @ {speed} kn</th>
                    </tr>
                </thead>
                <tbody>
                    {#each rows as r, i}
                        <tr class:on={sel.has(i)} on:click={e => rowClick(i, e)} title="Click to show on the map; Ctrl/⌘-click to select several">
                            <td><input type="checkbox" checked={sel.has(i)} on:click|stopPropagation={() => toggle(i)} aria-label="Select row" /></td>
                            <td>{r.from}</td><td>{r.to}</td>
                            <td class="g num">{r.gcNm.toFixed(0)}</td><td class="num">{r.rlNm.toFixed(0)}</td>
                            <td class="g num"><b>{r.sea ? r.sea.distNm.toFixed(0) : '—'}</b></td>
                            <td class="via">{r.sea?.via.join(' · ') || '—'}</td>
                            <td class="g num">{r.sea && speed > 0 ? (r.sea.distNm / speed / 24).toFixed(1) : '—'}</td>
                        </tr>
                    {/each}
                </tbody>
            </table>
        </div>
        <div class="g-row ds-actions">
            <button class="g-btn g-btn--s" on:click={() => show([...sel].length ? [...sel] : rows.map((_, i) => i))}><Icon name="map" size={14} /> Show on map</button>
            <button class="g-btn g-btn--s g-btn--primary" data-g="route-options" disabled={sel.size !== 1 || !rows[[...sel][0]]?.sea} on:click={buildOptions} title="Routes for the selected row: the shortest and the other ways (e.g. Suez or round the Cape), on the map, in Compare, as your route"><Icon name="route" size={14} /> Route options</button>
            <button class="g-btn g-btn--s g-btn--danger" disabled={!sel.size} on:click={del}><Icon name="trash" size={14} /> Delete ({sel.size})</button>
            <button class="g-btn g-btn--s g-btn--ghost" on:click={clearMap}><Icon name="eyeOff" size={14} /> Clear map</button>
        </div>
        <div class="pp-note">Tick, or Ctrl/⌘-click, to select several. Map: <span class="k k--gc">GC</span> dashed · <span class="k k--rl">RL</span> dotted · <span class="k k--sea">sea lanes</span> solid.</div>
        {#if opt}
            <!-- Route builder (owner, 2026-12-06: "make a route also from that pilot to pilot station ... option to take various option
                 like suez or cape of good hope ... weather routing ... save that route in any format for ecdis ... compare") -->
            <div class="ds-opt" data-g="route-builder">
                <h4>Route options: {opt.a.name} → {opt.b.name}</h4>
                <div class="ds-pil">
                    <span>Start at pilot station (optional)</span><PositionInput kind="lat" value={pil.sLat} on:change={e => setPil('sLat', e.detail)} /><PositionInput kind="lon" value={pil.sLon} on:change={e => setPil('sLon', e.detail)} />
                    <span>End at pilot station (optional)</span><PositionInput kind="lat" value={pil.eLat} on:change={e => setPil('eLat', e.detail)} /><PositionInput kind="lon" value={pil.eLon} on:change={e => setPil('eLon', e.detail)} />
                </div>
                <div class="ds-ol" data-g="route-options-table">
                    {#each opt.list as o, i}
                        <label class="ds-o" class:on={optSel.has(i)} class:ds-arc={o.arctic}>
                            <input type="checkbox" checked={optSel.has(i)} on:change={() => (optSel = new Set(optSel.has(i) ? [...optSel].filter(x => x !== i) : [...optSel, i]))} />
                            <span title="Along the lanes {o.route.distNm.toFixed(0)} nm; the route as plotted {o.wp.nm.toFixed(0)} nm"><b>{o.label}</b> · {o.wp.nm.toFixed(0)} nm · {(o.wp.nm / speed / 24).toFixed(1)} days @ {speed} kn · {o.wp.pts.length} WP<small>{o.route.via.join(' · ') || 'open sea'}</small>{#if o.wp.landLegs}<small class="ds-land" data-g="route-option-land">{o.wp.landLegs} leg{o.wp.landLegs > 1 ? 's' : ''} still touch land on the coarse land map (narrows or a port approach?): check on the ECDIS</small>{/if}</span>
                        </label>
                    {/each}
                </div>
                <div class="g-row">
                    <button class="g-btn g-btn--s" data-g="route-options-compare" disabled={!optSel.size} on:click={toCompare} title="Each ticked option goes on the map in its own colour and into Optimise → Compare (weather, fuel, ETA side by side)"><Icon name="map" size={14} /> Map and Compare ({optSel.size})</button>
                    <button class="g-btn g-btn--s g-btn--primary" data-g="route-options-use" disabled={optSel.size !== 1} on:click={useOption} title="Make the ticked option your route (the route there now is kept in Compare)"><Icon name="route" size={14} /> Use as my route</button>
                </div>
                {#if used}
                    <div class="g-row" data-g="route-options-next">
                        <button class="g-btn g-btn--s" on:click={() => goScreen({ tab: 'route', seg: 'waypoints' })} title="Route → Waypoints → Save: RTZ, Transas, Furuno, JRC, GPX, Excel and the other formats"><Icon name="download" size={14} /> Save for the ECDIS</button>
                        <button class="g-btn g-btn--s" on:click={() => goScreen({ tab: 'optimise', seg: 'route' })} title="Optimise → Change the track: least fuel within your weather limits"><Icon name="bolt" size={14} /> Weather routing</button>
                        <button class="g-btn g-btn--s" on:click={() => goScreen({ tab: 'optimise', seg: 'compare' })}><Icon name="compare" size={14} /> Compare</button>
                    </div>
                {/if}
                <p class="g-status g-status--warn">Approximate, not for navigation: the way comes from a statistics network of shipping lanes; the route is then plotted on a coarse land map (6 nm squares) keeping about 12 nm off coasts and capes where there is room and mid-channel where there is not. Small islands, rocks, shoals, depths and traffic separation schemes are not in it; type the pilot stations so the ends are not inside a port. Check TSS, depths, ECA, high-risk areas and your ship's limits on the ECDIS.{opt.list.some(o => o.arctic) ? ' Arctic: ice, season, ice class, permits and escort decide; it is only listed as a distance.' : ''}</p>
            </div>
        {/if}
    {:else}
        <p class="pp-note">Pick two ports (type a name or UN/LOCODE, e.g. "Rotterdam" or "NLRTM"), or the start / end of your route, and press Add.</p>
    {/if}
</div>

<div class="g-card">
    <div class="g-card__head">
        <span class="g-card__title">Along my route</span>
        <Hint title="Places along the route">
            <p>Ports within {portNm} nm of the planned track and the canals, straits and capes it passes, in order, with the distance from the first waypoint, the distance to go and the ETA at the planned speeds (UTC).</p>
            <p>Positions are approximate: a guide to where you are, not a pilot book.</p>
        </Hint>
        <Gear host="dist" chips={[{ id: 'charts' }]} />
        <div class="g-card__actions">
            <label class="ds-within">within <select bind:value={portNm}>{#each [10, 25, 50, 100] as n}<option value={n}>{n} nm</option>{/each}</select></label>
        </div>
    </div>
    <SettingsFold host="dist" />
    {#if !$plan.legs.length}
        <p class="pp-note">Make a route first (Waypoints).</p>
    {:else if !along.length}
        <p class="pp-note">No ports, canals or straits within {portNm} nm of the route.</p>
    {:else}
        <div class="pp-scroll ds-tw">
            <table class="ds-tbl">
                <thead>
                    <tr><th>Place</th><th>Type</th><th class="g num">From start nm</th><th class="num">To go nm</th><th class="num">Off track nm</th><th class="g">ETA (UTC)</th></tr>
                </thead>
                <tbody>
                    {#each along as p}
                        <tr on:click={() => map.panTo([p.lat, p.lon])} title="Click to centre the map here">
                            <td>{p.name}{p.code ? ` (${p.code})` : ''}</td>
                            <td><span class="g-chip" class:g-chip--info={p.kind !== 'port'}>{p.kind}</span></td>
                            <td class="g num">{p.alongNm.toFixed(0)}</td>
                            <td class="num">{p.toGoNm.toFixed(0)}</td>
                            <td class="num">{p.offNm.toFixed(0)}</td>
                            <td class="g mono">{p.etaMs != null ? fmtTime(p.etaMs) : '—'}</td>
                        </tr>
                    {/each}
                </tbody>
            </table>
        </div>
    {/if}
    <div class="g-row ds-actions">
        <!-- one button shows and hides them (owner, 2026-11-22) -->
        <button class="g-btn g-btn--s" class:is-on={$placesLayers.ports || $placesLayers.canals} aria-pressed={$placesLayers.ports || $placesLayers.canals} on:click={() => placesLayers.update(c => { const on = !(c.ports || c.canals); return { ...c, ports: on, canals: on }; })}><Icon name="anchor" size={14} /> {$placesLayers.ports || $placesLayers.canals ? 'Hide ports and canals on the map' : 'Show ports and canals on the map'}</button>
    </div>
    <div class="g-prov"><Icon name="info" size={14} /> Approximate, for planning and orientation only: not for navigation. Sea lanes: Eurostat SeaRoute / MARNET. Ports: sea-ports list. Distances worked out by the plugin.</div>
</div>

<script lang="ts">
    import Gear from './base/Gear.svelte';
    import SettingsFold from './settings/SettingsFold.svelte';
    import { map } from '@windy/map';
    import Hint from './base/Hint.svelte';
    import Icon from './base/Icon.svelte';
    import PlacePicker, { type Place } from './PlacePicker.svelte';
    import { placesAlongRoute } from '../lib/distances';
    import { distanceRow, laneWaypoints, plotRoute, seaRouteOptions, sphereNm, type SeaRouteOption } from '../lib/seaNet';
    import { isLand, landReady } from '../lib/landMask';
    import PositionInput from './PositionInput.svelte';
    import { goScreen } from './nav';
    import { ensureSeaNet } from '../windy/seaNetLoad';
    import { fmtTime } from '../lib/format';
    import { logEvent } from '../lib/activityLog';
    import { writeXlsx } from '../lib/formats/xlsx';
    import { writeCsv } from '../lib/formats/table';
    import { downloadFile } from './download';
    import { newRoute, newWaypoint } from '../lib/model';
    import { addToCompare, placesLayers, plan, route } from '../state';
    import { clearDistances, drawDistances } from '../windy/placesLayer';
    import { DIST_ROWS } from './distanceState';

    let from: Place | null = null;
    let to: Place | null = null;
    let busy = false;
    let status = '';
    let statusWarn = false;
    let portNm = 25;
    let sel = new Set<number>();

    $: rows = $DIST_ROWS.map(x => x.row);
    $: speed = $route.defaultSpeed || 12;
    $: routeEnds = $route.waypoints.length >= 2 ? { first: $route.waypoints[0], last: $route.waypoints[$route.waypoints.length - 1] } : null;
    $: along = $plan.legs.length ? placesAlongRoute($plan, portNm) : [];

    function swap() {
        [from, to] = [to, from];
    }
    async function add() {
        if (!from || !to) return;
        busy = true;
        status = 'Working out…';
        await new Promise(r => setTimeout(r, 20));
        try {
            try {
                await ensureSeaNet();
            } catch (e) {
                status = `The sea-lane network could not be downloaded (${(e as Error).message}): only the great-circle and rhumb-line distances. It needs internet once; then it is kept in this browser.`;
            }
            const t0 = performance.now();
            const r = distanceRow(from.name, from, to.name, to);
            DIST_ROWS.update(l => [...l, { row: r, a: { ...from! }, b: { ...to! } }]);
            statusWarn = !r.sea;
            status = r.sea
                ? `${from.name} → ${to.name}: ${r.sea.distNm.toFixed(0)} nm along the sea lanes${r.sea.via.length ? ` via ${r.sea.via.join(', ')}` : ''} (${((performance.now() - t0) / 1000).toFixed(1)} s).`
                : 'No way along the sea lanes was found: only the great-circle and rhumb-line distances are shown.';
            logEvent('distance', status);
            show([$DIST_ROWS.length - 1]);
        } finally {
            busy = false;
        }
    }
    function show(idx: number[]) {
        const l = $DIST_ROWS;
        drawDistances(
            idx.map(i => l[i].row),
            idx.map(i => ({ a: l[i].a, b: l[i].b })),
        );
    }
    function clearMap() {
        clearDistances();
    }
    function toggle(i: number) {
        sel = new Set(sel.has(i) ? [...sel].filter(x => x !== i) : [...sel, i]);
    }
    function rowClick(i: number, e: MouseEvent) {
        if (e.ctrlKey || e.metaKey) toggle(i);
        else {
            sel = new Set([i]);
            show([i]);
        }
    }
    function allSel() {
        sel = sel.size === rows.length ? new Set() : new Set(rows.map((_, i) => i));
    }
    function del() {
        DIST_ROWS.update(l => l.filter((_, i) => !sel.has(i)));
        sel = new Set();
        clearDistances();
    }
    // ---- route builder (owner, 2026-12-06) ----
    let opt: { a: { name: string; lat: number; lon: number }; b: { name: string; lat: number; lon: number }; list: (SeaRouteOption & { wp: { pts: { lat: number; lon: number }[]; landLegs: number; nm: number } })[] } | null = null;
    let optSel = new Set<number>();
    let used = false;
    let pil: Record<'sLat' | 'sLon' | 'eLat' | 'eLon', number | null> = { sLat: null, sLon: null, eLat: null, eLon: null };
    function setPil(k: keyof typeof pil, v: number | null) {
        pil = { ...pil, [k]: v };
        if (opt) buildOptions();
    }
    function buildOptions() {
        const d = $DIST_ROWS[[...sel][0]];
        if (!d) return;
        const a = pil.sLat != null && pil.sLon != null ? { name: `${d.a.name} pilot`, lat: pil.sLat, lon: pil.sLon } : d.a;
        const b = pil.eLat != null && pil.eLon != null ? { name: `${d.b.name} pilot`, lat: pil.eLat, lon: pil.eLon } : d.b;
        // the route a ship would steer: sea room off coasts and capes, mid-channel in narrow waters, off land, few waypoints
        // (owner, 2026-12-06: "it shouldnt pass over the islands"; "i am not happy with auto route that was generated")
        const land = landReady() ? isLand : null;
        const nmOf = (pts: { lat: number; lon: number }[]) => pts.reduce((t, p, k) => (k ? t + sphereNm(pts[k - 1], p) : 0), 0);
        opt = {
            a,
            b,
            list: seaRouteOptions(a, b).map(o => {
                const wp = land ? plotRoute(o.route.path, land, 12) : laneWaypoints(o.route.path, 8, null, 12);
                return { ...o, wp: { ...wp, nm: nmOf(wp.pts) } };
            }),
        };
        optSel = new Set([0]);
        used = false;
        status = !opt.list.length ? 'No way along the sea lanes was found between these places.' : land ? '' : 'The land map is not loaded yet (it needs internet once): the legs were not checked against land. Try again in a moment.';
        statusWarn = !!status;
        logEvent('distance', `Route options ${a.name} – ${b.name}: ${opt.list.map(o => `${o.label} ${o.wp.nm.toFixed(0)} nm ${o.wp.pts.length} WP`).join('; ')}`);
    }
    function optRoute(o: SeaRouteOption & { wp: { pts: { lat: number; lon: number }[] } }) {
        const pts = o.wp.pts;
        const r = newRoute(`${opt!.a.name} – ${opt!.b.name} (${o.label})`);
        r.waypoints = pts.map((p, k) => newWaypoint(p.lat, ((((p.lon + 180) % 360) + 360) % 360) - 180, 'RL', k === 0 ? opt!.a.name : k === pts.length - 1 ? opt!.b.name : ''));
        r.defaultSpeed = $route.defaultSpeed;
        return r;
    }
    function toCompare() {
        if (!opt) return;
        for (const i of optSel) addToCompare(optRoute(opt.list[i]));
        status = `${optSel.size} option(s) on the map and in Optimise → Compare (weather, fuel and ETA side by side).`;
        statusWarn = false;
    }
    function useOption() {
        if (!opt || optSel.size !== 1) return;
        const o = opt.list[[...optSel][0]];
        const had = $route.waypoints.length > 0;
        if (had) addToCompare($route);
        const r = optRoute(o);
        route.set(r);
        used = true;
        status = `Your route is now ${r.name}: ${r.waypoints.length} waypoints.${had ? ' The route there before is kept in Compare.' : ''} Next: save it for the ECDIS, or weather routing.`;
        statusWarn = false;
        logEvent('distance', `Route options: used ${r.name}, ${r.waypoints.length} waypoints`);
    }
    function exportRows(kind: 'xlsx' | 'csv') {
        const head = ['From', 'To', 'Great circle nm', 'Rhumb line nm', 'Sea lanes nm (approx.)', 'Via', `Days at ${speed} kn`];
        const body = rows.map(r => [r.from, r.to, Math.round(r.gcNm), Math.round(r.rlNm), r.sea ? Math.round(r.sea.distNm) : '', r.sea?.via.join(', ') ?? '', r.sea && speed > 0 ? Number((r.sea.distNm / speed / 24).toFixed(1)) : '']);
        const all = [['Distances (approximate, not for navigation). Sea lanes: Eurostat SeaRoute / MARNET; ports: sea-ports list.'], head, ...body];
        if (kind === 'xlsx') downloadFile(writeXlsx(all, 'Distances'), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'distances.xlsx');
        else downloadFile(writeCsv(all), 'text/csv', 'distances.csv');
    }
</script>

<style lang="less">
    .ds-opt {
        margin-top: 10px;
        border-top: 1px solid var(--g-line, #2a313a);
        padding-top: 8px;
        h4 {
            margin: 0 0 6px;
        }
    }
    .ds-pil {
        display: grid;
        grid-template-columns: auto auto auto;
        gap: 4px 8px;
        align-items: center;
        font-size: 12px;
        margin-bottom: 6px;
    }
    .ds-ol {
        display: flex;
        flex-direction: column;
        gap: 4px;
        margin-bottom: 6px;
    }
    .ds-o {
        display: flex;
        gap: 8px;
        align-items: flex-start;
        padding: 6px 8px;
        border-radius: 8px;
        background: var(--g-bg-2, #1b2128);
        cursor: pointer;
        font-size: 13px;
        &.on {
            outline: 1px solid var(--g-accent, #4ea1ff);
        }
        small {
            display: block;
            color: var(--g-text-2);
            font-size: 11.5px;
        }
        input {
            margin-top: 3px;
        }
    }
    .ds-arc {
        color: #ffcf73;
    }
    .ds-land {
        color: #ffcf73 !important;
    }
    @media (max-width: 520px) {
        .ds-pil {
            grid-template-columns: 1fr;
        }
    }
    .ds-pick {
        display: grid;
        grid-template-columns: 1fr auto 1fr auto;
        gap: 6px;
        align-items: end;
    }
    .ds-swap {
        margin-bottom: 1px;
        font-size: 16px;
    }
    .ds-add {
        margin: 0 0 1px !important;
    }
    .ds-tw {
        max-height: 320px;
        margin-top: 8px;
    }
    .ds-tbl {
        width: 100%;
        th,
        td {
            padding: 4px 6px;
            text-align: left;
            white-space: nowrap;
        }
        th {
            position: sticky;
            top: 0;
            z-index: 1;
        }
        .num {
            text-align: right;
        }
        .g {
            border-left: 1px solid var(--g-border-strong);
        }
        .via {
            white-space: normal;
            min-width: 120px;
            color: var(--g-text-2);
        }
        tbody tr {
            cursor: pointer;
        }
        tr.on td {
            background: var(--g-accent-soft);
        }
        .mono {
            font-family: var(--g-mono);
        }
    }
    .ds-actions {
        margin-top: 8px;
    }
    .ds-within {
        font-size: 12px;
        display: flex;
        gap: 4px;
        align-items: center;
    }
    .k {
        font-weight: 650;
    }
    .k--gc {
        color: #ffd400;
    }
    .k--rl {
        color: #ff8fd0;
    }
    .k--sea {
        color: #38e1ff;
    }
    @media (max-width: 460px) {
        .ds-pick {
            grid-template-columns: 1fr;
        }
    }
</style>
