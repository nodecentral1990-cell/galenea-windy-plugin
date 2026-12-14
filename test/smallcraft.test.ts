// Small craft (owner, 2026-12-14): boat types, sailing speed from the wind, polar files, comfort limits
import './geo-setup';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hullSpeed, parsePolar, polarSpeed, sailSpeed } from '../src/lib/sailing';
import { craftOf, estimateLeeway, shipTypeOf } from '../src/lib/shipTypes';
import { comfortLimits } from '../src/lib/comfort';
import { defaultThresholds } from '../src/lib/weather';
import { emptyVessel } from '../src/lib/model';

const near = (a: number, b: number, tol: number, m = '') => assert.ok(Math.abs(a - b) <= tol, `${m} ${a} vs ${b}`);

test('boat types: sailing yacht and rowing boat, each with its kind of craft', () => {
    assert.equal(shipTypeOf('sail').label, 'Sailing yacht');
    assert.equal(shipTypeOf('row').label, 'Ocean rowing boat');
    assert.equal(craftOf({ ...emptyVessel(), shipType: 'row' }), 'row');
    assert.equal(craftOf({ ...emptyVessel(), shipType: 'yacht' }), 'motor');
    assert.equal(craftOf({ ...emptyVessel(), shipType: 'bulk' }), 'ship');
    const lee = estimateLeeway({ ...emptyVessel(), shipType: 'row', lbp: 7, loa: 7.3, draftFwd: 0.35, draftAft: 0.35 });
    assert.ok(lee.estimated && lee.pct > 3 && lee.pct < 10, `rowing boat drift ${lee.pct}`);
});

test('hull speed from the waterline length (1.34 √LWL ft)', () => {
    near(hullSpeed(10), 1.34 * Math.sqrt(32.808), 1e-9);
});

test('generic sailing speed: faster on a reach than upwind, tacks upwind, motor below a speed', () => {
    const v = { ...emptyVessel(), shipType: 'sail' as const, lbp: 10 };
    const beam = sailSpeed(v, 15, 90) as number;
    const up = sailSpeed(v, 15, 0) as number;
    const beat = sailSpeed(v, 15, 45) as number;
    assert.ok(beam > beat && beat > up && up > 0, `${beam} ${beat} ${up}`);
    near(up, beat * Math.cos(Math.PI / 4), 1e-9, 'dead upwind = speed at the beat angle × cos 45°');
    assert.equal(sailSpeed(v, null, 90), null);
    const calm = sailSpeed({ ...v, motorBelowKn: 3, motorKn: 6 }, 1, 90) as number;
    assert.equal(calm, 6);
});

test('polar file: read, sorted, interpolated; the closest angle in it is the beat', () => {
    const txt = 'TWA\\TWS\t6\t12\t20\n90\t5.0\t7.0\t8.0\n45\t3.5\t5.5\t6.0\n150\t4.0\t6.5\t8.5\n';
    const p = parsePolar(txt);
    assert.deepEqual(p.twa, [45, 90, 150]);
    near(polarSpeed(p, 9, 90), 6.0, 1e-9);
    near(polarSpeed(p, 12, 67.5), 6.25, 1e-9);
    const v = { ...emptyVessel(), shipType: 'sail' as const, sailPolar: p };
    near(sailSpeed(v, 12, 0) as number, 5.5 * Math.cos(Math.PI / 4), 1e-9);
    assert.throws(() => parsePolar('hello\nworld'), /wind speeds/);
});

test('comfort limits: starting points by craft, head and bow wind lower; ship = the defaults', () => {
    const t = comfortLimits('row', defaultThresholds());
    assert.equal(t.hsLimit, 4);
    assert.equal(t.limit.head.wind, 18);
    assert.equal(t.limit.beam.wind, 25);
    assert.equal(t.alert.stern.wind, 15);
    const back = comfortLimits('ship', t);
    assert.deepEqual(back.limit, defaultThresholds().limit);
});
