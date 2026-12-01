// SAR search patterns (owner, 2026-12-01: "this is related to SAR so this has to be made really nice with well researched").
// Geometry and the IAMSAR Vol. III tables, as plain functions (unit-tested in test/sar.test.ts). A PLANNING AID ONLY: the
// SMC / OSC decide the pattern, the datum, the track spacing and the speed; follow their instructions and IAMSAR Vol. III.
//
// Source of every rule and number here (read 2026-12-01): IMO MSC.1/Circ.1594 (25 May 2018), annex "Amendments to IAMSAR
// Manual Volume III, reorganized version" (the 2019 edition), Section 12 "Searching", annex pages 240-270, text and figures.
// Notes, quotes and what is assumed: windy/notes/sar-search-patterns.md.
//
// Geometry is worked out flat, in nautical miles east (x) and north (y) of the datum; lib/sar placement turns it into
// positions by sailing each leg as a rhumb line (course and distance exact on the WGS84 ellipsoid).

import { norm360, rhumbDirect, rhumbInverse, type LatLon } from './geo';

export type SarPatternId = 'SS' | 'VS' | 'TSR' | 'TSN' | 'PS' | 'CS' | 'CSC' | 'RS';

export const SAR_PATTERNS: { id: SarPatternId; code: string; label: string; short: string }[] = [
    { id: 'SS', code: 'SS', label: 'Expanding square search (SS)', short: 'Expanding square' },
    { id: 'VS', code: 'VS', label: 'Sector search (VS)', short: 'Sector' },
    { id: 'TSR', code: 'TSR', label: 'Track line search, return (TSR)', short: 'Track line, return' },
    { id: 'TSN', code: 'TSN', label: 'Track line search, non-return (TSN)', short: 'Track line, non-return' },
    { id: 'PS', code: 'PS', label: 'Parallel track / sweep search (PS), 1 to 8 ships', short: 'Parallel track' },
    { id: 'CS', code: 'CS', label: 'Creeping line search (CS)', short: 'Creeping line' },
    { id: 'CSC', code: 'CSC', label: 'Co-ordinated vessel-aircraft search (CSC)', short: 'Ship + aircraft' },
    { id: 'RS', code: 'radar', label: 'Radar search: ships in loose line abreast', short: 'Radar line abreast' },
];

export interface XY {
    x: number;
    y: number;
}

export interface SarLeg {
    /** Number of the leg in this unit's pattern (1, 2, …) */
    n: number;
    /** What IAMSAR calls it ("Leg 3", "1st crossleg", "Search leg 2", …) */
    name: string;
    kind: 'search' | 'cross';
    /** Course to steer over the ground, °T (as drawn in IAMSAR; no allowance for current or leeway) */
    course: number;
    nm: number;
    from: XY;
    to: XY;
}

export interface SarUnit {
    id: string;
    label: string;
    kind: 'ship' | 'aircraft';
    speedKn: number;
    legs: SarLeg[];
}

export interface SarGeom {
    pattern: SarPatternId;
    units: SarUnit[];
    /** Outline of the area searched (flat, nm from the datum) */
    area: XY[];
    /** Things the user must know (pattern used outside what IAMSAR says, numbers adjusted) */
    warnings: string[];
    /** Plain facts worked out (ship speed for CSC, number of legs, …) */
    info: string[];
}

// ---------------- small helpers ----------------

const D2R = Math.PI / 180;
export const dirOf = (course: number): XY => ({ x: Math.sin(course * D2R), y: Math.cos(course * D2R) });
const add = (a: XY, b: XY, k = 1): XY => ({ x: a.x + b.x * k, y: a.y + b.y * k });
const r6 = (v: number) => Math.round(v * 1e6) / 1e6;
const fix = (p: XY): XY => ({ x: r6(p.x), y: r6(p.y) });

function leg(n: number, name: string, kind: SarLeg['kind'], from: XY, course: number, nm: number): SarLeg {
    return { n, name, kind, course: norm360(course), nm, from: fix(from), to: fix(add(from, dirOf(course), nm)) };
}

function rect(centre: XY, course: number, alongMin: number, alongMax: number, acrossMin: number, acrossMax: number): XY[] {
    const u = dirOf(course);
    const v = dirOf(course + 90);
    const at = (a: number, c: number) => fix(add(add(centre, u, a), v, c));
    return [at(alongMin, acrossMin), at(alongMax, acrossMin), at(alongMax, acrossMax), at(alongMin, acrossMax)];
}

// ---------------- the patterns ----------------

/**
 * Expanding square (SS). IAMSAR Vol. III: "The commence search point is always the datum position"; "the first leg is
 * usually oriented directly into the wind"; legs S, S, 2S, 2S, 3S, 3S … with 90° turns, all to the right in IAMSAR's figure
 * (`turn` = -1 turns left). "Must not be used simultaneously by multiple aircraft at similar altitudes or by multiple vessels."
 */
export function expandingSquare(o: { S: number; course: number; legs: number; turn?: 1 | -1 }): SarLeg[] {
    const turn = o.turn ?? 1;
    const out: SarLeg[] = [];
    let p: XY = { x: 0, y: 0 };
    for (let k = 1; k <= o.legs; k++) {
        const l = leg(k, `Leg ${k}`, 'search', p, o.course + (k - 1) * 90 * turn, Math.ceil(k / 2) * o.S);
        out.push(l);
        p = l.to;
    }
    return out;
}

/**
 * Sector search (VS). IAMSAR Vol. III: a circle centred on the datum, "each turn is 120°, normally turned to starboard";
 * radius 2-5 NM for vessels, 5-20 NM for aircraft. In IAMSAR's figure the legs run datum → rim (1st leg), a crossleg along
 * the rim, back through the datum to the rim on the other side (2nd leg), and so on: 9 legs of one radius each, three
 * triangles, ending at the datum. The second search (dashed in the figure) is the same pattern turned 30° to the right.
 */
export function sectorSearch(o: { R: number; course: number; turn?: 1 | -1; firstN?: number; prefix?: string }): SarLeg[] {
    const t = o.turn ?? 1;
    const n0 = o.firstN ?? 1;
    const pre = o.prefix ?? '';
    // [course offset from the first leg, name]; after "1st leg" and each crossleg the unit turns 120°, through the datum it does not
    const plan: [number, string][] = [
        [0, '1st leg'],
        [120, '1st crossleg'],
        [240, '2nd leg, to the datum'],
        [240, '2nd leg, from the datum'],
        [0, '2nd crossleg'],
        [120, '3rd leg, to the datum'],
        [120, '3rd leg, from the datum'],
        [240, '3rd crossleg'],
        [0, 'Back to the datum'],
    ];
    const out: SarLeg[] = [];
    let p: XY = { x: 0, y: 0 };
    plan.forEach(([off, name], i) => {
        const l = leg(n0 + i, pre + name, name.includes('crossleg') ? 'cross' : 'search', p, o.course + off * t, o.R);
        out.push(l);
        p = l.to;
    });
    // the last leg ends exactly at the datum (round-off)
    out[out.length - 1].to = { x: 0, y: 0 };
    return out;
}

/**
 * Track line search. Return (TSR): "along one side of the track line and return in the opposite direction on the other
 * side", S/2 either side of the track (IAMSAR figure). Non-return (TSN): "along the intended track and once on each side,
 * then search facility continues on its way", the sides S off the track. `side` 1 = the first offset is to the right
 * (starboard) of the missing craft's course, as in IAMSAR's figures; -1 = left.
 */
export function trackLine(o: { L: number; course: number; S: number; ret: boolean; side?: 1 | -1 }): SarLeg[] {
    const s = o.side ?? 1;
    const v = dirOf(o.course + 90 * s);
    if (o.ret) {
        const a = leg(1, 'Leg 1, along one side of the track', 'search', add({ x: 0, y: 0 }, v, o.S / 2), o.course, o.L);
        const b = leg(2, 'Cross the track', 'cross', a.to, o.course - 90 * s, o.S);
        const c = leg(3, 'Leg 2, back on the other side', 'search', b.to, o.course + 180, o.L);
        return [a, b, c];
    }
    const a = leg(1, 'Leg 1, on the track', 'search', { x: 0, y: 0 }, o.course, o.L);
    const b = leg(2, 'Out to one side', 'cross', a.to, o.course + 90 * s, o.S);
    const c = leg(3, 'Leg 2, back along one side', 'search', b.to, o.course + 180, o.L);
    const d = leg(4, 'Across to the other side', 'cross', c.to, o.course - 90 * s, 2 * o.S);
    const e = leg(5, 'Leg 3, on along the other side', 'search', d.to, o.course, o.L);
    return [a, b, c, d, e];
}

/**
 * Parallel track (sweep) search in one rectangle (PS). IAMSAR Vol. III: "The commence search point is in one corner of the
 * sub-area, one-half track space inside the rectangle from each of the two sides forming the corner"; "Search legs are
 * parallel to each other and to the long sides of the sub-area." `course` = direction of the first leg, `creep` 1 = the
 * legs move on to the right of it, -1 = to the left. `along` = length of the area in the leg direction, `across` = width.
 */
export function parallelSweep(o: { centre?: XY; along: number; across: number; course: number; creep?: 1 | -1; S: number; firstN?: number }): { legs: SarLeg[]; tracks: number; area: XY[] } {
    const c0 = o.centre ?? { x: 0, y: 0 };
    const cr = o.creep ?? 1;
    const u = dirOf(o.course);
    const v = dirOf(o.course + 90 * cr);
    const tracks = Math.max(1, Math.round(o.across / o.S));
    const legLen = Math.max(0.1, o.along - o.S);
    let p = add(add(c0, u, -(o.along / 2 - o.S / 2)), v, -(o.across / 2 - o.S / 2));
    const out: SarLeg[] = [];
    let n = o.firstN ?? 1;
    for (let k = 0; k < tracks; k++) {
        const l = leg(n++, `Search leg ${k + 1}`, 'search', p, o.course + (k % 2 ? 180 : 0), legLen);
        out.push(l);
        p = l.to;
        if (k < tracks - 1) {
            const x = leg(n++, 'Cross leg', 'cross', p, o.course + 90 * cr, o.S);
            out.push(x);
            p = x.to;
        }
    }
    const lo = -o.across / 2;
    const area = rect(c0, o.course, -o.along / 2, o.along / 2, cr > 0 ? lo : -lo - tracks * o.S, cr > 0 ? lo + tracks * o.S : -lo);
    return { legs: out, tracks, area };
}

/**
 * Where each ship's first track is in IAMSAR's multi-ship parallel track patterns (Vol. III figures "PATTERN 2" to
 * "PATTERN 5": 2, 3, 4, 5 or more ships). Offset in track spaces, + = to the right of the direction of the legs (the
 * direction of drift in the figures); `creep` = which way that ship moves on after each leg; `legs` = legs drawn per ship.
 */
export function iamsarShipTracks(ships: number): { offset: number; creep: 1 | -1 | 0 }[] {
    if (ships === 2)
        return [
            { offset: 0.5, creep: 1 },
            { offset: -0.5, creep: -1 },
        ];
    if (ships === 3)
        return [
            { offset: 0, creep: 1 },
            { offset: -1, creep: -1 },
            { offset: 2, creep: 1 },
        ];
    if (ships === 4)
        return [
            { offset: 0.5, creep: 1 },
            { offset: -0.5, creep: -1 },
            { offset: 2.5, creep: 1 },
            { offset: -2.5, creep: -1 },
        ];
    // 5 or more: track 1 on the datum, 2 to the left, 3 to the right, 4 further left … in line abreast, no turns drawn
    return Array.from({ length: Math.max(1, ships) }, (_, i) => ({ offset: i === 0 ? 0 : i % 2 ? -(i + 1) / 2 : i / 2, creep: 0 as const }));
}

/** Legs per ship in IAMSAR's figures: 2 ships go on outward (as many legs as wanted), 3 and 4 ships one leg out and one back, 5+ one leg */
export function iamsarLegsPerShip(ships: number, wanted: number): number {
    if (ships === 2) return Math.max(1, wanted);
    if (ships === 3 || ships === 4) return 2;
    return 1;
}

/** Each ship's legs in IAMSAR's multi-ship parallel track pattern, around the datum (legs of length L, the datum in the middle of them) */
export function multiShipParallel(o: { ships: number; S: number; L: number; course: number; legs: number }): { units: SarLeg[][]; area: XY[] } {
    const u = dirOf(o.course);
    const v = dirOf(o.course + 90);
    const per = iamsarLegsPerShip(o.ships, o.legs);
    const lines: number[] = [];
    const units = iamsarShipTracks(o.ships).map(t => {
        let p = add(add({ x: 0, y: 0 }, u, -o.L / 2), v, t.offset * o.S);
        let off = t.offset;
        const out: SarLeg[] = [];
        let n = 1;
        for (let k = 0; k < per; k++) {
            const l = leg(n++, `Search leg ${k + 1}`, 'search', p, o.course + (k % 2 ? 180 : 0), o.L);
            out.push(l);
            lines.push(off);
            p = l.to;
            if (k < per - 1 && t.creep) {
                const x = leg(n++, 'Cross leg', 'cross', p, o.course + 90 * t.creep, o.S);
                out.push(x);
                p = x.to;
                off += t.creep;
            }
        }
        return out;
    });
    const area = rect({ x: 0, y: 0 }, o.course, -o.L / 2, o.L / 2, Math.min(...lines) * o.S - o.S / 2, Math.max(...lines) * o.S + o.S / 2);
    return { units, area };
}

/**
 * Several ships, each in its own sub-area (IAMSAR Vol. III: a large area "divided into sub-areas for assignment to
 * individual search facilities on-scene at the same time"): the area is cut into equal strips side by side, each ship
 * a parallel track search in its strip, all starting at the same end and moving on the same way.
 */
export function subAreaParallel(o: { ships: number; S: number; along: number; across: number; course: number; creep?: 1 | -1 }): { units: SarLeg[][]; areas: XY[][]; area: XY[] } {
    const cr = o.creep ?? 1;
    const w = o.across / o.ships;
    const v = dirOf(o.course + 90 * cr);
    const units: SarLeg[][] = [];
    const areas: XY[][] = [];
    for (let i = 0; i < o.ships; i++) {
        const centre = fix(add({ x: 0, y: 0 }, v, -o.across / 2 + w * (i + 0.5)));
        const r = parallelSweep({ centre, along: o.along, across: w, course: o.course, creep: cr, S: o.S });
        units.push(r.legs);
        areas.push(r.area);
    }
    return { units, areas, area: rect({ x: 0, y: 0 }, o.course, -o.along / 2, o.along / 2, -o.across / 2, o.across / 2) };
}

/**
 * Creeping line search (CS): a parallel track search whose legs run across the area while it creeps along its length
 * (see the notes: IAMSAR Vol. III 2019 lists the name only; the geometry is that of the parallel track search).
 * `course` = direction of creep, `length` along it, `width` across it (the legs); `firstLeg` -1 = first leg to the left.
 */
export function creepingLine(o: { length: number; width: number; course: number; S: number; firstLeg?: 1 | -1 }): { legs: SarLeg[]; tracks: number; area: XY[] } {
    const f = o.firstLeg ?? -1;
    return parallelSweep({ along: o.width, across: o.length, course: o.course + 90 * f, creep: (-f as 1 | -1), S: o.S });
}

/** IAMSAR Vol. III, CSC: Vs = (S × Va) / (L + S): ship's speed (kn) from the aircraft's track spacing S, speed Va and leg length L */
export const cscShipSpeed = (S: number, Va: number, L: number): number => (S * Va) / (L + S);

/**
 * Co-ordinated vessel-aircraft search (CSC). IAMSAR Vol. III: "The aircraft does most of the searching, while the ship
 * steams along a course at a speed as directed by the OSC so that the aircraft can use it as a navigational checkpoint";
 * Vs = (S × Va)/(L + S). As in IAMSAR's figure the ship steams along the middle of the area and both start together at
 * the commence search point: the aircraft flies half a leg out to the side, a crossleg, then full legs across the ship's
 * track. With that start the aircraft passes over the ship in the middle of every leg.
 */
export function coordinatedSearch(o: { S: number; Va: number; L: number; course: number; legs: number; firstSide?: 1 | -1 }): { ship: SarLeg[]; aircraft: SarLeg[]; Vs: number; hours: number; area: XY[] } {
    const side = o.firstSide ?? -1;
    const Vs = cscShipSpeed(o.S, o.Va, o.L);
    const u = dirOf(o.course);
    // the ship starts so that the datum is in the middle of its run
    const runNm = (o.legs + 0.5) * o.S;
    const start = fix(add({ x: 0, y: 0 }, u, -runNm / 2));
    const out: SarLeg[] = [];
    let n = 1;
    let p = start;
    const push = (name: string, kind: SarLeg['kind'], c: number, nm: number) => {
        const l = leg(n++, name, kind, p, c, nm);
        out.push(l);
        p = l.to;
    };
    push('Half leg out to the side', 'search', o.course + 90 * side, o.L / 2);
    for (let k = 0; k < o.legs; k++) {
        push('Cross leg', 'cross', o.course, o.S);
        push(`Search leg ${k + 1}`, 'search', o.course + 90 * (k % 2 ? side : -side), o.L);
    }
    const nmAir = out.reduce((s, l) => s + l.nm, 0);
    const hours = nmAir / o.Va;
    const ship = [leg(1, 'Steady course and speed (the aircraft\'s checkpoint)', 'search', start, o.course, Vs * hours)];
    const area = rect(start, o.course, o.S / 2, (o.legs + 0.5) * o.S, -(o.L / 2 + o.S / 2), o.L / 2 + o.S / 2);
    return { ship, aircraft: out, Vs, hours, area };
}

/**
 * Radar search (IAMSAR Vol. III: "No prescribed pattern has been provided for this contingency. The OSC should normally
 * direct ships to proceed in 'loose line abreast', maintaining a track spacing between ships of the expected detection
 * range multiplied by 1.5."): the ships abreast, centred on the datum, one leg of length L.
 */
export function radarLineAbreast(o: { ships: number; detectNm: number; L: number; course: number }): { units: SarLeg[][]; spacing: number; area: XY[] } {
    const D = 1.5 * o.detectNm;
    const u = dirOf(o.course);
    const v = dirOf(o.course + 90);
    const units = Array.from({ length: o.ships }, (_, i) => {
        const off = (i - (o.ships - 1) / 2) * D;
        return [leg(1, 'Line abreast', 'search', add(add({ x: 0, y: 0 }, u, -o.L / 2), v, off), o.course, o.L)];
    });
    const half = ((o.ships - 1) / 2) * D + D / 2;
    return { units, spacing: D, area: rect({ x: 0, y: 0 }, o.course, -o.L / 2, o.L / 2, -half, half) };
}

/** A circle round the datum (sector search area) */
export function circleXY(R: number, n = 48): XY[] {
    return Array.from({ length: n }, (_, i) => fix({ x: R * Math.sin((i * 2 * Math.PI) / n), y: R * Math.cos((i * 2 * Math.PI) / n) }));
}

/** Bounding square of legs, widened by S/2 (the strip a unit searches either side of its track) */
export function boxOf(legs: SarLeg[], margin: number): XY[] {
    const xs = legs.flatMap(l => [l.from.x, l.to.x]);
    const ys = legs.flatMap(l => [l.from.y, l.to.y]);
    const [x0, x1, y0, y1] = [Math.min(...xs) - margin, Math.max(...xs) + margin, Math.min(...ys) - margin, Math.max(...ys) + margin];
    return [fix({ x: x0, y: y0 }), fix({ x: x1, y: y0 }), fix({ x: x1, y: y1 }), fix({ x: x0, y: y1 })];
}

// ---------------- IAMSAR tables (MSC.1/Circ.1594 annex pages 245-248, 253, 263) ----------------

/** Search area (IAMSAR Vol. III "Search area (A)"): A = S × V × T per craft, At = sum, R = √At / 2; "if the search must commence immediately, assume R = 10 NM" */
export function searchRadius(units: { S: number; V: number; T: number }[]): { A: number; R: number } {
    const A = units.reduce((s, u) => s + u.S * u.V * u.T, 0);
    return { A, R: Math.sqrt(A) / 2 };
}
export const IMMEDIATE_RADIUS_NM = 10;

/** Visibility columns (NM) of the merchant-vessel sweep width table */
export const SW_VIS_SHIP = [3, 5, 10, 15, 20];
/** Visibility columns (NM) of the helicopter and fixed-wing aircraft tables (the last one is "> 20") */
export const SW_VIS_AIR = [1, 5, 20];

export type SwUnit = 'ship' | 'helicopter' | 'fixedwing';
export interface SwObject {
    id: string;
    label: string;
    /** Which weather correction column: person in the water, liferaft, or none given by IAMSAR (boats) */
    fw: 'piw' | 'raft' | null;
    /** Uncorrected sweep width, NM, per visibility column */
    ship: number[] | null;
    helicopter: number[] | null;
    fixedwing: number[] | null;
}

// Uncorrected sweep widths WU in NM (the tables give km (NM); the NM figures are used). Merchant vessels: 3/5/10/15/20 NM
// visibility; helicopters and fixed-wing aircraft: 1/5/>20 NM. Where a table has no such object: null.
// [id, label, weather correction column, merchant vessel, helicopter, fixed-wing aircraft]
const SW_ROWS: [string, string, SwObject['fw'], number[] | null, number[] | null, number[] | null][] = [
    ['piw', 'Person in the water', 'piw', [0.4, 0.5, 0.6, 0.7, 0.7], [0.0, 0.1, 0.1], [0.0, 0.1, 0.1]],
    ['raft4', '4-person liferaft', 'raft', [2.3, 3.2, 4.2, 4.9, 5.5], [0.5, 1.7, 2.9], [0.3, 1.3, 2.3]],
    ['raft6', '6-person liferaft', 'raft', [2.5, 3.6, 5.0, 6.2, 6.9], null, null],
    ['raft8', '8-person liferaft', 'raft', null, [0.5, 2.1, 3.8], [0.4, 1.7, 3.0]],
    ['raft15', '15-person liferaft', 'raft', [2.6, 4.0, 5.1, 6.4, 7.3], [0.6, 2.4, 4.5], [0.4, 2.0, 3.7]],
    ['raft25', '25-person liferaft', 'raft', [2.7, 4.2, 5.2, 6.5, 7.5], [0.6, 2.8, 5.7], [0.4, 2.3, 4.7]],
    ['boat5', 'Boat under 5 m (17 ft)', null, [1.1, 1.4, 1.9, 2.1, 2.3], [0.5, 1.6, 2.5], [0.4, 1.3, 2.0]],
    ['boat6', 'Boat 6 m (20 ft)', null, null, [0.7, 3.0, 5.9], [0.5, 2.5, 5.0]],
    ['boat7', 'Boat 7 m (23 ft)', null, [2.0, 2.9, 4.3, 5.2, 5.8], null, null],
    ['boat10', 'Boat 10 m (33 ft)', null, null, [0.7, 3.9, 9.1], [0.5, 3.4, 7.8]],
    ['boat12', 'Boat 12 m (40 ft)', null, [2.8, 4.5, 7.6, 9.4, 11.6], null, null],
    ['boat24', 'Boat 24 m (79-80 ft)', null, [3.2, 5.6, 10.7, 14.7, 18.1], [0.8, 5.7, 18.5], [0.6, 5.1, 16.7]],
];
export const SW_OBJECTS: SwObject[] = SW_ROWS.map(([id, label, fw, ship, helicopter, fixedwing]) => ({ id, label, fw, ship, helicopter, fixedwing }));

/** Weather correction factors fw "for all types of search units": winds 0-15 kt or seas 0-1 m; 15-25 kt or 1-1.5 m; > 25 kt or > 1.5 m */
export const FW_TABLE = { piw: [1.0, 0.5, 0.25], raft: [1.0, 0.9, 0.6] } as const;

/** Which line of the weather correction table: the worse of wind and sea decides */
export function fwRow(windKn: number | null, seaM: number | null): 0 | 1 | 2 {
    const w = windKn ?? 0;
    const s = seaM ?? 0;
    return w > 25 || s > 1.5 ? 2 : w > 15 || s > 1 ? 1 : 0;
}

/**
 * Corrected sweep width WC = WU × fw (IAMSAR Vol. III), from the table column at or below the visibility (no
 * interpolation: IAMSAR does not say it may be used for these tables). Null with the reason when the tables cannot give it.
 */
export function sweepWidth(o: { unit: SwUnit; object: string; visNm: number; windKn: number | null; seaM: number | null; fwOwn?: number | null; other?: number | null }): { wu: number; fw: number; fwHow: string; wc: number; col: string } | { why: string } {
    const obj = SW_OBJECTS.find(x => x.id === o.object);
    if (!obj) return { why: 'search object not in the IAMSAR tables' };
    const row = obj[o.unit];
    if (!row) return { why: `IAMSAR's ${o.unit === 'ship' ? 'merchant-vessel' : o.unit === 'helicopter' ? 'helicopter' : 'fixed-wing aircraft'} table has no ${obj.label.toLowerCase()}` };
    const cols = o.unit === 'ship' ? SW_VIS_SHIP : SW_VIS_AIR;
    let i = -1;
    for (let k = 0; k < cols.length; k++) if (o.visNm >= cols[k]) i = k;
    if (i < 0) return { why: `visibility under ${cols[0]} NM is below the IAMSAR table: ask the SMC for the track spacing` };
    let fw: number;
    let fwHow: string;
    const r = fwRow(o.windKn, o.seaM);
    if (o.fwOwn != null && isFinite(o.fwOwn)) {
        fw = o.fwOwn;
        fwHow = 'your figure';
    } else if (obj.fw) {
        fw = FW_TABLE[obj.fw][r];
        fwHow = `IAMSAR weather correction, ${['winds 0-15 kt / seas 0-1 m', 'winds 15-25 kt / seas 1-1.5 m', 'winds over 25 kt / seas over 1.5 m'][r]}`;
    } else {
        fw = 1;
        fwHow = 'IAMSAR gives weather correction factors for persons in the water and liferafts only: none applied, type your own';
    }
    const other = o.other != null && isFinite(o.other) && o.other > 0 ? o.other : 1;
    const wu = row[i];
    const col = i === cols.length - 1 && o.unit !== 'ship' ? `> ${cols[i]} NM` : `${cols[i]} NM`;
    return { wu, fw, fwHow, wc: Math.round(wu * fw * other * 100) / 100, col };
}

/** Radar detection ranges for ship radar (IAMSAR Vol. III radar search table), NM, scanner height 15 m / 30 m */
export const RADAR_RANGES: { id: string; label: string; h15: number; h30: number }[] = [
    { id: 'gt10000', label: '10,000 gt ship', h15: 13.0, h30: 18.0 },
    { id: 'gt1000', label: '1,000 gt ship', h15: 6.0, h30: 8.4 },
    { id: 'gt200', label: '200 gt ship', h15: 5.5, h30: 7.7 },
    { id: 'boat9', label: '9 m boat', h15: 1.9, h30: 2.7 },
];

// ---------------- leeway and the datum's drift ----------------

/**
 * Leeway of the search object as a share of the wind speed. Liferafts: read off IAMSAR Vol. III's "Liferaft leeway" graph
 * (MSC.1/Circ.1594 annex page 245, straight lines from 0 to 32 kn of wind; the slopes measured on the graph, so ± about
 * 0.002). Persons in the water: "Persons in the water (PIW) have no leeway". Leeway direction: downwind.
 */
export const LEEWAY_OBJECTS: { id: string; label: string; k: number | null }[] = [
    { id: 'piw', label: 'Person in the water (no leeway, IAMSAR)', k: 0 },
    { id: 'raft', label: 'Liferaft without drogue', k: 0.071 },
    { id: 'raft-ballast', label: 'Liferaft with improved ballast system', k: 0.045 },
    { id: 'raft-drogue', label: 'Liferaft with drogue', k: 0.033 },
    { id: 'raft-drogue-open', label: 'Liferaft with drogue, canopy not deployed', k: 0.024 },
    { id: 'own', label: 'Other object: type the leeway (% of the wind)', k: null },
];
/** The wind speed up to which IAMSAR's liferaft graph is drawn */
export const LEEWAY_GRAPH_MAX_KN = 32;

export interface SarWx {
    /** Wind speed kn and where it comes FROM, °T */
    windKn: number | null;
    windDir: number | null;
    /** Total water current: speed kn and set (flows TOWARDS, °T) */
    cur: { kn: number; set: number } | null;
}

/** IAMSAR Vol. III: "drift direction and speed is the vector sum of leeway and total water current"; leeway downwind */
export function datumDriftVel(wx: SarWx, k: number): { kn: number; toward: number; leeKn: number; leeToward: number | null } {
    const lee = wx.windKn != null && wx.windDir != null ? wx.windKn * k : 0;
    const leeTo = wx.windDir != null ? norm360(wx.windDir + 180) : null;
    let e = leeTo != null ? lee * Math.sin(leeTo * D2R) : 0;
    let n = leeTo != null ? lee * Math.cos(leeTo * D2R) : 0;
    if (wx.cur) {
        e += wx.cur.kn * Math.sin(wx.cur.set * D2R);
        n += wx.cur.kn * Math.cos(wx.cur.set * D2R);
    }
    return { kn: Math.hypot(e, n), toward: norm360(Math.atan2(e, n) / D2R), leeKn: lee, leeToward: leeTo };
}

export interface DatumPoint extends LatLon {
    t: number;
    kn: number;
    toward: number;
}

/**
 * The datum moved with the drift (IAMSAR Vol. III: "drift distance is drift speed multiplied by the time interval … datum
 * position is found by moving from the incident position … the drift distance in the drift direction"), in steps of
 * `stepMin` with the weather where the datum is at each step. Stops (missing = true) where there is no weather.
 */
export function driftDatum(start: LatLon & { t: number }, until: number, wxAt: (p: LatLon, t: number) => SarWx | null, k: number, stepMin = 10): { pts: DatumPoint[]; missing: boolean } {
    const step = stepMin * 60e3;
    const pts: DatumPoint[] = [];
    let p: LatLon = { lat: start.lat, lon: start.lon };
    let t = start.t;
    if (until <= t) {
        const w = wxAt(p, t);
        const v = w ? datumDriftVel(w, k) : { kn: 0, toward: 0 };
        return { pts: [{ ...p, t, kn: v.kn, toward: v.toward }], missing: !w };
    }
    while (t < until) {
        const w = wxAt(p, t);
        if (!w) {
            pts.push({ ...p, t, kn: 0, toward: 0 });
            return { pts, missing: true };
        }
        const v = datumDriftVel(w, k);
        pts.push({ ...p, t, kn: v.kn, toward: v.toward });
        const dt = Math.min(step, until - t);
        p = rhumbDirect(p, v.toward, (v.kn * dt) / 3600e3);
        t += dt;
    }
    const w = wxAt(p, t);
    const v = w ? datumDriftVel(w, k) : pts[pts.length - 1];
    pts.push({ ...p, t, kn: v.kn, toward: v.toward });
    return { pts, missing: false };
}

/** Position on a time-stamped track (linear between points), or the end points outside it */
export function datumAt(pts: DatumPoint[], t: number): DatumPoint | null {
    if (!pts.length) return null;
    if (t <= pts[0].t) return pts[0];
    for (let i = 1; i < pts.length; i++) {
        if (t <= pts[i].t) {
            const a = pts[i - 1];
            const b = pts[i];
            const f = (t - a.t) / (b.t - a.t || 1);
            return { lat: a.lat + (b.lat - a.lat) * f, lon: a.lon + (b.lon - a.lon) * f, t, kn: b.kn, toward: b.toward };
        }
    }
    return pts[pts.length - 1];
}

// ---------------- turning the flat pattern into positions and times ----------------

export interface PlacedLeg extends SarLeg {
    a: LatLon;
    b: LatLon;
    /** UTC ms at the start / end of the leg */
    t0: number;
    t1: number;
}
export interface PlacedUnit extends Omit<SarUnit, 'legs'> {
    color: string;
    /** What the unit is in the pattern ("Ship 1 (own ship)", "Aircraft"); `label` is the name typed in, else this */
    role: string;
    /** Name and call sign typed in (owner, 2026-12-01: "an option to add the name of the craft") */
    name: string;
    call: string;
    start: LatLon & { t: number };
    legs: PlacedLeg[];
    end: LatLon & { t: number };
    totalNm: number;
    hours: number;
}

/** Position of a point given flat, nm east / north of the datum (rhumb line from the datum) */
export function toLatLon(datum: LatLon, p: XY): LatLon {
    const d = Math.hypot(p.x, p.y);
    if (d < 1e-9) return { lat: datum.lat, lon: datum.lon };
    return rhumbDirect(datum, norm360(Math.atan2(p.x, p.y) / D2R), d);
}

/**
 * Each unit's legs as positions and UTC times: the start (commence search point) from the datum, then every leg sailed
 * as a rhumb line at its course and distance, at the unit's speed from the commence search time. `shift(t)` (optional)
 * moves each point by the water's movement from the start (DR navigation, see IAMSAR: "DR navigation will minimize
 * pattern distortion relative to the search object"), as a course and distance.
 */
export function placeUnits(g: SarGeom, datum: LatLon, cst: number, colors: string[], shift?: (t: number) => { course: number; nm: number } | null): PlacedUnit[] {
    const mv = (p: LatLon, t: number): LatLon => {
        const s = shift?.(t);
        return s && s.nm > 1e-6 ? rhumbDirect(p, s.course, s.nm) : p;
    };
    return g.units.map((u, i) => {
        const startBase = toLatLon(datum, u.legs[0]?.from ?? { x: 0, y: 0 });
        let base = startBase;
        let t = cst;
        const legs: PlacedLeg[] = [];
        for (const l of u.legs) {
            const next = rhumbDirect(base, l.course, l.nm);
            const t1 = t + (l.nm / u.speedKn) * 3600e3;
            legs.push({ ...l, a: mv(base, t), b: mv(next, t1), t0: t, t1 });
            base = next;
            t = t1;
        }
        const totalNm = u.legs.reduce((s, l) => s + l.nm, 0);
        const start = { ...(legs[0]?.a ?? startBase), t: cst };
        const end = { ...(legs[legs.length - 1]?.b ?? startBase), t };
        return { id: u.id, label: u.label, role: u.label, name: '', call: '', kind: u.kind, speedKn: u.speedKn, color: colors[i % colors.length], start, legs, end, totalNm, hours: totalNm / u.speedKn };
    });
}

/** Course and distance between two positions (for the table and checks) */
export const between = (a: LatLon, b: LatLon) => rhumbInverse(a, b);

// ---------------- one entry point: the inputs on the screen → the pattern ----------------

export interface SarInputs {
    pattern: SarPatternId;
    /** Track spacing S, NM */
    S: number;
    /** Search speed of the ship(s), kn (IAMSAR: several ships at the same speed, normally the maximum speed of the slowest) */
    speedKn: number;
    /** First course / orientation, °T (SS: first leg; VS: first leg; TS: course of the missing craft; PS: first leg; CS / CSC / radar: direction of creep) */
    course: number;
    /** 1 = turns / creep to the right (starboard), -1 = to the left */
    turn: 1 | -1;
    /** SS: number of legs */
    ssLegs: number;
    /** VS: radius, NM; second search turned 30° (1 right, -1 left) or none (0); an aircraft searching the same circle too */
    vsR: number;
    vsSecond: 0 | 1 | -1;
    vsAircraft: boolean;
    vsAirR: number;
    /** TS: length of the missing craft's track searched, NM */
    tsL: number;
    /** PS / CS: area size, NM (PS: along the legs × across them; CS: along the creep × across it) */
    areaAlong: number;
    areaAcross: number;
    /** Number of ships (PS and radar search) */
    ships: number;
    /** PS with several ships: IAMSAR's patterns round the datum, or each ship its own sub-area */
    multi: 'iamsar' | 'subareas';
    /** PS IAMSAR pattern: leg length, NM, and legs per ship (2 ships) */
    msL: number;
    msLegs: number;
    /** Aircraft (CSC, VS with aircraft): speed (TAS), kn, its track spacing, NM, leg length, NM, legs */
    airKn: number;
    airS: number;
    airL: number;
    airLegs: number;
    /** Radar search: expected detection range, NM, leg length, NM */
    rdNm: number;
    rdL: number;
}

export const defaultSarInputs = (): SarInputs => ({
    pattern: 'SS',
    S: 1,
    speedKn: 10,
    course: 0,
    turn: 1,
    ssLegs: 12,
    vsR: 2,
    vsSecond: 1,
    vsAircraft: false,
    vsAirR: 5,
    tsL: 20,
    areaAlong: 20,
    areaAcross: 20,
    ships: 1,
    multi: 'iamsar',
    msL: 20,
    msLegs: 3,
    airKn: 120,
    airS: 2,
    airL: 20,
    airLegs: 10,
    rdNm: 6,
    rdL: 20,
});

const pos = (v: number, min: number, max: number, dflt: number) => (isFinite(v) && v >= min ? Math.min(v, max) : dflt);

/** The pattern for the inputs, with what the user must know. Numbers out of range are brought back and said. */
export function buildSar(inp: SarInputs): SarGeom {
    const warnings: string[] = [];
    const info: string[] = [];
    const S = pos(inp.S, 0.05, 50, 1);
    if (S !== inp.S) warnings.push(`Track spacing ${inp.S} NM is not usable: ${S} NM used.`);
    const V = pos(inp.speedKn, 0.5, 60, 10);
    const c = norm360(isFinite(inp.course) ? inp.course : 0);
    const t: 1 | -1 = inp.turn === -1 ? -1 : 1;
    const ship = (i: number, legs: SarLeg[], label?: string): SarUnit => ({ id: `ship${i + 1}`, label: label ?? (i === 0 ? 'Ship 1 (own ship)' : `Ship ${i + 1}`), kind: 'ship', speedKn: V, legs });
    switch (inp.pattern) {
        case 'SS': {
            const n = Math.round(pos(inp.ssLegs, 2, 60, 12));
            const legs = expandingSquare({ S, course: c, legs: n, turn: t });
            info.push(`${n} legs, the longest ${Math.ceil(n / 2) * S} NM; turns of 90° to ${t > 0 ? 'starboard (as in IAMSAR\'s figure)' : 'port'}.`);
            return { pattern: 'SS', units: [ship(0, legs)], area: boxOf(legs, S / 2), warnings, info };
        }
        case 'VS': {
            const R = pos(inp.vsR, 0.2, 40, 2);
            if (R < 2 || R > 5) warnings.push(`IAMSAR: for vessels the sector radius is usually between 2 NM and 5 NM (${R} NM set).`);
            let legs = sectorSearch({ R, course: c, turn: t });
            if (inp.vsSecond) legs = legs.concat(sectorSearch({ R, course: c + 30 * inp.vsSecond, turn: t, firstN: 10, prefix: 'Second search: ' }));
            info.push(`Radius ${R} NM; ${inp.vsSecond ? 18 : 9} legs of ${R} NM; turns of 120° to ${t > 0 ? 'starboard (IAMSAR: "normally turned to starboard")' : 'port'}${inp.vsSecond ? `; second search turned 30° to the ${inp.vsSecond > 0 ? 'right (as in IAMSAR\'s figure)' : 'left'}` : ''}.`);
            const units = [ship(0, legs)];
            if (inp.vsAircraft) {
                const Ra = pos(inp.vsAirR, 0.5, 60, 5);
                if (Ra < 5 || Ra > 20) warnings.push(`IAMSAR: for aircraft the sector radius is usually between 5 NM and 20 NM (${Ra} NM set).`);
                units.push({ id: 'air1', label: 'Aircraft', kind: 'aircraft', speedKn: pos(inp.airKn, 20, 400, 120), legs: sectorSearch({ R: Ra, course: c, turn: t }) });
                info.push('IAMSAR: "An aircraft and a vessel may be used together to perform independent sector searches of the same area."');
            }
            return { pattern: 'VS', units, area: circleXY(Math.max(R, inp.vsAircraft ? pos(inp.vsAirR, 0.5, 60, 5) : 0)), warnings, info };
        }
        case 'TSR':
        case 'TSN': {
            const L = pos(inp.tsL, 0.5, 2000, 20);
            const ret = inp.pattern === 'TSR';
            const legs = trackLine({ L, course: c, S, ret, side: t });
            const w = ret ? S : 1.5 * S;
            return { pattern: inp.pattern, units: [ship(0, legs)], area: rect({ x: 0, y: 0 }, c, 0, L, -w, w), warnings, info: [`Along ${L} NM of the missing craft's track from the datum on ${String(Math.round(c)).padStart(3, '0')}°, sides ${ret ? 'S/2' : 'S'} off the track, first to ${t > 0 ? 'starboard' : 'port'}.`] };
        }
        case 'PS': {
            const n = Math.round(pos(inp.ships, 1, 8, 1));
            if (n === 1) {
                const r = parallelSweep({ along: pos(inp.areaAlong, 0.5, 500, 20), across: pos(inp.areaAcross, 0.2, 500, 20), course: c, creep: t, S });
                if (Math.abs(inp.areaAcross / S - r.tracks) > 0.01) info.push(`The width is not a whole number of track spaces: ${r.tracks} legs cover ${(r.tracks * S).toFixed(1)} NM.`);
                info.push(`${r.tracks} search legs of ${Math.max(0.1, inp.areaAlong - S).toFixed(1)} NM; commence search point S/2 inside the corner.`);
                return { pattern: 'PS', units: [ship(0, r.legs)], area: r.area, warnings, info };
            }
            if (inp.multi === 'subareas') {
                const r = subAreaParallel({ ships: n, S, along: pos(inp.areaAlong, 0.5, 500, 20), across: pos(inp.areaAcross, 0.2, 500, 20), course: c, creep: t });
                const w = inp.areaAcross / n;
                if (w < S) warnings.push(`Each sub-area is ${w.toFixed(1)} NM wide, less than one track space: fewer ships or a wider area.`);
                info.push(`${n} sub-areas side by side, each ${w.toFixed(1)} NM wide; every ship starts S/2 inside its own corner and moves on the same way.`);
                return { pattern: 'PS', units: r.units.map((l, i) => ship(i, l)), area: r.area, warnings, info };
            }
            const r = multiShipParallel({ ships: n, S, L: pos(inp.msL, 0.5, 500, 20), course: c, legs: Math.round(pos(inp.msLegs, 1, 20, 3)) });
            info.push(`IAMSAR "PATTERN ${Math.min(n, 5)}" (${n >= 5 ? '5 or more' : n} ships): ships S apart, legs along ${String(Math.round(c)).padStart(3, '0')}° (in IAMSAR's figures the direction of drift); ${n === 2 ? 'each ship moves outward after each leg' : n <= 4 ? 'one leg out and one back per ship, as in the figure' : 'one leg in line abreast, as in the figure'}. The datum is put in the middle of the legs.`);
            return { pattern: 'PS', units: r.units.map((l, i) => ship(i, l)), area: r.area, warnings, info };
        }
        case 'CS': {
            const r = creepingLine({ length: pos(inp.areaAlong, 0.5, 500, 20), width: pos(inp.areaAcross, 0.5, 500, 20), course: c, S, firstLeg: (-t as 1 | -1) });
            info.push(`${r.tracks} legs across the area, creeping ${String(Math.round(c)).padStart(3, '0')}°; first leg to the ${t > 0 ? 'left' : 'right'} of the creep.`);
            return { pattern: 'CS', units: [ship(0, r.legs)], area: r.area, warnings, info };
        }
        case 'CSC': {
            const Va = pos(inp.airKn, 20, 400, 120);
            const aS = pos(inp.airS, 0.1, 30, 2);
            const aL = pos(inp.airL, 1, 200, 20);
            const r = coordinatedSearch({ S: aS, Va, L: aL, course: c, legs: Math.round(pos(inp.airLegs, 1, 60, 10)), firstSide: (-t as 1 | -1) });
            info.push(`Ship's speed Vs = (S × Va) / (L + S) = (${aS} × ${Va}) / (${aL} + ${aS}) = ${r.Vs.toFixed(1)} kn, steady on ${String(Math.round(c)).padStart(3, '0')}°.`);
            if (r.Vs > V) warnings.push(`The ship would need ${r.Vs.toFixed(1)} kn, more than the search speed of ${V} kn: longer aircraft legs (L at least ${Math.ceil(((aS * Va) / V - aS) * 10) / 10} NM), or a smaller track spacing.`);
            return {
                pattern: 'CSC',
                units: [
                    { id: 'ship1', label: 'Ship 1 (own ship)', kind: 'ship', speedKn: r.Vs, legs: r.ship },
                    { id: 'air1', label: 'Aircraft', kind: 'aircraft', speedKn: Va, legs: r.aircraft },
                ],
                area: r.area,
                warnings,
                info,
            };
        }
        case 'RS': {
            const n = Math.round(pos(inp.ships, 1, 8, 1));
            const r = radarLineAbreast({ ships: n, detectNm: pos(inp.rdNm, 0.2, 40, 6), L: pos(inp.rdL, 0.5, 500, 20), course: c });
            info.push(`${n} ship${n > 1 ? 's' : ''} ${r.spacing.toFixed(1)} NM apart (1.5 × the detection range of ${inp.rdNm} NM).`);
            if (n < 2) warnings.push('IAMSAR describes the radar search for several assisting ships.');
            return { pattern: 'RS', units: r.units.map((l, i) => ship(i, l)), area: r.area, warnings, info };
        }
    }
}
