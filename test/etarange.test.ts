import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ensWind, etaRange, parseEnsemble, plusTime, quantile, type EnsSet, type RangeInputs } from '../src/lib/etaRange';
import { computePlan, emptyVessel, newRoute, newWaypoint } from '../src/lib/model';
import { simulate } from '../src/lib/speed';
import type { WxPoint } from '../src/lib/weather';

const H = 3600e3;
const T0 = Date.UTC(2027, 0, 10, 0);
const pt = (windKn: number, hs: number | null, clim = false) =>
    ({ windKn, windDir: 270, gustKn: null, hs, hsDir: hs == null ? null : 270, ...(clim ? { clim: { month: 1, years: '2006-2025', windP90: null, galePct: null, hsP90: null, hsGt4Pct: null, hsGt6Pct: null } } : {}) }) as unknown as WxPoint;

// westbound across the North Atlantic (head wind from the west), about 7 days at 12 kn
function setup(allowance = 0) {
    const r = newRoute();
    r.waypoints = [newWaypoint(45, -10), newWaypoint(45, -60)];
    r.waypoints.forEach(w => ((w.speed = 12), (w.allowance = allowance)));
    r.etd = T0;
    const v = { ...emptyVessel(), lbp: 236, breadth: 42.8, draftFwd: 12, draftAft: 12, cb: 0.65, speedTable: [{ rpm: 60, sicw: 10, fuel: 30 }, { rpm: 70, sicw: 12, fuel: 40 }, { rpm: 80, sicw: 14, fuel: 55 }] };
    const base = computePlan(r, v);
    const inputs: RangeInputs = {
        forecast: (_p, t) => (t < T0 + 48 * H ? pt(15, 2) : null),
        current: () => null,
        usual: () => pt(20, 3, true),
        bad: () => pt(33, 6, true),
    };
    const main = simulate(r, base, v, { wx: (p, t) => inputs.forecast(p, t) ?? inputs.usual(p.lat, p.lon, t), current: () => null });
    return { r, v, base, inputs, main };
}

test('ETA range: slow case from the climate bad day beyond the forecast; likely = the planned ETA', () => {
    const { r, v, base, inputs, main } = setup();
    const x = etaRange(r, base, v, main, inputs)!;
    assert.ok(x, 'a range');
    assert.equal(x.likely, main.plan.eta);
    assert.ok(x.slow > x.likely + 3 * H, `slow case later: ${plusTime((x.slow - x.likely) / H)}`);
    assert.equal(x.early, null, 'no early side without the ensemble (the climate table has no good-day figure)');
    assert.ok(x.climFrom != null && Math.abs(x.climFrom - (T0 + 48 * H)) <= H, 'climate starts where the forecast ends');
    assert.ok(x.fuelSlow! > x.fuelLikely!, 'more fuel in the slow case (same RPM, more days)');
    assert.equal(x.members, 0);
    assert.equal(x.fixedEta, false);
});

test('ETA range: none with your own allowance, or with nothing beyond the forecast and no ensemble', () => {
    const a = setup(1);
    assert.equal(etaRange(a.r, a.base, a.v, a.main, a.inputs), null, 'own allowance: the weather does not change the ETA');
    const b = setup();
    assert.equal(etaRange(b.r, b.base, b.v, b.main, { ...b.inputs, usual: () => null, bad: () => null }), null, 'climate off');
});

test('ETA range: the ensemble spread gives an early and a later side, without counting the same days twice', () => {
    const { r, v, base, inputs, main } = setup();
    const ts = Array.from({ length: 12 * 8 + 1 }, (_, i) => T0 + i * 3 * H);
    // 21 runs from 5 to 45 kn, steady in time
    const runs = Array.from({ length: 21 }, (_, k) => 5 + 2 * k);
    const points = [-10, -25, -40, -55].map(lon => ({ lat: 45, lon, ts, kn: runs.map(kn => ts.map(() => kn)), dir: runs.map(() => ts.map(() => 270)) }));
    const ens: EnsSet = { label: 'test', fetchedAt: T0, from: T0 + 48 * H, to: ts[ts.length - 1], points };
    const x = etaRange(r, base, v, main, { ...inputs, ens })!;
    assert.equal(x.members, 21);
    assert.ok(x.early != null && x.early < x.likely, 'early side');
    assert.ok(x.ensSlowH > 1, `ensemble slow side ${x.ensSlowH} h`);
    assert.ok(x.climH < 0.01, 'the ensemble covers the whole voyage: no climate bad day added on top');
    assert.ok(x.slow > x.likely && x.fuelEarly! < x.fuelLikely! && x.fuelSlow! > x.fuelLikely!);
});

test('ETA range: fixed ETA keeps the arrival; the weather shows in the fuel', () => {
    const { r, v, inputs } = setup();
    r.mode = 'eta';
    r.eta = T0 + 8 * 24 * H;
    const base = computePlan(r, v);
    const main = simulate(r, base, v, { wx: (p, t) => inputs.forecast(p, t) ?? inputs.usual(p.lat, p.lon, t), current: () => null });
    const x = etaRange(r, base, v, main, inputs)!;
    assert.equal(x.fixedEta, true);
    assert.ok(Math.abs(x.slow - x.likely) < 0.1 * H, 'arrival kept');
    assert.ok(x.fuelSlow! > x.fuelLikely!, 'more fuel to keep it in a bad month');
});

test('ensemble answer: members read from Open-Meteo keys, wind at a place and time, quantiles', () => {
    const one = (lat: number, lon: number) => ({
        latitude: lat,
        longitude: lon,
        hourly: { time: [0, 10800, 21600], wind_speed_10m: [10, 20, 30], wind_direction_10m: [200, 210, 220], wind_speed_10m_member01: [0, 6, null], wind_direction_10m_member01: [90, 95, 100], wind_speed_10m_member02: [null, null, null], wind_direction_10m_member02: [1, 2, 3] },
    });
    const pts = parseEnsemble([one(45, -20), one(46, -30)]);
    assert.equal(pts.length, 2);
    assert.equal(pts[0].kn.length, 2, 'control + member 1 (member 2 has no data)');
    assert.equal(parseEnsemble(one(45, -20)).length, 1, 'one location: an object, not a list');
    const set: EnsSet = { label: '', fetchedAt: 0, from: 0, to: 21600e3, points: pts };
    assert.deepEqual(ensWind(set, 0, { lat: 45.5, lon: -20 }, 5400e3), { kn: 15, dir: 210 });
    assert.equal(ensWind(set, 1, { lat: 45, lon: -20 }, 18000e3), null, 'gap in a run');
    assert.equal(ensWind(set, 0, { lat: 10, lon: -20 }, 0), null, 'too far from any point');
    assert.equal(ensWind(set, 0, { lat: 45, lon: -20 }, -1), null, 'before the data');
    assert.equal(quantile([1, 2, 3, 4, 5], 0.5), 3);
    assert.equal(quantile([0, 10], 0.9), 9);
    assert.equal(plusTime(18.4), '+18 h');
    assert.equal(plusTime(54), '+2 d 6 h');
});
