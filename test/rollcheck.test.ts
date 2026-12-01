import { test } from 'node:test';
import assert from 'node:assert/strict';
import { predictMotions, type MotionShip } from '../src/lib/motions';
import { estimateFor, freezeWaves, shipAt } from '../src/lib/rollCalib';
import { checkCsv, checkRows, checkSummary } from '../src/lib/rollCheck';
import { emptyVessel, type RollObservation } from '../src/lib/model';
import type { WxPoint } from '../src/lib/weather';

/** The sample ship of roll-pitch-prediction.md §3.5: 230 m container ship, bilge keels 2 sections × 40 m × 0.4 m (one side) */
const SHIP: MotionShip = { lbp: 230, breadth: 32.2, draft: 12.8, gm: 1.6, rollPeriod: 16.9, cb: 0.65, bilgeKeels: [{ lengthM: 40, breadthM: 0.4 }, { lengthM: 40, breadthM: 0.4 }] };
const calm: WxPoint = { windKn: 10, gustKn: 12, windDir: 0, pressureHpa: 1013, precipMm: 0, fog: false, thunder: false, hs: null, hsDir: null, hsPeriod: null, sw1: null, sw1Dir: null, sw1Period: null, sw2: null, sw2Dir: null, sw2Period: null, seaHs: null };
const swell = (h: number, t: number, from: number): WxPoint => ({ ...calm, hs: h, hsDir: from, hsPeriod: t, sw1: h, sw1Dir: from, sw1Period: t, seaHs: 0 });
const sea = (h: number, t: number, from: number): WxPoint => ({ ...calm, windDir: from, hs: h, hsDir: from, hsPeriod: t, seaHs: h });

test('known answers: the sample ship of roll-pitch-prediction.md §3.5 (frozen 2026-11-26; change only on purpose)', () => {
    // [case, waves, ship, then per speed 0 / 10 / 18 kn: roll significant, roll likely max 3 h, pitch significant, pitch max 3 h]
    const table: [string, WxPoint, MotionShip, number[][]][] = [
        ['4 m beam swell 12 s', swell(4, 12, 90), SHIP, [[2.787, 5.055, 0.833, 1.541], [2.601, 4.724, 0.839, 1.552], [2.827, 5.127, 0.841, 1.558]]],
        ['same, no bilge keels', swell(4, 12, 90), { ...SHIP, bilgeKeels: [] }, [[3.16, 5.723, 0.833, 1.541], [2.795, 5.071, 0.839, 1.552], [3.028, 5.487, 0.841, 1.558]]],
        ['4 m beam swell 16.9 s (resonant)', swell(4, 16.9, 90), SHIP, [[7.707, 13.836, 0.491, 0.901], [6.302, 11.313, 0.488, 0.896], [5.375, 9.649, 0.484, 0.888]]],
        ['4 m head sea 9 s', sea(4, 9, 0), SHIP, [[0.192, 0.353, 0.738, 1.373], [0.111, 0.206, 0.676, 1.266], [0.085, 0.16, 0.511, 0.962]]],
        ['4 m head sea 12 s', sea(4, 12, 0), SHIP, [[1.42, 2.562, 1.236, 2.269], [0.661, 1.2, 1.684, 3.129], [0.417, 0.763, 1.682, 3.145]]],
        ['4 m swell 12 s from 135°', swell(4, 12, 135), SHIP, [[1.573, 2.844, 1.45, 2.669], [2.843, 5.124, 1.077, 1.952], [2.997, 5.379, 0.898, 1.605]]],
    ];
    const close = (a: number, b: number) => Math.abs(a - b) <= Math.max(0.01 * b, 0.005);
    for (const [name, wx, ship, bySpeed] of table) {
        [0, 10, 18].forEach((kn, i) => {
            const m = predictMotions(wx, 0, kn, ship);
            assert.ok(m.ok);
            if (!m.ok) return;
            const got = [m.rollSigDeg, m.rollMaxDeg, m.pitchSigDeg, m.pitchMaxDeg];
            const want = bySpeed[i];
            assert.ok(
                got.every((g, j) => close(g, want[j])),
                `${name} at ${kn} kn: got ${got.map(g => g.toFixed(3)).join(' / ')}, frozen ${want.join(' / ')}. If the method was changed on purpose, update this table and §3.5 of roll-pitch-prediction.md`,
            );
        });
    }
});

function ob(i: number, seenDeg: number, extra: Partial<RollObservation> = {}): RollObservation {
    const cases = [[5, 13, 90], [6, 14, 70], [4.5, 15, 110], [5.5, 16, 95], [5, 15, 80], [6.5, 13, 100]];
    const [h, t, d] = cases[i % cases.length];
    return { id: `c${i}`, t: Date.UTC(2026, 10, 20, i), lat: 10, lon: -30, headingDeg: 0, speedKn: 12, observedDeg: seenDeg, kind: 'max', instrument: 'gyro', note: '', parametric: false, waves: freezeWaves(swell(h, t, d)), rollPeriodS: 16.9, gm: 1.6, draftM: 12.8, estimateDeg: null, ...extra };
}

test('the check works each entry out in the loading of its time, not today\'s', () => {
    const then = ob(0, 6, { gm: 2.5, rollPeriodS: 13.5, draftM: 11 });
    const s = shipAt(then, SHIP);
    assert.equal(s.gm, 2.5);
    assert.equal(s.rollPeriod, 13.5);
    assert.equal(s.draft, 11);
    const direct = predictMotions(swell(5, 13, 90), 0, 12, { ...SHIP, gm: 2.5, rollPeriod: 13.5, draft: 11, kg: null });
    assert.ok(direct.ok);
    const e = estimateFor({ ...then, kind: 'steady' }, SHIP, 1, 1);
    assert.ok(direct.ok && e != null && Math.abs(e - direct.rollSigDeg) < 1e-9, 'same as the estimate for the old loading');
    assert.equal(shipAt(ob(1, 6), SHIP), SHIP, 'same GM and draft as now: today\'s ship (latest roll period)');
    assert.ok(Math.abs(shipAt(ob(2, 6, { gm: 0.9, rollPeriodS: null }), SHIP).rollPeriod - 16.9 * Math.sqrt(1.6 / 0.9)) < 1e-9, 'no roll period kept: scaled with √GM');
});

test('check summary: average difference in plain words; too few observations said plainly', () => {
    // seen = estimate / 0.75 → the estimate is 25 % below what was seen
    const many = [0, 1, 2, 3, 4, 5].map(i => ob(i, 0)).map(o => ({ ...o, observedDeg: (estimateFor(o, SHIP, 1, 1) as number) / 0.75 }));
    assert.ok(many.every(o => o.observedDeg >= 2));
    const rows = checkRows(many, SHIP, {}, null, null);
    rows.forEach(r => assert.ok(r.diffPct != null && Math.abs(r.diffPct + 25) < 0.01, `difference ${r.diffPct}`));
    const sum = checkSummary(rows, null).join(' ');
    assert.match(sum, /Over 6 observations the estimate was on average 25 % below what you saw/);
    assert.match(sum, /Work out the corrections/);
    assert.doesNotMatch(sum, /Too few/);
    const cal = { dampingFactor: 0.6, periodFactor: 1 };
    const tuned = checkRows(many, SHIP, {}, null, cal);
    assert.ok(tuned.every(r => r.tuned != null && r.est != null && r.tuned > r.est), 'less damping, more roll');
    assert.match(checkSummary(tuned, cal).join(' '), /fine-tuning \(damping × 0\.60, roll period × 1\.000\) changes the estimate by on average \+\d+ %/);
    const few = checkSummary(checkRows(many.slice(0, 3), SHIP, {}, null, null), null).join(' ');
    assert.match(few, /Over 3 observations/);
    assert.match(few, /Too few to tune anything \(5 usable observations needed\)/);
    assert.match(checkSummary([], null)[0], /No usable observations yet/);
    const tiny = checkRows([ob(0, 1.2), ob(1, 3, { parametric: true })], SHIP, {}, null, null);
    assert.equal(tiny[0].why, 'under 2°');
    assert.match(checkSummary(tiny, null)[0], /No usable observations/);
});

test('bug fix 2026-11-26: the fine-tuning no longer mixes loadings (old entries were worked out with today\'s GM and roll period)', async () => {
    const { fitCalibration } = await import('../src/lib/rollCalib');
    const old = { gm: 2.5, rollPeriodS: 13.5, draftM: 11 };
    // 3 entries logged at GM 2.5 / 13.5 s, 3 at today's GM 1.6 / 16.9 s; each seen exactly as the plugin estimates it in its own loading
    // (worked out directly with predictMotions for the ship as loaded then, independent of the code under test)
    const oldShip: MotionShip = { ...SHIP, gm: 2.5, rollPeriod: 13.5, draft: 11 };
    const list = [0, 1, 2, 3, 4, 5]
        .map(i => ob(i, 0, { kind: 'steady', ...(i < 3 ? old : {}) }))
        .map((o, i) => {
            const m = predictMotions(o.waves as never, 0, 12, i < 3 ? oldShip : SHIP);
            return { ...o, observedDeg: m.ok ? m.rollSigDeg : 0 };
        });
    const asToday = estimateFor({ ...list[0], gm: 1.6, rollPeriodS: 16.9, draftM: 12.8 }, SHIP, 1, 1) as number;
    assert.ok(Math.abs(list[0].observedDeg / asToday - 1) > 0.2, `the old loading really rolls differently: ${list[0].observedDeg.toFixed(1)}° vs ${asToday.toFixed(1)}° as today`);
    const r = await fitCalibration(list, SHIP);
    assert.equal(r.ok, true);
    assert.ok(r.errBeforePct < 1, `plugin alone matches every entry in its own loading: ±${r.errBeforePct.toFixed(1)} %`);
    assert.equal(r.dampingFactor, 1);
    assert.equal(r.periodFactor, 1);
});

test('check CSV: one row per observation, header, quoted notes, no ship name', () => {
    const v = { ...emptyVessel(), name: 'SECRET NAME', lbp: 230, breadth: 32.2, bilgeKeels: [{ lengthM: 40, breadthM: 0.4 }] };
    const rows = checkRows([ob(0, 6, { note: 'heavy, "beam" swell' }), ob(1, 0, { periodS: 17.2, periodRolls: 5 })], SHIP, {}, null, null);
    const csv = checkCsv(rows, v as never, 'tm-1');
    const lines = csv.trim().split('\r\n');
    assert.equal(lines.length, 3);
    const head = lines[0].split(',');
    assert.equal(head[0], 'utc');
    assert.ok(head.includes('estimate_deg') && head.includes('difference_pct') && head.includes('gm_m') && head.includes('bilge_keels_m'));
    assert.ok(lines[1].startsWith('2026-11-20 00:00,10,-30,0,12,6,max,gyro,'));
    assert.ok(lines[1].includes('"heavy, ""beam"" swell"'));
    assert.ok(lines[1].includes(',40x0.4,'));
    assert.ok(!csv.includes('SECRET'), 'the ship name is not in the file');
});
