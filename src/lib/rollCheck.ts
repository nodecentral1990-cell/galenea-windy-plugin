// Check of the roll estimate against the master's observed rolls (owner, 2026-11-26, roadmap item 11). Read only:
// it changes nothing in the estimate. For every logged roll the plugin's estimate is worked out again from the waves
// kept with the entry and the ship's loading at that time (rollCalib.shipAt), with and without the fine-tuning, and
// summed up in plain words; the comparison can be saved as CSV so the defaults can later be tuned from real data.
// See windy/notes/roll-validation.md.

import type { RollCalibration, RollObservation, Vessel } from './model';
import type { MotionOptions, MotionShip } from './motions';
import { evalObs, MIN_OBS, MIN_OBS_DEG, obsUnusable, periodUsable } from './rollCalib';

export interface CheckRow {
    o: RollObservation;
    /** Plugin's own estimate, same kind as the observation (°), and its rolling period (s) */
    est: number | null;
    estPeriodS: number | null;
    /** With the fine-tuning worked out (°), null = none worked out */
    tuned: number | null;
    /** Estimate − seen, % of what was seen (null = no angle seen) */
    diffPct: number | null;
    /** Why the entry is not used ('' = used) */
    why: string;
}

type Cal = Pick<RollCalibration, 'dampingFactor' | 'periodFactor'> | null | undefined;

export function checkRows(obs: RollObservation[], ship: MotionShip, opts: MotionOptions, clinoHeightM: number | null, cal: Cal): CheckRow[] {
    return obs.map(o => {
        const e = evalObs(o, ship, 1, 1, opts, clinoHeightM);
        const t = cal ? evalObs(o, ship, cal.dampingFactor, cal.periodFactor, opts, clinoHeightM) : null;
        const seen = o.observedDeg > 0 ? o.observedDeg : 0;
        return { o, est: e?.amp ?? null, estPeriodS: e?.periodS ?? null, tuned: t?.amp ?? null, diffPct: seen && e?.amp != null ? (e.amp / seen - 1) * 100 : null, why: obsUnusable(o) };
    });
}

const median = (a: number[]) => {
    const s = [...a].sort((x, y) => x - y);
    const m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
/** Average (geometric mean of estimate / seen) and typical (median |estimate − seen|) difference, % of what was seen */
function stats(pairs: [number, number][]) {
    const d = pairs.map(([e, s]) => e / s - 1);
    const avg = (Math.exp(pairs.reduce((a, [e, s]) => a + Math.log(e / s), 0) / pairs.length) - 1) * 100;
    return { avg, typ: median(d.map(Math.abs)) * 100, within30: d.filter(x => Math.abs(x) <= 0.3).length };
}
const words = (p: number) => (Math.abs(p) < 0.5 ? 'about the same as' : `${Math.abs(p).toFixed(0)} % ${p < 0 ? 'below' : 'above'}`);

/** The summary in plain words, one line per item */
export function checkSummary(rows: CheckRow[], cal: Cal): string[] {
    const amp = rows.filter(r => !r.why && r.o.observedDeg >= MIN_OBS_DEG && r.est != null && r.est > 0);
    const per = rows.filter(r => !r.why && periodUsable(r.o) && r.estPeriodS);
    const out: string[] = [];
    if (!amp.length && !per.length) return ['No usable observations yet: log the roll you see from the ship window (Log roll).'];
    if (amp.length) {
        const s = stats(amp.map(r => [r.est as number, r.o.observedDeg]));
        out.push(`Over ${amp.length} observation${amp.length > 1 ? 's' : ''} the estimate was on average ${words(s.avg)} what you saw (typical difference ±${s.typ.toFixed(0)} %; ${s.within30} of ${amp.length} within ±30 %).`);
        const tuned = amp.filter(r => r.tuned != null && r.tuned > 0);
        if (cal && tuned.length) {
            const t = stats(tuned.map(r => [r.tuned as number, r.o.observedDeg]));
            const ch = stats(tuned.map(r => [r.tuned as number, r.est as number])).avg;
            out.push(`The fine-tuning (damping × ${cal.dampingFactor.toFixed(2)}, roll period × ${cal.periodFactor.toFixed(3)}) changes the estimate by on average ${ch >= 0 ? '+' : '−'}${Math.abs(ch).toFixed(0)} %; it is then ${words(t.avg)} what you saw (typical ±${t.typ.toFixed(0)} %).`);
        } else if (amp.length >= MIN_OBS) out.push('Press "Work out the corrections" below to see what the fine-tuning would change.');
    }
    if (per.length) {
        const s = stats(per.map(r => [r.estPeriodS as number, r.o.periodS as number]));
        out.push(`Roll period timed ${per.length} time${per.length > 1 ? 's' : ''}: the plugin's rolling period was on average ${words(s.avg).replace('below', 'shorter than').replace('above', 'longer than')} yours.`);
    }
    if (amp.length + per.length < MIN_OBS) out.push(`Too few to tune anything (${MIN_OBS} usable observations needed): the comparison is for information only.`);
    else out.push('A single reading scatters by about ±15 % by chance, and the forecast waves carry ±15–25 %: differences up to about ±30 % are within that noise.');
    return out;
}

const cell = (v: unknown): string => {
    const s = v == null ? '' : typeof v === 'number' ? (Number.isFinite(v) ? String(Math.round(v * 1000) / 1000) : '') : String(v);
    return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** The comparison as CSV (one row per observation; ship particulars repeated so each row stands alone) */
export function checkCsv(rows: CheckRow[], v: Vessel, periodKind: string): string {
    const bk = (v.bilgeKeels ?? []).map(k => `${k.lengthM}x${k.breadthM}`).join('+');
    const head = 'utc,lat,lon,heading_deg,stw_kn,seen_deg,kind,instrument,clino_height_m,estimate_deg,estimate_at_logging_deg,fine_tuned_deg,difference_pct,timed_period_s,rolls_counted,estimate_period_s,swh_m,swh_period_s,swh_from_deg,wind_sea_m,wind_sea_period_s,wind_sea_from_deg,wind_sea_from_windy,swell1_m,swell1_period_s,swell1_from_deg,swell2_m,swell2_period_s,swell2_from_deg,wind_kn,wind_from_deg,gm_m,roll_period_s,draft_m,parametric_warning,used,note,lbp_m,breadth_m,cb,kg_m,bilge_keels_m,hull_damping_pct,wave_period_kind';
    const lines = rows.map(({ o, est, tuned, diffPct, estPeriodS, why }) => {
        const w = o.waves;
        return [new Date(o.t).toISOString().slice(0, 16).replace('T', ' '), o.lat, o.lon, o.headingDeg, o.speedKn, o.observedDeg || null, o.kind, o.instrument, o.clinoHeightM ?? v.clinometerHeightM ?? null, est, o.estimateDeg, tuned, diffPct, o.periodS ?? null, o.periodRolls ?? null, estPeriodS, w.hs, w.hsPeriod, w.hsDir, w.seaHs, w.seaPeriod, w.seaDir, w.seaWindy ? 'yes' : 'no', w.sw1, w.sw1Period, w.sw1Dir, w.sw2, w.sw2Period, w.sw2Dir, w.windKn, w.windDir, o.gm, o.rollPeriodS, o.draftM, o.parametric ? 'yes' : 'no', why ? `no: ${why}` : 'yes', o.note, v.lbp, v.breadth, v.cb, v.kg, bk, v.hullRollDampingPct, periodKind]
            .map(cell)
            .join(',');
    });
    return [head, ...lines].join('\r\n') + '\r\n';
}
