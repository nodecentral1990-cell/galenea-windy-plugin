// Voyage plan (owner, 2026-12-20): passages and port stays
import './geo-setup';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computePlan, emptyVessel, newRoute, newWaypoint } from '../src/lib/model';
import { chainTimes, nextPassage, shiftFrom, splitAtStops, stayName, voyageFromRoute } from '../src/lib/voyage';

const H = 3600e3;
function route() {
    const r = newRoute('PTP to COCTG');
    r.defaultSpeed = 12;
    r.etd = Date.UTC(2026, 11, 21, 6);
    r.waypoints = [newWaypoint(16.2, -61.5, 'RL', 'PTP'), newWaypoint(14.6, -61.1, 'RL', 'FdF'), newWaypoint(17.9, -76.8, 'RL', 'JMKIN'), newWaypoint(10.4, -75.6, 'RL', 'COCTG')];
    r.waypoints[1].delayH = 20;
    r.waypoints[2].delayH = 30;
    return r;
}

test('a route with stops is cut into passages, each stop a port with ETB / ETD', () => {
    const r = route();
    const plan = computePlan(r, emptyVessel());
    const v = splitAtStops(r, plan)!;
    assert.equal(v.passages.length, 3);
    assert.deepEqual(v.passages.map(p => p.name), ['PTP to FdF', 'FdF to JMKIN', 'JMKIN to COCTG']);
    assert.equal(v.passages[0].etd, r.etd);
    const arrFdF = plan.legs.find(l => l.index === 1)!.arriveMs!;
    assert.equal(v.stays[0].etb, Math.floor(arrFdF / 60e3) * 60e3);
    assert.equal(v.stays[0].etd, Math.floor(arrFdF / 60e3) * 60e3 + 20 * H);
    assert.equal(v.passages[1].etd, v.stays[0].etd);
    assert.equal(v.stays[2].etd, null, 'the last port has no ETD');
    // the stops became port stays: no drifting stop left at the ends of a passage
    for (const p of v.passages) for (const w of p.waypoints) assert.ok(!w.delayH);
    // the passages put end to end arrive when the whole route did
    const last = computePlan(v.passages[2], emptyVessel());
    assert.ok(Math.abs((last.eta as number) - (plan.eta as number)) < 60e3, `${last.eta} vs ${plan.eta}`);
    // first waypoint of a passage is the port where the last one ended (its own uid)
    assert.equal(v.passages[1].waypoints[0].name, 'FdF');
    assert.notEqual(v.passages[1].waypoints[0].uid, v.passages[0].waypoints.slice(-1)[0].uid);
});

test('no stops: not cut; a voyage of one passage instead', () => {
    const r = route();
    r.waypoints.forEach(w => (w.delayH = null));
    assert.equal(splitAtStops(r, computePlan(r, emptyVessel())), null);
    const v = voyageFromRoute(r);
    assert.equal(v.passages.length, 1);
    assert.equal(stayName(v, 0), 'COCTG');
});

test('next passage starts at the last port at its ETD; times follow the ports; the rest moves by a delay', () => {
    const r = route();
    const v = splitAtStops(r, computePlan(r, emptyVessel()))!;
    v.stays[2] = { ...v.stays[2], etd: Date.UTC(2026, 11, 30, 12) };
    const p = nextPassage(v);
    assert.equal(p.waypoints.length, 1);
    assert.equal(p.waypoints[0].name, 'COCTG');
    assert.equal(p.etd, Date.UTC(2026, 11, 30, 12));
    const changed = { ...v, stays: v.stays.map((s, i) => (i === 0 ? { ...s, etd: (s.etd as number) + 5 * H } : s)) };
    assert.equal(chainTimes(changed).passages[1].etd, (v.stays[0].etd as number) + 5 * H);
    const moved = shiftFrom(v, 1, 3 * H);
    assert.equal(moved.stays[0].etd, v.stays[0].etd, 'ports before stay put');
    assert.equal(moved.stays[1].etb, (v.stays[1].etb as number) + 3 * H);
    assert.equal(moved.passages[2].etd, (v.passages[2].etd as number) + 3 * H);
    assert.equal(moved.passages[1].etd, v.passages[1].etd, 'the late passage itself keeps its ETD');
});

test('taking a port out joins the passages on both sides; the port stays as a waypoint', async () => {
    const { mergeAtPort } = await import('../src/lib/voyage');
    const r = route();
    const v = splitAtStops(r, computePlan(r, emptyVessel()))!;
    const m = mergeAtPort(v, 0);
    assert.equal(m.passages.length, 2);
    assert.equal(m.stays.length, 2);
    assert.deepEqual(m.passages[0].waypoints.map(w => w.name), ['PTP', 'FdF', 'JMKIN']);
    assert.equal(m.passages[0].etd, v.passages[0].etd);
    assert.equal(m.passages[0].name, 'PTP to JMKIN');
    assert.equal(mergeAtPort(v, 2), v, 'the last port has nothing after it');
});
