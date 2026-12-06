<!-- SAR search patterns (owner, 2026-12-01: "this is related to SAR so this has to be made really nice with well researched").
     IAMSAR Vol. III patterns: datum → optional drift of the datum to the commence search time → pattern, track spacing,
     speed, ships → tracks on the map, a table of legs per unit with UTC times, "Use as my route" and route files.
     Geometry and tables: lib/sar.ts; state, forecast, placing: windy/sarJob.ts; map: windy/sarLayer.ts (from MapKeeper).
     The boxes are drawn from lists (fewer Svelte blocks: Windy's ~3 MB upload limit). Research: windy/notes/sar-search-patterns.md. -->
<!-- svelte-ignore a11y-click-events-have-key-events a11y-no-static-element-interactions -->
<div class="g-card sar" data-g="sar-card" on:change={fieldChanged} on:click={cardClick}>
    <div class="g-card__head">
        <span class="g-card__title">Search patterns (SAR)</span>
        <Hint title="Search patterns (IAMSAR Vol. III)">{@html HINT_MAIN}</Hint>
        <Gear host="sar" chips={[{ id: 'sar' }]} />
        <!-- owner, 2026-12-06: "Hide SAR" at the top, so the pattern comes off the map without scrolling -->
        {#if r}<div class="g-card__actions"><button type="button" class="g-btn g-btn--s" data-g={$sarState.shown ? 'sar-top-hide' : 'sar-top-show'} title={$sarState.shown ? 'Take the search pattern, the datum and its drift off the map (all kept: Show brings them back)' : 'Draw the search pattern on the map'} on:click|stopPropagation={() => ($sarState.shown ? hideMap() : showMap())}>{@html ic($sarState.shown ? 'eyeOff' : 'map')} {$sarState.shown ? 'Hide SAR' : 'Show SAR'}</button></div>{/if}
    </div>
    <SettingsFold host="sar" />
    <p class="g-status g-status--warn sar-aid" data-g="sar-aid">{@html ic("warn")} Planning aid only. Follow the SMC / OSC instructions and IAMSAR Vol. III. Times UTC.</p>

    <h4 class="sar-h">1 · Datum</h4>
    <div class="sar-grid">
        <div class="sar-col">Lat <PositionInput kind="lat" value={lat} on:change={e => setLatLon(e.detail, lon)} /></div>
        <div class="sar-col">Lon <PositionInput kind="lon" value={lon} on:change={e => setLatLon(lat, e.detail)} /></div>
        <div class="sar-col">Datum time (UTC) <DateTimeField value={st.datum?.t ?? dTime} clearable={false} on:change={e => setDatumTime(e.detail ?? Date.now())} /></div>
    </div>
    <div class="sar-row">{@html srcHtml($phone, !!$driftResult, $sarPicking, !!$shipNow)}</div>
    {@html datumHtml(msg, st.datum)}

    <h4 class="sar-h">2 · Drift of the datum <span class="sar-opt">(optional)</span></h4>
    <label class="gs-switch switch sar-sw" data-g="sar-drift-on"><input type="checkbox" bind:checked={$sarState.drift.on} on:change={driftSwitched} /><span class="gs-knob" />Move the datum with the drift to the commence search time</label>
    {#if st.drift.on}
        <div class="sar-grid">
            {@html fields(driftFields(st.drift), 'drift')}
        </div>
        <label class="gs-switch switch sar-sw"><input type="checkbox" bind:checked={$sarState.drift.withWater} /><span class="gs-knob" />During the search, move the turn points with the current (as DR navigation does)</label>
        {@html wxHtml($sarBusy, $sarStatus, !!st.datum, r)}
    {/if}

    <h4 class="sar-h">3 · Pattern</h4>
    <div class="sar-grid">
        {@html fields([PATTERN_F], 'inp')}
        <div class="sar-col">Commence search time (UTC) <DateTimeField value={st.cst} clearable={false} on:change={e => ($sarState.cst = e.detail ?? Date.now())} /></div>
    </div>
    <p class="pp-note sar-use">{USE[inp.pattern]}</p>
    <div class="sar-grid">
        {@html fields(patternFields(inp), 'inp')}
        {#if inp.pattern === 'VS'}
            <label class="gs-switch switch sar-sw sar-wide"><input type="checkbox" bind:checked={$sarState.inp.vsAircraft} /><span class="gs-knob" />An aircraft searches the same circle too (own sector search)</label>
            {#if inp.vsAircraft}{@html fields(AIR_VS, 'inp')}{/if}
        {/if}
    </div>
    <div class="sar-row">{@html courseHtml(inp.pattern, wind?.windDir, r?.driftNow)}</div>
    {#if inp.pattern === 'RS'}
        <details class="sar-help">
            <summary>Radar detection ranges (IAMSAR guide), scanner 15 m / 30 m</summary>
            <div class="sar-row">{@html RADAR_HTML}</div>
        </details>
    {:else}
        <details class="sar-help" data-g="sar-sw">
            <summary>Track spacing from the sweep width (IAMSAR tables)</summary>
            <p class="pp-note">W = WU × fw; C = W / S, 1.0 recommended, so S = W (Help → Guide → SAR).</p>
            <div class="sar-grid">
                {@html fields([SW_UNIT_F, { k: 'obj', l: 'Search object', o: SW_OBJECTS.filter(o => o[$sarSettings.swUnit]).map(o => [o.id, o.label]) }, ...SW_F], 'sw', wind?.windKn != null ? String(Math.round(wind.windKn)) : '')}
            </div>
            {@html swHtml(sw, swv.other, showS)}
        </details>
    {/if}
    {#if inp.pattern === 'PS' || inp.pattern === 'CS'}
        <details class="sar-help">
            <summary>Size of the search area (IAMSAR)</summary>
            <!-- svelte-ignore a11y-no-static-element-interactions -->
            <div on:change={areaChanged}>{@html areaHtml(areaT, areaR, nShips, inp.speedKn, inp.S)}</div>
        </details>
    {/if}
</div>

{#if r}
    <!-- the result card is written as HTML (fewer bytes; Windy's upload limit): clicks and choices on [data-act] go to act() -->
    <!-- svelte-ignore a11y-click-events-have-key-events a11y-no-static-element-interactions -->
    <div class="g-card sar" data-g="sar-result" on:click={act} on:change={act}>
        {@html cardTop(r, st.shown, many ? name(unit) : '', toCsp, inp.speedKn)}
        <div class="sar-names" on:change={rowChanged} on:click={rowClicked}>{@html namesHtml}</div>
        {@html cardFoot(r, unit, fmt, $sarSettings.mapFmt, saveMsg, latinBad, st.drift.on && st.drift.withWater)}
    </div>
{/if}

<script context="module" lang="ts">
    import type { SarPatternId as P } from '../lib/sar';
    /** One box: a number (n: min, max, step) or a choice (o: value and words); g: data-g for the tests; w: whole width */
    export interface Fld {
        k: string;
        l: string;
        n?: [number, number, number];
        o?: [string | number, string][];
        g?: string;
        w?: boolean;
    }
    /** The boxes kept by where + key, to turn a choice back into its value */
    const FLD = new Map<string, Fld>();
    /**
     * Boxes written as HTML (fewer bytes than a component each; Windy's upload limit); `ph`: the wind box's hint. The HTML
     * holds no values, so it is written again only when the boxes themselves change (never while one is being typed in):
     * the values are put in after each update (afterUpdate below).
     */
    const fields = (fs: Fld[], w: string, ph = '') =>
        fs
            .map(f => {
                FLD.set(w + f.k, f);
                const a = `data-w="${w}" data-k="${f.k}"${f.g ? ` data-g="${f.g}"` : ''}`;
                return `<label class="sar-col${f.w ? ' sar-wide' : ''}">${h(f.l)} ${
                    f.o
                        ? `<select ${a}>${f.o.map(o => `<option value="${h(o[0])}">${h(o[1])}</option>`).join('')}</select>`
                        : `<input type="number" ${a} min="${f.n?.[0]}" max="${f.n?.[1]}" step="${f.n?.[2]}" placeholder="${f.k === 'wind' ? ph : ''}">`
                }</label>`;
            })
            .join('');
    const n = (k: string, l: string, a: number, b: number, s: number, g?: string): Fld => ({ k, l, n: [a, b, s], g });
    const SB = 'Starboard / right';
    /** When to use each pattern, in short (IAMSAR's full words: Help → Guide → SAR) */
    export const USE: Record<P, string> = {
        SS: 'Object known within close limits; CSP always the datum; never several ships at once.',
        VS: 'Position accurately known, small area; circle on the datum; one ship (an aircraft may search it too).',
        TSR: "Craft missing along a known route: one side of its track and back on the other. Datum = start of its track.",
        TSN: "Along the intended track and once each side, then on (no return). Datum = start of the missing craft's track.",
        PS: 'Large area, position uncertain; CSP S/2 inside a corner. 2, 3, 4, 5+ ships as in IAMSAR, or sub-areas.',
        CS: 'Legs across the area while it creeps along its length; area centred on the datum.',
        CSC: 'Only with an OSC on scene; the aircraft searches, the ship is its checkpoint: Vs = (S × Va) / (L + S).',
        RS: 'Several ships, position not reliable, no aircraft: loose line abreast, 1.5 × the detection range apart.',
    };
    const COURSE_L = (p: P) => `${COURSE_W[p]} (°T)`;
    const TURN: Partial<Record<P, [string, string, string]>> = {
        SS: ['Turns of 90°', "Starboard (as in IAMSAR's figure)", 'Port'],
        VS: ['Turns of 120°', 'Starboard (IAMSAR: normally)', 'Port'],
        TSR: ['First side', SB, 'Port / left'],
        TSN: ['First side', SB, 'Port / left'],
        PS: ['Legs move on to the', SB, 'Port / left'],
        CS: ['First leg to the', "Left (as in IAMSAR's figure)", 'Right'],
        CSC: ["Aircraft's first leg to the", "Left (as in IAMSAR's figure)", 'Right'],
    };
    export const AIR_VS = [n('vsAirR', 'Aircraft radius (NM; usually 5 to 20)', 1, 60, 1), n('airKn', 'Aircraft speed (kn)', 20, 400, 5)];
    /** The boxes for the pattern chosen */
    export function patternFields(inp: import('../lib/sar').SarInputs): Fld[] {
        const p = inp.pattern;
        const out: Fld[] = [];
        if (!/VS|CSC|RS/.test(p)) out.push(n('S', 'Track spacing S (NM)', 0.1, 50, 0.1, 'sar-S'));
        out.push(n('speedKn', p === 'CSC' ? "Ship's top search speed (kn)" : 'Search speed (kn)', 1, 40, 0.5), n('course', COURSE_L(p), 0, 360, 1, 'sar-course'));
        const t = TURN[p];
        if (t) out.push({ k: 'turn', l: t[0], o: [[1, t[1]], [-1, t[2]]] });
        if (p === 'SS') out.push(n('ssLegs', 'Number of legs', 2, 60, 1));
        if (p === 'VS') out.push(n('vsR', 'Radius (NM; ships usually 2 to 5)', 0.5, 40, 0.5, 'sar-R'), { k: 'vsSecond', l: 'Second search', o: [[1, "Turned 30° to the right (IAMSAR's figure)"], [-1, 'Turned 30° to the left'], [0, 'None']] });
        if (p === 'TSR' || p === 'TSN') out.push(n('tsL', 'Length of the track searched (NM)', 1, 2000, 1));
        if (p === 'PS') {
            out.push(n('ships', 'Number of ships', 1, 8, 1, 'sar-ships'));
            if (inp.ships > 1) out.push({ k: 'multi', l: 'How the ships search', w: true, g: 'sar-multi', o: [['iamsar', `IAMSAR's pattern for ${inp.ships >= 5 ? '5 or more' : inp.ships} ships, round the datum`], ['subareas', 'Each ship its own sub-area, side by side']] });
            if (inp.ships > 1 && inp.multi === 'iamsar') {
                out.push(n('msL', 'Leg length (NM)', 1, 500, 1));
                if (inp.ships === 2) out.push(n('msLegs', 'Legs per ship', 1, 20, 1));
            } else out.push(n('areaAlong', 'Area length, along the legs (NM)', 1, 500, 1), n('areaAcross', 'Area width (NM)', 0.5, 500, 0.5));
        }
        if (p === 'CS') out.push(n('areaAlong', 'Area length, along the creep (NM)', 1, 500, 1), n('areaAcross', 'Area width, across: the legs (NM)', 1, 500, 1));
        if (p === 'CSC') out.push(n('airKn', 'Aircraft speed, TAS (kn)', 20, 400, 5, 'sar-airkn'), n('airS', 'Aircraft track spacing S (NM)', 0.1, 30, 0.1), n('airL', 'Aircraft leg length L (NM)', 1, 200, 1), n('airLegs', 'Aircraft legs', 1, 60, 1));
        if (p === 'RS') out.push(n('ships', 'Number of ships', 1, 8, 1), n('rdNm', 'Expected radar detection range (NM)', 0.5, 40, 0.1), n('rdL', 'Leg length (NM)', 1, 500, 1));
        return out;
    }
    const FC: [string, string][] = [['forecast', 'Forecast at the datum'], ['observed', 'Observed on scene']];
    /** The boxes for the drift of the datum */
    export function driftFields(d: import('../windy/sarJob').SarDrift): Fld[] {
        const out: Fld[] = [{ k: 'object', l: 'Search object (leeway)', w: true, o: LEEWAY_OBJECTS.map(o => [o.id, `${o.label}${o.k ? ` (${(o.k * 100).toFixed(1)} % of the wind)` : ''}`]) }];
        if (d.object === 'own') out.push(n('ownPct', 'Leeway, % of the wind speed', 0, 20, 0.1));
        out.push({ k: 'wind', l: 'Wind', o: FC });
        if (d.wind === 'observed') out.push(n('windDir', 'Wind from (°T)', 0, 360, 1), n('windKn', 'Wind speed (kn)', 0, 100, 1));
        out.push({ k: 'current', l: 'Total water current', o: [...FC, ['none', 'None']] });
        if (d.current === 'observed') out.push(n('curSet', 'Set (°T, flows towards)', 0, 360, 1), n('curKn', 'Rate (kn)', 0, 10, 0.1));
        return out;
    }
    export const PATTERN_F: Fld = { k: 'pattern', l: 'Search pattern', w: true, g: 'sar-pattern', o: SAR_PATTERNS.map(p => [p.id, p.label]) };
    const SW_UNIT_F: Fld = { k: 'unit', l: 'Search unit', o: [['ship', 'Merchant vessel'], ['helicopter', 'Helicopter'], ['fixedwing', 'Fixed-wing aircraft']] };
    const SW_F = [n('vis', 'Meteorological visibility (NM)', 0, 60, 1), n('wind', 'Wind (kn)', 0, 100, 1), n('sea', 'Sea (m)', 0, 20, 0.1), n('other', 'Other factor (optional, e.g. fatigue)', 0.1, 1, 0.05)];
    /** An icon as SVG text (the same drawings as Icon.svelte), for buttons written as HTML */
    export const ic = (n: string) => `<svg class="g-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[n] ?? ''}</svg>`;
    /** Where the datum can come from: [id, words, icon]; "Pick on the map" not on phones (Windy hides the map), "From the Drift tab" only when it has a drift */
    const srcHtml = (phone: boolean, drift: boolean, picking: boolean, ship: boolean) =>
        [['pick', picking ? 'Click the map… (Esc to stop)' : 'Pick on the map', 'crosshair'], ['ship', 'Ship on the plan', 'ship'], ['gps', 'My position (GPS)', 'pin'], ['drift', 'From the Drift tab', 'drift'], ['map', 'Map centre', 'map']]
            .filter(([id]) => (id !== 'pick' || !phone) && (id !== 'drift' || drift))
            .map(([id, l, i]) => `<button type="button" class="g-btn g-btn--s${id === 'pick' && picking ? ' is-on' : ''}" data-act="src" data-v="${id}" data-g="sar-${id}"${id === 'ship' && !ship ? ' disabled' : ''}>${ic(i)} ${l}</button>`)
            .join('');
    const RADAR_HTML = RADAR_RANGES.map(x => `<span class="sar-rr">${x.label}</span>${[x.h15, x.h30].map(v => `<button type="button" class="g-btn g-btn--s" data-act="rd" data-v="${v}">${v} NM</button>`).join('')}`).join('');
    import { IMMEDIATE_RADIUS_NM, LEEWAY_OBJECTS, RADAR_RANGES, SAR_PATTERNS } from '../lib/sar';
    import { getPosition } from '../windy/shipGps';
    import { PATHS } from './base/Icon.svelte';
    import { fmtDuration, fmtPos, fmtTime } from '../lib/format';
    import { choiceOf, unitTitle, type SarFileChoice } from '../lib/sarExport';
    import { EXPORT_FORMATS } from '../lib/formats';
    import { COURSE_W } from '../lib/sarPdf';
    import type { SarResult } from '../windy/sarJob';

    const HINT_MAIN = '<p>How to use them, the rules and tables: Help (ⓘ at the top) → Guide → "SAR: search patterns".</p>';
    /** Text for the screen, safe inside HTML */
    const h = (v: unknown) => String(v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c);
    export const deg = (d: number | null | undefined) => (d == null || !isFinite(d) ? '—' : `${String(Math.round(((d % 360) + 360) % 360) % 360).padStart(3, '0')}°`);
    const b2 = (act: string, v: unknown, l: string, t = '', dis = false) => `<button type="button" class="g-btn g-btn--s" data-act="${act}" data-v="${h(v)}"${t ? ` title="${h(t)}"` : ''}${dis ? ' disabled' : ''}>${l}</button>`;
    const datumHtml = (msg: string, d: { lat: number; lon: number; t: number; source: string } | null) =>
        `${msg ? `<p class="g-status" data-g="sar-msg">${h(msg)}</p>` : ''}${d ? `<p class="pp-note">Datum ${h(fmtPos(d.lat, d.lon))} at ${h(fmtTime(d.t))} UTC (${h(d.source)}). Right-click on open water also sets it ("SAR datum here").</p>` : '<p class="g-status g-status--warn">No datum yet: type it, or use one of the buttons above.</p>'}`;
    /** The forecast button and its status, the drift worked out and where the weather comes from */
    const wxHtml = (busy: boolean, status: string, datum: boolean, r: SarResult | null) =>
        `<div class="sar-row">${b2('wx', '', `${ic('refresh')} Get the forecast at the datum`, '', busy || !datum)}${busy || status ? `<span class="g-status${busy ? '' : ' g-status--warn'}">${h(status || 'Getting the forecast…')}</span>` : ''}</div>${r?.driftNow ? `<p class="sar-line" data-g="sar-drift">${driftLine(r)}</p>` : ''}${r?.source ? `<div class="g-prov">${ic('calendar')} <span>${h(r.source)}</span></div>` : ''}`;
    const courseHtml = (p: P, windDir: number | null | undefined, d: { kn: number; toward: number } | null | undefined) =>
        (windDir != null && /SS|VS/.test(p) ? b2('crs', windDir, `First leg into the wind (${deg(windDir)})`, 'IAMSAR (expanding square): the first leg is usually oriented directly into the wind') : '') +
        (d && d.kn > 0.05 && /PS|RS|CS/.test(p) ? b2('crs', d.toward, `Along the drift (${deg(d.toward)})`, "IAMSAR's multi-ship figures: legs along the direction of drift") : '');
    /** The sweep width worked out (or why not) and "Use S = W" */
    const swHtml = (sw: ReturnType<typeof sweepWidth> | null, other: unknown, S: number) =>
        !sw
            ? ''
            : 'wc' in sw
              ? `<p class="sar-line" data-g="sar-sw-result">WU ${sw.wu} NM (visibility column ${h(sw.col)}) × fw ${sw.fw} (${h(sw.fwHow)})${other && other !== 1 ? ` × ${h(other)}` : ''} = <b>W ${sw.wc} NM</b>${S ? `; with S ${S} NM the coverage C = ${(sw.wc / S).toFixed(2)}` : ''}.</p>${sw.wc > 0 ? b2('usew', sw.wc, `Use S = W = ${sw.wc} NM (C = 1.0)`) : ''}`
              : `<p class="g-status g-status--warn">${h(sw.why)}.</p>`;
    function driftLine(r: SarResult): string {
        const d = r.driftNow!;
        return `Drift at ${h(fmtTime(r.datumCst.t))}: <b>${d.kn.toFixed(2)} kn toward ${deg(d.toward)}</b> (leeway ${d.leeKn.toFixed(2)} kn${d.leeToward != null && d.leeKn > 0 ? ` toward ${deg(d.leeToward)}` : ''} + current).${r.moved ? ` The datum moved ${r.moved.distNm.toFixed(1)} nm on ${deg(r.moved.course)} to ${h(fmtPos(r.datumCst.lat, r.datumCst.lon))}.` : ''}`;
    }
    const notesHtml = (r: SarResult) => r.warnings.map(w => `<p class="g-status g-status--warn" data-g="sar-warn">${h(w)}</p>`).join('') + r.geom.info.map(w => `<p class="pp-note">${h(w)}</p>`).join('');
    const CH: [SarFileChoice, string][] = [['r', 'Route file'], ['m', 'In the user map'], ['-', 'Not saved']];
    /** A row per unit: what it does (click: its table below), name and call sign boxes, which file, "Save route" */
    const namesRows = (us: SarResult['units'], sel: number, nm: Record<string, { n?: string; c?: string }>, ch: Record<string, SarFileChoice>, own: string) =>
        us
            .map((u, i) => {
                const inp = (k: 'n' | 'c', cls: string, ph: string, max: number) => `<input class="${cls}" data-id="${u.id}" data-k="${k}" data-g="sar-${k === 'n' ? 'name' : 'call'}" maxlength="${max}" aria-label="${k === 'n' ? 'Name' : 'Call sign'}: ${h(u.role)}" placeholder="${h(ph)}" value="${h(nm[u.id]?.[k] ?? '')}">`;
                const c = choiceOf(ch, u.id);
                return `<div class="sar-nm" style="border-left-color:${h(u.color)}"><button type="button" class="sar-unit${i === sel ? ' is-on' : ''}" data-i="${i}" data-g="sar-unit"><span><b>${h(u.role)}</b>${u.kind === 'aircraft' ? ' (aircraft, dashed)' : ''} · ${u.speedKn.toFixed(1)} kn · ${u.legs.length} leg${u.legs.length > 1 ? 's' : ''} · ${u.totalNm.toFixed(1)} NM · ${h(fmtDuration(u.hours))}</span><span>CSP ${h(fmtTime(u.start.t))} → end ${h(fmtTime(u.end.t))} UTC</span></button>${inp('n', 'sar-nmi', u.id === 'ship1' && own ? own : `Name, e.g. ${u.kind === 'aircraft' ? 'Rescue 116' : 'MV Atlantic Star'}`, 40)}${inp('c', 'sar-cs', 'Call sign', 12)}<select data-ch="${u.id}" data-g="sar-choice" aria-label="File: ${h(u.role)}">${CH.map(([v, l]) => `<option value="${v}"${v === c ? ' selected' : ''}>${l}</option>`).join('')}</select><button type="button" class="g-btn g-btn--s" data-save="${i}" data-g="sar-save-unit">${ic('download')} Save route</button></div>`;
            })
            .join('');
    const btn = (act: string, g: string, icon: string, l: string, cls = '') => `<button type="button" class="g-btn g-btn--s${cls}" data-act="${act}" data-g="${g}">${ic(icon)} ${h(l)}</button>`;
    const sel = (act: string, l: string, o: [string, string][], v: string, wide = false) => `<label class="sar-col${wide ? ' sar-wide' : ''}">${l} <select class="sar-fmt" data-act="${act}" data-g="sar-${act}">${o.map(([k, t]) => `<option value="${k}"${k === v ? ' selected' : ''}>${h(t)}</option>`).join('')}</select></label>`;
    /** The result card above the units: title, notes, the way to the CSP, map and route buttons */
    const cardTop = (r: SarResult, shown: boolean, who: string, toCsp: { distNm: number; course: number } | null, kn: number) =>
        `<div class="g-card__head"><span class="g-card__title">4 · ${h(SAR_PATTERNS.find(p => p.id === r.geom.pattern)?.short)}: the search</span></div>${notesHtml(r)}${
            toCsp ? `<p class="pp-note">From the ship on the plan to ${h(unitTitle(r.units[0]))}'s commence search point: ${toCsp.distNm.toFixed(1)} NM on ${deg(toCsp.course)}, about ${h(fmtDuration(toCsp.distNm / Math.max(kn || 1, 1)))} at ${kn} kn.</p>` : ''
        }<div class="sar-row">${btn('show', 'sar-show', 'map', 'Show on the map', shown ? '' : ' g-btn--primary')}${shown ? btn('hide', 'sar-hide', 'eyeOff', 'Hide from the map') : ''}${btn('use', 'sar-use-route', 'route', `Use as my route${who ? ` (${who})` : ''}`)}</div><h4 class="sar-h">Units: names, call signs, files</h4>`;
    /** Below the units: the file formats, who gets what, the save buttons, then the table of the unit chosen */
    const cardFoot = (r: SarResult, u: SarResult['units'][number] | null, fmt: string, mapFmt: string, msg: string, latin: boolean, dr: boolean) =>
        `${latin ? '<p class="g-status g-status--warn">Letters outside the Latin alphabet show as "?" in the PDF and "_" in file names.</p>' : ''}<div class="sar-grid">${sel('fmt', 'Route files', EXPORT_FORMATS.map(f => [f.id, f.label]), fmt)}${sel('mapfmt', 'User map', [['gpx', 'GPX'], ['kml', 'KML (Google Earth)']], mapFmt)}${
            r.units.length > 1 ? sel('preset', 'Set up the files for', [['', '… choose a unit (or set each one above)'], ...r.units.map((x): [string, string] => [x.id, `${unitTitle(x)}: its route, the others as the user map`]), ['all', 'Every unit: its own route file']], '', true) : ''
        }</div><p class="pp-note">User map: the units marked so (CSP, turns with UTC times, END), the datum and the area. Not yet tried on an ECDIS: check before use (Help → Guide → SAR).</p><div class="sar-row">${btn('set', 'sar-save-set', 'download', 'Save the files', ' g-btn--primary')}${btn('pdf', 'sar-pdf', 'download', 'Search plan (PDF)')}</div>${msg ? `<p class="g-status" data-g="sar-save-msg">${h(msg)}</p>` : ''}${
            u ? `<div class="sar-tablebox pp-scroll">${tableHtml(u)}</div><p class="pp-note">Courses and distances over the ground as the pattern is drawn${dr ? '; positions moved with the current (DR navigation)' : ''}; times at ${u.speedKn.toFixed(1)} kn from the commence search time, turns not allowed for. Positions on WGS 84.</p>` : ''
        }<div class="g-prov">${ic('book')} <span>Patterns, tables and leeway: IAMSAR Manual Vol. III, 2019 edition text (IMO MSC.1/Circ.1594, Section 12 "Searching"). Check them against the edition on board.</span></div>`;
    /** "Size of the search area": T, the area worked out, and the two squares to take */
    const areaHtml = (T: number, a: { A: number; R: number } | null, n: number, V: number, S: number) =>
        `<p class="pp-note">A = S × V × T per craft, R = √(A1 + A2 + …) / 2, the square round the circle (Help → Guide → SAR).</p><label class="sar-col">Time available on scene, T (h) <input type="number" min="0.5" max="72" step="0.5" value="${T}"></label>${
            a ? `<p class="sar-line">${n} ship${n > 1 ? 's' : ''} at ${V} kn, S ${S} NM, ${T} h: At = ${a.A.toFixed(0)} NM², R = ${a.R.toFixed(1)} NM, square ${(2 * a.R).toFixed(1)} NM.</p>` : ''
        }<div class="sar-row">${a ? `<button type="button" class="g-btn g-btn--s" data-act="sq" data-v="${2 * a.R}">Use a square of ${(2 * a.R).toFixed(1)} NM</button>` : ''}<button type="button" class="g-btn g-btn--s" data-act="sq" data-v="${2 * IMMEDIATE_RADIUS_NM}">Search starts at once: R = 10 NM (20 × 20 NM)</button></div>`;
    function tableHtml(u: SarResult['units'][number]): string {
        const td = (v: string, c = '') => `<td${c ? ` class="${c}"` : ''}>${v}</td>`;
        const rows = u.legs.map((l, i) => `<tr${l.kind === 'cross' ? ' class="sar-cross"' : ''}>${td(String(l.n))}${td(h(l.name) + (i === u.legs.length - 1 ? ' · end' : ''))}${td(deg(l.course), 'sar-dv')}${td(l.nm.toFixed(2))}${td(h(fmtTime(l.t1)), 'sar-dv')}${td(h(fmtPos(l.b.lat, l.b.lon)), 'sar-dv mono')}</tr>`);
        return `<table class="sar-table" data-g="sar-table"><caption data-g="sar-tcap">${h(unitTitle(u))}${u.call ? ` · ${h(u.call)}` : ''} · ${h(u.role)}</caption><thead><tr><th>Leg</th><th>What</th><th class="sar-dv">Course °T</th><th>NM</th><th class="sar-dv">Turn at (UTC)</th><th class="sar-dv">Position of the turn</th></tr></thead><tbody><tr class="sar-csp">${td('—')}${td('Commence search point')}${td('', 'sar-dv')}${td('')}${td(h(fmtTime(u.start.t)), 'sar-dv')}${td(h(fmtPos(u.start.lat, u.start.lon)), 'sar-dv mono')}</tr>${rows.join('')}</tbody></table>`;
    }
</script>

<script lang="ts">
    import { map } from '@windy/map';
    import { afterUpdate, beforeUpdate } from 'svelte';
    import { get } from 'svelte/store';

    import Hint from './base/Hint.svelte';
    import Gear from './base/Gear.svelte';
    import SettingsFold from './settings/SettingsFold.svelte';
    import PositionInput from './PositionInput.svelte';
    import DateTimeField from './DateTimeField.svelte';
    import { downloadFile } from './download';
    import { logEvent } from '../lib/activityLog';
    import { pointAt } from '../lib/drift';
    import type { ExportFormat } from '../lib/formats';
    import { notLatin } from '../lib/pdf';
    import { patternCode, sarFileSet, sarPreset, sarUnitFile, utcStamp, type SarMapFormat } from '../lib/sarExport';
    import { sarPdfFrom, sarPlanPdf } from '../lib/sarPdf';
    import { rhumbInverse } from '../lib/geo';
    import { SW_OBJECTS, searchRadius, sweepWidth } from '../lib/sar';
    import { phone, thresholds, timelineTs, vessel } from '../state';
    import { driftResult } from '../windy/driftJob';
    import { shipNow } from '../windy/mapKeeperState';
    import { cancelDatumPick, getSarWeather, leewayK, sarBusy, sarPicking, sarResult, sarSettings, sarState, sarStatus, sarWx, sarWxAt, setDatum, startDatumPick, useAsRoute } from '../windy/sarJob';
    import { fitSar } from '../windy/sarLayer';

    let lat: number | null = $sarState.datum?.lat ?? null;
    let lon: number | null = $sarState.datum?.lon ?? null;
    // keep the boxes in step with a datum set elsewhere (map click, right-click)
    let lastKey = '';
    $: {
        const d = $sarState.datum;
        const key = d ? `${d.lat},${d.lon}` : '';
        if (key !== lastKey) {
            lastKey = key;
            if (d) [lat, lon] = [d.lat, d.lon];
        }
    }
    let dTime = Date.now();
    let msg = '';
    let unitIdx = 0;
    let fmt: ExportFormat = 'rtz';
    let saveMsg = '';
    const swv: Record<string, string | number | null> = { obj: 'raft4', vis: 10, wind: null, sea: null, other: null };
    let areaT = 4;

    $: st = $sarState;
    $: inp = st.inp;
    $: r = $sarResult;
    $: if (r && unitIdx >= r.units.length) unitIdx = 0;
    $: unit = r?.units[unitIdx] ?? null;
    $: many = (r?.units.length ?? 0) > 1;
    $: wind = st.datum ? sarWxAt({ ...st.drift, object: 'piw' }, $sarWx, r?.datumCst ?? st.datum, r?.datumCst.t ?? st.cst) : null;
    $: if (!SW_OBJECTS.find(o => o.id === swv.obj)?.[$sarSettings.swUnit]) swv.obj = SW_OBJECTS.find(o => o[$sarSettings.swUnit])?.id ?? 'piw';
    $: sw = sweepWidth({ unit: $sarSettings.swUnit, object: String(swv.obj), visNm: Number(swv.vis ?? 0), windKn: (swv.wind as number | null) ?? wind?.windKn ?? null, seaM: swv.sea as number | null, other: swv.other as number | null });
    $: showS = inp.pattern === 'CSC' ? inp.airS : inp.S;
    $: nShips = inp.pattern === 'PS' ? Math.max(1, Math.round(inp.ships || 1)) : 1;
    $: areaR = areaT > 0 ? searchRadius(Array.from({ length: nShips }, () => ({ S: inp.S, V: inp.speedKn, T: areaT }))) : null;
    // the rows are written again when the units, the choices or the unit shown change, not while a name is typed
    $: nKey = r ? r.units.map(u => [u.id, u.role, u.color, u.speedKn.toFixed(1), u.legs.length, u.totalNm.toFixed(1), u.start.t, u.end.t].join()).join('|') + JSON.stringify($sarSettings.exp) + unitIdx : '';
    $: namesHtml = nKey ? namesRows(get(sarResult)?.units ?? [], unitIdx, get(sarSettings).names, get(sarSettings).exp, $vessel.name) : '';
    $: latinBad = !!r?.units.some(u => notLatin(u.name + u.call).length);
    $: toCsp = r && $shipNow ? rhumbInverse($shipNow, r.units[0].start) : null;

    const name = (u: { label: string } | null) => (u?.label ?? '').replace(/ \(own ship\)/, '');

    /** The button (with data-<a>) a click inside a block of HTML landed on */
    const hit = (e: Event, a: string) => (e.target as HTMLElement | null)?.closest?.(`[data-${a}]`) as HTMLElement | null;
    const areaChanged = (e: Event) => (areaT = Number((e.target as HTMLInputElement).value) || 4);
    /** A button written as HTML in the input card */
    function cardClick(e: MouseEvent) {
        const b = hit(e, 'act');
        const a = b?.dataset.act;
        const v = Number(b?.dataset.v);
        if (a === 'src') from(String(b?.dataset.v));
        if (a === 'rd') put('inp', 'rdNm', v);
        if (a === 'sq') useSquare(v);
        if (a === 'crs') setCourse(v);
        if (a === 'usew') useW();
        if (a === 'wx') getSarWeather(true);
    }
    /** A box written by fields() changed: its value to where it belongs */
    function fieldChanged(e: Event) {
        const t = e.target as HTMLInputElement;
        const f = FLD.get(`${t.dataset.w}${t.dataset.k}`);
        if (!f) return;
        const v = f.o ? f.o.find(o => String(o[0]) === t.value)?.[0] : t.value === '' ? null : Number(t.value);
        // after the cursor has moved on (Tab), so that the box it went to can be given the cursor again
        setTimeout(() => (t.dataset.w === 'sw' ? setSw(f.k, v) : put(t.dataset.w as 'inp' | 'drift', f.k, v)));
    }
    // the boxes are written again after a change: the one the cursor went to (Tab) gets it back
    let refocus: string | null = null;
    beforeUpdate(() => {
        const a = document.activeElement as HTMLElement | null;
        refocus = a?.dataset?.w ? `[data-w="${a.dataset.w}"][data-k="${a.dataset.k}"]` : null;
    });
    afterUpdate(() => {
        // the values into the boxes (not the one being typed in)
        const src: Record<string, object> = { inp, drift: st.drift, sw: { ...swv, unit: $sarSettings.swUnit } };
        for (const el of Array.from(document.querySelectorAll('.sar [data-w]')) as HTMLInputElement[]) {
            const v = (src[el.dataset.w ?? ''] as Record<string, unknown> | undefined)?.[el.dataset.k ?? ''];
            if (el !== document.activeElement && el.value !== String(v ?? '')) el.value = String(v ?? '');
        }
        const el = refocus ? (document.querySelector(`.sar ${refocus}`) as HTMLElement | null) : null;
        if (el && el !== document.activeElement) el.focus();
    });
    function rowClicked(e: MouseEvent) {
        const b = hit(e, 'i');
        if (b) unitIdx = Number(b.dataset.i) || 0;
        const s = hit(e, 'save');
        if (s) save(Number(s.dataset.save));
    }
    function rowChanged(e: Event) {
        const t = e.target as HTMLInputElement;
        if (t.dataset.id) setName(t.dataset.id, t.dataset.k as 'n' | 'c', t.value);
        if (t.dataset.ch) setChoice({ ...$sarSettings.exp, [t.dataset.ch]: t.value as SarFileChoice });
    }
    function setChoice(c: Record<string, SarFileChoice>) {
        $sarSettings.exp = c;
        logEvent('sar', `SAR files: ${Object.entries(c).map(([k, v]) => `${k} ${v}`).join(', ')}`);
    }
    /** A click or a choice in the result card */
    function act(e: Event) {
        const t = hit(e, 'act') as HTMLSelectElement | null;
        const a = t?.dataset.act;
        if (!t || !a) return;
        if (t.tagName === 'SELECT') {
            if (e.type !== 'change') return;
            if (a === 'fmt') fmt = t.value as ExportFormat;
            if (a === 'mapfmt') $sarSettings.mapFmt = t.value as SarMapFormat;
            if (a === 'preset' && r && t.value) setChoice(sarPreset(r.units, t.value));
            if (a === 'preset') t.value = '';
            return;
        }
        if (a === 'show') showMap();
        if (a === 'hide') hideMap();
        if (a === 'use') useRoute();
        if (a === 'set') save(null);
        if (a === 'pdf') savePdf();
    }
    function setName(id: string, k: 'n' | 'c', v: string) {
        sarSettings.update(s => ({ ...s, names: { ...s.names, [id]: { ...s.names[id], [k]: v.trim() } } }));
        logEvent('sar', `SAR ${id} ${k === 'n' ? 'name' : 'call sign'}: ${v.trim()}`);
    }
    function setSw(k: string, v: unknown) {
        if (k === 'unit') $sarSettings.swUnit = v as typeof $sarSettings.swUnit;
        else swv[k] = v as string | number | null;
    }
    function put(where: 'inp' | 'drift', k: string, v: unknown) {
        sarState.update(s => ({ ...s, [where]: { ...s[where], [k]: v } }));
    }
    function setLatLon(a: number | null, b: number | null) {
        [lat, lon] = [a, b];
        if (a != null && b != null) setDatum(a, b, st.datum?.t ?? dTime, 'typed in');
    }
    function setDatumTime(t: number) {
        dTime = t;
        if (st.datum) setDatum(st.datum.lat, st.datum.lon, t, st.datum.source);
    }
    function from(id: string) {
        const here = (la: number, lo: number, t: number, src: string) => {
            setDatum(la, lo, t, src);
            msg = `Datum: ${src}.`;
        };
        try {
            if (id === 'pick') return $sarPicking ? cancelDatumPick() : startDatumPick();
            if (id === 'ship' && $shipNow) return here($shipNow.lat, $shipNow.lon, $timelineTs, 'the ship on the plan at the map time');
            if (id === 'map') {
                const c = map.getCenter();
                return here(c.lat, c.lng, st.datum?.t ?? Date.now(), 'the middle of the map');
            }
            if (id === 'drift') {
                const d = $driftResult;
                const tr = d ? (d.tracks.find(t => t.side === d.sideSeen) ?? d.tracks[0]) : null;
                const p = d && tr ? pointAt(tr.pts, d.now) : null;
                return p && d ? here(p.lat, p.lon, d.now, `the Drift tab's position now${d.tracks.length > 1 && !d.sideSeen ? ' (starboard side to the weather)' : ''}`) : void (msg = 'The Drift tab has no position for now.');
            }
            if (id === 'gps') {
                msg = 'Asking for the position…';
                // the ship's GPS (NMEA) when it is on and fresh, else this device's location (owner, 2026-12-06)
                getPosition().then(
                    g => here(g.lat, g.lon, Date.now(), `${g.words}, now`),
                    e => (msg = `No GPS position: ${(e as Error).message || 'not allowed'}.`),
                );
            }
        } catch {
            msg = id === 'gps' ? 'This device gives no position.' : 'The map is not ready.';
        }
    }
    function driftSwitched() {
        logEvent('sar', `SAR drift of the datum ${st.drift.on ? 'on' : 'off'}`);
        if (st.drift.on && (st.drift.wind === 'forecast' || st.drift.current === 'forecast') && !$sarWx.length) getSarWeather().catch(() => {});
    }
    function setCourse(c: number | null | undefined) {
        if (c != null && isFinite(c)) put('inp', 'course', Math.round(((c % 360) + 360) % 360));
    }
    function useW() {
        if (!sw || !('wc' in sw)) return;
        put('inp', inp.pattern === 'CSC' ? 'airS' : 'S', sw.wc);
        $sarState.sw = { wc: sw.wc, what: `${SW_OBJECTS.find(o => o.id === swv.obj)?.label ?? swv.obj}, visibility ${swv.vis} NM, fw ${sw.fw}` };
        logEvent('sar', `SAR track spacing from the sweep width: ${sw.wc} NM`);
    }
    function useSquare(side: number) {
        const v = Math.round(side * 10) / 10;
        sarState.update(s => ({ ...s, inp: { ...s.inp, areaAlong: v, areaAcross: v, ...(s.inp.pattern === 'PS' && s.inp.ships > 1 ? { multi: 'subareas' as const } : {}) } }));
    }
    function hideMap() {
        $sarState.shown = false;
        logEvent('sar', 'SAR pattern hidden from the map');
    }
    function showMap() {
        $sarState.shown = true;
        setTimeout(fitSar, 50);
        logEvent('sar', 'SAR pattern shown on the map');
    }
    function useRoute() {
        if (r && confirm(`Load ${unit?.label ?? 'this'}'s search pattern as your route? (Undo brings the old route back; it is also kept in Compare.)`)) saveMsg = useAsRoute(unitIdx);
    }
    /** One unit's route file (i), or the files the choices ask for (null: route files and the user map; several in a zip) */
    function save(i: number | null) {
        const res = get(sarResult);
        if (!res) return;
        try {
            const ctx = { vessel: get(vessel), thresholds: get(thresholds) };
            const f = i == null ? sarFileSet(res.geom.pattern, res.units, $sarSettings.exp, fmt, $sarSettings.mapFmt, { datum: res.datumCst, area: res.areaLL }, ctx) : sarUnitFile(res.geom.pattern, res.units[i], fmt, ctx);
            if (!f) return void (saveMsg = 'Every unit is set to "Not saved".');
            downloadFile(f.data, f.mime, f.name);
            saveMsg = `Saved ${f.name}. Check it on the ECDIS before use.`;
            logEvent('sar', `SAR route saved as ${fmt}: ${f.name}`);
        } catch (e) {
            saveMsg = `Could not save: ${(e as Error).message}`;
        }
    }
    function savePdf() {
        const res = get(sarResult);
        if (!res) return;
        const name = `Search-plan-${patternCode(res.geom.pattern)}-${utcStamp(res.datumCst.t)}.pdf`;
        downloadFile(sarPlanPdf(sarPdfFrom(res, get(sarState), leewayK(get(sarState).drift), Date.now())), 'application/pdf', name);
        saveMsg = `Saved ${name}.`;
        logEvent('sar', `SAR search plan PDF saved: ${name}`);
    }
</script>

<style>
    .sar :global(.sar-aid) {
        display: flex;
        gap: 6px;
        align-items: flex-start;
        font-weight: 600;
    }
    .sar :global(.sar-h) {
        margin: 14px 0 4px;
        font-size: 14px;
        color: var(--g-text-1);
    }
    .sar :global(.sar-opt) {
        font-weight: 400;
        color: var(--g-text-3);
        font-size: 12px;
    }
    .sar :global(.sar-grid) {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(min(170px, 100%), 1fr));
        gap: 8px;
        margin: 6px 0;
    }
    .sar :global(.sar-grid .sar-wide) {
        grid-column: 1 / -1;
    }
    .sar :global(.sar-col),
    .sar :global(.sar-grid .sar-col) {
        display: flex;
        flex-direction: column;
        gap: 3px;
        font-size: 12px;
        color: #b9c4ce;
        min-width: 0;
    }
    .sar :global(.sar-col input),
    .sar :global(.sar-grid .sar-col input),
    .sar :global(.sar-grid .sar-col select),
    .sar :global(.sar-fmt) {
        min-height: 38px;
        font-size: 16px;
        max-width: 100%;
    }
    .sar :global(.sar-row) {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        margin: 6px 0;
        align-items: center;
    }
    .sar :global(.sar-sw) {
        margin: 6px 0;
    }
    .sar :global(.sar-line) {
        margin: 6px 0;
    }
    .sar :global(.sar-use) {
        margin: 2px 0 6px;
    }
    .sar :global(.sar-row .sar-rr) {
        flex-basis: 100%;
        font-size: 12px;
        margin-top: 4px;
    }
    .sar :global(.sar-help) {
        margin: 8px 0;
        border: 1px solid #2c3743;
        border-radius: 6px;
        padding: 4px 8px;
    }
    .sar :global(.sar-help summary) {
        cursor: pointer;
        min-height: 38px;
        display: flex;
        align-items: center;
        font-weight: 600;
    }
    .sar :global(.sar-names .sar-unit) {
        flex-basis: 100%;
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 1px;
        text-align: left;
        border: 1px solid;
        border-left-width: 5px;
        border-radius: 6px;
        padding: 5px 8px;
        background: rgba(255, 255, 255, 0.03);
        color: inherit;
        font: inherit;
        font-size: 12.5px;
        cursor: pointer;
        min-height: 38px;
    }
    .sar :global(.sar-names .sar-unit.is-on) {
        background: rgba(255, 255, 255, 0.1);
    }
    .sar :global(.sar-tablebox) {
        overflow: auto;
        max-height: 60vh;
        border: 1px solid #2c3743;
        border-radius: 6px;
        margin-top: 6px;
    }
    .sar :global(.sar-names .sar-nm) {
        display: flex;
        flex-wrap: wrap;
        gap: 4px 6px;
        align-items: center;
        border-left: 5px solid;
        padding: 3px 0 3px 7px;
        margin: 5px 0;
    }
    .sar :global(.sar-names .sar-nm input),
    .sar :global(.sar-names .sar-nm select) {
        min-height: 38px;
        font-size: 16px;
        min-width: 0;
    }
    .sar :global(.sar-names .sar-nmi) {
        flex: 1 1 140px;
    }
    .sar :global(.sar-names .sar-cs) {
        flex: 0 1 100px;
        width: 100px;
    }
    .sar :global(.sar-tablebox caption) {
        text-align: left;
        font-weight: 600;
        padding: 4px 7px;
    }
    .sar :global(.sar-tablebox .sar-table) {
        border-collapse: collapse;
        font-size: 12px;
        width: max-content;
        min-width: 100%;
    }
    .sar :global(.sar-tablebox th),
    .sar :global(.sar-tablebox td) {
        padding: 3px 7px;
        white-space: nowrap;
        text-align: left;
    }
    .sar :global(.sar-tablebox thead th) {
        position: sticky;
        top: 0;
        background: #18212b;
    }
    .sar :global(.sar-tablebox .sar-dv) {
        border-left: 1px solid #2c3743;
    }
    .sar :global(.sar-tablebox tbody tr:nth-child(even) td) {
        background: rgba(255, 255, 255, 0.03);
    }
    .sar :global(.sar-tablebox .sar-cross td) {
        color: var(--g-text-2);
    }
    .sar :global(.sar-tablebox .sar-csp td) {
        font-weight: 600;
    }
</style>
