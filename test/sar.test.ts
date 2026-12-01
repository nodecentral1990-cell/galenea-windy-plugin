// SAR search patterns (2026-12-01): geometry with known answers from IAMSAR Vol. III (MSC.1/Circ.1594, 2019 edition text
// and figures), the tables, the datum's drift and the placing on the chart. Notes: windy/notes/sar-search-patterns.md.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    boxOf,
    buildSar,
    coordinatedSearch,
    creepingLine,
    cscShipSpeed,
    datumDriftVel,
    defaultSarInputs,
    driftDatum,
    expandingSquare,
    iamsarShipTracks,
    LEEWAY_OBJECTS,
    multiShipParallel,
    parallelSweep,
    placeUnits,
    radarLineAbreast,
    searchRadius,
    sectorSearch,
    subAreaParallel,
    sweepWidth,
    trackLine,
    type SarLeg,
    type XY,
} from '../src/lib/sar';
import { rhumbInverse } from '../src/lib/geo';

const near = (a: number, b: number, tol = 1e-6, m = '') => assert.ok(Math.abs(a - b) <= tol, `${m} ${a} vs ${b}`);
const nearXY = (p: XY, q: XY, tol = 1e-6, m = '') => assert.ok(Math.hypot(p.x - q.x, p.y - q.y) <= tol, `${m} (${p.x}, ${p.y}) vs (${q.x}, ${q.y})`);
const angDiff = (a: number, b: number) => Math.abs((((a - b) % 360) + 540) % 360 - 180);
const dist = (p: XY) => Math.hypot(p.x, p.y);
const chained = (legs: SarLeg[]) => legs.every((l, i) => i === 0 || Math.hypot(l.from.x - legs[i - 1].to.x, l.from.y - legs[i - 1].to.y) < 1e-6);

test('expanding square: starts at the datum, legs S, S, 2S, 2S, 3S, 3S …, 90° turns to the right', () => {
    const legs = expandingSquare({ S: 1.5, course: 0, legs: 8 });
    assert.deepEqual(
        legs.map(l => l.nm),
        [1.5, 1.5, 3, 3, 4.5, 4.5, 6, 6],
    );
    assert.deepEqual(
        legs.map(l => l.course),
        [0, 90, 180, 270, 0, 90, 180, 270],
    );
    nearXY(legs[0].from, { x: 0, y: 0 }, 1e-9, 'commence search point = datum');
    assert.ok(chained(legs));
    // corners of the growing squares: after 2k legs the unit is at (-k/2·S… ) — after 4 legs at (-1.5, -1.5), after 8 at (-3, -3)
    nearXY(legs[3].to, { x: -1.5, y: -1.5 });
    nearXY(legs[7].to, { x: -3, y: -3 });
    // IAMSAR's figure: first leg west, then north, east, south (right turns)
    const fig = expandingSquare({ S: 1, course: 270, legs: 4 });
    assert.deepEqual(
        fig.map(l => l.course),
        [270, 0, 90, 180],
    );
    // turning to port mirrors it
    assert.deepEqual(
        expandingSquare({ S: 1, course: 0, legs: 4, turn: -1 }).map(l => l.course),
        [0, 270, 180, 90],
    );
    // the area: the square swept, S/2 outside the outermost legs
    const box = boxOf(legs, 0.75);
    near(box[1].x - box[0].x, 3 + 3 + 1.5, 1e-6, 'width');
});

test('sector search: 9 legs of one radius, 120° turns to starboard, three triangles through the datum, back at the datum', () => {
    const R = 2;
    const legs = sectorSearch({ R, course: 90 });
    assert.equal(legs.length, 9);
    assert.ok(legs.every(l => near(l.nm, R) === undefined));
    assert.deepEqual(
        legs.map(l => l.course),
        [90, 210, 330, 330, 90, 210, 210, 330, 90],
    );
    assert.ok(chained(legs));
    // ends of legs: rim, rim, datum, rim, rim, datum, rim, rim, datum
    const ends = legs.map(l => dist(l.to));
    [R, R, 0, R, R, 0, R, R, 0].forEach((d, i) => near(ends[i], d, 1e-6, `leg ${i + 1} end`));
    // every turn at the rim is 120° to starboard; through the datum no turn
    for (let i = 1; i < legs.length; i++) {
        const turn = (((legs[i].course - legs[i - 1].course) % 360) + 360) % 360;
        assert.ok(turn === 120 || turn === 0, `turn ${turn}`);
        assert.equal(turn === 0, dist(legs[i - 1].to) < 1e-6, 'no turn only at the datum');
    }
    // the rim points used: 090, 150, 330, 030, 210, 270 (six points 60° apart)
    const rim = legs.filter(l => dist(l.to) > 1).map(l => Math.round(((Math.atan2(l.to.x, l.to.y) * 180) / Math.PI + 360) % 360));
    assert.deepEqual(
        [...rim].sort((a, b) => a - b),
        [30, 90, 150, 210, 270, 330],
    );
    // the total is 9 R; IAMSAR's time table: radius 2 NM at 10 kt = 12:00 per leg, 0.5 NM at 3 kt = 10:00, 3 NM at 20 kt = 9:00
    near(legs.reduce((s, l) => s + l.nm, 0), 9 * R);
    near((2 / 10) * 60, 12);
    near((0.5 / 3) * 60, 10);
    near((3 / 20) * 60, 9);
    // port turns mirror it
    assert.deepEqual(
        sectorSearch({ R, course: 90, turn: -1 }).map(l => l.course),
        [90, 330, 210, 210, 90, 330, 330, 210, 90],
    );
});

test('sector search: the second search is the same pattern turned 30° to the right, as in IAMSAR\'s figure', () => {
    const g = buildSar({ ...defaultSarInputs(), pattern: 'VS', vsR: 3, course: 90, vsSecond: 1 });
    const legs = g.units[0].legs;
    assert.equal(legs.length, 18);
    const first = legs.slice(0, 9);
    const second = legs.slice(9);
    assert.match(second[0].name, /^Second search/);
    second.forEach((l, i) => near(angDiff(l.course, first[i].course + 30), 0, 1e-9, `leg ${i + 10}`));
    // the second search also starts and ends at the datum, on the same circle
    near(dist(second[0].from), 0, 1e-6);
    near(dist(second[8].to), 0, 1e-6);
    near(dist(second[0].to), 3, 1e-6);
    // IAMSAR's figure: second search's 1st leg on 120° and its 2nd leg runs north through the datum
    near(second[0].course, 120);
    near(second[2].course, 0);
    // turned to the left when asked
    const left = buildSar({ ...defaultSarInputs(), pattern: 'VS', vsR: 3, course: 90, vsSecond: -1 }).units[0].legs;
    near(left[9].course, 60);
    // the area is the circle
    assert.ok(g.area.every(p => Math.abs(dist(p) - 3) < 1e-6));
});

test('sector search: radius outside IAMSAR\'s usual range is said; an aircraft can search the same circle with its own radius', () => {
    const g = buildSar({ ...defaultSarInputs(), pattern: 'VS', vsR: 8, vsSecond: 0, vsAircraft: true, vsAirR: 10, airKn: 90 });
    assert.ok(g.warnings.some(w => /2 NM and 5 NM/.test(w)));
    assert.equal(g.units.length, 2);
    assert.equal(g.units[1].kind, 'aircraft');
    assert.equal(g.units[1].speedKn, 90);
    near(g.units[1].legs[0].nm, 10);
    assert.ok(!g.warnings.some(w => /5 NM and 20 NM/.test(w)));
});

test('track line, return: S/2 either side of the track, out on one side and back on the other', () => {
    const legs = trackLine({ L: 30, course: 90, S: 2, ret: true });
    assert.equal(legs.length, 3);
    nearXY(legs[0].from, { x: 0, y: -1 }, 1e-9, 'first side: starboard of 090° = south, S/2 off');
    assert.equal(legs[0].course, 90);
    near(legs[0].nm, 30);
    assert.equal(legs[1].kind, 'cross');
    near(legs[1].nm, 2);
    assert.equal(legs[2].course, 270);
    nearXY(legs[2].to, { x: 0, y: 1 }, 1e-6, 'ends abreast the start on the other side');
    assert.ok(chained(legs));
});

test('track line, non-return: on the track, back on one side, on again on the other side, S off the track', () => {
    const legs = trackLine({ L: 20, course: 0, S: 3, ret: false });
    assert.deepEqual(
        legs.map(l => l.course),
        [0, 90, 180, 270, 0],
    );
    nearXY(legs[0].from, { x: 0, y: 0 });
    nearXY(legs[2].from, { x: 3, y: 20 }, 1e-6, 'one side S off');
    nearXY(legs[4].from, { x: -3, y: 0 }, 1e-6, 'other side S off');
    nearXY(legs[4].to, { x: -3, y: 20 }, 1e-6, 'carries on beyond the far end');
    near(legs.reduce((s, l) => s + l.nm, 0), 3 * 20 + 3 + 6);
});

test('parallel track, one ship: commence search point S/2 inside the corner, legs parallel and S apart', () => {
    const r = parallelSweep({ along: 20, across: 10, course: 0, creep: 1, S: 2 });
    assert.equal(r.tracks, 5);
    nearXY(r.legs[0].from, { x: -5 + 1, y: -10 + 1 }, 1e-9, 'CSP');
    const search = r.legs.filter(l => l.kind === 'search');
    assert.equal(search.length, 5);
    search.forEach((l, i) => {
        near(l.nm, 18);
        near(l.from.x, -4 + 2 * i, 1e-6, `leg ${i + 1} across`);
        assert.equal(l.course, i % 2 ? 180 : 0);
    });
    assert.ok(r.legs.filter(l => l.kind === 'cross').every(l => l.course === 90 && Math.abs(l.nm - 2) < 1e-9));
    near(r.legs.reduce((s, l) => s + l.nm, 0), 5 * 18 + 4 * 2);
    // the last leg ends S/2 inside the far corner
    nearXY(r.legs[r.legs.length - 1].to, { x: 4, y: 9 });
    // area outline = the rectangle
    const xs = r.area.map(p => p.x);
    near(Math.min(...xs), -5);
    near(Math.max(...xs), 5);
    // creeping to the left starts at the other corner
    const l = parallelSweep({ along: 20, across: 10, course: 0, creep: -1, S: 2 });
    nearXY(l.legs[0].from, { x: 4, y: -9 });
    assert.equal(l.legs[1].course, 270);
});

test('IAMSAR multi-ship parallel track patterns: 2, 3, 4 and 5+ ships, every track S from the next', () => {
    assert.deepEqual(
        iamsarShipTracks(2).map(t => t.offset),
        [0.5, -0.5],
    );
    assert.deepEqual(
        iamsarShipTracks(3).map(t => t.offset),
        [0, -1, 2],
    );
    assert.deepEqual(
        iamsarShipTracks(4).map(t => t.offset),
        [0.5, -0.5, 2.5, -2.5],
    );
    assert.deepEqual(
        iamsarShipTracks(7).map(t => t.offset),
        [0, -1, 1, -2, 2, -3, 3],
    );
    for (const n of [2, 3, 4, 5, 6]) {
        const S = 2;
        const r = multiShipParallel({ ships: n, S, L: 20, course: 0, legs: 3 });
        assert.equal(r.units.length, n);
        // across-track position of every search leg (x, course 000)
        const xs = r.units.flatMap(u => u.filter(l => l.kind === 'search').map(l => Math.round(l.from.x * 1000) / 1000)).sort((a, b) => a - b);
        assert.equal(new Set(xs).size, xs.length, `${n} ships: no track searched twice`);
        for (let i = 1; i < xs.length; i++) near(xs[i] - xs[i - 1], S, 1e-6, `${n} ships: tracks S apart`);
        // legs along the direction of drift (000) and back; the datum in the middle of the legs
        for (const u of r.units) {
            near(u[0].from.y, -10, 1e-9);
            assert.equal(u[0].course, 0);
        }
    }
    // 2 ships: as many legs as wanted, each ship moving outward; 3 and 4 ships: one out, one back; 5+: one leg
    assert.equal(multiShipParallel({ ships: 2, S: 1, L: 10, course: 0, legs: 5 }).units[0].filter(l => l.kind === 'search').length, 5);
    assert.equal(multiShipParallel({ ships: 3, S: 1, L: 10, course: 0, legs: 5 }).units[2].filter(l => l.kind === 'search').length, 2);
    assert.equal(multiShipParallel({ ships: 5, S: 1, L: 10, course: 0, legs: 5 }).units[4].length, 1);
    const two = multiShipParallel({ ships: 2, S: 1, L: 10, course: 0, legs: 3 });
    assert.equal(two.units[0][1].course, 90, 'track 1 moves to the right');
    assert.equal(two.units[1][1].course, 270, 'track 2 moves to the left');
});

test('several ships in sub-areas: equal strips side by side, each ship S/2 inside its own corner', () => {
    const r = subAreaParallel({ ships: 3, S: 1, along: 12, across: 9, course: 0, creep: 1 });
    assert.equal(r.units.length, 3);
    r.units.forEach((u, i) => {
        nearXY(u[0].from, { x: -4.5 + 3 * i + 0.5, y: -6 + 0.5 }, 1e-6, `ship ${i + 1} CSP`);
        assert.equal(u.filter(l => l.kind === 'search').length, 3);
    });
    const xs = r.units.flatMap(u => u.filter(l => l.kind === 'search').map(l => l.from.x)).sort((a, b) => a - b);
    for (let i = 1; i < xs.length; i++) near(xs[i] - xs[i - 1], 1, 1e-6);
});

test('creeping line: legs across the area, creeping along its length', () => {
    const r = creepingLine({ length: 20, width: 8, course: 90, S: 2, firstLeg: -1 });
    assert.equal(r.tracks, 10);
    // creep east, first leg north (to the left of 090°), legs 6 NM (8 - S)
    assert.equal(r.legs[0].course, 0);
    near(r.legs[0].nm, 6);
    assert.equal(r.legs[1].course, 90);
    nearXY(r.legs[0].from, { x: -9, y: -3 });
});

test('co-ordinated vessel-aircraft search: Vs = S × Va / (L + S), and the aircraft passes over the ship in the middle of every leg', () => {
    near(cscShipSpeed(2, 120, 20), 240 / 22);
    near(cscShipSpeed(3, 150, 27), 15);
    const o = { S: 3, Va: 150, L: 27, course: 90, legs: 6 };
    const r = coordinatedSearch(o);
    near(r.Vs, 15);
    // aircraft: half leg out, then (cross leg, search leg) × 6
    assert.equal(r.aircraft.length, 1 + 2 * 6);
    let tH = 0;
    const shipStart = r.ship[0].from;
    for (const l of r.aircraft) {
        if (l.kind === 'search' && l.nm === o.L) {
            const tMid = tH + l.nm / 2 / o.Va;
            const mid = { x: (l.from.x + l.to.x) / 2, y: (l.from.y + l.to.y) / 2 };
            const ship = { x: shipStart.x + r.Vs * tMid, y: shipStart.y };
            nearXY(mid, ship, 1e-6, `aircraft over the ship at ${(tMid * 60).toFixed(1)} min`);
        }
        tH += l.nm / o.Va;
    }
    near(tH, r.hours);
    near(r.ship[0].nm, r.Vs * r.hours);
    assert.equal(r.ship[0].course, 90);
    // aircraft legs at right angles to the ship's course
    assert.ok(r.aircraft.filter(l => l.kind === 'search').every(l => l.course === 0 || l.course === 180));
    // through buildSar: the ship's speed is Vs, a warning when it is above the ship's search speed
    const g = buildSar({ ...defaultSarInputs(), pattern: 'CSC', airS: 2, airKn: 120, airL: 10, speedKn: 12 });
    near(g.units[0].speedKn, 20);
    assert.ok(g.warnings.some(w => /more than the search speed/.test(w)));
});

test('radar search: ships in line abreast, 1.5 × the detection range apart', () => {
    const r = radarLineAbreast({ ships: 3, detectNm: 6, L: 20, course: 0 });
    near(r.spacing, 9);
    assert.deepEqual(
        r.units.map(u => u[0].from.x),
        [-9, 0, 9],
    );
});

test('search area: A = S × V × T, R = √At / 2', () => {
    const one = searchRadius([{ S: 2, V: 10, T: 5 }]);
    near(one.A, 100);
    near(one.R, 5);
    const three = searchRadius([
        { S: 2, V: 10, T: 5 },
        { S: 2, V: 10, T: 5 },
        { S: 2, V: 10, T: 5 },
    ]);
    near(three.A, 300);
    near(three.R, Math.sqrt(300) / 2);
});

test('sweep width: IAMSAR merchant-vessel table and weather correction factors', () => {
    const a = sweepWidth({ unit: 'ship', object: 'raft4', visNm: 10, windKn: 10, seaM: 0.5 });
    assert.ok('wc' in a);
    near(a.wu, 4.2);
    near(a.fw, 1);
    near(a.wc, 4.2);
    // 20 kn of wind: liferaft 0.9; visibility 7 NM uses the 5 NM column
    const b = sweepWidth({ unit: 'ship', object: 'raft4', visNm: 7, windKn: 20, seaM: null });
    assert.ok('wc' in b);
    near(b.wu, 3.2);
    near(b.fw, 0.9);
    near(b.wc, 2.88);
    // person in the water, over 25 kn: 0.25
    const c = sweepWidth({ unit: 'ship', object: 'piw', visNm: 20, windKn: 30, seaM: null });
    assert.ok('wc' in c);
    near(c.wu, 0.7);
    near(c.fw, 0.25);
    // seas over 1.5 m count like winds over 25 kn
    const d = sweepWidth({ unit: 'ship', object: 'raft25', visNm: 15, windKn: 5, seaM: 2 });
    assert.ok('wc' in d);
    near(d.fw, 0.6);
    near(d.wu, 6.5);
    // a boat: no IAMSAR weather factor, said
    const e = sweepWidth({ unit: 'ship', object: 'boat12', visNm: 10, windKn: 20, seaM: null });
    assert.ok('wc' in e);
    near(e.wu, 7.6);
    assert.match(e.fwHow, /persons in the water and liferafts only/);
    // below the table and objects a table has not: no number, a reason
    assert.ok('why' in sweepWidth({ unit: 'ship', object: 'raft4', visNm: 2, windKn: 0, seaM: 0 }));
    assert.ok('why' in sweepWidth({ unit: 'ship', object: 'raft8', visNm: 10, windKn: 0, seaM: 0 }));
    // helicopter and fixed-wing tables
    const h = sweepWidth({ unit: 'helicopter', object: 'raft8', visNm: 25, windKn: 0, seaM: 0 });
    assert.ok('wc' in h);
    near(h.wu, 3.8);
    const f = sweepWidth({ unit: 'fixedwing', object: 'boat24', visNm: 5, windKn: 0, seaM: 0 });
    assert.ok('wc' in f);
    near(f.wu, 5.1);
});

test('datum drift: leeway downwind plus total water current (vector sum)', () => {
    const k = LEEWAY_OBJECTS.find(o => o.id === 'raft')!.k!;
    near(k, 0.071);
    // wind 20 kn from north, no current: leeway 1.42 kn toward 180°
    const a = datumDriftVel({ windKn: 20, windDir: 0, cur: null }, k);
    near(a.kn, 1.42, 1e-9);
    near(a.toward, 180, 1e-9);
    // plus 1 kn of current setting 090°
    const b = datumDriftVel({ windKn: 20, windDir: 0, cur: { kn: 1, set: 90 } }, k);
    near(b.kn, Math.hypot(1.42, 1), 1e-9);
    near(b.toward, 180 - (Math.atan2(1, 1.42) * 180) / Math.PI, 1e-6);
    // person in the water: the current only
    const c = datumDriftVel({ windKn: 30, windDir: 270, cur: { kn: 0.8, set: 45 } }, 0);
    near(c.kn, 0.8, 1e-9);
    near(c.toward, 45, 1e-9);
    // the datum moves drift speed × time
    const H = 3600e3;
    const r = driftDatum({ lat: 10, lon: -40, t: 0 }, 3 * H, () => ({ windKn: 20, windDir: 0, cur: { kn: 1, set: 90 } }), k);
    assert.equal(r.missing, false);
    const end = r.pts[r.pts.length - 1];
    assert.equal(end.t, 3 * H);
    const inv = rhumbInverse({ lat: 10, lon: -40 }, end);
    near(inv.distNm, 3 * b.kn, 1e-3);
    near(inv.course, b.toward, 1e-3);
    // no weather: stops and says so
    assert.equal(driftDatum({ lat: 0, lon: 0, t: 0 }, H, () => null, k).missing, true);
});

test('placing on the chart: each leg sailed as a rhumb line at its course and distance, times from the speed', () => {
    const g = buildSar({ ...defaultSarInputs(), pattern: 'PS', S: 2, areaAlong: 20, areaAcross: 10, course: 45, speedKn: 12, ships: 1 });
    const t0 = Date.UTC(2026, 11, 1, 6, 0);
    const [u] = placeUnits(g, { lat: 55, lon: 10 }, t0, ['#ff0']);
    assert.equal(u.start.t, t0);
    for (const l of u.legs) {
        const inv = rhumbInverse(l.a, l.b);
        near(inv.distNm, l.nm, 1e-3, l.name);
        near(angDiff(inv.course, l.course), 0, 0.01, l.name);
        near((l.t1 - l.t0) / 3600e3, l.nm / 12, 1e-9);
    }
    near(u.totalNm, 5 * 18 + 4 * 2);
    near((u.end.t - t0) / 3600e3, u.totalNm / 12, 1e-9);
    // the commence search point: S/2 inside the corner (half the area's diagonal minus S/2 √2 from the datum)
    const csp = rhumbInverse({ lat: 55, lon: 10 }, u.start);
    near(csp.distNm, Math.hypot(9, 4), 1e-3);
    // with the water's movement (DR navigation): each point moved by the shift at its time
    const [m] = placeUnits(g, { lat: 55, lon: 10 }, t0, ['#ff0'], t => ({ course: 90, nm: ((t - t0) / 3600e3) * 1 }));
    const last = m.legs[m.legs.length - 1];
    const moved = rhumbInverse(u.legs[u.legs.length - 1].b, last.b);
    near(moved.distNm, (last.t1 - t0) / 3600e3, 1e-3);
});

test('buildSar: every pattern gives connected legs with a positive length, and out-of-range numbers are brought back', () => {
    for (const pattern of ['SS', 'VS', 'TSR', 'TSN', 'PS', 'CS', 'CSC', 'RS'] as const) {
        for (const ships of [1, 2, 3, 4, 5, 8]) {
            for (const multi of ['iamsar', 'subareas'] as const) {
                const g = buildSar({ ...defaultSarInputs(), pattern, ships, multi });
                assert.ok(g.units.length >= 1, pattern);
                for (const u of g.units) {
                    assert.ok(u.legs.length >= 1, `${pattern} ${u.label}`);
                    assert.ok(chained(u.legs), `${pattern} ${u.label} legs connected`);
                    assert.ok(u.legs.every(l => l.nm > 0 && isFinite(l.course)), pattern);
                    assert.ok(u.speedKn > 0);
                }
                assert.ok(g.area.length >= 4, `${pattern} area`);
            }
        }
    }
    const bad = buildSar({ ...defaultSarInputs(), S: -3 });
    assert.ok(bad.warnings.some(w => /not usable/.test(w)));
    assert.equal(bad.units[0].legs[0].nm, 1);
});
