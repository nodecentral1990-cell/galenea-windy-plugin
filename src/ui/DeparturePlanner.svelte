<!-- Comparing departure times (owner, 2026-12-14: "comparing departure times"): the same route, the same boat, the same
     forecast, leaving at several times; what each one meets on the way. Beyond the forecast the usual weather of the month
     (C) is used and its share is shown: that part is climate, not a forecast. -->
<div class="g-card" data-g="departures">
    <div class="g-card__head">
        <span class="g-card__title">Departure times</span>
        <Hint title="Comparing departure times"><p>Plans this route leaving at several times, with the same boat, speeds, weather slow-down and currents as Route → Waypoints, and the forecast you have (Weather → Along route). For each departure: the arrival, the time on passage, the highest wind and SWH met, the hours over your limits (Settings → Weather limits) and with an IMO warning. <b>Best</b> = fewest hours over limits and warnings, then the shortest passage. Times beyond the forecast use the usual weather of the month (C): treat those rows with care. Planning aid only.</p></Hint>
    </div>
    {#if $route.waypoints.length < 2}
        <p class="g-status">Make or load a route first (Route → Waypoints).</p>
    {:else}
        <div class="dp-in">
            <label>First departure (UTC) <DateTimeField value={first} on:change={e => (first = e.detail ?? first)} /></label>
            <label>Every <select bind:value={everyH}>{#each [3, 6, 12, 24] as h}<option value={h}>{h} h</option>{/each}</select></label>
            <label>How many <select bind:value={count}>{#each [4, 6, 8, 12, 16] as n}<option value={n}>{n}</option>{/each}</select></label>
            <button class="pp-btn g-btn--primary" data-g="dep-run" on:click={run}>Compare departures</button>
        </div>
        {#if !wxOk}<p class="g-status g-status--warn">No forecast for this route yet: Weather → Along route → Get forecast. Without it every departure looks the same.</p>{/if}
        {#if rows.length}
            <div class="tablewrap pp-scroll">
                <table class="dp-t">
                    <thead><tr><th>Departure UTC</th><th>Arrival UTC</th><th>Passage</th><th>Max wind kn</th><th>Max SWH m</th><th title="Hours over your wind / wave limits (red)">Over limits h</th><th title="Hours with an IMO MSC.1/Circ.1228 warning">IMO h</th><th title="Hours beyond the forecast (usual weather of the month, C)">Beyond forecast h</th><th /></tr></thead>
                    <tbody>
                        {#each rows as r, i}
                            <tr class:best={i === best} class:now={$route.etd === r.etd} data-g="dep-row">
                                <td>{fmtTime(r.etd)}{#if i === best}<b class="dp-best">Best</b>{/if}</td>
                                <td>{r.s.eta != null ? fmtTime(r.s.eta) : '—'}</td>
                                <td>{fmtDH(r.s.totalH)}</td>
                                <td>{r.s.maxWindKn != null ? r.s.maxWindKn.toFixed(0) : '—'}</td>
                                <td>{r.s.maxHs != null ? r.s.maxHs.toFixed(1) : '—'}</td>
                                <td class:bad={r.s.windLimitH + r.s.waveLimitH > 0}>{(r.s.windLimitH + r.s.waveLimitH).toFixed(0)}</td>
                                <td class:bad={r.s.imoH > 0}>{r.s.imoH.toFixed(0)}</td>
                                <td class:clim={r.s.climH > 0}>{r.s.climH.toFixed(0)}</td>
                                <td><button class="pp-btn small" data-g="dep-use" disabled={$route.etd === r.etd} on:click={() => use(r.etd)}>{$route.etd === r.etd ? 'In use' : 'Use'}</button></td>
                            </tr>
                        {/each}
                    </tbody>
                </table>
            </div>
            <p class="pp-note">"Use" sets the ETD in Route → Times. Same forecast for all: run {runTxt}.</p>
        {/if}
    {/if}
</div>

<script lang="ts">
    import Hint from './base/Hint.svelte';
    import DateTimeField from './DateTimeField.svelte';
    import { currentsOn } from '../lib/model';
    import { currentAt, forecastInfo, weatherAt } from '../lib/weather';
    import { fmtDH, summarize, type RouteSummary } from '../lib/compare';
    import { fmtTime } from '../lib/format';
    import { logEvent } from '../lib/activityLog';
    import { planKey, route, thresholds, updateRoute, vessel, wxPlanKey, wxSeries, wxSweepValid } from '../state';

    const HOUR = 3600e3;
    let first = $route.etd ?? Math.ceil(Date.now() / HOUR) * HOUR;
    let everyH = 6;
    let count = 8;
    let rows: { etd: number; s: RouteSummary }[] = [];
    $: wxOk = $wxSeries.length > 0 && $wxPlanKey === $planKey;
    $: runTxt = (wxOk ? forecastInfo($wxSeries)?.air : null) ?? 'none';
    // best: fewest hours over limits and with warnings, then the shortest passage
    $: best = rows.length ? rows.reduce((b, r, i) => (score(r.s) < score(rows[b].s) ? i : b), 0) : -1;
    const score = (s: RouteSummary) => (s.windLimitH + s.waveLimitH + s.imoH) * 1000 + s.totalH;

    function run() {
        const series = $wxSeries;
        const sweep = $wxSweepValid;
        const ok = wxOk;
        const env = {
            wx: (p: { lat: number; lon: number }, t: number) => (ok ? weatherAt(series, p, t, { climate: true }) : null),
            current: (p: { lat: number; lon: number }, t: number) => (ok && currentsOn($route) ? currentAt(series, sweep, p, t) : null),
        };
        rows = Array.from({ length: count }, (_, k) => {
            const etd = first + k * everyH * HOUR;
            return { etd, s: summarize($route, $vessel, $thresholds, env, { etd }) };
        });
        logEvent('button', `Departure times compared: ${count} every ${everyH} h from ${fmtTime(first)} UTC`);
    }
    function use(etd: number) {
        updateRoute(r => (r.etd = etd));
        logEvent('button', `Departure time chosen: ${fmtTime(etd)} UTC`);
    }
</script>

<style lang="less">
    .dp-in {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        align-items: flex-end;
        margin-bottom: 8px;
        label {
            display: flex;
            flex-direction: column;
            font-size: 11px;
        }
    }
    .dp-t {
        border-collapse: collapse;
        font-size: 11px;
        th,
        td {
            padding: 3px 5px;
            border-bottom: 1px solid rgba(255, 255, 255, 0.1);
            white-space: nowrap;
            text-align: left;
        }
        th {
            white-space: normal;
            vertical-align: bottom;
            min-width: 34px;
        }
        tr.best td {
            background: rgba(46, 204, 113, 0.16);
        }
        td.bad {
            color: #ff6b6b;
            font-weight: 600;
        }
        td.clim {
            color: #9aa;
        }
    }
    .dp-best {
        color: #4cdf7c;
        margin-left: 6px;
    }
</style>
