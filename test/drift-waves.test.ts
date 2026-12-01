// Wave drift (owner, 2026-11-26: "add wave drift") and checking the drift against real positions ("check against real
// drift"): the drift log, how good the estimate was, and replaying a recorded drift offline.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { defaultDriftSettings, driftCoef, driftLogCsv, driftLogRow, driftParams, driftSkill, driftVel, learnFromFixes, stepDrift, waveDriftKn2, type DriftParams, type DriftWx } from '../src/lib/drift';
import { emptyVessel } from '../src/lib/model';
import { replayDriftLog } from './driftReplay';

const near = (a: number, b: number, tol = 0.01) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);
const VLCC = { L: 320, B: 58, T: 20 };
const P: DriftParams = { leewayPct: 3, leewayHow: '', theta: 75, thetaHow: '', delta: 8, deltaHow: '', factor: 1, turn: 0, wave: VLCC };

test('wave drift coefficient: short waves sent back by the hull, long swell passes under', () => {
    assert.ok(driftCoef(4, 15) > 0.95, String(driftCoef(4, 15)));
    assert.ok(driftCoef(16, 6) < 0.1, String(driftCoef(16, 6)));
    assert.ok(driftCoef(10, 20) > driftCoef(10, 8), 'a deeper ship holds more of the waves');
    // the same waves on the bow push much less than on the beam (L sin²β + B cos²β)
    const beam = waveDriftKn2({ h: 3, period: 8, dir: 270 }, VLCC, 0);
    const bow = waveDriftKn2({ h: 3, period: 8, dir: 0 }, VLCC, 0);
    near(bow / beam, 58 / 320, 0.001);
});

test('wave drift sizes (model, not measured): laden VLCC in a rough sea, small ship in long low swell', () => {
    // Hs 4.5 m, 9.5 s on the beam: about 2 kn on its own (the model; see windy/notes/drift-mode.md)
    const v = Math.sqrt(waveDriftKn2({ h: 4.5, period: 9.5, dir: 270 }, VLCC, null));
    assert.ok(v > 1.5 && v < 2.5, String(v));
    const s = Math.sqrt(waveDriftKn2({ h: 2, period: 14, dir: 270 }, { L: 120, B: 20, T: 7 }, null));
    assert.ok(s < 0.5, String(s));
});

test('wind and wave drift: forces add, speeds as √(wind² + wave²); parts add up to the drift over the ground', () => {
    const wx: DriftWx = { windKn: 30, windDir: 270, cur: { kn: 0.5, set: 0 }, waves: [{ h: 4, period: 9, dir: 270 }] };
    const v = driftVel(wx, 'stbd', P)!;
    const off = driftVel(wx, 'stbd', { ...P, wave: null })!;
    near(v.leewayKn, 0.9);
    near(off.waveKn, 0);
    assert.ok(v.waveKn > 0.3 && v.kn > off.kn, `${v.waveKn} ${v.kn} ${off.kn}`);
    const u2 = waveDriftKn2(wx.waves![0], VLCC, v.heading);
    const water = Math.hypot(v.leewayKn * Math.sin((v.leewayToward * Math.PI) / 180) + v.waveKn * Math.sin((v.waveToward * Math.PI) / 180), v.leewayKn * Math.cos((v.leewayToward * Math.PI) / 180) + v.waveKn * Math.cos((v.waveToward * Math.PI) / 180));
    // waves 8° off the wind drift direction: close to the straight √ sum
    near(water, Math.sqrt(0.81 + u2), 0.03);
    const e = v.leewayKn * Math.sin((v.leewayToward * Math.PI) / 180) + v.waveKn * Math.sin((v.waveToward * Math.PI) / 180) + 0;
    const n = v.leewayKn * Math.cos((v.leewayToward * Math.PI) / 180) + v.waveKn * Math.cos((v.waveToward * Math.PI) / 180) + 0.5;
    near(v.kn, Math.hypot(e, n), 1e-9);
    // a swell alone, no wind: the ship goes the way the swell goes (beam-on taken)
    const sw = driftVel({ windKn: null, windDir: null, cur: null, waves: [{ h: 3, period: 7, dir: 200 }] }, 'stbd', P)!;
    near(sw.toward, 20, 1e-6);
    near(sw.kn, Math.sqrt(waveDriftKn2({ h: 3, period: 7, dir: 200 }, VLCC, null)), 1e-9);
});

test('settings: wave drift on by default when LBP and drafts are known, off by the switch', () => {
    const v = { ...emptyVessel(), shipType: 'tanker' as const, lbp: 320, loa: 333, breadth: 58, draftFwd: 20, draftAft: 20 };
    assert.deepEqual(driftParams(v, defaultDriftSettings()).wave, { L: 320, B: 58, T: 20 });
    const off = driftParams(v, { ...defaultDriftSettings(), waveDrift: false });
    assert.equal(off.wave, null);
    assert.match(off.waveHow!, /off/);
    assert.match(driftParams({ ...v, lbp: null }, defaultDriftSettings()).waveHow!, /needs LBP/);
});

// a "real" drift made up for the test: the ship drifted 25 % faster and 10° to the right of the model (wind + waves)
const t0 = Date.UTC(2026, 10, 26, 0);
const H = 3600e3;
const full = { hs: 4.2, hsDir: 265, hsPeriod: 9, seaHs: 3.5, seaDir: 270, seaPeriod: 7, seaWindy: true, sw1: 2.3, sw1Dir: 250, sw1Period: 12, sw2: null, sw2Dir: null, sw2Period: null, windDir: 270 } as unknown as NonNullable<DriftWx['full']>;
const wxAt = (): DriftWx => ({ windKn: 30, windDir: 270, gustKn: 38, cur: { kn: 0.4, set: 20 }, full, waves: [{ h: 3.5, period: 7, dir: 270 }, { h: 2.3, period: 12, dir: 250 }] });
function madeUp() {
    const truth = stepDrift({ lat: 40, lon: -40, t: t0 }, t0 + 12 * H, wxAt, 'stbd', { ...P, factor: 1.25, turn: 10 });
    return [0, 3, 6, 9, 12].map(h => {
        const q = truth.pts.find(p => p.t === t0 + h * H)!;
        return { lat: q.lat, lon: q.lon, t: q.t };
    });
}

test('learning compares like with like: wind + wave drift through the water, the current taken out', () => {
    const r = learnFromFixes(madeUp(), wxAt, 'stbd', P);
    near(r.cal!.factor, 1.25, 0.02);
    near(r.cal!.turn, 10, 0.3);
    // how good the estimate was: plain model too slow and to the left; the prediction with learning much better
    const k = driftSkill(r.intervals)!;
    assert.equal(k.n, 4);
    assert.ok(k.pct < -10 && k.turn < -5, `${k.pct} ${k.turn}`);
    assert.ok(k.learned && Math.abs(k.learned.pct) < 3 && Math.abs(k.learned.turn) < 1, JSON.stringify(k.learned));
    assert.equal(r.intervals[0].learnedKn, null);
});

test('drift log: CSV with positions, seen and estimated drift, weather and ship; replayed offline gives the same', () => {
    const fixes = madeUp();
    const r = learnFromFixes(fixes, wxAt, 'stbd', P);
    const v = { ...emptyVessel(), shipType: 'tanker' as const, lbp: 320, loa: 333, breadth: 58, draftFwd: 20, draftAft: 20 };
    const rows = r.intervals.map(iv => driftLogRow(iv, 'stbd', wxAt(), P, v, 'synthetic test, not a real drift'));
    const csv = driftLogCsv(rows);
    assert.match(csv.split('\n')[0], /^side,from UTC,from lat,.*seen kn,seen toward,estimate kn,.*Wind sea m,Wind sea s,Wind sea from,.*wave drift kn,.*forecast$/);
    assert.equal(rows[0]['Swell 1 m'], 2.3);
    assert.equal(rows[0]['wave drift on'], 'yes');
    const re = replayDriftLog(csv);
    assert.equal(re.intervals.length, 4);
    near(re.cal!.factor, r.cal!.factor, 0.01);
    near(re.cal!.turn, r.cal!.turn, 0.2);
    near(re.skill!.pct, driftSkill(r.intervals)!.pct, 0.5);
});

// Real drifts: drop the CSV the plugin saves (Drift tab → Save drift log) into test/drift-records/. Each one is replayed
// with today's model, and the result is printed (how far off, how much the learning helps). The SYNTHETIC file is a
// made-up example so the check always runs.
test('recorded drifts in test/drift-records replay', t => {
    const dir = fileURLToPath(new URL('./drift-records/', import.meta.url));
    for (const f of readdirSync(dir).filter(x => x.endsWith('.csv'))) {
        const re = replayDriftLog(readFileSync(join(dir, f), 'utf8'));
        assert.ok(re.skill && isFinite(re.skill.pct) && isFinite(re.skill.turn), f);
        t.diagnostic(`${f}: ${re.skill!.n} intervals, ${re.skill!.hours.toFixed(1)} h, estimate ${re.skill!.pct.toFixed(0)} % in speed, ${re.skill!.turn.toFixed(0)}° in direction, ${re.skill!.missNmH.toFixed(2)} nm/h off; learned ×${re.cal?.factor.toFixed(2) ?? '—'}, ${re.cal?.turn.toFixed(0) ?? '—'}°`);
    }
});
