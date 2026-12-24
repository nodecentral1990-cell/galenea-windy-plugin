<!-- Voyage plan: several passages and port stays (owner, 2026-12-20: "multiple routes ... PTP to FdF, FdF to JMKIN ...
     each with there own eta etd, spd required all details including weather ... and the weather for the port as well for
     the duration of the time ETB and ETD"). Each passage is an ordinary route; the one pressed is the route on screen.
     src/lib/voyage.ts, src/voyageActions.ts, windy/notes/multi-port-voyage-plan.md -->
<div class="g-card vy" data-g="voyage-list">
    <div class="g-card__head">
        <span class="g-card__title">{$voyage ? 'Voyage: passages and ports' : 'Several ports?'}</span>
        <Hint title="Voyage list">
            <p>A voyage of several port-to-port passages, e.g. PTP → FdF → JMKIN → COCTG. Each passage is a route of its own, with its own ETD, ETA, speeds and weather; between them each port has its own <b>ETB</b> (berthing) and <b>ETD</b>.</p>
            <p>Press a passage to work on it here: waypoints, times, the tools under the waypoints, the weather table, the graphs and the map all show that passage. The other passages are drawn on the map as dotted lines.</p>
            <p>A port's ETD is the next passage's ETD. When a passage arrives after the port's ETB, a red line says by how much, and one button moves the rest of the voyage by that.</p>
            <p>Port weather for the stay is the forecast at the port position between ETB and ETD (a model at the nearest sea point, not a harbour forecast; the tide is above mean sea level, not chart datum, and not official tide tables).</p>
            <p>The forecast reaches about 10–15 days ahead. Later passages use the usual weather of the month (marked C): not a forecast.</p>
        </Hint>
    </div>
    {#if !$voyage}
        <p class="pp-note">Make one passage per port-to-port leg, each with its own ETD, ETA, speed and weather, and port stays with ETB / ETD and the weather there.</p>
        <div class="g-row">
            <button class="pp-btn" data-g="voyage-start" disabled={$route.waypoints.length < 2} on:click={startVoyage}><Icon name="route" size={14} /> Make a voyage list from this route</button>
            {#if hasStops}<button class="pp-btn" data-g="voyage-split" on:click={split}>Cut this route at its stops ({stopCount} ports)</button>{/if}
        </div>
    {:else}
        <div class="g-row">
            <button class="pp-btn g-btn--primary" data-g="voyage-wx" disabled={$weatherBusy} on:click={getWeather}><Icon name="weather" size={14} /> Get weather for all passages</button>
            <button class="pp-btn" data-g="voyage-add" on:click={addPassage}><Icon name="filePlus" size={14} /> Add next passage</button>
            <select bind:value={fmt} title="File type for the passages">
                {#each $simpleView ? EXPORT_FORMATS.filter(f => SIMPLE_FORMATS.includes(f.id)) : EXPORT_FORMATS as f}<option value={f.id}>{f.label}</option>{/each}
            </select>
            <button class="pp-btn" data-g="voyage-save" on:click={saveAll}><Icon name="save" size={14} /> Save all passages</button>
            <button class="pp-btn" data-g="voyage-full" on:click={() => (full = !full)} title="The whole table in its own window: move it, resize it from any edge or corner"><Icon name="expand" size={14} /> {full ? 'Back into the panel' : 'Full-size table'}</button>
            <button class="pp-btn pp-btn--ghost small" data-g="voyage-close" on:click={closeList} title="Back to one route: the passage on screen stays">Close the list</button>
        </div>
        <p class="pp-note">Press a passage to work on it below. <b>Bold</b> = on screen now. ✕ takes out a passage or a port. Times UTC.</p>
        {#if full}<p class="pp-note" data-g="voyage-in-window">The table is open in its own window (Close or Esc puts it back here).</p>{/if}
        <!-- owner, 2026-12-24 ("make an option to see the full size table with drag handles every where"): the same table is
             moved into the floating window and back (one copy, so the plugin stays small) -->
        <div class="vy-move" use:moveTo={full ? fullHost : null}>
        {#if ask}<div class="g-status g-status--warn" data-g="voyage-ask">{ask.text} <button class="pp-btn small" on:click={() => (ask?.yes(), (ask = null))}>Yes</button> <button class="pp-btn pp-btn--ghost small" on:click={() => (ask = null)}>No</button></div>{/if}
        {#if msg}<div class="g-status" class:g-status--err={msgErr} class:g-status--ok={!msgErr}>{msg}</div>{/if}
        <div class="vy-wrap pp-scroll" bind:clientWidth={wrapW}>
            <table>
                <thead>
                    <tr>{#each heads as h, k}<th class:l={k === 1}>{h}</th>{/each}<th></th></tr>
                </thead>
                <tbody>
                    {#each $voyage.passages as p, j (j)}
                        {@const s = sums[j]}
                        {@const st = $voyage.stays[j]}
                        <tr class="psg" class:on={j === $voyage.active} data-g="voyage-passage" on:click={() => j !== $voyage?.active && openPassage(j)} title={j === $voyage.active ? 'On screen now' : 'Press to work on this passage'}>
                            {#each cells(j, p, s) as c, k}<td class={c.c ?? ""} class:l={k === 1} class:nm={k === 1}>{c.t}</td>{/each}
                            <td><button class="pp-btn pp-btn--ghost small vy-x" data-g="voyage-del-passage" title="Take this passage (and its port) out" on:click|stopPropagation={() => remove(j)}>✕</button></td>
                        </tr>
                        <tr class="port" data-g="voyage-port">
                            <td>⚓</td>
                            <td class="l"><input class="pname" value={st?.name || stayName($voyage, j)} on:change={e => setStay(j, { name: e.currentTarget.value })} title="Port name" /></td>
                            <td><DateTimeField inline value={st?.etb ?? null} clearLabel="Use the ETA" title="ETB at this port (UTC). Not set = the passage's arrival worked out" on:change={e => setStay(j, { etb: e.detail })} />{#if st?.etb == null}<span class="pp-note"> = ETA</span>{/if}</td>
                            <td>{#if j < $voyage.passages.length - 1}<DateTimeField inline value={st?.etd ?? null} title="ETD from this port (UTC) = the next passage's ETD" on:change={e => setStay(j, { etd: e.detail })} />{:else}<span class="pp-note">last port</span>{/if}</td>
                            <td colspan="2">{stayH(j) != null ? `in port ${fmtDuration(stayH(j) ?? 0)}` : ''}</td>
                            <td colspan={$simpleView ? 5 : 7} class="l">
                                {#if late[j] != null && late[j] > 0.05}
                                    <span class="bad">Arrives {(late[j] ?? 0).toFixed(1)} h after the ETB.</span>
                                    {#if j < $voyage.passages.length - 1}<button class="pp-btn pp-btn--ghost small" on:click={() => shiftVoyage(j, late[j] ?? 0)}>Move the rest by +{(late[j] ?? 0).toFixed(1)} h</button>{/if}
                                {:else if st?.etd != null && arrive(j) != null && (st.etd ?? 0) < (arrive(j) ?? 0)}
                                    <span class="bad">ETD is before the arrival.</span>
                                {/if}
                                <button class="pp-btn pp-btn--ghost small" data-g="voyage-port-wx" on:click={() => portWx(j)}><Icon name="anchor" size={13} /> {stays[j] ? 'Weather again' : 'Weather in port'}</button>
                            </td>
                            <td>{#if j < $voyage.passages.length - 1}<button class="pp-btn pp-btn--ghost small vy-x" data-g="voyage-del-port" title="Take this port out: the passages before and after it join into one" on:click={() => removePortAsk(j)}>✕</button>{/if}</td>
                        </tr>
                        {#if stays[j]}
                            {@const w = stays[j]}
                            <tr class="stay"><td colspan={$simpleView ? 12 : 14} class="l"><div class="stayb" style="max-width:{Math.max(260, wrapW - 12)}px">
                                {#if w === 'busy'}<span class="pp-note">Getting the weather at the port…</span>
                                {:else if typeof w === 'string'}<span class="bad">{w}</span>
                                {:else}
                                    <div class="pp-note">{stayName($voyage, j)}, {fmtTime(w.from)} – {fmtTime(w.to)} UTC: {w.res.covered ? `wind up to ${max(w.res.hours, h => h.wx?.windKn)} kn, gust ${max(w.res.hours, h => h.wx?.gustKn)} kn, SWH up to ${max(w.res.hours, h => h.wx?.hs, 1)} m, rain ${sum(w.res.hours, h => h.rainMm)} mm` : 'beyond the forecast: check again nearer the time'}{w.res.covered && w.res.covered < w.res.total ? ` (forecast for ${w.res.covered} of ${w.res.total} hours)` : ''}.
                                        Weather: {w.res.info ? `${w.res.info.air}, fetched ${w.res.info.fetched}` : 'not available'} · tide and current: {w.res.marineOk ? 'marine model, above mean sea level, not chart datum' : 'not available'}. Not a harbour forecast.
                                        <button class="pp-btn pp-btn--ghost small" on:click={() => fullPortWx(j)}>Hourly, with PDF…</button></div>
                                    {#if w.res.covered}<div class="stayw" data-g="voyage-stay-table"><PlaceHourTable rows={w.res.hours.filter((h, k) => h.wx && k % w.every === 0)} days={w.res.days} /></div>{/if}
                                {/if}
                            </div></td></tr>
                        {/if}
                    {/each}
                </tbody>
                <tfoot>
                    <tr><td></td>{#each foot as t, k}<td class:l={k === 0}>{t}</td>{/each}<td></td><td></td><td></td></tr>
                </tfoot>
            </table>
        </div>
        <p class="pp-note">Over limits h = hours with wind or waves over your limits / hours with an IMO warning. Weather = forecast points downloaded for that passage; C = hours beyond the forecast (usual weather of the month, not a forecast). Whole voyage time includes the port stays.</p>
        </div>
        {#if full}
            <Overlay key="voyagetable" onClose={() => (full = false)}>
                <svelte:fragment slot="head"><b>Voyage: passages and ports</b></svelte:fragment>
                <div class="vy vy-full" data-g="voyage-window" bind:this={fullHost} />
            </Overlay>
        {/if}
    {/if}
</div>

<script lang="ts">
    import { get } from 'svelte/store';

    import Hint from './base/Hint.svelte';
    import Icon from './base/Icon.svelte';
    import DateTimeField from './DateTimeField.svelte';
    import { EXPORT_FORMATS, exportRoute, type ExportFormat } from '../lib/formats';
    import { SIMPLE_FORMATS } from '../lib/simpleView';
    import { computePlan, currentsOn, type Route } from '../lib/model';
    import { summarize, type RouteSummary } from '../lib/compare';
    import { simulate } from '../lib/speed';
    import { currentAt, routePointsByLeg, weatherAt, type WxSeries } from '../lib/weather';
    import { fmtDuration, fmtTime } from '../lib/format';
    import type { PlaceHour } from '../lib/placeWx';
    import PlaceHourTable from './PlaceHourTable.svelte';
    import { stayName, stayPos } from '../lib/voyage';
    import { logEvent } from '../lib/activityLog';
    import { route, simpleView, thresholds, vessel, voyage, wxSeries, wxSweepValid } from '../state';
    import { addPassage, endVoyageList, openPassage, removePassage, removePort, setStay, shiftVoyage, splitRoute, startVoyage } from '../voyageActions';
    import Overlay from './Overlay.svelte';
    import { fetchVoyageWeather, isCovered, weatherBusy } from '../windy/weatherJobs';
    import { loadPlace, setPoint, stayWeather, type StayWeather } from '../windy/placeJob';
    import { goScreen } from './nav';
    import { downloadFile } from './download';
    import { strToU8, zipSync } from 'fflate';

    let fmt: ExportFormat = 'rtz';
    let wrapW = 500;
    let msg = '';
    let msgErr = false;
    const say = (t: string, err = false) => ((msg = t), (msgErr = err));
    const max = (hs: PlaceHour[], f: (h: PlaceHour) => number | null | undefined, d = 0) => {
        const v = hs.map(f).filter((x): x is number => x != null && isFinite(x));
        return v.length ? Math.max(...v).toFixed(d) : '—';
    };
    const sum = (hs: PlaceHour[], f: (h: PlaceHour) => number | null | undefined) => hs.reduce((a, h) => a + (f(h) ?? 0), 0).toFixed(1);

    $: stopCount = $route.waypoints.slice(1, -1).filter(w => (w.delayH ?? 0) > 0).length;
    $: hasStops = stopCount > 0;

    /** The passages as they are now (the one on screen live from the Route tab) */
    $: list = $voyage ? $voyage.passages.map((p, j) => (j === $voyage?.active ? $route : p)) : [];
    /** Weather of a place: the forecast downloaded near it only (no far-away point standing in) */
    function envOf(series: WxSeries[], r: Route) {
        return {
            wx: (p: { lat: number; lon: number }, t: number) => (series.length && isCovered(p) ? weatherAt(series, p, t, { climate: true }) : null),
            current: (p: { lat: number; lon: number }, t: number) => (currentsOn(r) && series.length && isCovered(p) ? currentAt(series, $wxSweepValid, p, t) : null),
        };
    }
    let sums: RouteSummary[] = [];
    let cover: string[] = [];
    $: {
        sums = list.map(r => summarize(r, $vessel, $thresholds, envOf($wxSeries, r)));
        cover = list.map(r => {
            const pts = routePointsByLeg(computePlan(r, $vessel));
            const n = $wxSeries.length ? pts.filter(isCovered).length : 0;
            return pts.length ? (n === pts.length ? 'all points' : `${n} of ${pts.length} points`) : '';
        });
    }
    const arrive = (j: number) => sums[j]?.eta ?? null;
    /** Hours late at port j: the passage's arrival after the ETB typed in */
    $: late = ($voyage?.stays ?? []).map((s, j) => (s.etb != null && sums[j]?.eta != null ? ((sums[j].eta as number) - s.etb) / 3600e3 : null));
    function stayH(j: number): number | null {
        const s = $voyage?.stays[j];
        const a = s?.etb ?? arrive(j);
        return s?.etd != null && a != null ? (s.etd - a) / 3600e3 : null;
    }
    const d = (v: number | null | undefined, n: number) => (v != null && isFinite(v) ? v.toFixed(n) : '—');
    $: heads = ['#', 'Passage / port', 'ETD / ETB', 'ETA / ETD', 'nm', 'Time', 'SOG kn', ...($simpleView ? [] : ['RPM', 'Fuel t']), 'Max wind kn', 'Max SWH m', 'Over limits h', 'Weather'];
    /** One passage row (columns as in heads) */
    function cells(j: number, p: Route, s: RouteSummary | undefined): { t: string; c?: string }[] {
        const over = s ? s.windLimitH + s.waveLimitH + s.imoH : 0;
        return [
            { t: String(j + 1) },
            { t: p.name },
            { t: fmtTime(s?.etd ?? null) },
            { t: fmtTime(s?.eta ?? null) },
            { t: d(s?.distNm, 0) },
            { t: s && s.totalH ? fmtDuration(s.totalH) : '—' },
            { t: d(s?.avgSog, 1) },
            ...($simpleView ? [] : [{ t: d(s?.avgRpm, 0) }, { t: d(s?.fuelT, 1) }]),
            { t: d(s?.maxWindKn, 0) },
            { t: d(s?.maxHs, 1) },
            { t: s ? `${Math.round(s.windLimitH + s.waveLimitH)} / ${Math.round(s.imoH)}` : '—', c: over > 0 ? 'bad' : '' },
            { t: (cover[j] ?? '') + (s?.climH ? ` · ${Math.round(s.climH)} h C` : ''), c: 'small' },
        ];
    }
    $: total = {
        nm: sums.reduce((a, s) => a + s.distNm, 0),
        h: sums[0]?.etd != null && sums[sums.length - 1]?.eta != null ? ((sums[sums.length - 1].eta as number) - (sums[0].etd as number)) / 3600e3 : 0,
        steamH: sums.reduce((a, s) => a + s.steamingH, 0),
        fuel: sums.some(s => s.fuelT != null) ? sums.reduce((a, s) => a + (s.fuelT ?? 0), 0) : null,
        wind: sums.some(s => s.maxWindKn != null) ? Math.max(...sums.map(s => s.maxWindKn ?? 0)).toFixed(0) : null,
        hs: sums.some(s => s.maxHs != null) ? Math.max(...sums.map(s => s.maxHs ?? 0)).toFixed(1) : null,
    };
    $: foot = ['Whole voyage', fmtTime(sums[0]?.etd ?? null), fmtTime(sums[sums.length - 1]?.eta ?? null), total.nm.toFixed(0), total.h ? fmtDuration(total.h) : '—', total.steamH ? (total.nm / total.steamH).toFixed(1) : '—', ...($simpleView ? [] : ['', total.fuel != null ? total.fuel.toFixed(1) : '—']), total.wind ?? '—', total.hs ?? '—'];

    function split() {
        if (!splitRoute()) say('This route has no planned stops between its ends.', true);
        else say('Cut at the stops: one passage per port. Each port took the stop as its time in port.');
    }
    /** Asked in the panel (phone apps may not show the browser's pop-ups) */
    let ask: { text: string; yes: () => void } | null = null;
    function remove(j: number) {
        const v = get(voyage);
        if (!v) return;
        if (v.passages.length < 2) return closeList();
        ask = { text: `Take passage ${j + 1} "${v.passages[j].name}" and its port out of the voyage?`, yes: () => removePassage(j) };
    }
    function removePortAsk(j: number) {
        const v = get(voyage);
        if (v) ask = { text: `Take port ${stayName(v, j)} out? Passages ${j + 1} and ${j + 2} join into one; the port stays as a waypoint.`, yes: () => removePort(j) };
    }
    /** Full-size table: the table is moved into the floating window and back (owner, 2026-12-24) */
    let full = false;
    let fullHost: HTMLElement | null = null;
    $: if (!$voyage) full = false;
    function moveTo(node: HTMLElement, host: HTMLElement | null) {
        const anchor = document.createComment('voyage table');
        node.parentNode?.insertBefore(anchor, node);
        const go = (h: HTMLElement | null) => {
            try {
                if (h) h.appendChild(node);
                else if (anchor.parentNode && node.previousSibling !== anchor) anchor.parentNode.insertBefore(node, anchor.nextSibling);
            } catch {
                /* stays where it is */
            }
        };
        go(host);
        return { update: go, destroy: () => anchor.remove() };
    }
    function closeList() {
        ask = { text: 'Close the voyage list? The passage on screen stays as your route; the others are not kept (save them first if needed).', yes: endVoyageList };
    }
    async function getWeather() {
        try {
            const r = await fetchVoyageWeather(list);
            say(r.stopped ? 'Stopped.' : `Weather for every passage: ${r.fetched} new forecast points${r.failed ? `, ${r.failed} failed` : ''}; the rest were downloaded already.`, r.failed > 0);
        } catch (e) {
            say(`Could not get the weather: ${(e as Error).message}`, true);
        }
    }
    function saveAll() {
        try {
            const ctx = { vessel: get(vessel), thresholds: get(thresholds) };
            const files: Record<string, Uint8Array> = {};
            list.forEach((r, j) => {
                if (r.waypoints.length < 2) return;
                const sim = simulate(r, computePlan(r, ctx.vessel), ctx.vessel, envOf(get(wxSeries), r));
                const f = exportRoute(fmt, r, sim.plan, ctx);
                files[`${String(j + 1).padStart(2, '0')}-${f.name}`] = typeof f.data === 'string' ? strToU8(f.data) : f.data;
            });
            const n = Object.keys(files).length;
            if (!n) {
                say('No passage has two waypoints yet.', true);
                return;
            }
            const name = `${(get(voyage)?.name || 'voyage').replace(/[^\w.-]+/g, '_')}-passages.zip`;
            downloadFile(zipSync(files), 'application/zip', name);
            say(`Saved ${name}: ${n} passage file${n === 1 ? '' : 's'}. Check each on the ECDIS before use.`);
            logEvent('voyage', `Passages saved as ${fmt}: ${n} files`);
        } catch (e) {
            say(`Could not save: ${(e as Error).message}`, true);
        }
    }

    /** Port weather between ETB and ETD (the last port: the day after arrival) */
    let stays: Record<number, 'busy' | string | { res: StayWeather; from: number; to: number; every: number }> = {};
    function stayWindow(j: number): { from: number; to: number } | null {
        const s = $voyage?.stays[j];
        const from = s?.etb ?? arrive(j);
        if (from == null) return null;
        const to = s?.etd != null && s.etd > from ? s.etd : from + 24 * 3600e3;
        return { from, to };
    }
    async function portWx(j: number) {
        const v = get(voyage);
        const pos = v ? stayPos(v, j) : null;
        const w = stayWindow(j);
        if (!v || !pos || !w) return void (stays = { ...stays, [j]: 'Set the ETD of the passage (or the ETB) first.' });
        stays = { ...stays, [j]: 'busy' };
        try {
            const res = await stayWeather(pos.lat, pos.lon, w.from, w.to);
            const hours = (w.to - w.from) / 3600e3;
            stays = { ...stays, [j]: { res, ...w, every: hours <= 12 ? 1 : hours <= 48 ? 3 : 6 } };
            logEvent('voyage', `Port weather for ${stayName(v, j)}: ${res.covered} of ${res.total} hours`);
        } catch (e) {
            stays = { ...stays, [j]: `Could not get the weather: ${(e as Error).message}` };
        }
    }
    function fullPortWx(j: number) {
        const v = get(voyage);
        const pos = v ? stayPos(v, j) : null;
        if (!v || !pos) return;
        setPoint(pos.lat, pos.lon, stayName(v, j));
        goScreen({ tab: 'weather', seg: 'port' });
        void loadPlace();
    }
</script>

<style>
    .vy .vy-wrap { overflow-x: auto; margin: 6px 0; }
    .vy table { width: 100%; }
    .vy th, .vy td { padding: 3px 5px; text-align: right; white-space: nowrap; }
    .vy .l { text-align: left; }
    .vy .nm { max-width: 220px; overflow: hidden; text-overflow: ellipsis; }
    .vy tr.psg { cursor: pointer; }
    .vy tr.psg.on td { font-weight: 700; background: rgba(77, 163, 255, 0.12); }
    .vy tr.port td { color: var(--g-text-2); border-bottom: 1px solid var(--g-border); }
    .vy .pname { width: 150px; }
    .vy .bad { color: var(--g-danger); font-weight: 600; }
    .vy .small { font-size: 11px; color: var(--g-text-3); }
    .vy tfoot td { border-top: 2px solid var(--g-border); font-weight: 600; }
    .vy tr.stay td { white-space: normal; }
    .vy .stayb { position: sticky; left: 0; }
    .vy-full {
        height: 100%;
        overflow: auto;
    }
    .vy-full :global(.vy-wrap) {
        margin: 0;
    }
    .vy .vy-x {
        min-width: 38px;
    }
    .vy .stayw { overflow-x: auto; max-height: 260px; overflow-y: auto; }
</style>
