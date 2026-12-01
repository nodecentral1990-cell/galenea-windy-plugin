// SAR search patterns (owner, 2026-12-01): what the user set (datum, pattern, units), the forecast at the datum, the datum
// moved with the drift to the commence search time, and each unit's pattern as positions and UTC times. The SAR tab and
// the map part (windy/sarLayer.ts, started from MapKeeper) read the stores here. Geometry and tables: lib/sar.ts.
// A planning aid only: the SMC / OSC instructions and IAMSAR Vol. III decide.
import { map } from '@windy/map';
import { derived, get, writable } from 'svelte/store';

import { logEvent } from '../lib/activityLog';
import { norm360 } from '../lib/geo';
import { sarUnitRoute, type SarFileChoice, type SarMapFormat } from '../lib/sarExport';
import {
    buildSar,
    datumAt,
    datumDriftVel,
    defaultSarInputs,
    driftDatum,
    LEEWAY_GRAPH_MAX_KN,
    LEEWAY_OBJECTS,
    placeUnits,
    toLatLon,
    between,
    type DatumPoint,
    type PlacedUnit,
    type SarGeom,
    type SarInputs,
    type SarWx,
} from '../lib/sar';
import { sphereNm } from '../lib/seaNet';
import { forecastInfo, type WxSeries } from '../lib/weather';
import { addToCompare, route, vessel } from '../state';
import { dragMove } from '../routeHistory';
import { driftWxAt } from './driftJob';
import { deviceOffline, fetchSeries } from './forecast';

const H = 3600e3;
const KEY = 'windy-plugin-passage-plan:sar';
const KEY_S = 'windy-plugin-passage-plan:sar-settings';

export interface SarDrift {
    /** Move the datum with the drift from the datum time to the commence search time */
    on: boolean;
    /** Search object (lib/sar LEEWAY_OBJECTS id) and, for "own", the leeway as % of the wind */
    object: string;
    ownPct: number | null;
    /** Wind: the forecast, or what is observed on scene (IAMSAR: "the observed wind speed when approaching the scene may be used") */
    wind: 'forecast' | 'observed';
    windDir: number | null;
    windKn: number | null;
    /** Total water current: the forecast, observed (e.g. the set and drift of ships near the scene), or none */
    current: 'forecast' | 'observed' | 'none';
    curSet: number | null;
    curKn: number | null;
    /** Move the turn points with the water during the search (as DR navigation does; IAMSAR Vol. III) */
    withWater: boolean;
}

export interface SarState {
    datum: { lat: number; lon: number; t: number; source: string } | null;
    /** Commence search time, UTC ms */
    cst: number;
    inp: SarInputs;
    drift: SarDrift;
    /** Drawn on the map */
    shown: boolean;
    /** Corrected sweep width taken as S with "Use S = W" (for the coverage C = W / S in the PDF) */
    sw?: { wc: number; what: string } | null;
}

export interface SarSettings {
    /** On the map: leg numbers, UTC times at the turns, the area outline, the datum's drift */
    legNumbers: boolean;
    turnTimes: boolean;
    area: boolean;
    driftTrack: boolean;
    /** Sweep width helper: search unit and visibility last used */
    swUnit: 'ship' | 'helicopter' | 'fixedwing';
    /** Name (n) and call sign (c) of each unit, by unit id (ship1 = own ship, ship2 …, air1); kept in the browser */
    names: Record<string, { n?: string; c?: string }>;
    /** Files: each unit as a route file (r), in the user map (m) or not saved (-); user map format */
    exp: Record<string, SarFileChoice>;
    mapFmt: SarMapFormat;
}

export const defaultSarSettings = (): SarSettings => ({ legNumbers: true, turnTimes: true, area: true, driftTrack: true, swUnit: 'ship', names: {}, exp: {}, mapFmt: 'gpx' });

const defaultDrift = (): SarDrift => ({ on: false, object: 'raft', ownPct: null, wind: 'forecast', windDir: null, windKn: null, current: 'forecast', curSet: null, curKn: null, withWater: false });

function load<T extends object>(key: string, fallback: T): T {
    try {
        const v = JSON.parse(localStorage.getItem(key) ?? 'null');
        return v && typeof v === 'object' ? { ...fallback, ...v } : fallback;
    } catch {
        return fallback;
    }
}
function save(key: string, v: unknown): void {
    try {
        localStorage.setItem(key, JSON.stringify(v));
    } catch {
        /* not kept after a reload */
    }
}

const loaded = load<SarState>(KEY, { datum: null, cst: Date.now(), inp: defaultSarInputs(), drift: defaultDrift(), shown: false });
export const sarState = writable<SarState>({ ...loaded, inp: { ...defaultSarInputs(), ...loaded.inp }, drift: { ...defaultDrift(), ...loaded.drift } });
sarState.subscribe(v => save(KEY, v));
export const sarSettings = writable<SarSettings>(load(KEY_S, defaultSarSettings()));
sarSettings.subscribe(v => save(KEY_S, v));

/** Forecasts fetched at the datum (the nearest one is used) */
export const sarWx = writable<WxSeries[]>([]);
export const sarStatus = writable('');
export const sarBusy = writable(false);
/** Waiting for a click on the map to set the datum */
export const sarPicking = writable(false);

/** Colours of the units: ships, then the aircraft (never the warning amber / red) */
export const SAR_SHIP_COLORS = ['#ffd400', '#00e5ff', '#7cfc00', '#da70d6', '#ff9f1c', '#ffffff', '#4f8cff', '#2ee6a8'];
export const SAR_AIR_COLOR = '#ff4fd8';

export function leewayK(d: SarDrift): number {
    const o = LEEWAY_OBJECTS.find(x => x.id === d.object);
    if (o && o.k != null) return o.k;
    return d.ownPct != null && isFinite(d.ownPct) && d.ownPct >= 0 ? d.ownPct / 100 : 0;
}

/** The wind and current the drift uses at a point and time: forecast or observed, as the user chose */
export function sarWxAt(d: SarDrift, series: WxSeries[], p: { lat: number; lon: number }, t: number): SarWx | null {
    const f = d.wind === 'forecast' || d.current === 'forecast' ? driftWxAt(series, p, t) : null;
    const windKn = d.wind === 'observed' ? d.windKn : (f?.windKn ?? null);
    const windDir = d.wind === 'observed' ? d.windDir : (f?.windDir ?? null);
    const cur = d.current === 'none' ? null : d.current === 'observed' ? (d.curKn != null && d.curSet != null ? { kn: d.curKn, set: norm360(d.curSet) } : null) : (f?.cur ?? null);
    const needWind = leewayK(d) > 0;
    if (needWind && (windKn == null || windDir == null)) return null;
    if (d.current === 'forecast' && !f) return null;
    return { windKn, windDir, cur };
}

export interface SarResult {
    geom: SarGeom;
    units: PlacedUnit[];
    /** The datum as given, and where it is at the commence search time (the pattern is laid out from there) */
    datum0: { lat: number; lon: number; t: number };
    datumCst: { lat: number; lon: number; t: number };
    /** The datum's drift: from the datum time to the end of the search (empty when drift is off) */
    driftPts: DatumPoint[];
    driftMissing: boolean;
    /** Wind and current at the drifted datum at the commence search time (when the drift is on) */
    wxCst: SarWx | null;
    /** Drift at the commence search time (speed, toward, leeway part) */
    driftNow: { kn: number; toward: number; leeKn: number; leeToward: number | null } | null;
    /** Distance and course the datum moved to the commence search time */
    moved: { distNm: number; course: number } | null;
    /** End of the last unit's search, UTC ms */
    end: number;
    areaLL: { lat: number; lon: number }[];
    warnings: string[];
    source: string;
}

export function computeSar(st: SarState, series: WxSeries[], names: SarSettings['names'] = {}, ownName = ''): SarResult | null {
    if (!st.datum) return null;
    const geom = buildSar(st.inp);
    const warnings = [...geom.warnings];
    const d0 = st.datum;
    const cst = isFinite(st.cst) ? st.cst : d0.t;
    const hours = Math.max(...geom.units.map(u => u.legs.reduce((s, l) => s + l.nm, 0) / u.speedKn));
    const end = cst + hours * H;
    let datumCst = { lat: d0.lat, lon: d0.lon, t: cst };
    let driftPts: DatumPoint[] = [];
    let driftMissing = false;
    let driftNow: SarResult['driftNow'] = null;
    let moved: SarResult['moved'] = null;
    let wxCst: SarWx | null = null;
    const dr = st.drift;
    const k = leewayK(dr);
    if (dr.on) {
        if (cst < d0.t) warnings.push('The commence search time is before the datum time: the datum is not moved back in time.');
        const wxAt = (p: { lat: number; lon: number }, t: number) => sarWxAt(dr, series, p, t);
        const r = driftDatum({ lat: d0.lat, lon: d0.lon, t: d0.t }, Math.max(end, d0.t), wxAt, k);
        driftPts = r.pts;
        driftMissing = r.missing;
        const at = datumAt(r.pts, Math.max(cst, d0.t));
        if (at) {
            datumCst = { lat: at.lat, lon: at.lon, t: cst };
            moved = between(d0, datumCst);
        }
        if (r.missing) warnings.push(r.pts.length > 1 ? `The ${dr.wind === 'forecast' || dr.current === 'forecast' ? 'forecast' : 'weather'} ends at ${new Date(r.pts[r.pts.length - 1].t).toISOString().slice(0, 16).replace('T', ' ')} UTC: the datum is not moved after that.` : series.length || dr.wind === 'observed' ? 'No wind or current for the datum: type the observed wind and current, or get the forecast.' : 'No forecast for the datum yet: press "Get the forecast", or type the observed wind and current.');
        const w = (wxCst = wxAt(datumCst, cst));
        if (w) {
            driftNow = datumDriftVel(w, k);
            if (k > 0 && w.windKn != null && w.windKn > LEEWAY_GRAPH_MAX_KN) warnings.push(`Wind ${Math.round(w.windKn)} kn: IAMSAR's liferaft leeway graph ends at ${LEEWAY_GRAPH_MAX_KN} kn, so the leeway is the straight line carried on.`);
        }
    }
    // during the search, the turn points moved with the water (current only) when asked
    let shift: ((t: number) => { course: number; nm: number } | null) | undefined;
    if (dr.on && dr.withWater && dr.current !== 'none') {
        const wc = (p: { lat: number; lon: number }, t: number) => {
            const w = sarWxAt({ ...dr, object: 'piw' }, series, p, t);
            return w ? { windKn: null, windDir: null, cur: w.cur } : null;
        };
        const cr = driftDatum(datumCst, end, wc, 0);
        if (cr.missing) warnings.push('No current for the whole search: the turn points are moved only as far as the current is known.');
        shift = t => {
            const p = datumAt(cr.pts, t);
            if (!p) return null;
            const b = between(datumCst, p);
            return { course: b.course, nm: b.distNm };
        };
    }
    let si = 0;
    const colors = geom.units.map(u => (u.kind === 'aircraft' ? SAR_AIR_COLOR : SAR_SHIP_COLORS[si++ % SAR_SHIP_COLORS.length]));
    const units = placeUnits(geom, datumCst, cst, colors, shift);
    // the names and call signs typed in (own ship: the ship's name in Settings → Ship particulars unless one is typed)
    for (const u of units) {
        const nm = names[u.id] ?? {};
        u.name = (nm.n ?? '').trim() || (u.id === 'ship1' ? ownName.trim() : '');
        u.call = (nm.c ?? '').trim();
        if (u.name) u.label = u.name;
    }
    const areaLL = geom.area.map(p => toLatLon(datumCst, p));
    const info = forecastInfo(series);
    const fetched = Math.min(...series.map(x => x.fetchedAt ?? Infinity));
    const usesForecast = dr.on && (dr.wind === 'forecast' || dr.current === 'forecast');
    const src: string[] = [];
    if (usesForecast) src.push(info ? `Forecast: ${info.air}${isFinite(fetched) ? `, downloaded ${new Date(fetched).toISOString().slice(0, 16).replace('T', ' ')} UTC` : ''}` : 'Forecast not downloaded yet');
    if (dr.on && dr.wind === 'observed') src.push('wind as observed');
    if (dr.on && dr.current === 'observed') src.push('current as observed');
    if (dr.on && dr.current === 'none') src.push('no current');
    const source = src.join('; ');
    return { geom, units, datum0: d0, datumCst, driftPts, driftMissing, wxCst, driftNow, moved, end, areaLL, warnings, source };
}

export const sarResult = derived([sarState, sarWx, sarSettings, vessel], ([st, series, set, v]) => {
    try {
        return computeSar(st, series, set.names, v.name);
    } catch (e) {
        console.error('[galenea] SAR', e);
        return null;
    }
});

// ---------- datum ----------

export function setDatum(lat: number, lon: number, t: number, source: string): void {
    const lonW = ((((lon + 180) % 360) + 360) % 360) - 180;
    // the search cannot start before the datum time: the commence search time moves up to it when it was earlier
    sarState.update(s => ({ ...s, datum: { lat, lon: lonW, t, source }, cst: s.cst < t ? t : s.cst, shown: true }));
    logEvent('sar', `SAR datum ${lat.toFixed(4)}, ${lonW.toFixed(4)} at ${new Date(t).toISOString().slice(0, 16)}Z (${source})`);
    if (get(sarState).drift.on) getSarWeather().catch(() => {});
}

const cursor = (c: string) => {
    try {
        (map.getContainer() as HTMLElement).style.cursor = c;
    } catch {
        /* the map can do without it */
    }
};
export function startDatumPick(): void {
    sarPicking.set(true);
    cursor('crosshair');
}
export function cancelDatumPick(): void {
    sarPicking.set(false);
    cursor('');
}
/** Called by the map's click handler first: true when the click set the datum */
export function sarPickAt(lat: number, lon: number): boolean {
    if (!get(sarPicking)) return false;
    cancelDatumPick();
    const t = get(sarState).datum?.t ?? Date.now();
    setDatum(lat, lon, t, 'picked on the map');
    return true;
}

// ---------- the forecast at the datum ----------

/** Download the forecast where the datum is and drifts to (points more than 25 nm from a kept one, at most 2) */
export async function getSarWeather(fresh = false): Promise<void> {
    const st = get(sarState);
    if (!st.datum || get(sarBusy)) return;
    const now = Date.now();
    const want = [st.datum];
    const r = get(sarResult);
    const last = r?.driftPts[r.driftPts.length - 1];
    if (last) want.push({ ...last, source: '' });
    const have = fresh ? [] : get(sarWx).filter(x => x.ts.length && now - (x.fetchedAt ?? 0) < 6 * H);
    const need = want.filter(p => !have.some(x => sphereNm(x, p) < 25)).slice(0, 2);
    if (!need.length) return;
    if (deviceOffline()) sarStatus.set('No internet: the forecast already downloaded (if any) is used.');
    sarBusy.set(true);
    sarStatus.set('Getting the forecast at the datum…');
    try {
        const start = Math.min(st.datum.t, now) - 3 * H;
        const until = Math.max(st.cst, now, r?.end ?? 0) + 12 * H;
        const got = await Promise.all(need.map(p => fetchSeries(p.lat, p.lon, 1, { start, end: until }, { extra: true }).catch(() => null)));
        const ok = got.filter((x): x is WxSeries => !!x);
        sarWx.set([...ok, ...have.filter(x => !ok.some(o => sphereNm(o, x) < 5))]);
        sarStatus.set(ok.length ? '' : 'The forecast could not be downloaded for the datum: type the observed wind and current.');
        logEvent('sar', `SAR forecast: ${ok.length} of ${need.length} point(s)`);
    } finally {
        sarBusy.set(false);
    }
}

// ---------- one unit's pattern as a route ----------

/** One unit's pattern as a route (CSP, T1 … END) */
export const unitRoute = (r: SarResult, i: number) => (r.units[i] ? sarUnitRoute(r.geom.pattern, r.units[i]) : null);

/** "Use as my route": the route now becomes this unit's pattern (one undo step); the route there before is kept in Compare */
export function useAsRoute(unitIdx: number): string {
    const r = get(sarResult);
    const rt = r ? unitRoute(r, unitIdx) : null;
    if (!rt) return 'Nothing to load: set the datum first.';
    const old = get(route);
    let kept = '';
    if (old.waypoints.length >= 2) {
        addToCompare(old);
        kept = ` Your previous route "${old.name}" is kept in Optimise → Compare.`;
    }
    dragMove(true);
    route.set(rt);
    dragMove(true);
    logEvent('sar', `SAR pattern loaded as the route: ${rt.name}, ${rt.waypoints.length} waypoints`);
    return `Loaded "${rt.name}" as your route (${rt.waypoints.length} waypoints, ${rt.defaultSpeed} kn from ${new Date(rt.etd ?? 0).toISOString().slice(11, 16)} UTC). Undo (Ctrl+Z) brings the old one back.${kept}`;
}

