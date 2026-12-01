// Drift of a stopped ship (owner, 2026-11-26: "we stop but we really dont know where we will be after 4 hours of drifting
// ... we are always guessing. can you solve this"). Plain functions, unit-tested (test/drift.test.ts). Notes, sources and
// what is assumed: windy/notes/drift-mode.md. An ESTIMATE from the forecast; the watch, radar and ECDIS decide.
//
// Model, per time step (10 min):
//   1. Heading: a stopped ship lies with the wind about θ on the bow (just forward of the beam with accommodation aft, about
//      abeam with it 1/3 from forward and the engine casing aft, just abaft with it forward; seamanship texts and a model-
//      test study: "lies with the wind just forward or just abaft the beam"). It can lie either way round (port or
//      starboard side to the weather), headings about 2θ apart: both are worked out.
//   2. Wind drift through the water (leeway): leeway % × wind speed, the % from the balance of wind force on the area above
//      water and water drag on the area below (lib/shipTypes.ts estimateLeeway, or the master's own figure).
//   3. Its direction: downwind, turned δ towards the ship's lee beam (a ship that lies with the wind forward of the beam
//      moves a little sternfirst, so its drift is not exactly downwind). The turn is the other way when the other side is
//      to the weather: this is why the two sides drift apart (SAR "leeway divergence"). δ = half the angle the wind is
//      off the beam (ASSUMED; the master can type the value seen, and fixes can correct it).
//   4. Wave drift (owner, 2026-11-26: "add wave drift"): the mean (second-order) wave drift force of the sea and swells,
//      pushing the ship the way the waves go: per wave system F = ρ g Hs²/16 × (L sin²β + B cos²β) × C, C = the share of
//      the wave energy the hull sends back (Ursell's vertical wall of the ship's draft, averaged over a Pierson–Moskowitz
//      spectrum: about 1 in short waves, 0 in long swell). Wind and wave forces are added and balanced by the water drag
//      on the hull side (½ ρ Cd L T U², Cd = 1 ASSUMED), so their speeds add as √(wind² + wave²), not straight.
//   5. Plus the current (forecast; set = where it flows to).
//   Not in the model: yawing about the mean heading, shallow water, wind shadow of land.

import { norm360, rhumbDirect, rhumbInverse } from './geo';
import { isLand } from './landMask';
import type { Vessel } from './model';
import { estimateLeeway } from './shipTypes';
import { wavesOf } from './weather';

export type Accom = 'aft' | 'third' | 'midships' | 'forward';
export type Side = 'stbd' | 'port';

export const ACCOM: { id: Accom; label: string; theta: number }[] = [
    { id: 'aft', label: 'Aft (tankers, bulk carriers, most cargo ships)', theta: 75 },
    { id: 'third', label: 'About 1/3 from forward, engine casing aft (large container ships)', theta: 85 },
    { id: 'midships', label: 'Midships, or windage spread evenly (car carriers, Ro-Ro, passenger)', theta: 90 },
    { id: 'forward', label: 'Forward (offshore supply vessels, some Ro-Ro)', theta: 105 },
];

/** Where the accommodation usually is for a ship type (the master can change it) */
export function accomFor(shipType: string | undefined | null): Accom {
    switch (shipType) {
        case 'container':
            return 'third';
        case 'pctc':
        case 'roro':
        case 'passenger':
        case 'yacht':
            return 'midships';
        case 'offshore':
            return 'forward';
        default:
            return 'aft';
    }
}

export interface DriftSettings {
    /** Accommodation position; null = from the ship type */
    accom: Accom | null;
    /** Wind angle on the bow while lying stopped, ° (0–180); null = from the accommodation position */
    theta: number | null;
    /** Drift off downwind, °; null = worked out from θ */
    delta: number | null;
    /** Which side to the weather: both (two tracks), or the one seen */
    side: 'both' | Side;
    /** Heading seen on the gyro while drifting (sets the side and θ); null = not given */
    observedHeading: number | null;
    /** Hours ahead to show */
    hours: number;
    /** Marks on the track every 1 or 3 hours */
    marksH: 1 | 3;
    /** Warn when a track comes within this distance of land, nm */
    dangerNm: number;
    /** Learn from the position updates: correct the wind drift's speed and direction (on by default, owner 2026-11-26) */
    learn: boolean;
    /** The spread shown: leeway ± this %, drift direction ± this ° */
    spreadPct: number;
    spreadDeg: number;
    /** Wave drift of the sea and swells (estimate; on by default) */
    waveDrift: boolean;
}

export const defaultDriftSettings = (): DriftSettings => ({
    accom: null,
    theta: null,
    delta: null,
    side: 'both',
    observedHeading: null,
    hours: 24,
    marksH: 1,
    dangerNm: 5,
    learn: true,
    spreadPct: 30,
    spreadDeg: 10,
    waveDrift: true,
});

export interface DriftParams {
    leewayPct: number;
    leewayHow: string;
    theta: number;
    thetaHow: string;
    delta: number;
    deltaHow: string;
    /** From the fixes (1 = none) */
    factor: number;
    /** Extra turn from the fixes, ° */
    turn: number;
    /** Hull for the wave drift (LBP, breadth, mean draft, m); null / missing = no wave drift */
    wave?: { L: number; B: number; T: number } | null;
    waveHow?: string;
}

export function driftParams(v: Vessel, s: DriftSettings, cal: { factor: number; turn: number } | null = null): DriftParams {
    const lw = v.leewayPct != null ? { pct: v.leewayPct, how: 'your leeway figure (Ship particulars)' } : estimateLeeway(v);
    const accom = s.accom ?? accomFor(v.shipType);
    const a = ACCOM.find(x => x.id === accom)!;
    const theta = s.theta ?? a.theta;
    const delta = s.delta ?? Math.round(Math.abs(90 - theta) / 2);
    const T = v.draftFwd != null && v.draftAft != null ? (v.draftFwd + v.draftAft) / 2 : (v.draftFwd ?? v.draftAft);
    const wave = s.waveDrift !== false && v.lbp && T ? { L: v.lbp, B: v.breadth ?? v.lbp / 6.5, T } : null;
    return {
        wave,
        waveHow: wave ? `estimated from the wind sea and swells, LBP ${v.lbp} m, draft ${T!.toFixed(1)} m` : s.waveDrift === false ? 'off (Settings → Drift)' : 'needs LBP and drafts (Ship particulars)',
        leewayPct: lw.pct,
        leewayHow: lw.how,
        theta,
        thetaHow: s.theta != null ? 'your figure' : `accommodation ${accom === 'third' ? '1/3 from forward' : accom}${s.accom == null ? ' (usual for the ship type)' : ''}`,
        delta,
        deltaHow: s.delta != null ? 'your figure' : 'assumed: half the angle the wind is off the beam',
        factor: s.learn && cal ? cal.factor : 1,
        turn: s.learn && cal ? cal.turn : 0,
    };
}

export interface DriftWx {
    windKn: number | null;
    /** Wind comes FROM, °T */
    windDir: number | null;
    gustKn?: number | null;
    /** Current: speed kn and set (flows TOWARDS, °T) */
    cur: { kn: number; set: number } | null;
    hs?: number | null;
    /** Waves come FROM, °T */
    hsDir?: number | null;
    /** The whole forecast at the point (all wave systems with periods), for the polar and the roll / pitch estimate */
    full?: import('./weather').WxPoint | null;
    /** Wave systems given directly (a replayed drift log): height m, period s, from °T */
    waves?: { h: number; period: number | null; dir: number }[];
}

export interface DriftVel {
    /** Over the ground */
    kn: number;
    toward: number;
    /** Ship's heading, °T */
    heading: number;
    /** Wind drift through the water */
    leewayKn: number;
    leewayToward: number;
    /** What the waves add (wave drift), kn and toward °T; 0 without waves */
    waveKn: number;
    waveToward: number;
}

const vec = (kn: number, toward: number) => [kn * Math.sin((toward * Math.PI) / 180), kn * Math.cos((toward * Math.PI) / 180)];

/**
 * Drift with one side to the weather. Starboard side to the weather: the wind comes θ on the starboard bow, heading =
 * wind − θ; the drift turns δ towards the lee (port) beam, i.e. clockwise from downwind when θ < 90 (anticlockwise for
 * port side to the weather). `spread` scales the leeway (1 = as estimated) and adds a turn, for the spread of positions.
 */
export function driftVel(wx: DriftWx, side: Side, p: DriftParams, spread = { k: 1, turn: 0 }, observedHeading: number | null = null): DriftVel | null {
    const haveWind = wx.windKn != null && wx.windDir != null && isFinite(wx.windKn) && isFinite(wx.windDir);
    const sys = p.wave ? wavesForDrift(wx) : [];
    if (!haveWind && !wx.cur && !sys.length) return null;
    const sgn = side === 'stbd' ? 1 : -1;
    let heading = 0;
    let lk = 0;
    let lt = 0;
    if (haveWind) {
        const W = wx.windDir as number;
        // the heading seen on the gyro sets θ for the side it shows
        const theta = observedHeading != null ? Math.abs(((((W - observedHeading) % 360) + 540) % 360) - 180) : p.theta;
        heading = norm360(W - sgn * theta);
        const delta = (theta <= 90 ? 1 : -1) * (observedHeading != null ? Math.round(Math.abs(90 - theta) / 2) : p.delta);
        lk = ((wx.windKn as number) * p.leewayPct) / 100;
        lt = norm360(W + 180 + sgn * delta);
    }
    // forces as speed² (the water drag on the hull balances them): wind drift and each wave system, the way it pushes
    let [qx, qy] = vec(lk * lk, lt);
    for (const w of sys) {
        const [x, y] = vec(waveDriftKn2(w, p.wave!, haveWind ? heading : null), w.dir + 180);
        qx += x;
        qy += y;
    }
    const k = p.factor * spread.k;
    const turn = p.turn + spread.turn;
    const [ax, ay] = vec(Math.sqrt(Math.hypot(qx, qy)) * k, (Math.atan2(qx, qy) * 180) / Math.PI + turn);
    const [lx, ly] = vec(lk * k, lt + turn);
    const [cx, cy] = wx.cur ? vec(wx.cur.kn, wx.cur.set) : [0, 0];
    const x = ax + cx;
    const y = ay + cy;
    return {
        kn: Math.hypot(x, y),
        toward: dirOf(x, y),
        heading,
        leewayKn: lk * k,
        leewayToward: norm360(lt + turn),
        waveKn: Math.hypot(ax - lx, ay - ly),
        waveToward: dirOf(ax - lx, ay - ly),
    };
}

const dirOf = (x: number, y: number) => norm360((Math.atan2(x, y) * 180) / Math.PI);

/** The wave systems that push the ship: sea, swell 1, swell 2 (SWH alone when none of them is known) */
export function wavesForDrift(wx: DriftWx): { h: number; period: number | null; dir: number }[] {
    if (wx.waves) return wx.waves;
    const all: { id: string; h: number | null; dir: number | null; period: number | null }[] = wx.full ? wavesOf(wx.full) : [{ id: 'swh', h: wx.hs ?? null, dir: wx.hsDir ?? null, period: null }];
    const ok = all.filter(w => w.h != null && w.h > 0.05 && w.dir != null);
    const parts = ok.filter(w => w.id !== 'swh');
    return (parts.length ? parts : ok).map(w => ({ h: w.h as number, period: w.period != null && w.period >= 1 ? w.period : null, dir: w.dir as number }));
}

// Ursell (1947): a fixed vertical wall from the surface down to depth T sends back the share R² = π²I1²/(π²I1² + K1²) of a
// deep-water wave's energy, x = kT = ω²T/g. Bessel functions by plain numerical integration.
function bessel(x: number): [number, number] {
    let i1 = 0;
    let k1 = 0;
    const tm = Math.acosh(Math.max(1.001, 40 / x));
    for (let j = 0; j <= 200; j++) {
        const w = j === 0 || j === 200 ? 0.5 : 1;
        const th = (Math.PI * j) / 200;
        i1 += (w * Math.exp(x * Math.cos(th)) * Math.cos(th)) / 200;
        const t = (tm * j) / 200;
        k1 += (w * Math.exp(-x * Math.cosh(t)) * Math.cosh(t) * tm) / 200;
    }
    return [i1, k1];
}
const coefMemo = new Map<string, number>();
/** Share of the wave energy sent back by the hull (0–1), over a Pierson–Moskowitz spectrum with this peak period (s) */
export function driftCoef(period: number, draft: number): number {
    const key = `${period.toFixed(1)}|${draft.toFixed(1)}`;
    let c = coefMemo.get(key);
    if (c == null) {
        const wp = (2 * Math.PI) / period;
        let num = 0;
        let den = 0;
        for (let j = 1; j <= 50; j++) {
            const w = wp * (0.5 + j * 0.06);
            const S = Math.pow(w, -5) * Math.exp(-1.25 * Math.pow(wp / w, 4));
            const x = (w * w * draft) / 9.81;
            // very short waves: all sent back (and no overflow in the integrals)
            const [i1, k1] = x > 30 ? [1, 0] : bessel(x);
            num += (S * (Math.PI * i1) ** 2) / ((Math.PI * i1) ** 2 + k1 * k1);
            den += S;
        }
        c = num / den;
        coefMemo.set(key, c);
    }
    return c;
}

/**
 * Wave drift of one wave system alone, as speed² (kn²): F = ρ g H²/16 × (L sin²β + B cos²β) × C against ½ ρ Cd L T U²
 * (Cd = 1). β = waves on the bow (beam-on when the heading is not known). The forecast periods are taken as mean periods
 * (peak ≈ 1.2 × mean, ASSUMED); period unknown: from the height for a fully developed sea (Pierson–Moskowitz, Tp ≈ 5 √H).
 */
export function waveDriftKn2(w: { h: number; period: number | null; dir: number }, hull: { L: number; B: number; T: number }, heading: number | null): number {
    const b = heading == null ? Math.PI / 2 : ((w.dir - heading) * Math.PI) / 180;
    const Lp = hull.L * Math.sin(b) ** 2 + hull.B * Math.cos(b) ** 2;
    const c = driftCoef(w.period != null ? 1.2 * w.period : 5 * Math.sqrt(w.h), hull.T);
    return (9.81 * w.h * w.h * c * Lp) / (8 * hull.L * hull.T) / 0.514444 ** 2;
}

/** Which side to the weather a seen heading means (the wind on the starboard or port side) */
export function sideOf(windFrom: number, heading: number): Side {
    return norm360(windFrom - heading) <= 180 ? 'stbd' : 'port';
}

export interface DriftPoint {
    t: number;
    lat: number;
    lon: number;
    kn: number;
    toward: number;
    heading: number;
}

/** Step the drift from a position and time to `until` (10-min steps); stops at land or without weather */
export function stepDrift(
    from: { lat: number; lon: number; t: number },
    until: number,
    wxAt: (p: { lat: number; lon: number }, t: number) => DriftWx | null,
    side: Side,
    p: DriftParams,
    spread = { k: 1, turn: 0 },
    observedHeading: number | null = null,
    stepMin = 10,
): { pts: DriftPoint[]; stopped: 'land' | 'noweather' | null } {
    const pts: DriftPoint[] = [];
    let pos = { lat: from.lat, lon: from.lon };
    let t = from.t;
    const dt = stepMin * 60e3;
    for (let n = 0; t <= until && n < 20000; n++) {
        const wx = wxAt(pos, t);
        const v = wx ? driftVel(wx, side, p, spread, observedHeading) : null;
        if (!v) return { pts, stopped: 'noweather' };
        pts.push({ t, lat: pos.lat, lon: pos.lon, kn: v.kn, toward: v.toward, heading: v.heading });
        if (t + dt > until) break;
        const next = rhumbDirect(pos, v.toward, (v.kn * stepMin) / 60);
        if (isLand(next.lat, next.lon)) return { pts, stopped: 'land' };
        pos = next;
        t += dt;
    }
    return { pts, stopped: null };
}

/** The point of a track at time t (between the 10-min points) */
export function pointAt(pts: DriftPoint[], t: number): DriftPoint | null {
    if (!pts.length || t < pts[0].t || t > pts[pts.length - 1].t + 1) return null;
    let i = 0;
    while (i + 1 < pts.length && pts[i + 1].t <= t) i++;
    const a = pts[i];
    const b = pts[i + 1];
    if (!b) return a;
    const f = (t - a.t) / (b.t - a.t);
    return { ...a, t, lat: a.lat + (b.lat - a.lat) * f, lon: a.lon + (b.lon - a.lon) * f };
}

/** Distance to the nearest land square of the land map (Natural Earth, 0.1° ≈ 6 nm squares), up to maxNm; null = none */
export function nearestLandNm(lat: number, lon: number, maxNm = 40): number | null {
    if (isLand(lat, lon)) return 0;
    const dLat = maxNm / 60;
    const cos = Math.max(0.05, Math.cos((lat * Math.PI) / 180));
    const dLon = dLat / cos;
    let best: number | null = null;
    for (let y = Math.floor((lat - dLat) * 10) / 10; y <= lat + dLat; y += 0.1)
        for (let x = Math.floor((lon - dLon) * 10) / 10; x <= lon + dLon; x += 0.1) {
            const cy = y + 0.05;
            const cx = x + 0.05;
            if (!isLand(cy, cx)) continue;
            // to the near edge of the square (≈ 3 nm from its middle)
            const d = Math.max(0, Math.hypot((cy - lat) * 60, (cx - lon) * 60 * cos) - 3);
            if (d <= maxNm && (best == null || d < best)) best = d;
        }
    return best;
}

/**
 * From the master's fixes: the ship really moved `seen` (nm east / north) between two fixes; over the same time the model
 * gave `leeway` (drift through the water: wind + wave drift) and `cur` (current) displacements. The part of what was seen
 * through the water is seen − current; compared with the model's it gives a factor (faster / slower) and a turn (° to the
 * right +, or left −), applied to wind and wave drift together. Only with at least 0.3 nm of it and 25 minutes.
 */
export function calibrate(seen: { e: number; n: number }, leeway: { e: number; n: number }, cur: { e: number; n: number }, hours: number): { factor: number; turn: number } | null {
    const se = seen.e - cur.e;
    const sn = seen.n - cur.n;
    const ml = Math.hypot(leeway.e, leeway.n);
    if (!(hours > 0.4) || ml < 0.3) return null;
    const factor = Math.max(0.3, Math.min(3, Math.hypot(se, sn) / ml));
    const a = (Math.atan2(se, sn) * 180) / Math.PI;
    const b = (Math.atan2(leeway.e, leeway.n) * 180) / Math.PI;
    const turn = ((((a - b) % 360) + 540) % 360) - 180;
    return { factor, turn: Math.max(-60, Math.min(60, turn)) };
}

/** Drift through the water (wind + wave drift) and current displacements (nm east / north) along a track (for calibrate) */
export function partsOf(pts: DriftPoint[], wxAt: (p: { lat: number; lon: number }, t: number) => DriftWx | null, side: Side, p: DriftParams, observedHeading: number | null = null): { water: { e: number; n: number }; cur: { e: number; n: number } } {
    const L = { e: 0, n: 0 };
    const C = { e: 0, n: 0 };
    for (let i = 0; i + 1 < pts.length; i++) {
        const h = (pts[i + 1].t - pts[i].t) / 3600e3;
        const wx = wxAt(pts[i], pts[i].t);
        const v = wx ? driftVel(wx, side, p, { k: 1, turn: 0 }, observedHeading) : null;
        if (!v || !wx) continue;
        const [cx, cy] = wx.cur ? vec(wx.cur.kn, wx.cur.set) : [0, 0];
        const [x, y] = vec(v.kn, v.toward);
        L.e += (x - cx) * h;
        L.n += (y - cy) * h;
        C.e += cx * h;
        C.n += cy * h;
    }
    return { water: L, cur: C };
}

/** nm east / north from a to b */
export function enOf(a: { lat: number; lon: number }, b: { lat: number; lon: number }): { e: number; n: number } {
    const r = rhumbInverse(a, b);
    return { e: r.distNm * Math.sin((r.course * Math.PI) / 180), n: r.distNm * Math.cos((r.course * Math.PI) / 180) };
}

export interface DriftInterval {
    from: { lat: number; lon: number; t: number };
    to: { lat: number; lon: number; t: number };
    /** What the ship really did (over the ground) */
    seenKn: number;
    seenToward: number;
    /** What the model gave for the same time, from the same start */
    modelKn: number;
    modelToward: number;
    /** The prediction actually used: the model corrected from the EARLIER updates only (null = nothing learned yet) */
    learnedKn: number | null;
    learnedToward: number | null;
}

/**
 * Learn from all position updates (owner, 2026-11-26: "update position while drifting so that future predictions are very
 * accurate, and the system can understand how the vessel was drifting in past"). Each interval between two positions is
 * stepped with the model from the earlier one; its drift through the water (wind + wave drift) is compared with what was
 * seen minus the current. Newer intervals count more (each older one × 0.6). One speed factor and one turn for the plan
 * ahead, or null when the intervals together had under 0.3 nm of it. Each interval also keeps what the prediction with the
 * learning from the earlier intervals gave (to show how good the prediction used really was).
 */
export function learnFromFixes(
    fixes: { lat: number; lon: number; t: number }[],
    wxAt: (p: { lat: number; lon: number }, t: number) => DriftWx | null,
    side: Side,
    p: DriftParams,
): { cal: { factor: number; turn: number } | null; intervals: DriftInterval[] } {
    const f = [...fixes].sort((a, b) => a.t - b.t);
    const intervals: DriftInterval[] = [];
    let S = { e: 0, n: 0 };
    let M = { e: 0, n: 0 };
    let hours = 0;
    const base = { ...p, factor: 1, turn: 0 };
    const over = (a: { lat: number; lon: number }, tr: { pts: DriftPoint[] }, h: number) => {
        const last = tr.pts[tr.pts.length - 1];
        const v = last ? enOf(a, last) : { e: 0, n: 0 };
        return { kn: Math.hypot(v.e, v.n) / h, toward: dirOf(v.e, v.n) };
    };
    for (let i = 1; i < f.length; i++) {
        const a = f[i - 1];
        const b = f[i];
        const h = (b.t - a.t) / 3600e3;
        if (!(h > 0.1)) continue;
        // what was learned from the earlier updates (each older one × 0.6), used for this interval as for the plan ahead
        const before = calibrate(S, M, { e: 0, n: 0 }, hours);
        const tr = stepDrift(a, b.t, wxAt, side, base);
        const seen = enOf(a, b);
        const m = over(a, tr, h);
        const l = before ? over(a, stepDrift(a, b.t, wxAt, side, { ...base, ...before }), h) : null;
        intervals.push({ from: a, to: b, seenKn: Math.hypot(seen.e, seen.n) / h, seenToward: dirOf(seen.e, seen.n), modelKn: m.kn, modelToward: m.toward, learnedKn: l?.kn ?? null, learnedToward: l?.toward ?? null });
        if (tr.pts.length < 2) continue;
        // like with like: what the ship did through the water (seen − the current) against the model's wind + wave drift
        const parts = partsOf(tr.pts, wxAt, side, base);
        S = { e: 0.6 * S.e + seen.e - parts.cur.e, n: 0.6 * S.n + seen.n - parts.cur.n };
        M = { e: 0.6 * M.e + parts.water.e, n: 0.6 * M.n + parts.water.n };
        hours += h;
    }
    return { cal: calibrate(S, M, { e: 0, n: 0 }, hours), intervals };
}

/**
 * How good the estimate has been over all position updates (owner, 2026-11-26: "check against real drift"): distance
 * drifted by the estimate against what was seen (−20 = 20 % too slow) and its direction (+ = to the right of the real
 * drift), plain model and the prediction used (with learning from the earlier updates). Null without intervals.
 */
export function driftSkill(iv: DriftInterval[]): { n: number; hours: number; pct: number; turn: number; missNmH: number; learned: { pct: number; turn: number; n: number } | null } | null {
    const sum = (pick: (x: DriftInterval) => [number, number] | null) => {
        let sd = 0;
        let md = 0;
        let tw = 0;
        let miss = 0;
        let n = 0;
        let hrs = 0;
        for (const x of iv) {
            const m = pick(x);
            const h = (x.to.t - x.from.t) / 3600e3;
            if (!m || !(x.seenKn > 0.01)) continue;
            const d = ((((m[1] - x.seenToward) % 360) + 540) % 360) - 180;
            sd += x.seenKn * h;
            md += m[0] * h;
            tw += d * x.seenKn * h;
            const [ax, ay] = vec(m[0], m[1]);
            const [bx, by] = vec(x.seenKn, x.seenToward);
            miss += Math.hypot(ax - bx, ay - by) * h;
            hrs += h;
            n++;
        }
        return n ? { n, hours: hrs, pct: (md / sd - 1) * 100, turn: tw / sd, missNmH: miss / hrs } : null;
    };
    const plain = sum(x => [x.modelKn, x.modelToward]);
    if (!plain) return null;
    const l = sum(x => (x.learnedKn != null && x.learnedToward != null ? [x.learnedKn, x.learnedToward] : null));
    return { ...plain, learned: l ? { pct: l.pct, turn: l.turn, n: l.n } : null };
}

/** The drift log (CSV, one row per interval between position updates), so a real drift can be sent and replayed */
export const DRIFT_LOG_COLS = ['side', 'from UTC', 'from lat', 'from lon', 'to UTC', 'to lat', 'to lon', 'hours', 'heading seen', 'seen kn', 'seen toward', 'estimate kn', 'estimate toward', 'learned kn', 'learned toward', 'miss nm', 'wind kn', 'wind from', 'gust kn', 'current kn', 'current set'];
const LOG_WAVE: Record<string, string> = { swh: 'SWH', sea: 'Wind sea', sw1: 'Swell 1', sw2: 'Swell 2' };
for (const w of Object.values(LOG_WAVE)) DRIFT_LOG_COLS.push(`${w} m`, `${w} s`, `${w} from`);
DRIFT_LOG_COLS.push('wind drift kn', 'wave drift kn', 'leeway %', 'wind on bow', 'drift off downwind', 'wave drift on', 'LBP', 'breadth', 'draft', 'LOA', 'windage height', 'ship type', 'condition', 'forecast');

type LogRow = Record<string, string | number | null>;
const iso = (t: number) => new Date(t).toISOString().slice(0, 16).replace('T', ' ');
const r1 = (x: number | null | undefined, d = 1) => (x == null || !isFinite(x) ? null : Number(x.toFixed(d)));

/** One interval of the drift log; `wx` = the forecast used (at the start position, the middle of the interval) */
export function driftLogRow(iv: DriftInterval, side: Side, wx: DriftWx | null, p: DriftParams, v: Vessel, source = ''): LogRow {
    const h = (iv.to.t - iv.from.t) / 3600e3;
    const vel = wx ? driftVel(wx, side, { ...p, factor: 1, turn: 0 }) : null;
    const [ax, ay] = vec(iv.seenKn * h, iv.seenToward);
    const [bx, by] = vec(iv.modelKn * h, iv.modelToward);
    const T = v.draftFwd != null && v.draftAft != null ? (v.draftFwd + v.draftAft) / 2 : null;
    const row: LogRow = {
        side,
        'from UTC': iso(iv.from.t),
        'from lat': r1(iv.from.lat, 5),
        'from lon': r1(iv.from.lon, 5),
        'to UTC': iso(iv.to.t),
        'to lat': r1(iv.to.lat, 5),
        'to lon': r1(iv.to.lon, 5),
        hours: r1(h, 2),
        'heading seen': r1((iv.from as { heading?: number | null }).heading, 0),
        'seen kn': r1(iv.seenKn, 2),
        'seen toward': r1(iv.seenToward, 0),
        'estimate kn': r1(iv.modelKn, 2),
        'estimate toward': r1(iv.modelToward, 0),
        'learned kn': r1(iv.learnedKn, 2),
        'learned toward': r1(iv.learnedToward, 0),
        'miss nm': r1(Math.hypot(ax - bx, ay - by), 2),
        'wind kn': r1(wx?.windKn),
        'wind from': r1(wx?.windDir, 0),
        'gust kn': r1(wx?.gustKn),
        'current kn': r1(wx?.cur?.kn, 2),
        'current set': r1(wx?.cur?.set, 0),
        'wind drift kn': r1(vel?.leewayKn, 2),
        'wave drift kn': r1(vel?.waveKn, 2),
        'leeway %': r1(p.leewayPct, 2),
        'wind on bow': r1(p.theta, 0),
        'drift off downwind': r1(p.delta, 0),
        'wave drift on': p.wave ? 'yes' : 'no',
        LBP: v.lbp,
        breadth: v.breadth,
        draft: r1(T),
        LOA: v.loa,
        'windage height': v.windageHeight ?? null,
        'ship type': v.shipType ?? null,
        condition: v.condition ?? null,
        forecast: source,
    };
    const ws = wx?.full ? wavesOf(wx.full) : [];
    for (const w of ws) {
        row[`${LOG_WAVE[w.id]} m`] = r1(w.h);
        row[`${LOG_WAVE[w.id]} s`] = r1(w.period);
        row[`${LOG_WAVE[w.id]} from`] = r1(w.dir, 0);
    }
    return row;
}

export function driftLogCsv(rows: LogRow[]): string {
    const cell = (x: string | number | null | undefined) => (x == null ? '' : /[",\n]/.test(String(x)) ? `"${String(x).replace(/"/g, '""')}"` : String(x));
    return [DRIFT_LOG_COLS.join(','), ...rows.map(r => DRIFT_LOG_COLS.map(c => cell(r[c])).join(','))].join('\n') + '\n';
}
