// What can be shown in the voyage graphs (owner, 2026-10-29): one value per row of the voyage
// (time along x, value along y). Directions are drawn as dots (they jump at 360°).

import type { Vessel } from './model';
import { fromTable, speedTableFor } from './speed';
import { encounterOf, seaDirOf, type WxRow } from './weather';
import { sprayIcing } from './icing';
import { PHENOMENON_LABEL } from './circ1228';

export interface GraphCtx {
    vessel: Vessel;
    /** Roll / pitch estimate for a row (only asked for when shown) */
    motion(row: WxRow): { roll: number; pitch: number; rollMax?: number; pitchMax?: number } | null;
}

export interface GraphSeries {
    id: string;
    label: string;
    unit: string;
    group: string;
    /** Drawn as dots, not a line (directions) */
    dots?: boolean;
    /** Drawn dashed (the likely largest roll / pitch beside the significant one) */
    dashed?: boolean;
    get(r: WxRow, c: GraphCtx): number | null;
    /** Why there is no value at all, in words (shown in the legend instead of a bare "—") */
    why?(c: GraphCtx): string | null;
}

const v = (x: number | null | undefined): number | null => (x == null || !isFinite(x) ? null : x);
/** Encounter period at the planned course and speed (0 kn when stopped); very long (waves never pass) left out */
const te = (r: WxRow, period: number | null | undefined, from: number | null | undefined): number | null => {
    const t = encounterOf(period, from, r.pos.course, r.stopped ? 0 : r.speedKn);
    return t == null || !isFinite(t) || t > 120 ? null : t;
};
const stw = (r: WxRow) => (r.sicw != null ? r.sicw - (r.lossKn ?? 0) : r.speedKn);

/** The encounter periods of all four wave kinds together (owner, 2026-12-14: "wave encounter period for all 4 to be added in
 *  the graph, this help me see the entire voyage where my concerns is"): one group, one axis (s), "All 4" in the list box */
export const TE_GROUP = 'Encounter period (Te): SWH, Wind sea, Swell 1, Swell 2';
export const TE_IDS = ['hsTe', 'seaTe', 'sw1Te', 'sw2Te'];

export const GRAPH_SERIES: GraphSeries[] = [
    { id: 'sog', label: 'SOG', unit: 'kn', group: 'Ship', get: r => v(r.sog ?? r.speedKn) },
    { id: 'sicw', label: 'SiCW (speed in calm water)', unit: 'kn', group: 'Ship', get: r => (r.stopped ? 0 : v(r.sicw)) },
    { id: 'loss', label: 'Weather speed loss', unit: 'kn', group: 'Ship', get: r => v(r.lossKn) },
    { id: 'rpm', label: 'RPM (from your table)', unit: 'rpm', group: 'Ship', why: c => (!c.vessel.speedTable?.length ? 'needs the RPM / speed table' : null), get: (r, c) => (r.sicw == null || r.stopped ? null : v(fromTable(speedTableFor(c.vessel), r.sicw)?.rpm)) },
    {
        id: 'slip',
        label: 'Slip (from RPM and pitch)',
        unit: '%',
        group: 'Ship',
        why: c => (!c.vessel.pitch ? 'needs the propeller pitch (Ship particulars)' : !c.vessel.speedTable?.length ? 'needs the RPM / speed table' : null),
        get: (r, c) => {
            if (r.sicw == null || r.stopped || !c.vessel.pitch) return null;
            const rpm = fromTable(speedTableFor(c.vessel), r.sicw)?.rpm;
            if (!rpm) return null;
            const eng = (c.vessel.pitch * rpm * 60) / 1852;
            return eng > 0 ? ((eng - stw(r)) / eng) * 100 : null;
        },
    },
    { id: 'power', label: 'Engine power (from your table)', unit: 'kW', group: 'Ship', get: (r, c) => (r.sicw == null || r.stopped ? null : v(fromTable(speedTableFor(c.vessel), r.sicw)?.powerKw)) },
    { id: 'fuel', label: 'Fuel per day (from your table)', unit: 't/day', group: 'Ship', get: (r, c) => (r.sicw == null || r.stopped ? null : v(fromTable(speedTableFor(c.vessel), r.sicw)?.fuel)) },
    { id: 'windKn', label: 'Wind speed', unit: 'kn', group: 'Wind', get: r => v(r.wx?.windKn) },
    { id: 'gustKn', label: 'Gust', unit: 'kn', group: 'Wind', get: r => v(r.wx?.gustKn) },
    { id: 'windDir', label: 'Wind direction (from)', unit: '°', group: 'Wind', dots: true, get: r => v(r.wx?.windDir) },
    // The four wave kinds, the same names and order everywhere (owner, 2026-10-30): height, period,
    // direction and encounter period (at the planned course and speed through the water)
    { id: 'hs', label: 'SWH height', unit: 'm', group: 'SWH', get: r => v(r.wx?.hs) },
    { id: 'hsPer', label: 'SWH period', unit: 's', group: 'SWH', get: r => v(r.wx?.hsPeriod) },
    { id: 'hsDir', label: 'SWH direction (from)', unit: '°', group: 'SWH', dots: true, get: r => v(r.wx?.hsDir) },
    { id: 'power_w', label: 'Wave power', unit: 'kW/m', group: 'SWH', get: r => v(r.wx?.powerKw) },
    { id: 'seaHs', label: 'Wind sea height', unit: 'm', group: 'Wind sea (wind waves)', get: r => v(r.wx?.seaHs) },
    { id: 'seaPer', label: 'Wind sea period', unit: 's', group: 'Wind sea (wind waves)', get: r => (r.wx?.seaWindy ? v(r.wx.seaPeriod) : null) },
    { id: 'seaDir', label: 'Wind sea direction (from)', unit: '°', group: 'Wind sea (wind waves)', dots: true, get: r => (r.wx ? v(seaDirOf(r.wx)) : null) },
    { id: 'sw1', label: 'Swell 1 height', unit: 'm', group: 'Swell 1', get: r => v(r.wx?.sw1) },
    { id: 'sw1Per', label: 'Swell 1 period', unit: 's', group: 'Swell 1', get: r => v(r.wx?.sw1Period) },
    { id: 'sw1Dir', label: 'Swell 1 direction (from)', unit: '°', group: 'Swell 1', dots: true, get: r => v(r.wx?.sw1Dir) },
    { id: 'sw2', label: 'Swell 2 height', unit: 'm', group: 'Swell 2', get: r => v(r.wx?.sw2) },
    { id: 'sw2Per', label: 'Swell 2 period', unit: 's', group: 'Swell 2', get: r => v(r.wx?.sw2Period) },
    { id: 'sw2Dir', label: 'Swell 2 direction (from)', unit: '°', group: 'Swell 2', dots: true, get: r => v(r.wx?.sw2Dir) },
    { id: 'hsTe', label: 'SWH encounter period', unit: 's', group: TE_GROUP, get: r => te(r, r.wx?.hsPeriod, r.wx?.hsDir) },
    { id: 'seaTe', label: 'Wind sea encounter period', unit: 's', group: TE_GROUP, why: () => 'wind sea period not known yet (Weather → Get forecast, or Read sea)', get: r => (r.wx?.seaWindy ? te(r, r.wx.seaPeriod, seaDirOf(r.wx)) : null) },
    { id: 'sw1Te', label: 'Swell 1 encounter period', unit: 's', group: TE_GROUP, get: r => te(r, r.wx?.sw1Period, r.wx?.sw1Dir) },
    { id: 'sw2Te', label: 'Swell 2 encounter period', unit: 's', group: TE_GROUP, get: r => te(r, r.wx?.sw2Period, r.wx?.sw2Dir) },
    {
        id: 'curAlong',
        label: 'Current along the track (+ helping, − against)',
        unit: 'kn',
        group: 'Current',
        get: r => {
            if (r.curAlong != null) return r.curAlong;
            const w = r.wx;
            if (w?.currentKn == null || w.currentSet == null) return null;
            return w.currentKn * Math.cos(((w.currentSet - r.pos.course) * Math.PI) / 180);
        },
    },
    { id: 'curKn', label: 'Current speed', unit: 'kn', group: 'Current', get: r => v(r.wx?.currentKn) },
    { id: 'curSet', label: 'Current direction (sets towards)', unit: '°', group: 'Current', dots: true, get: r => v(r.wx?.currentSet) },
    { id: 'roll', label: 'Roll (estimate, significant)', unit: '° roll/pitch', group: 'Motion', get: (r, c) => v(c.motion(r)?.roll) },
    { id: 'pitch', label: 'Pitch (estimate, significant)', unit: '° roll/pitch', group: 'Motion', get: (r, c) => v(c.motion(r)?.pitch) },
    // likely largest in 3 h (owner, 2026-12-08: "add also max roll and pitch to the graph"): the same figure as the ship window
    { id: 'rollMax', label: 'Roll, likely largest in 3 h (estimate)', unit: '° roll/pitch', group: 'Motion', dashed: true, get: (r, c) => v(c.motion(r)?.rollMax) },
    { id: 'pitchMax', label: 'Pitch, likely largest in 3 h (estimate)', unit: '° roll/pitch', group: 'Motion', dashed: true, get: (r, c) => v(c.motion(r)?.pitchMax) },
    { id: 'air', label: 'Air temperature', unit: '°C', group: 'Temperature / ice', get: r => v(r.wx?.airTempC) },
    { id: 'sst', label: 'Sea water temperature', unit: '°C', group: 'Temperature / ice', get: r => v(r.wx?.seaTempC) },
    { id: 'icing', label: 'Spray icing predictor (0 none, 22 moderate, 53 heavy, 83 extreme)', unit: 'icing', group: 'Temperature / ice', get: r => (r.wx ? v(sprayIcing(r.wx.windKn, r.wx.airTempC, r.wx.seaTempC)?.ppr) : null) },
    { id: 'pressure', label: 'Pressure', unit: 'hPa', group: 'Other', get: r => v(r.wx?.pressureHpa) },
    { id: 'vis', label: 'Visibility', unit: 'nm', group: 'Other', get: r => v(r.wx?.visNm) },
];

export const seriesById = (id: string): GraphSeries | undefined => GRAPH_SERIES.find(s => s.id === id);

export interface AxisPlan {
    /** Units on the left and right axes (a third unit has its own scale, given in the legend, no axis) */
    left: string | null;
    right: string | null;
    ranges: Record<string, [number, number]>;
}

/** Range per unit over the values shown, a little padded; 0 kept in view for speeds and heights */
export function axisPlan(ids: string[], values: Record<string, (number | null)[]>): AxisPlan {
    const units: string[] = [];
    for (const id of ids) {
        const u = seriesById(id)?.unit;
        if (u && !units.includes(u)) units.push(u);
    }
    const ranges: Record<string, [number, number]> = {};
    for (const u of units) {
        const vals = ids.filter(id => seriesById(id)?.unit === u).flatMap(id => values[id] ?? []).filter((x): x is number => x != null);
        if (!vals.length) continue;
        let lo = Math.min(...vals);
        let hi = Math.max(...vals);
        if (u === '°') [lo, hi] = [0, 360];
        else {
            if (lo > 0 && !['hPa', '°C', 'rpm'].includes(u)) lo = 0;
            if (hi - lo < 1e-6) hi = lo + 1;
            const pad = (hi - lo) * 0.08;
            hi += pad;
            if (lo < 0 || ['hPa', '°C', 'rpm'].includes(u)) lo -= pad;
        }
        ranges[u] = [lo, hi];
    }
    return { left: units[0] ?? null, right: units[1] ?? null, ranges };
}

/** Round tick values for an axis */
/**
 * Speed axes (kn) with a line for every knot (owner, 2026-11-24: "make it for every knot - 5 kts is too much to guess"):
 * `lines` every 1 kn, `labels` every 1 kn when there is room (at least `minPx` between them), else every 2 or 5 kn.
 * Very wide ranges (over 60 kn) fall back to the normal steps.
 */
export function knotTicks(lo: number, hi: number, pxPerKn: number, minPx = 13): { lines: number[]; labels: number[] } | null {
    if (!(hi > lo) || hi - lo > 60) return null;
    const lines: number[] = [];
    for (let v = Math.ceil(lo - 1e-9); v <= hi + 1e-9; v++) lines.push(v + 0); // + 0: no "-0"
    const every = [1, 2, 5, 10].find(k => k * pxPerKn >= minPx) ?? 10;
    return { lines, labels: lines.filter(v => Math.abs(v % every) < 1e-9) };
}

export function niceTicks(lo: number, hi: number, n = 4): number[] {
    const span = hi - lo;
    if (!(span > 0)) return [lo];
    const raw = span / n;
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= raw) ?? raw;
    const out: number[] = [];
    for (let t = Math.ceil(lo / step) * step; t <= hi + 1e-9; t += step) out.push(Math.round(t / step) * step);
    return out;
}

/**
 * Where the ocean current forecast and the weather forecast end along the plan (owner, 2026-11-26: idefix37's SOG went
 * flat after a few days because the current forecast ends at about 8-10 days). Only marks that matter: the current end
 * when later moving rows have no current, the forecast end when the climate (C) takes over.
 */
export function forecastEnds(rows: WxRow[]): { t: number; kind: 'current' | 'forecast' }[] {
    const out: { t: number; kind: 'current' | 'forecast' }[] = [];
    const moving = rows.filter(r => r.wx && !r.stopped);
    if (!moving.length) return out;
    const climAt = moving.find(r => r.wx?.clim)?.time ?? null;
    let lastCur: number | null = null;
    for (const r of moving) if (r.wx?.currentKn != null && !r.wx.clim) lastCur = r.time;
    const later = lastCur != null && moving.some(r => r.time > (lastCur as number) && (r.wx?.clim || r.wx?.currentKn == null));
    if (lastCur != null && later) out.push({ t: lastCur, kind: 'current' });
    if (climAt != null && climAt > rows[0].time) out.push({ t: climAt, kind: 'forecast' });
    return out;
}

/**
 * Warnings at each row of the voyage, in words, for the red marks on the graphs (owner, 2026-12-14: "can we have a markings
 * on the graph where the warning are present"): the IMO MSC.1/Circ.1228 warnings (the chips in the weather table's Warnings
 * column) and the user's limits broken (red cells). Alerts (amber) are not marked. Climate rows (C) never warn.
 */
export function rowWarnings(rows: WxRow[]): (string | null)[] {
    return rows.map(r => {
        if (!r.wx || r.wx.clim) return null;
        const parts: string[] = [];
        for (const h of r.resonance ?? []) {
            const t = `${PHENOMENON_LABEL[h.phenomenon] ?? h.phenomenon} (${h.system})`;
            if (!parts.includes(t)) parts.push(t);
        }
        for (const l of r.limits ?? []) if (l.level >= 2 && !parts.includes(l.detail)) parts.push(l.detail);
        return parts.length ? parts.join('; ') : null;
    });
}

/** Rows with warnings next to each other, as one stretch: indexes of the first and last row */
export function warnRuns(warn: (string | null)[]): { k0: number; k1: number }[] {
    const out: { k0: number; k1: number }[] = [];
    warn.forEach((w, k) => {
        if (!w) return;
        const last = out[out.length - 1];
        if (last && last.k1 === k - 1) last.k1 = k;
        else out.push({ k0: k, k1: k });
    });
    return out;
}
