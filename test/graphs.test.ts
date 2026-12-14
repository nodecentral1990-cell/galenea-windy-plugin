import { test } from 'node:test';
import assert from 'node:assert/strict';
import { axisPlan, forecastEnds, GRAPH_SERIES, niceTicks, seriesById } from '../src/lib/graphSeries';
import { emptyVessel } from '../src/lib/model';

const row = (o: Record<string, unknown>) => ({ time: 0, pos: { lat: 0, lon: 0, course: 90 }, speedKn: 12, stopped: false, sicw: 13, lossKn: 1, sog: 12.5, curAlong: null, wx: null, ...o }) as never;

test('graph values: current along the track is + when helping, − against; slip and power from the table', () => {
    const v = { ...emptyVessel(), pitch: 6, speedTable: [{ rpm: 60, sicw: 12, fuel: 40, powerKw: 9000 }, { rpm: 70, sicw: 14, fuel: 55, powerKw: 13000 }] };
    const c = { vessel: v, motion: () => null };
    const ahead = row({ wx: { currentKn: 1, currentSet: 90 } });
    const against = row({ wx: { currentKn: 1, currentSet: 270 } });
    assert.ok(Math.abs((seriesById('curAlong')!.get(ahead, c) as number) - 1) < 1e-9);
    assert.ok(Math.abs((seriesById('curAlong')!.get(against, c) as number) + 1) < 1e-9);
    assert.equal(seriesById('power')!.get(row({}), c), 11000, 'power interpolated at 13 kn');
    const rpm = 65;
    const eng = (6 * rpm * 60) / 1852;
    assert.ok(Math.abs((seriesById('slip')!.get(row({}), c) as number) - ((eng - 12) / eng) * 100) < 1e-9, 'slip from RPM, pitch and speed through water');
    assert.equal(seriesById('slip')!.get(row({}), { vessel: { ...v, pitch: null }, motion: () => null }), null, 'no pitch: no slip');
    assert.ok(GRAPH_SERIES.filter(s => s.unit === '°').every(s => s.dots), 'directions drawn as dots');
});

test('graph axes: first unit left, second right; directions 0–360; round ticks', () => {
    const a = axisPlan(['sog', 'windKn', 'seaHs', 'windDir'], { sog: [12, 13], windKn: [20, 35], seaHs: [1, 3], windDir: [10, 350] });
    assert.equal(a.left, 'kn');
    assert.equal(a.right, 'm');
    assert.deepEqual(a.ranges['°'], [0, 360]);
    assert.equal(a.ranges.kn[0], 0, 'speeds start at 0');
    assert.deepEqual(niceTicks(0, 37.8), [0, 10, 20, 30]);
});

test('forecast-end marks: where the current forecast and the weather forecast end (owner, 2026-11-26)', () => {
    const H = 3600e3;
    const row = (h: number, wx: Record<string, unknown> | null, stopped = false) => ({ time: h * H, stopped, wx }) as never;
    // currents for 0-200 h, none from 203 h, climate from 360 h
    const rows = [...Array(140)].map((_, i) => {
        const h = i * 3;
        return row(h, h >= 360 ? { clim: {} } : h <= 200 ? { currentKn: 0.4 } : { currentKn: null });
    });
    assert.deepEqual(forecastEnds(rows), [
        { t: 198 * H, kind: 'current' },
        { t: 360 * H, kind: 'forecast' },
    ]);
    // currents all the way, forecast covers the whole plan: no marks
    assert.deepEqual(forecastEnds([0, 3, 6].map(h => row(h, { currentKn: 0.2 }))), []);
    // no forecast at all: no marks
    assert.deepEqual(forecastEnds([0, 3].map(h => row(h, null))), []);
});

test('graph: likely largest roll and pitch in 3 h beside the significant ones (owner, 2026-12-08)', () => {
    const rm = seriesById('rollMax'), pm = seriesById('pitchMax');
    assert.ok(rm && pm, 'both in the list');
    assert.equal(rm!.unit, seriesById('roll')!.unit, 'same axis as roll');
    assert.ok(rm!.dashed && pm!.dashed, 'drawn dashed');
    const ctx = { motion: () => ({ roll: 6, pitch: 2, rollMax: 11.5, pitchMax: 3.8 }) } as never;
    assert.equal(rm!.get({} as never, ctx), 11.5);
    assert.equal(pm!.get({} as never, ctx), 3.8);
});

// owner, 2026-12-14: all four encounter periods together, and red marks where there are warnings
test('the four encounter periods sit in one group, on one axis', async () => {
    const { GRAPH_SERIES, TE_GROUP, TE_IDS } = await import('../src/lib/graphSeries');
    const te = GRAPH_SERIES.filter(s => s.group === TE_GROUP);
    assert.deepEqual(te.map(s => s.id), TE_IDS);
    assert.ok(te.every(s => s.unit === 's'));
});

test('warnings per row: IMO warnings and limits broken, not alerts, not climate; stretches joined', async () => {
    const { rowWarnings, warnRuns } = await import('../src/lib/graphSeries');
    const row = (extra: Record<string, unknown>) => ({ time: 0, wx: {}, resonance: [], limits: [], ...extra }) as never;
    const w = rowWarnings([
        row({ resonance: [{ phenomenon: 'parametric', system: 'Swell 1', detail: '' }] }),
        row({ limits: [{ what: 'SWH', level: 2, detail: 'SWH 6.0 m over your limit' }] }),
        row({ limits: [{ what: 'Wind', level: 1, detail: 'wind alert' }] }),
        row({ wx: { clim: {} }, resonance: [{ phenomenon: 'synchronous', system: 'Swell 2', detail: '' }] }),
        row({ resonance: [{ phenomenon: 'highWaves', system: 'SWH', detail: '' }] }),
    ]);
    assert.equal(w[0], 'Parametric rolling (Swell 1)');
    assert.equal(w[1], 'SWH 6.0 m over your limit');
    assert.equal(w[2], null);
    assert.equal(w[3], null);
    assert.equal(w[4], 'Successive high waves (SWH)');
    assert.deepEqual(warnRuns(w), [{ k0: 0, k1: 1 }, { k0: 4, k1: 4 }]);
});
