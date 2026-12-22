<div class="plugin__mobile-header">{title}</div>
<section class="plugin__content pp g-shell" class:g-dragging={dragDepth > 0} data-g-dim={$panelDim ? '' : null} on:dragenter={onDragEnter} on:dragover={onDragOver} on:dragleave={onDragLeave} on:drop={onDrop}>
    <div class="plugin__title plugin__title--chevron-back g-head" bind:this={headEl} on:click={() => !IS_APP && bcast.emit('rqstOpen', 'menu')}>
        <span class="g-head__name">{shortName}</span>
        <span class="g-head__ver" title="Plugin version">v{config.version}</span>
        <span class="g-head__tools" on:click|stopPropagation>
            <button class="g-btn g-btn--s g-now" on:click={goToNow} title="Set the map and the plugin to the present time (computer clock, UTC) with the ship in the middle"><Icon name="clock" size={15} /> {$_('Now')} <span class="g-now__t">{fmtTime(clock).slice(7)} UTC</span></button>
            <button class="g-ibtn" data-g="simple-btn" class:is-on={$simpleView} on:click={toggleSimple} title={$simpleView ? 'Simplified view (small craft, no ECDIS): click for the full view' : 'Full view: click for the simplified view (small craft, sailing and rowing boats, no ECDIS)'} aria-label="Simplified view" aria-pressed={$simpleView}><Icon name="sail" /></button>
            <button class="g-ibtn" data-g="palette-btn" class:is-on={$nightMode} on:click={nextPalette} title="Screen colours: {$nightMode ? 'Night' : $panelDim ? 'Dusk' : 'Day'} (click for {$nightMode ? 'Day' : $panelDim ? 'Night' : 'Dusk'})" aria-label="Screen colours"><Icon name={$nightMode || $panelDim ? 'moon' : 'sun'} /></button>
            <button class="g-ibtn" class:is-on={graphsShown} on:click={() => ($phone ? phoneGraphOpen.update(x => !x) : toggleGraphs())} title="Graph window (show / hide)" aria-label="Graph window" aria-pressed={graphsShown}><Icon name="chart" /></button>
            {#if newer}
                <!-- a newer version is out: one click installs it (owner, 2026-11-24) -->
                <button class="g-btn g-btn--s g-upd" on:click={updateFromHeader} title={$installedPending === $updates.latest ? `Version ${$updates.latest} is installed: reload Windy to start it` : `Version ${$updates.latest} is available (you have ${config.version}). Click to install it now.`} aria-label="Install the new version"
                    ><Icon name="download" size={14} /><span class="g-upd__t">{$installedPending === $updates.latest ? 'Reload' : 'Update'} v{$updates.latest}</span></button
                >
            {/if}
            <button class="g-ibtn g-help-btn" class:is-on={help} on:click={() => openHelp()} title="Help, guide, what's new, usage, feedback, updates" aria-label="Help">
                <Icon name="info" />{#if newer || $otherCopy}<span class="g-dot" class:g-dot--red={!!$otherCopy} />{/if}
            </button>
        </span>
    </div>
    <div class="g-tagline">Made for seafarers, by a seafarer · {config.author} · <i>Every wave weighed</i></div>
    {#if $simpleView}
        <!-- simplified view (owner, 2026-12-14): plainly visible, with the way back -->
        <div class="g-simplebar" data-g="simple-bar">
            <Icon name="sail" size={16} /> <b>{$_('SIMPLIFIED VIEW')}</b> <span>{$_('small craft · no ECDIS')}</span>
            <Hint title="Simplified view">
                <p>For vessels with <b>no ECDIS</b>: small ships, yachts, sailing and rowing boats. The route, the weather and waves along it, currents, motion, drift, tides, port weather, compare and SAR are all here.</p>
                <p>Left out: the RPM / fuel table and engine figures, the least-fuel optimiser, the safe speed and course plan (they need an RPM table), the ship's roll and pitch hull settings, and the ECDIS route files (RTZ and others). Route files: GPX, KML, NMEA, Excel, CSV, text.</p>
                <p>Type your boat's speed through the water in Route → Waypoints (e.g. 2–3 kn for an ocean rowing boat). The IMO warnings and the roll / pitch estimate are made for ships: for a small boat treat them as a rough guide only.</p>
                <p>Your settings are kept: the full view comes back as it was.</p>
            </Hint>
            <button class="g-btn g-btn--s" data-g="simple-off" on:click={toggleSimple}>{$_('Full view')}</button>
        </div>
    {/if}
    <div class="pp-warning g-aid">
        <Icon name="warn" size={14} /> <span>{$_('Planning aid only: not ECDIS, official charts or official weather routing.')}</span>
        <Hint title="Planning aid only">
            <p>Does not replace ECDIS, official charts, approved stability information or official weather routing.</p>
            <p>Windy's map has no depths or hazards: <b>check the route on ECDIS</b>. Forecasts can be wrong; "no warning" does not mean safe. The master decides.</p>
            <p>Priorities of this plugin: <b>heavy weather and ship motion first, fuel second</b>.</p>
        </Hint>
    </div>
    {#if $otherCopy}
        <div class="pp-dup">
            ⚠ An older copy of this plugin (v{$otherCopy}) is still running in this page, which can jumble Windy's side panel.
            <button class="pp-btn small" on:click={reloadWindy}>Reload Windy</button>
        </div>
    {/if}
    <UpdateBanner />
    {#if dragDepth > 0}
        <div class="g-drop" data-g="drop-banner"><Icon name="folder" size={16} /> Drop the route file here: one file opens as your route, several go into Route → Compare</div>
    {/if}
    {#if $work?.inline && (tab !== 'weather' || help) && !$work.title.includes('chart:')}<InlineWork job={$work} />{/if}
    {#if $dropNote}
        <p class="g-status{$dropNote.warn ? ' g-status--warn' : ''}" data-g="drop-note">{$dropNote.text} <button class="g-btn g-btn--s g-btn--ghost" on:click={() => dropNote.set(null)} aria-label="Close">✕</button></p>
    {/if}
    <VoyageStrip />
    <!-- phones (owner's report, 2026-11-19): this bar stays at the top of the panel while it scrolls, so another section
         is always one press away; pressing a section (also the one already open) goes to its start -->
    <nav class="g-nav" class:g-nav--away={help} role="tablist" bind:this={navEl}>
        {#each sections as t}
            <button role="tab" class="g-nav__item" data-g="nav-{t.id}" class:is-on={tab === t.id && !help} aria-selected={tab === t.id && !help} on:click={() => navPress(t.id)} title={$_(t.title)}>
                <Icon name={t.icon} size={19} /><span>{$_(t.label)}</span>
            </button>
        {/each}
    </nav>
    <div class="g-start" bind:this={startEl} />
    {#if help}
        <!-- help shown in place of the section (0.23.3: no overlay, so Windy's own panel scrolling is untouched) -->
    {:else if tab === 'route'}
        <div class="g-seg" role="radiogroup" aria-label="Route views">
            {#each routeSegs as s}<button role="radio" class="g-seg__opt" class:is-on={routeSeg === s.id} aria-checked={routeSeg === s.id} on:click={() => setRouteSeg(s.id)}><Icon name={s.icon} size={15} />{$_(s.label)}</button>{/each}
        </div>
        {#if routeSeg === 'waypoints'}
            <PassageList />
            <RouteTab on:fit={fit} />
            <!-- owner, 2026-12-20: "one place i want to work with all route": the Optimise tools (safe speed and course,
                 change the track, compare, departure times) sit under the waypoints instead of a section of their own -->
            <div class="g-card" data-g="route-tools" bind:this={toolsEl}>
                <div class="g-card__head"><span class="g-card__title">{$_('Work on this route')}</span></div>
                <div class="g-seg" class:g-seg--4={optSegs.length === 4} role="radiogroup" aria-label="Route tools">
                    {#each optSegs as s}<button role="radio" class="g-seg__opt" class:is-on={optSeg === s.id} aria-checked={optSeg === s.id} on:click={() => setOptSeg(optSeg === s.id ? '' : s.id)} title={$_(s.title)}><Icon name={s.icon} size={15} />{$_(s.label)}</button>{/each}
                </div>
                {#if !optSeg}<p class="pp-note" style="margin:0">{$_('Pick a tool: it opens here, under your waypoints. Press it again to close it.')}</p>{/if}
            </div>
            <div data-g="route-tool-body">
                {#if optSeg === 'compare'}
                    <CompareTab />
                {:else if optSeg === 'departure'}
                    <DeparturePlanner />
                {:else if optSeg}
                    <OptimiseTab mode={optSeg} />
                {/if}
            </div>
        {:else if routeSeg === 'speed'}
            <SpeedTab />
        {:else}
            <DistancesPanel />
        {/if}
    {:else if tab === 'settings'}
        <SettingsTab />
    {:else if tab === 'weather'}
        <div class="g-seg g-seg--4" role="radiogroup" aria-label="Weather views">
            {#each WEATHER_SEGS as s}<button role="radio" class="g-seg__opt" class:is-on={weatherSeg === s.id} aria-checked={weatherSeg === s.id} on:click={() => setWeatherSeg(s.id)} title={$_(s.title)}><Icon name={s.icon} size={15} />{$_(s.label)}</button>{/each}
        </div>
        {#if weatherSeg === 'port'}
            <PortWeather />
        {:else if weatherSeg === 'tides'}
            <TidePanel />
        {:else}
            <WeatherTab view={weatherSeg === 'charts' ? 'charts' : 'route'} />
        {/if}
    {:else if tab === 'snapshot'}
        <div class="g-seg" role="radiogroup" aria-label="Motion views">
            {#each MOTION_SEGS as s}<button role="radio" class="g-seg__opt" class:is-on={motionSeg === s.id} aria-checked={motionSeg === s.id} on:click={() => setMotionSeg(s.id)} title={$_(s.title)}><Icon name={s.icon} size={15} />{$_(s.label)}</button>{/each}
        </div>
        <SnapshotTab mode={motionSeg} />
    {:else if tab === 'drift'}
        <DriftTab />
    {:else if tab === 'sar'}
        <SarTab />
    {/if}
    {#if help}
        <div class="g-drawer" role="dialog" aria-label="Help">
            <div class="g-drawer__head">
                <button type="button" class="g-btn g-back" on:click={closeHelp} title="Close Help and go back to {SECTIONS.find(t => t.id === tab)?.label ?? 'the plugin'}"><Icon name="back" size={18} /> {$_('Back')}</button>
                <b>{$_('Help')}</b>
                <div class="g-seg g-drawer__seg">
                    {#each HELP_SEGS as s}<button class="g-seg__opt" class:is-on={helpSeg === s.id} on:click={() => openHelp(s.id)}><Icon name={s.icon} size={15} />{$_(s.label)}</button>{/each}
                </div>
                <button class="g-ibtn g-drawer__x" aria-label="Close help" title="Close" on:click={closeHelp}><Icon name="x" /></button>
            </div>
            <div class="g-drawer__body">
                {#if helpSeg === 'guide'}
                    <InfoTab />
                {:else if helpSeg === 'usage'}
                    <UsageTab />
                {:else if helpSeg === 'feedback'}
                    <Feedback />
                {:else if IS_APP}
                    <!-- the Galenea app puts its own About card here (galenea-app/src/shell/About.svelte) -->
                    <div class="g-card" data-g-app="about" />
                {:else}
                    <div class="g-card">
                        <div class="g-card__head"><span class="g-card__title">{config.title}</span><Gear host="about" chips={[{ id: 'updates' }]} /></div>
                        <SettingsFold host="about" />
                        <p>Version <b>{config.version}</b> · by {config.author}</p>
                        <div class="g-row">
                            <button class="g-btn" disabled={$updateBusy} on:click={() => checkForUpdates(true)}><Icon name="refresh" size={15} /> Check for updates</button>
                            {#if $updateStatus}<span class="pp-note">{$updateStatus}</span>{/if}
                        </div>
                        <p class="pp-note">Install link and steps, automatic checks: the gear above (or Settings → Updates). "What's new" appears at the top of the panel after an update.</p>
                    </div>
                {/if}
            </div>
        </div>
    {/if}
    {#if $phone}
        <div class="g-totop"><button type="button" class="g-btn g-btn--ghost g-btn--s" on:click={toTop}><Icon name="arrowUp" size={14} /> Top</button></div>
    {/if}
</section>
{#if $work && !$work.inline}
    <WorkOverlay job={$work} />
{/if}
<!-- the graph window, ship window, weather bar and the floating settings window live in the map part (MapWindows.svelte, started
     by MapKeeper) so they stay on screen when the panel is closed (owner, 2026-11-30) -->
<script lang="ts">
    import './lib/cssPack';
    import { loadHints } from './windy/helpLoad';
    import { _ } from './lib/i18n';
    import { startLanguage } from './windy/langLoad';
    import bcast from '@windy/broadcast';
    import store from '@windy/store';
    import { showPressureLines } from './windy/weatherJobs';
    import { onDestroy, onMount, tick } from 'svelte';
    import PassageList from './ui/PassageList.svelte';
    import { get } from 'svelte/store';

    import config from './pluginConfig';
    import Feedback from './ui/Feedback.svelte';
    import Icon from './ui/base/Icon.svelte';
    import Hint from './ui/base/Hint.svelte';
    import DistancesPanel from './ui/DistancesPanel.svelte';
    import { installTheme } from './ui/theme';
    import { hideReopenTab, showReopenTab } from './windy/reopenTab';
    import { startMapKeeper, stopMapKeeper } from './windy/mapKeeper';
    import { mapLayer } from './windy/mapKeeperState';
    import { route, showIsobars, work, reopenTab } from './state';
    import WorkOverlay from './ui/WorkOverlay.svelte';
    import InlineWork from './ui/InlineWork.svelte';
    import { fmtTime } from './lib/format';
    import RouteTab from './ui/RouteTab.svelte';
    import SettingsTab, { openSettingsSection } from './ui/SettingsTab.svelte';
    import WeatherTab from './ui/WeatherTab.svelte';
    import SnapshotTab from './ui/SnapshotTab.svelte';
    import SpeedTab from './ui/SpeedTab.svelte';
    import CompareTab from './ui/CompareTab.svelte';
    import DeparturePlanner from './ui/DeparturePlanner.svelte';
    import DriftTab from './ui/DriftTab.svelte';
    import SarTab from './ui/SarTab.svelte';
    import InfoTab from './ui/InfoTab.svelte';
    import UsageTab from './ui/UsageTab.svelte';
    import UpdateBanner from './ui/UpdateBanner.svelte';
    import OptimiseTab from './ui/OptimiseTab.svelte';
    import { otherCopy } from './logHooks';
    import { checkForUpdates, installedPending, reloadWindy, updateBusy, updateFromHeader, updateStatus, updates } from './windy/updates';
    import { compareVersions } from './lib/releaseNotes';
    import { nightMode, panelDim, setPalette, simpleView } from './state';
    import { dragHasFiles, dropNote, takeDroppedFiles } from './ui/fileDrop';

    // Day → Dusk → Night → Day (owner, 2026-12-08: "add a dark mode also")
    function nextPalette() {
        const next = $nightMode ? 'day' : $panelDim ? 'night' : 'dusk';
        setPalette(next);
        logEvent('setting', `Screen colours: ${next}`);
    }

    // route files dragged onto the panel (owner, 2026-12-08); a counter because entering a child fires leave on the parent
    let dragDepth = 0;
    function onDragEnter(e: DragEvent) {
        if (!dragHasFiles(e)) return;
        e.preventDefault();
        dragDepth++;
    }
    function onDragOver(e: DragEvent) {
        if (!dragHasFiles(e)) return;
        e.preventDefault();
        try {
            if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
        } catch {
            /* read-only in some browsers */
        }
    }
    function onDragLeave(e: DragEvent) {
        if (!dragHasFiles(e)) return;
        dragDepth = Math.max(0, dragDepth - 1);
    }
    function onDrop(e: DragEvent) {
        if (!dragHasFiles(e)) return;
        e.preventDefault();
        dragDepth = 0;
        try {
            void takeDroppedFiles(Array.from(e.dataTransfer?.files ?? []));
        } catch {
            /* nothing dropped */
        }
    }
    $: newer = !!$updates.latest && compareVersions($updates.latest, config.version) > 0;
    import { onUndoKey } from './routeHistory';
    const undoKey = (e: KeyboardEvent) => {
        const before = e.defaultPrevented;
        onUndoKey(e);
        if (!before && e.defaultPrevented) logEvent('route', `${e.key.toLowerCase() === 'y' || e.shiftKey ? 'Redo' : 'Undo'} (keys)`);
    };
    import { logEvent } from './lib/activityLog';
    import PortWeather from './ui/PortWeather.svelte';
    import VoyageStrip from './ui/VoyageStrip.svelte';
    import Gear from './ui/base/Gear.svelte';
    import SettingsFold from './ui/settings/SettingsFold.svelte';
    import { closeFold, closeSetWin } from './ui/settings/foldState';
    import { screenNow, setNavHandler, takePendingNav, type NavTarget } from './ui/nav';
    import { IS_APP } from './lib/appMode';
    import TidePanel from './ui/TidePanel.svelte';
    import { cancelPick, loadPlace, placeData, placePoint } from './windy/placeJob';
    import { graphState, phoneGraphOpen, toggleGraphs } from './ui/graphState';
    import { phone } from './state';
    import { bringToTop, watchSafeTop } from './ui/phoneSafe';
    $: graphsShown = $phone ? $phoneGraphOpen : $graphState.open;
    import { goToNow } from './windy/nowTime';

    const { title } = config;
    // UI overhaul (owner, 2026-11-02; windy/notes/ui-redesign-spec.md §2): 9 tabs → 5 sections + a Help drawer
    const shortName = title.split(' – ')[0];
    const SECTIONS = [
        { id: 'route', label: 'Route', icon: 'route', title: 'Waypoints, safe speed and course, change the track, compare, departure times, speed and fuel, distances' },
        { id: 'weather', label: 'Weather', icon: 'weather', title: 'Forecast along the route, table, charts on the map' },
        { id: 'snapshot', label: 'Motion', icon: 'motion', title: 'Polar diagram: IMO warnings, roll and pitch at the map time' },
        { id: 'drift', label: 'Drift', icon: 'drift', title: 'Where the ship drifts while stopped: tracks, land warnings, drift polar' },
        { id: 'sar', label: 'SAR', icon: 'lifebuoy', title: 'Search and rescue: IAMSAR search patterns (expanding square, sector, track line, parallel track for 1 to 8 ships, creeping line, ship + aircraft, radar)' },
        { id: 'settings', label: 'Settings', icon: 'gear', title: 'All settings' },
    ];
    const ROUTE_SEGS = [
        { id: 'waypoints', label: 'Waypoints', icon: 'route' },
        { id: 'speed', label: 'Speed & fuel', icon: 'ship' },
        { id: 'distances', label: 'Distances', icon: 'anchor' },
    ] as const;
    const OPT_SEGS = [
        { id: 'speed', label: 'Speed & course', icon: 'lifebuoy', title: 'Avoid bad weather by changing the speed, stopping, or altering course for a while' },
        { id: 'route', label: 'Change the track', icon: 'bolt', title: 'Route optimisation: least fuel within your limits' },
        { id: 'compare', label: 'Compare', icon: 'compare', title: 'Compare routes side by side' },
        { id: 'departure', label: 'Departure times', icon: 'calendar', title: 'The same route leaving at several times: what each one meets' },
    ] as const;
    // Port weather and tides (owner, 2026-11-13) as views of the Weather section (windy/notes/ui-reimagine-2026-11.md)
    const WEATHER_SEGS = [
        { id: 'route', label: 'Along route', icon: 'route', title: 'The forecast along your route, the weather table, charts on the map' },
        { id: 'port', label: 'Port weather', icon: 'anchor', title: 'Any place: weather every hour for 7 days, tide, sun and moon; PDF' },
        { id: 'tides', label: 'Tides', icon: 'tide', title: 'Any place: tide graph, high and low waters, hourly heights; PDF' },
        { id: 'charts', label: 'Map charts', icon: 'layers', title: 'Charts on the map: wave chart in your colours, roll and pitch lines, seamarks, ports, canals' },
    ] as const;
    const MOTION_SEGS = [
        { id: 'plan', label: 'At the map time', icon: 'clock', title: "The ship on the plan at the time of Windy's slider" },
        { id: 'live', label: 'Live (GPS)', icon: 'crosshair', title: 'Where this phone or computer is now, with the forecast there' },
    ] as const;
    let motionSeg: (typeof MOTION_SEGS)[number]['id'] = 'plan';
    function setMotionSeg(id: typeof motionSeg) {
        motionSeg = id;
        logEvent('tab', `Motion view: ${id}`);
    }
    let weatherSeg: (typeof WEATHER_SEGS)[number]['id'] = 'route';
    function setWeatherSeg(id: typeof weatherSeg) {
        weatherSeg = id;
        logEvent('tab', `Weather view: ${id}`);
        if ((id === 'port' || id === 'tides') && !get(placeData) && get(placePoint)) loadPlace().catch(() => {});
    }
    const HELP_SEGS = [
        { id: 'guide', label: 'Guide', icon: 'book' },
        { id: 'usage', label: 'Usage', icon: 'heat' },
        { id: 'feedback', label: 'Feedback', icon: 'mail' },
        { id: 'about', label: 'About', icon: 'info' },
    ] as const;
    let tab = 'route';
    // simplified view (owner, 2026-12-14): no Speed & fuel (RPM table), Optimise shows Compare only
    $: routeSegs = $simpleView ? ROUTE_SEGS.filter(x => x.id !== 'speed') : ROUTE_SEGS;
    $: optSegs = $simpleView ? OPT_SEGS.filter(x => x.id === 'compare' || x.id === 'departure') : OPT_SEGS;
    $: sections = SECTIONS;
    $: if ($simpleView && routeSeg === 'speed') routeSeg = 'waypoints';
    $: if ($simpleView && optSeg && optSeg !== 'compare' && optSeg !== 'departure') optSeg = '';
    function toggleSimple() {
        simpleView.update(v => !v);
        logEvent('setting', `View: ${get(simpleView) ? 'simplified (small craft)' : 'full'}`);
    }
    let routeSeg: (typeof ROUTE_SEGS)[number]['id'] = 'waypoints';
    let optSeg: (typeof OPT_SEGS)[number]['id'] | '' = '';
    let toolsEl: HTMLElement | null = null;
    let help = false;
    let helpSeg: (typeof HELP_SEGS)[number]['id'] = 'guide';
    $: screenNow.set({ tab, help });
    function openTab(id: string): void {
        // old tab names (still used by some buttons) → new place
        if (id === 'speed') {
            openTab('route');
            return setRouteSeg('speed');
        }
        if (id === 'compare' || id === 'optimise') {
            void showTool(id === 'compare' ? 'compare' : optSeg);
            return;
        }
        if (id === 'info' || id === 'usage') return openHelp(id === 'info' ? 'guide' : 'usage');
        tab = id;
        help = false;
        logEvent('tab', `Section: ${SECTIONS.find(t => t.id === id)?.label ?? id}`);
    }
    function setRouteSeg(id: typeof routeSeg) {
        routeSeg = id;
        logEvent('tab', `Route view: ${id}`);
    }
    function setOptSeg(id: typeof optSeg) {
        optSeg = id;
        logEvent('tab', `Route tool: ${id || 'closed'}`);
    }
    /** Old "Optimise" section links (strip, Distances, file drop, settings "Used in"): Route → Waypoints, tool open below */
    async function showTool(id: typeof optSeg) {
        tab = 'route';
        help = false;
        routeSeg = 'waypoints';
        if (id) setOptSeg(id);
        await tick();
        try {
            toolsEl?.scrollIntoView({ block: 'start' });
        } catch {
            /* stays where it is */
        }
    }
    function openHelp(id?: typeof helpSeg) {
        if (id) helpSeg = id;
        else if (help) return closeHelp();
        const was = help;
        help = true;
        logEvent('tab', `Help: ${helpSeg}`);
        if (!was) toStart(true);
    }
    function closeHelp() {
        help = false;
        toStart();
    }
    // ---- phones: the way back (owner's report, 2026-11-19) ----
    let navEl: HTMLElement | null = null;
    let startEl: HTMLElement | null = null;
    /** A section pressed in the bar: open it and, on a phone, show it from its start */
    function navPress(id: string) {
        openTab(id);
        toStart();
    }
    /**
     * Phones: bring the start of the section (or Help) to the top of the panel, under the section bar. Only when the
     * panel is already scrolled past it, unless `always` (Help opens far below the header on a small screen).
     */
    async function toStart(always = false) {
        if (!get(phone)) return;
        try {
            await tick();
            const a = startEl?.getBoundingClientRect();
            const n = navEl?.getBoundingClientRect();
            if (!a || !n) return;
            if (always || a.top < n.bottom - 1) bringToTop(startEl);
        } catch {
            /* stays where it is */
        }
    }
    /** Jumps asked for by other parts of the pane ("All settings" in a fold-out, the voyage strip, "Used in" links) */
    function navTo(t: NavTarget) {
        if (t.tab === 'help') return openHelp((t.seg as typeof helpSeg) ?? 'guide');
        if (t.tab === 'settings') {
            if (t.settings) openSettingsSection(t.settings, true);
            return openTab('settings');
        }
        if (t.tab === 'optimise') return showTool((t.seg as typeof optSeg) ?? optSeg);
        openTab(t.tab);
        if (t.tab === 'route' && t.seg) setRouteSeg(t.seg as typeof routeSeg);
        if (t.tab === 'weather' && t.seg) setWeatherSeg(t.seg as typeof weatherSeg);
        if (t.tab === 'snapshot' && t.seg) setMotionSeg(t.seg as typeof motionSeg);
    }
    let headEl: HTMLElement | null = null;
    function toTop() {
        try {
            headEl?.scrollIntoView({ block: 'start' });
        } catch {
            /* stays where it is */
        }
    }

    /**
     * While typing in one of the plugin's boxes, keys (arrows especially) must not reach Windy,
     * which would otherwise move its time slider. Caught as early as possible (window, capture).
     */
    const keyGuard = (e: KeyboardEvent) => {
        const t = e.target as HTMLElement | null;
        if (t?.closest?.('input, textarea, select, [contenteditable="true"]') && t.closest('.pp, .sb')) {
            // Esc in a box of a settings fold-out or of the settings window closes that (the key still does not reach Windy)
            if (e.type === 'keydown' && e.key === 'Escape') {
                if (t.closest('.g-fold')) closeFold();
                else if (t.closest('.g-setwin')) closeSetWin();
            }
            e.stopPropagation();
        }
    };

    export const onopen = (_params: unknown) => {
        // Opened from the menu or a URL: nothing extra to do.
    };

    function fit() {
        get(mapLayer)?.fitTo(get(route));
    }

    onMount(() => {
        // each part guarded (0.23.2, owner's report: 0.23.1 did not open in Windy): one failing feature must not stop the panel
        const safe = (what: string, fn: () => unknown) => {
            try {
                fn();
            } catch (e) {
                console.error('[galenea]', what, e);
                try {
                    logEvent('error', `${what} failed when the plugin opened: ${(e as Error).message}`);
                } catch {
                    /* log not ready */
                }
            }
        };
        safe('Galenea tab', () => hideReopenTab());
        // the ⓘ explanations come with the help files (scripts/hints.mjs): fetch them quietly so they are there later without internet
        safe('explanations', () => setTimeout(() => loadHints().catch(() => {}), 6000));
        safe('screen language', () => startLanguage());
        safe('Look', () => (uninstallTheme = installTheme()));
        safe('Phone screen', () => (stopSafeTop = watchSafeTop()));
        // the route, ships and charts on the map: their own part, which keeps running on a phone after Windy closes the panel
        safe('Map', startMapKeeper);
        safe('Jumps inside the panel', () => setNavHandler(navTo));
        safe('Jump asked while closed', () => {
            const t = takePendingNav();
            if (t) navTo(t);
        });
        safe('Undo / redo keys', () => window.addEventListener('keydown', undoKey, true));
        for (const k of ['keydown', 'keyup', 'keypress']) window.addEventListener(k, keyGuard as EventListener, true);
        // Pressure lines on by default (⚙ Settings → Map display); only when Windy shows none
        safe('Pressure lines', () => get(showIsobars) && !store.get('isolinesOn') && showPressureLines());
        safe('Fit route', () => get(route).waypoints.length && fit());
    });

    let uninstallTheme: (() => void) | null = null;
    onDestroy(() => uninstallTheme?.());
    // phones: Windy closes the panel when it is pulled all the way down; leave a tab to open it again (owner, 2026-11-25)
    // phones (owner, 2026-11-25) and computers (owner, 2026-11-30): leave a Passagewise button on the map to open it again
    onDestroy(() => !IS_APP && showReopenTab(get(phone)));
    let stopSafeTop: (() => void) | null = null;
    onDestroy(() => stopSafeTop?.());
    onDestroy(() => {
        try {
            window.removeEventListener('keydown', undoKey, true);
        } catch {
            /* gone */
        }
        try {
            cancelPick();
            setNavHandler(null);
            closeFold(false);
            closeSetWin();
        } catch {
            /* gone */
        }
        for (const k of ['keydown', 'keyup', 'keypress']) window.removeEventListener(k, keyGuard as EventListener, true);
        // the map part and the floating windows: kept while the Passagewise button is shown (phones 2026-11-26, computers
        // 2026-11-30), stopped when the button is switched off and in the app
        try {
            if (!(get(reopenTab) && !IS_APP)) stopMapKeeper();
            else if (get(phone)) phoneGraphOpen.set(false); // the full-screen graph window must not stay over the map
        } catch {
            /* gone */
        }
    });

    // the header's clock
    let clock = Date.now();
    const clockTimer = setInterval(() => (clock = Date.now()), 60_000);
    onDestroy(() => clearInterval(clockTimer));
</script>

<style lang="less">
    /* no 'position' here (0.23.3): Windy positions and scrolls this panel itself; overriding it stopped the scrolling */
    .g-shell {
        padding-bottom: 16px;
    }
    .g-totop {
        display: flex;
        justify-content: center;
        margin-top: 4px;
    }
    .g-head {
        display: flex !important;
        align-items: center;
        gap: 8px;
        min-height: 40px;
        margin: 0 !important;
    }
    .g-head__name {
        font-size: 17px;
        font-weight: 650;
        letter-spacing: 0.01em;
        color: var(--g-text-1);
    }
    .g-head__ver {
        font-size: 11px;
        color: var(--g-text-3);
        background: var(--g-bg-2);
        border-radius: 10px;
        padding: 1px 7px;
    }
    .g-head__tools {
        margin-left: auto;
        display: flex;
        gap: 2px;
        align-items: center;
        cursor: default;
    }
    .g-now__t {
        font-family: var(--g-mono);
        font-weight: 400;
        color: var(--g-text-2);
        font-size: 11.5px;
    }
    .g-help-btn {
        position: relative;
    }
    .g-dot {
        position: absolute;
        top: 5px;
        right: 5px;
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: var(--g-accent);
        box-shadow: 0 0 0 2px var(--g-bg-0);
        &.g-dot--red {
            background: var(--g-danger);
        }
    }
    /* new version out: a clear green button next to the ⓘ (owner, 2026-11-24) */
    .g-upd {
        background: #1e8e3e !important;
        border-color: #1e8e3e !important;
        color: #fff !important;
        font-weight: 700;
        gap: 4px;
        margin-right: 2px;
        animation: g-upd-pulse 2s ease-in-out 3;
    }
    @keyframes g-upd-pulse {
        50% {
            box-shadow: 0 0 0 4px rgba(30, 142, 62, 0.35);
        }
    }
    @media (max-width: 430px) {
        .g-upd__t {
            display: none;
        }
    }
    .g-tagline {
        font-size: 12px;
        color: var(--g-text-3);
        margin: -2px 0 6px;
        i {
            color: var(--g-text-2);
        }
    }
    .g-aid {
        display: flex;
        align-items: center;
        gap: 6px;
        font-size: 12px;
        color: var(--g-warn);
        border-left: 3px solid var(--g-warn);
        background: rgba(244, 182, 63, 0.08);
        border-radius: 0 6px 6px 0;
        padding: 3px 4px 3px 8px;
        margin: 0 0 8px;
        span {
            flex: 1;
        }
    }
    .pp-dup {
        background: rgba(255, 92, 92, 0.14);
        color: #ffd6d6;
        border-left: 3px solid var(--g-danger);
        border-radius: 0 6px 6px 0;
        padding: 6px 8px;
        margin: 0 0 8px;
        font-size: 12px;
    }
    .g-nav {
        display: flex;
        gap: 2px;
        margin: 0 -2px 12px;
        border-bottom: 1px solid var(--g-border);
    }
    .g-nav__item {
        flex: 1;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 3px;
        padding: 7px 2px 6px;
        min-height: 48px;
        border: 0;
        border-radius: 8px 8px 0 0;
        background: transparent;
        color: var(--g-text-2);
        font: 500 12px var(--g-font);
        cursor: pointer;
        box-shadow: inset 0 -2px 0 transparent;
        transition:
            color 0.12s,
            background 0.12s;
        &:hover {
            background: var(--g-bg-2);
            color: var(--g-text-1);
        }
        &.is-on {
            color: var(--g-text-1);
            font-weight: 650;
            box-shadow: inset 0 -2px 0 var(--g-accent);
            :global(.g-icon) {
                color: var(--g-accent);
            }
        }
    }
    /* 320 px phones with 7 sections (SAR, 2026-12-01): each item as wide as its label, never under a 38 px touch target */
    @media (max-width: 340px) {
        .g-nav__item {
            flex: 1 1 auto;
            min-width: 38px;
            font-size: 11px;
        }
    }
    .g-drawer {
        background: var(--g-bg-0);
    }
    .g-drawer__head {
        position: sticky;
        top: 0;
        z-index: 1;
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 8px 0;
        background: var(--g-bg-0);
        border-bottom: 1px solid var(--g-border);
        b {
            font-size: 15px;
        }
    }
    .g-drawer__seg {
        flex: 1;
        margin: 0 !important;
    }
    .g-drawer__body {
        padding: 12px 0;
    }
    /* Scrollbars: visible whenever a section overflows, absent when everything fits (owner's wish) */
    :global(.pp .pp-scroll) {
        overflow: auto;
        scrollbar-width: auto;
        scrollbar-color: rgba(255, 255, 255, 0.45) rgba(255, 255, 255, 0.08);
    }
    :global(.pp .pp-scroll::-webkit-scrollbar) {
        width: 10px;
        height: 10px;
    }
    :global(.pp .pp-scroll::-webkit-scrollbar-track) {
        background: rgba(255, 255, 255, 0.08);
        border-radius: 5px;
    }
    :global(.pp .pp-scroll::-webkit-scrollbar-thumb) {
        background: rgba(255, 255, 255, 0.45);
        border-radius: 5px;
    }
    /* Right-click menu */
    :global(.pp-menu) {
        position: fixed;
        z-index: 100000;
        min-width: 190px;
        background: #2b2b2b;
        color: #eee;
        border: 1px solid rgba(255, 255, 255, 0.25);
        border-radius: 6px;
        box-shadow: 0 4px 16px rgba(0, 0, 0, 0.6);
        padding: 4px 0;
        font: 13px sans-serif;
    }
    :global(.pp-menu__title) {
        padding: 4px 12px 6px;
        font-weight: bold;
        opacity: 0.8;
        border-bottom: 1px solid rgba(255, 255, 255, 0.15);
        margin-bottom: 2px;
    }
    :global(.pp-menu__item) {
        display: block;
        width: 100%;
        text-align: left;
        background: none;
        border: 0;
        color: inherit;
        padding: 6px 12px;
        cursor: pointer;
        font: inherit;
    }
    :global(.pp-menu__item:hover) {
        background: rgba(255, 255, 255, 0.12);
    }
    :global(.pp-menu__item--danger) {
        color: #ff8a8a;
    }
    /* Map symbols (outside the panel, so global) */
    :global(.pp-wp-icon),
    :global(.pp-label-icon),
    :global(.pp-ship-icon),
    :global(.pp-readout-icon) {
        background: none;
        border: 0;
    }
    :global(.pp-wp) {
        width: 20px;
        height: 20px;
        border-radius: 50%;
        background: #ff2d95;
        border: 2px solid #fff;
        color: #fff;
        font: bold 10px/16px sans-serif;
        text-align: center;
        box-sizing: border-box;
        cursor: move;
        box-shadow: 0 0 3px #000;
    }
    :global(.pp-wp--sel) {
        background: #ffd400;
        color: #000;
    }
    :global(.pp-label) {
        position: absolute;
        white-space: nowrap;
        color: #fff;
        font: bold 11px sans-serif;
        text-shadow: 0 0 3px #000, 0 0 2px #000;
        padding-bottom: 3px;
        pointer-events: none;
    }
    :global(.pp-readout) {
        background: rgba(0, 0, 0, 0.8);
        color: #ffd400;
        font: bold 11px monospace;
        padding: 2px 5px;
        border-radius: 3px;
        white-space: nowrap;
        display: inline-block;
    }
    :global(.pp-land) {
        position: absolute;
        left: -14px;
        top: -18px;
        white-space: nowrap;
        background: #ffd400;
        color: #000;
        font: bold 10px sans-serif;
        padding: 0 4px;
        border-radius: 3px;
        box-shadow: 0 0 2px #000;
    }
    :global(.pp-ship-icon) {
        cursor: pointer;
    }
    :global(.pp-glyph-wrap) {
        pointer-events: none;
        line-height: 0;
    }
    :global(.pp-ship) {
        transform-origin: 50% 50%;
        line-height: 0;
    }
    :global(.pp-ship-time) {
        position: absolute;
        left: 20px;
        top: 2px;
        color: #fff;
        font: 10px sans-serif;
        text-shadow: 0 0 2px #000, 0 0 2px #000;
        white-space: nowrap;
        pointer-events: none;
    }
    :global(.pp-ship-time--now) {
        left: -20px;
        top: 30px;
        color: #ffd400;
        font-weight: bold;
    }
    .pp-by {
        display: block;
        font-size: 11px;
        font-weight: normal;
        opacity: 0.75;
        margin-top: 2px;
    }
    .pp-version {
        font-size: 11px;
        font-weight: normal;
        opacity: 0.7;
        margin-left: 4px;
    }
    :global(.pp-cmp-label) {
        background: none;
        border: 0;
    }
    :global(.pp-cmp-label span) {
        font: bold 11px sans-serif;
        white-space: nowrap;
        text-shadow: 0 0 3px #000, 0 0 3px #000;
        pointer-events: none;
    }
    :global(.pp-wave-legend) {
        position: fixed;
        left: 12px;
        bottom: var(--pp-legend-bottom, 110px);
        z-index: 1100;
        width: 270px;
        background: rgba(30, 30, 30, 0.92);
        color: #eee;
        border: 1px solid rgba(255, 255, 255, 0.25);
        border-radius: 8px;
        padding: 6px 8px;
        font: 11px sans-serif;
        pointer-events: auto; /* floating window: move, resize, minimise, original size, close */
    }
    :global(.pp-wave-legend .wl-title) {
        font-weight: bold;
        margin-bottom: 3px;
    }
    :global(.pp-wave-legend .wl-bar) {
        display: flex;
        margin: 3px 0;
        border: 1px solid #000;
    }
    :global(.pp-wave-legend .wl-bar span) {
        flex: 1;
        text-align: center;
        font-size: 10px;
        padding: 1px 0;
    }
    :global(.pp-wave-legend i) {
        display: inline-block;
        width: 16px;
        height: 3px;
        margin-right: 4px;
        vertical-align: middle;
        box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.6);
    }
    :global(.pp-wave-legend .wl-sub) {
        margin-top: 4px;
    }
    :global(.pp-wave-legend .wl-src) {
        opacity: 0.7;
        font-size: 10px;
        margin-top: 3px;
    }
    :global(.pp-roll-legend) {
        position: fixed;
        left: 292px;
        bottom: var(--pp-legend-bottom, 110px);
        z-index: 1100;
        width: 300px;
        background: rgba(30, 30, 30, 0.92);
        color: #eee;
        border: 1px solid rgba(255, 120, 120, 0.5);
        border-radius: 8px;
        padding: 6px 8px;
        font: 11px sans-serif;
        pointer-events: auto; /* floating window: move, resize, minimise, original size, close */
    }
    :global(.pp-roll-legend .rk-title) {
        font-weight: bold;
        margin-bottom: 3px;
    }
    :global(.pp-roll-legend .rk-chips) {
        display: flex;
        flex-wrap: wrap;
        gap: 3px;
        margin: 4px 0;
    }
    :global(.pp-roll-legend .rk-chip) {
        padding: 1px 5px;
        border-radius: 3px;
        font-weight: bold;
        font-size: 10.5px;
    }
    :global(.pp-roll-legend .rk-limit) {
        outline: 2px dashed #fff;
    }
    :global(.pp-roll-legend .rk-work) {
        color: #ffd28a;
    }
    :global(.pp-roll-legend .rk-src) {
        opacity: 0.7;
        font-size: 10px;
        margin-top: 3px;
    }
    :global(.pp-iso-label span) {
        display: inline-block;
        transform: translate(-50%, -50%);
        background: rgba(255, 255, 255, 0.85);
        color: #111;
        font: bold 10px sans-serif;
        padding: 0 3px;
        border-radius: 3px;
        white-space: nowrap;
    }
    :global(.pp-fix-icon) {
        background: none;
        border: 0;
    }
    :global(.pp-fix) {
        width: 18px;
        height: 18px;
        line-height: 18px;
        text-align: center;
        font-size: 18px;
        color: #fff;
        text-shadow: 0 0 3px #000, 0 0 3px #000;
    }
    :global(.pp-fix-label) {
        position: absolute;
        left: 20px;
        top: 2px;
        white-space: nowrap;
        color: #fff;
        font: bold 10px sans-serif;
        text-shadow: 0 0 2px #000, 0 0 2px #000;
    }
    @media (max-width: 600px), (max-height: 500px) and (pointer: coarse) {
        /* phones: Windy's own title bar already names the plugin; keep the warning, drop the tagline */
        .g-tagline {
            display: none;
        }
        .g-head__name {
            font-size: 16px;
        }
    }
</style>
