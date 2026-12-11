import './geo-setup';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { draftBlend, meanDraft, sicwForRpm, speedTableFor } from '../src/lib/speed';
import { emptyVessel } from '../src/lib/model';

// owner, 2026-12-10: "lighter drafts and more speed on same rpm"
const laden = [
    { rpm: 60, sicw: 12, fuel: 40 },
    { rpm: 70, sicw: 14, fuel: 55 },
    { rpm: 80, sicw: 16, fuel: 75 },
];
const ballast = [
    { rpm: 60, sicw: 13, fuel: 36 },
    { rpm: 80, sicw: 17.2, fuel: 68 },
];
const ship = (fwd: number | null, aft: number | null) => ({ ...emptyVessel(), draftFwd: fwd, draftAft: aft, speedTable: laden, speedTableDraft: 14, speedTable2: ballast, speedTable2Draft: 8 });

test('mean draft from forward and aft', () => {
    assert.equal(meanDraft(ship(10, 12)), 11);
    assert.equal(meanDraft(ship(null, 9)), 9);
    assert.equal(meanDraft(ship(null, null)), null);
});

test('halfway between the drafts: halfway between the tables, at every RPM', () => {
    const v = ship(10.5, 11.5); // mean 11 m, halfway from 14 to 8
    const b = draftBlend(v);
    assert.equal(b.f, 0.5);
    assert.ok(Math.abs((sicwForRpm(b.table, 60) as number) - 12.5) < 1e-9);
    assert.ok(Math.abs((sicwForRpm(b.table, 70) as number) - (14 + 15.1) / 2) < 1e-9, 'ballast 70 RPM read between its rows');
    assert.ok(Math.abs((sicwForRpm(b.table, 80) as number) - 16.6) < 1e-9);
    assert.ok(/blended 50 %/.test(b.note));
});

test('at or beyond a table draft: that table as it is, never stretched', () => {
    assert.equal(speedTableFor(ship(14, 14)), laden);
    assert.equal(speedTableFor(ship(7, 7)), ballast);
    assert.ok(/outside 8\.0–14\.0 m/.test(draftBlend(ship(16, 16)).note));
});

test('missing pieces: the first table, with the reason in words', () => {
    assert.equal(speedTableFor({ ...ship(10, 10), speedTable2: [] }), laden);
    assert.ok(/type the mean draft/.test(draftBlend({ ...ship(10, 10), speedTable2Draft: null }).note));
    assert.ok(/drafts in Ship particulars/.test(draftBlend(ship(null, null)).note));
});

// owner, 2026-12-11: "mention SOG required ** kts at ** RPM"
test('average SOG over the steaming hours and the RPM by leg', async () => {
    const { speedSummary } = await import('../src/lib/speed');
    const leg = (avgSog: number, hours: number, rpm: number | null) => ({ legIdx: 0, sicw: 12, rpm, fuelPerDay: null, outsideTable: false, avgLossKn: 0, avgCurAlong: 0, avgSog, hours, fuelT: null, sicwToHold: 12, rpmToHold: null, holdOutsideTable: false });
    const s = speedSummary({ plan: {} as never, legs: [leg(12, 10, 64.2), leg(15, 10, 68), leg(9, 0, 99)], totalFuelT: null, notes: [] });
    assert.ok(Math.abs((s.sog as number) - 13.5) < 1e-9);
    assert.equal(s.rpm, '64–68');
    assert.equal(speedSummary({ plan: {} as never, legs: [leg(12, 5, 70.4), leg(11, 5, 69.6)], totalFuelT: null, notes: [] }).rpm, '70');
    assert.equal(speedSummary({ plan: {} as never, legs: [leg(12, 5, null)], totalFuelT: null, notes: [] }).rpm, null);
});
