// ETA range for long voyages (owner, 2026-11-26: roadmap item 12, research steps 4 and 5;
// windy/notes/eta-range.md). Besides the planned ETA: a "slow case" from the climate table's bad day (1 in 10) beyond
// the forecast, and for about day 7–15 the spread of the ECMWF ensemble (51 runs, wind only, Open-Meteo).
// A planning estimate, never a forecast. Pure logic: the download lives in ../windy/ensembleJob.ts.

import { fmtTime } from './format';
import { lossMethodOf, type PlanCalc, type Route, type Vessel } from './model';
import { simulate, type Env, type SimResult } from './speed';
import type { WxPoint } from './weather';

const HOUR = 3600e3;
/** The ensemble is used from this many days after it was downloaded (earlier days: the normal forecast is good) */
export const ENS_FROM_D = 7;
/** ECMWF ensemble length (days) */
export const ENS_TO_D = 15;

/** One ensemble point: wind speed (kn) and direction FROM (°) of every member on the times `ts` (UTC ms) */
export interface EnsPoint {
    lat: number;
    lon: number;
    ts: number[];
    kn: (number | null)[][];
    dir: (number | null)[][];
}
export interface EnsSet {
    /** e.g. "ECMWF IFS ensemble (51 runs, Open-Meteo)" */
    label: string;
    fetchedAt: number;
    /** Ensemble used from / to (UTC ms) */
    from: number;
    to: number;
    points: EnsPoint[];
}

/** Open-Meteo ensemble answer (one location or a list) → points; members = every wind_speed_10m* key with its direction */
export function parseEnsemble(json: unknown): EnsPoint[] {
    const list = (Array.isArray(json) ? json : [json]) as { latitude?: number; longitude?: number; hourly?: Record<string, (number | null)[]> }[];
    const out: EnsPoint[] = [];
    for (const loc of list) {
        const h = loc?.hourly;
        if (!h || !Array.isArray(h.time) || loc.latitude == null || loc.longitude == null) continue;
        const ts = h.time.map(x => (x as number) * 1000);
        const kn: (number | null)[][] = [];
        const dir: (number | null)[][] = [];
        for (const k of Object.keys(h).sort()) {
            if (!k.startsWith('wind_speed_10m')) continue;
            const d = h[k.replace('wind_speed_10m', 'wind_direction_10m')];
            if (!d || !h[k].some(v => v != null)) continue;
            kn.push(h[k]);
            dir.push(d);
        }
        if (kn.length) out.push({ lat: loc.latitude, lon: loc.longitude, ts, kn, dir });
    }
    return out;
}

const nm = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => {
    const dLon = ((((a.lon - b.lon) % 360) + 540) % 360) - 180;
    return Math.hypot(a.lat - b.lat, dLon * Math.cos((b.lat * Math.PI) / 180)) * 60;
};

/** Member `k`'s wind at a place and time: nearest ensemble point within 400 nm, speed linear in time; null outside */
export function ensWind(set: EnsSet, k: number, p: { lat: number; lon: number }, t: number): { kn: number; dir: number } | null {
    let best: EnsPoint | null = null;
    let bd = 400;
    for (const q of set.points) {
        const d = nm(p, q);
        if (d <= bd) [best, bd] = [q, d];
    }
    if (!best || k >= best.kn.length) return null;
    const ts = best.ts;
    let i = ts.findIndex(x => x >= t);
    if (i < 0) return null;
    if (i === 0 && ts[0] > t) return null;
    const j = i > 0 && ts[i] > t ? i - 1 : i;
    const a = best.kn[k][j];
    const b = best.kn[k][i];
    if (a == null || b == null) return null;
    const f = ts[i] > ts[j] ? (t - ts[j]) / (ts[i] - ts[j]) : 0;
    const dir = best.dir[k][f < 0.5 ? j : i];
    return dir == null ? null : { kn: a + (b - a) * f, dir };
}

/** Value at fraction q (0–1) of a sorted list, linear between neighbours */
export function quantile(sorted: number[], q: number): number {
    if (!sorted.length) return NaN;
    const x = (sorted.length - 1) * q;
    const i = Math.floor(x);
    return sorted[i] + ((sorted[Math.min(i + 1, sorted.length - 1)] ?? sorted[i]) - sorted[i]) * (x - i);
}

export interface EtaRange {
    /** The planned ETA (forecast, then the usual weather of the month) = the "likely" ETA */
    likely: number;
    /** Slow case: bad day (1 in 10) beyond the forecast, plus the ensemble's slow side (P90) */
    slow: number;
    /** Early side of the ensemble (P10); null without ensemble (the climate table has no "good day" figure) */
    early: number | null;
    fuelLikely: number | null;
    fuelSlow: number | null;
    fuelEarly: number | null;
    /** Hours added by the climate bad day, and by the ensemble's slow side */
    climH: number;
    ensSlowH: number;
    /** First time on the voyage with no forecast (climate used), or null */
    climFrom: number | null;
    /** Ensemble runs used (0 = none) */
    members: number;
    /** The ETA is fixed (ETA mode or 📌): the weather changes the RPM and fuel, not the arrival */
    fixedEta: boolean;
}

export interface RangeInputs {
    /** Forecast only (null beyond it) */
    forecast: Env['wx'];
    current: Env['current'];
    /** Climate usual (mean) and bad day (90th percentile) at a place and time; null = none */
    usual: (lat: number, lon: number, t: number) => WxPoint | null;
    bad: (lat: number, lon: number, t: number) => WxPoint | null;
    ens?: EnsSet | null;
}

const windOnly = (w: { kn: number; dir: number }) => ({ windKn: w.kn, windDir: w.dir, gustKn: null, hs: null, hsDir: null }) as unknown as WxPoint;

/**
 * The range around the planned ETA (`main`, the plan shown everywhere). Every case is the same step-by-step plan
 * (speeds, stops, Kwon weather loss, currents) with other weather; the differences are added to the planned ETA:
 * slow = planned + (bad day beyond the forecast − usual) + (ensemble P90 − P50); early = planned − (P50 − P10).
 * Null when nothing past the forecast or no ensemble applies (then there is no range to give), or when the weather loss
 * is the user's own allowance (the weather does not change the ETA then).
 */
export function etaRange(route: Route, base: PlanCalc, vessel: Vessel, main: SimResult, a: RangeInputs, stepMin = 60): EtaRange | null {
    if (base.etd == null || main.plan.eta == null || lossMethodOf(route) !== 'kwon') return null;
    const memo = new Map<string, WxPoint | null>();
    let climFrom: number | null = null;
    const usualWx: Env['wx'] = (p, t) => {
        const key = `${t}|${p.lat.toFixed(3)}|${p.lon.toFixed(3)}`;
        if (memo.has(key)) return memo.get(key) as WxPoint | null;
        let w = a.forecast(p, t);
        if (!w) {
            w = a.usual(p.lat, p.lon, t);
            if (w && (climFrom == null || t < climFrom)) climFrom = t;
        }
        memo.set(key, w);
        return w;
    };
    const run = (wx: Env['wx']) => simulate(route, base, vessel, { wx, current: a.current }, stepMin);
    const ref = run(usualWx);
    const ens = a.ens && a.ens.points.length ? a.ens : null;
    const ensTo = ens ? ens.to : -Infinity;
    // bad day only where the climate stands in and the ensemble has nothing (no counting the same days twice)
    const slow =
        climFrom == null
            ? ref
            : run((p, t) => {
                  const w = usualWx(p, t);
                  return w?.clim && t > ensTo ? (a.bad(p.lat, p.lon, t) ?? w) : w;
              });
    const etas: number[] = [];
    const fuels: number[] = [];
    if (ens) {
        const n = Math.min(...ens.points.map(q => q.kn.length));
        for (let k = 0; k < n; k++) {
            const r = run((p, t) => {
                const w = t >= ens.from && t <= ens.to ? ensWind(ens, k, p, t) : null;
                return w ? windOnly(w) : usualWx(p, t);
            });
            if (r.plan.eta != null) etas.push(r.plan.eta);
            if (r.totalFuelT != null) fuels.push(r.totalFuelT);
        }
    }
    if (climFrom == null && etas.length < 2) return null;
    etas.sort((x, y) => x - y);
    fuels.sort((x, y) => x - y);
    const climMs = Math.max(0, (slow.plan.eta as number) - (ref.plan.eta as number));
    const climFuel = slow.totalFuelT != null && ref.totalFuelT != null ? Math.max(0, slow.totalFuelT - ref.totalFuelT) : 0;
    const e = etas.length >= 2;
    const f = fuels.length >= 2;
    const likely = main.plan.eta;
    const ensSlowMs = e ? Math.max(0, quantile(etas, 0.9) - quantile(etas, 0.5)) : 0;
    const fl = main.totalFuelT;
    return {
        likely,
        slow: likely + climMs + ensSlowMs,
        early: e ? likely - Math.max(0, quantile(etas, 0.5) - quantile(etas, 0.1)) : null,
        fuelLikely: fl,
        fuelSlow: fl != null ? fl + climFuel + (f ? Math.max(0, quantile(fuels, 0.9) - quantile(fuels, 0.5)) : 0) : null,
        fuelEarly: fl != null && f ? fl - Math.max(0, quantile(fuels, 0.5) - quantile(fuels, 0.1)) : null,
        climH: climMs / HOUR,
        ensSlowH: ensSlowMs / HOUR,
        climFrom,
        members: e ? etas.length : 0,
        fixedEta: base.legs.some(l => l.targetSog != null),
    };
}

/** "+18 h" / "+2 d 6 h" for the extra time */
export function plusTime(h: number): string {
    const r = Math.round(h);
    return r >= 48 ? `+${Math.floor(r / 24)} d ${r % 24} h` : `+${r} h`;
}

/** Where the range comes from, in plain words (shown under it, always) */
export function etaRangeWhy(x: EtaRange, ens: EnsSet | null): string[] {
    const out: string[] = [];
    if (x.climFrom != null)
        out.push(
            `After ${fmtTime(x.climFrom)} UTC (end of the forecast) the plan uses the usual weather of the month (climate average, ERA5 2006–2025). Slow case: a bad day (1 in 10) on every one of those days, a cautious limit; the arrival is very likely earlier. Contains modified Copernicus Climate Change Service information 2026 (ERA5, © ECMWF, CC BY 4.0).`,
        );
    if (x.members && ens)
        out.push(
            `Days ${ENS_FROM_D}–${ENS_TO_D}: spread of ${x.members} ECMWF ensemble runs (wind only, free, downloaded ${fmtTime(ens.fetchedAt)} UTC): early and slow side = 1 run in 10 either way.`,
        );
    out.push('Same speeds, stops and weather-loss estimate (Kwon, rough) as the plan. A planning aid, not a forecast.');
    return out;
}
