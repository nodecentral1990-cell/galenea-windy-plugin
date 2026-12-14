// Sailing yacht speed from the wind (owner, 2026-12-14: "boat speed worked out from the wind for sailing boats").
// Either the boat's own polar (a polar file: first row the true wind speeds, then one row per true wind angle with the
// boat speeds; the usual tab / ; / , separated text of qtVlm, SailGrib, OpenCPN, Expedition) or a GENERIC cruising-yacht
// shape scaled by the hull speed. The generic shape is the plugin's own rough figure, not any boat's data.
// Upwind (closer than the boat can point) the leg is sailed in tacks: speed made good along the course = V(beat) · cos(beat)
// ÷ cos(angle off the wind). Waves, current and sea state are not in the polar.

import type { Polar, Vessel } from './model';

/** Hull speed, kn, from the waterline length in metres (1.34 √LWL in feet) */
/** Waterline length for the generic yacht shape: kept to 4–60 m (a ship's LBP left over from another type would give absurd speeds). */
export const yachtLwl = (v: { lbp?: number | null; loa?: number | null }): number =>
    Math.min(60, Math.max(4, v.lbp ?? (v.loa ? v.loa * 0.88 : 10)));

export const hullSpeed = (lwlM: number): number => 1.34 * Math.sqrt(lwlM * 3.2808);

// generic shape: share of the hull speed by true wind angle, at a good breeze
const G_TWA = [45, 52, 60, 75, 90, 110, 120, 135, 150, 165, 180];
const G_FRAC = [0.7, 0.8, 0.86, 0.92, 0.95, 0.97, 0.96, 0.92, 0.86, 0.8, 0.76];
const BEAT = 45;

const lerp = (xs: number[], ys: number[], x: number): number => {
    if (x <= xs[0]) return ys[0];
    for (let i = 1; i < xs.length; i++) if (x <= xs[i]) return ys[i - 1] + ((ys[i] - ys[i - 1]) * (x - xs[i - 1])) / (xs[i] - xs[i - 1] || 1);
    return ys[ys.length - 1];
};

/** Generic: boat speed at a true wind speed and angle (≥ the beat angle) */
function genericSpeed(lwl: number, tws: number, twa: number): number {
    if (!(tws > 0)) return 0;
    const g = (1 - Math.exp(-tws / 6)) * (tws > 25 ? Math.max(0.75, 1 - (tws - 25) * 0.01) : 1); // light air slower; reefed in a gale
    return hullSpeed(lwl) * lerp(G_TWA, G_FRAC, twa) * g;
}

/** From a polar file: bilinear between the table's rows and columns (kept inside the table) */
export function polarSpeed(p: Polar, tws: number, twa: number): number {
    const col = p.tws.map((_, j) => lerp(p.twa, p.v.map(r => r[j] ?? 0), twa));
    return Math.max(0, lerp(p.tws, col, Math.min(tws, p.tws[p.tws.length - 1])));
}

/** Closest angle off the wind the boat sails at (first row with speed), from the polar or the generic shape */
const beatOf = (p: Polar | null | undefined): number => {
    if (!p) return BEAT;
    const k = p.twa.findIndex((_, i) => p.v[i].some(x => x > 0));
    return k >= 0 ? Math.max(25, p.twa[k]) : BEAT;
};

/**
 * Speed through the water along the course (kn) for a sailing yacht: true wind speed (kn) and the wind's angle off the bow
 * (0–180). Tacks upwind. With "motor below" set, the motoring speed when the sails give less. null = no wind data.
 */
export function sailSpeed(v: Vessel, tws: number | null | undefined, twa: number | null | undefined): number | null {
    if (tws == null || twa == null || !isFinite(tws) || !isFinite(twa)) return null;
    const lwl = yachtLwl(v);
    const at = (a: number) => (v.sailPolar ? polarSpeed(v.sailPolar, tws, a) : genericSpeed(lwl, tws, a));
    const beat = beatOf(v.sailPolar);
    const a = Math.abs(twa);
    const rad = Math.PI / 180;
    let s = a >= beat ? at(a) : (at(beat) * Math.cos(beat * rad)) / Math.cos(a * rad);
    if (v.motorKn && v.motorBelowKn != null && s < v.motorBelowKn) s = Math.max(s, v.motorKn);
    return s;
}

/** Read a polar file (text). Throws a plain-language error when it cannot be read. */
export function parsePolar(text: string): Polar {
    const rows = text
        .split(/\r?\n/)
        .map(l => l.trim())
        .filter(l => l && !/^[#!]/.test(l))
        .map(l => l.split(/[\t;,]+|\s+/).filter(Boolean));
    const head = rows.shift();
    const tws = (head ?? []).slice(1).map(Number);
    if (!tws.length || tws.some(x => !isFinite(x))) throw new Error('The first line should hold the true wind speeds (e.g. "TWA\\TWS 6 8 10 12 …").');
    const twa: number[] = [];
    const v: number[][] = [];
    for (const r of rows) {
        const n = r.map(Number);
        if (!isFinite(n[0]) || n.length < 2) continue;
        twa.push(n[0]);
        v.push(tws.map((_, j) => (isFinite(n[j + 1]) ? n[j + 1] : 0)));
    }
    if (twa.length < 3) throw new Error('No rows of boat speeds found (each row: wind angle, then a speed for each wind speed).');
    const order = twa.map((a, i) => [a, i]).sort((x, y) => x[0] - y[0]);
    return { tws, twa: order.map(o => o[0]), v: order.map(o => v[o[1]]) };
}
