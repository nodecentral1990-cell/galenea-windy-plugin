<!-- The floating windows over the map: graph window, ship window, weather under the cursor and the floating settings window.
     They live in the map part (started by MapKeeper.svelte), not in the panel, so they stay on screen when the panel is
     closed and the "Passagewise" button is left on the map (owner, 2026-11-30: "data on the screen like route extra are
     still visible"). Moved here unchanged from plugin.svelte. -->
{#if graphsShown && $mapLayer}
    <GraphPanel />
{/if}
{#if $setWin && !$phone}
    <SettingsWin />
{/if}
{#if $cursorBar.on && $mapLayer && !$phone}
    <CursorBar />
{/if}
<!-- phones: Windy shows the plugin full screen, so the ship window would cover it; Motion shows the same diagram -->
{#if $showShipBox && $mapLayer && !$phone}
    <ShipBox
        routeName={$route.name}
        mapTs={$timelineTs}
        pos={now}
        wx={nowWx}
        current={nowCurrent}
        sog={nowSog}
        style={$shipStyle}
        imo={!!nowGlyph?.imo}
        hasForecast={wxOk}
        voyageNote={voyageNote}
        colors={$flagColors}
        runInfo={wxOk ? forecastInfo($wxSeries) : null}
        polar={nowWx ? { lbp: $vessel.lbp, rollPeriod: rollPeriodFor($vessel).value, settings: $thresholds.resonance, speed: nowStw ?? 0 } : null}
        motion={nowWx && now ? motionAt(nowWx, now.course, nowStw ?? 0, $vessel) : null}
        onClose={() => showShipBox.set(false)}
        onNow={goToNow}
        onSettings={anchor =>
            openSetWin(
                [
                    { id: 'map', part: 'ships', label: 'Ship symbols & colours' },
                    { id: 'polar', label: 'Polar diagram' },
                    { id: 'map', part: 'windows', label: 'Windows' },
                ],
                anchor,
            )}
    />
{/if}

<script lang="ts">
    import { get } from 'svelte/store';

    import GraphPanel from './ui/GraphPanel.svelte';
    import SettingsWin from './ui/settings/SettingsWin.svelte';
    import CursorBar from './ui/CursorBar.svelte';
    import ShipBox from './ui/ShipBox.svelte';
    import { openSetWin, setWin } from './ui/settings/foldState';
    import { graphState, phoneGraphOpen } from './ui/graphState';
    import { mapLayer, shipGlyphFn, shipNow } from './windy/mapKeeperState';
    import { currentAt, forecastInfo, rollPeriodFor, weatherAt, withWindySea } from './lib/weather';
    import { positionAt } from './lib/model';
    import { fmtTime } from './lib/format';
    import { motionAt } from './lib/motionEstimate';
    import { goToNow } from './windy/nowTime';
    import { cursorBar, flagColors, phone, plan, planKey, route, shipStyle, showShipBox, thresholds, timelineTs, vessel, wxPlanKey, wxSeries, wxSweepValid } from './state';

    $: graphsShown = $phone ? $phoneGraphOpen : $graphState.open;
    // the ship at the map time and its weather symbol come from the map part (MapKeeper.svelte)
    $: now = $shipNow;
    $: glyph = $shipGlyphFn;

    // Ship info window and "keep the ship centred"
    $: wxOk = $wxSeries.length > 0 && $wxPlanKey === $planKey;
    $: nowWxRaw = now && wxOk ? weatherAt($wxSeries, now, $timelineTs) : null;
    $: nowWx = nowWxRaw ? withWindySea(nowWxRaw, $wxSweepValid, $timelineTs) : null;
    // current set and rate in the ship window (forum, Ejder Eldek, 2026-12-02: "not appearing ... available on the Motion tab"):
    // Windy's map reading when done, else the current downloaded with the forecast, the same as the speeds and the Motion tab
    $: nowCurrent = now ? currentAt(wxOk ? $wxSeries : [], $wxSweepValid, now, $timelineTs) : null;
    $: nowGlyph = now ? glyph(now) : null;
    $: nowSog = now ? trackSog($plan, $timelineTs) : null;
    $: nowStw = now && !now.stopped ? ($plan.legs[Math.max(0, now.legIdx)]?.stw ?? null) : 0;
    $: voyageNote =
        $plan.etd == null
            ? 'Set the ETD (Route tab) to see the ship here.'
            : $plan.eta != null && ($timelineTs < $plan.etd || $timelineTs > $plan.eta)
              ? `Map time is outside the voyage (${fmtTime($plan.etd)} – ${fmtTime($plan.eta)} UTC). Click a waypoint or ship to jump to it.`
              : 'No route yet.';

    function trackSog(p: typeof $plan, t: number): number | null {
        const tr = p.track;
        if (!tr || !tr.length) {
            const pos = positionAt(get(route), p, t);
            return pos ? (p.legs[Math.max(0, pos.legIdx)]?.sog ?? null) : null;
        }
        let best = tr[0];
        for (const q of tr) {
            if (q.t <= t) best = q;
            else break;
        }
        return best.sog > 0 ? best.sog : null;
    }
</script>
