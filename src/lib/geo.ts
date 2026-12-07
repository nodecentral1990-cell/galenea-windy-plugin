// Navigation maths on the WGS84 ellipsoid.
// Great circle (GC) legs are geodesics on the ellipsoid by Vincenty's formulae (T. Vincenty, Survey Review 23(176),
// 1975; sub-millimetre against Karney's geographiclib, checked in test/geo.test.ts). Rhumb line (RL) legs use the
// ellipsoidal loxodrome via meridian arc length and isometric latitude.
// Distances are in nautical miles (1852 m), courses in degrees true.
// (geographiclib was in the plugin until 0.43: 23 KB in each of the two copies; Windy's upload size limit.)

export type LegType = 'RL' | 'GC';

export interface LatLon {
    lat: number;
    lon: number;
}

export interface LegGeometry {
    type: LegType;
    distNm: number;
    /** Course at the start of the leg (constant for RL) */
    course: number;
    /** Position and course after travelling `nm` along the leg */
    pointAt(nm: number): LatLon & { course: number };
}

const A = 6378137;
const F = 1 / 298.257223563;
const E2 = F * (2 - F);
const E = Math.sqrt(E2);
const NM = 1852;
const D2R = Math.PI / 180;
const R2D = 180 / Math.PI;

export const norm360 = (deg: number): number => ((deg % 360) + 360) % 360;
export const norm180 = (deg: number): number => {
    const d = norm360(deg);
    return d > 180 ? d - 360 : d;
};

// Meridian arc length from the equator to latitude phi (radians), metres.
const M0 = 1 + (3 / 4) * E2 + (45 / 64) * E2 ** 2 + (175 / 256) * E2 ** 3;
const M2 = (3 / 8) * E2 + (15 / 32) * E2 ** 2 + (525 / 1024) * E2 ** 3;
const M4 = (15 / 256) * E2 ** 2 + (105 / 1024) * E2 ** 3;
const M6 = (35 / 3072) * E2 ** 3;
export const meridianArc = (phi: number): number =>
    A * (1 - E2) * (M0 * phi - M2 * Math.sin(2 * phi) + M4 * Math.sin(4 * phi) - M6 * Math.sin(6 * phi));

// Inverse of meridianArc by Newton iteration.
const latFromArc = (m: number): number => {
    let phi = m / (A * (1 - E2) * M0);
    for (let i = 0; i < 8; i++) {
        const s = Math.sin(phi);
        const dmdphi = (A * (1 - E2)) / Math.pow(1 - E2 * s * s, 1.5);
        phi -= (meridianArc(phi) - m) / dmdphi;
    }
    return phi;
};

const isoLat = (phi: number): number => Math.atanh(Math.sin(phi)) - E * Math.atanh(E * Math.sin(phi));

const primeVertical = (phi: number): number => A / Math.sqrt(1 - E2 * Math.sin(phi) ** 2);

/** Rhumb line distance (nm) and course (deg) from a to b. Takes the shorter way round in longitude. */
export function rhumbInverse(a: LatLon, b: LatLon): { distNm: number; course: number } {
    const p1 = a.lat * D2R;
    const p2 = b.lat * D2R;
    const dl = norm180(b.lon - a.lon) * D2R;
    const dpsi = isoLat(p2) - isoLat(p1);
    const c = Math.atan2(dl, dpsi);
    let d: number;
    if (Math.abs(p2 - p1) < 1e-12) {
        d = Math.abs(dl) * primeVertical(p1) * Math.cos(p1);
    } else {
        d = (meridianArc(p2) - meridianArc(p1)) / Math.cos(c);
    }
    return { distNm: Math.abs(d) / NM, course: norm360(c * R2D) };
}

/** Point reached by sailing `distNm` on rhumb line `course` from `a`. Longitude is not wrapped. */
export function rhumbDirect(a: LatLon, course: number, distNm: number): LatLon {
    const p1 = a.lat * D2R;
    const c = course * D2R;
    const d = distNm * NM;
    const cosC = Math.cos(c);
    if (Math.abs(cosC) < 1e-12) {
        const dl = (d * Math.sin(c)) / (primeVertical(p1) * Math.cos(p1));
        return { lat: a.lat, lon: a.lon + dl * R2D };
    }
    const p2 = latFromArc(meridianArc(p1) + d * cosC);
    const dl = Math.tan(c) * (isoLat(p2) - isoLat(p1));
    return { lat: p2 * R2D, lon: a.lon + dl * R2D };
}

const BV = A * (1 - F);
const vinAB = (cos2a: number) => {
    const u2 = (cos2a * (A * A - BV * BV)) / (BV * BV);
    return [1 + (u2 / 16384) * (4096 + u2 * (-768 + u2 * (320 - 175 * u2))), (u2 / 1024) * (256 + u2 * (-128 + u2 * (74 - 47 * u2)))];
};
const vinDs = (B: number, sS: number, cS: number, c2m: number) =>
    B * sS * (c2m + (B / 4) * (cS * (-1 + 2 * c2m * c2m) - (B / 6) * c2m * (-3 + 4 * sS * sS) * (-3 + 4 * c2m * c2m)));

/** Geodesic distance (m) and course at the start (deg) from a to b, Vincenty inverse. Nearly opposite points, where the
 *  iteration does not settle, fall back to the sphere (a leg of ~10,800 nm: not a real leg). */
export function gcInverse(a: LatLon, b: LatLon): { m: number; azi1: number } {
    const L = norm180(b.lon - a.lon) * D2R;
    const U1 = Math.atan((1 - F) * Math.tan(a.lat * D2R)), U2 = Math.atan((1 - F) * Math.tan(b.lat * D2R));
    const sU1 = Math.sin(U1), cU1 = Math.cos(U1), sU2 = Math.sin(U2), cU2 = Math.cos(U2);
    let lam = L;
    for (let i = 0; i < 200; i++) {
        const sl = Math.sin(lam), cl = Math.cos(lam);
        const sS = Math.hypot(cU2 * sl, cU1 * sU2 - sU1 * cU2 * cl);
        if (sS === 0) return { m: 0, azi1: 0 };
        const cS = sU1 * sU2 + cU1 * cU2 * cl;
        const sig = Math.atan2(sS, cS);
        const sa = (cU1 * cU2 * sl) / sS;
        const c2a = 1 - sa * sa;
        const c2m = c2a !== 0 ? cS - (2 * sU1 * sU2) / c2a : 0;
        const C = (F / 16) * c2a * (4 + F * (4 - 3 * c2a));
        const prev = lam;
        lam = L + (1 - C) * F * sa * (sig + C * sS * (c2m + C * cS * (-1 + 2 * c2m * c2m)));
        if (Math.abs(lam - prev) < 1e-12) {
            const [Av, Bv] = vinAB(c2a);
            const m = BV * Av * (sig - vinDs(Bv, sS, cS, c2m));
            return { m, azi1: norm360(Math.atan2(cU2 * Math.sin(lam), cU1 * sU2 - sU1 * cU2 * Math.cos(lam)) * R2D) };
        }
        if (Math.abs(lam) > Math.PI) break;
    }
    const p1 = a.lat * D2R, p2 = b.lat * D2R;
    const c = Math.sin(p1) * Math.sin(p2) + Math.cos(p1) * Math.cos(p2) * Math.cos(L);
    return { m: Math.acos(Math.max(-1, Math.min(1, c))) * 6371008.8, azi1: norm360(Math.atan2(Math.sin(L) * Math.cos(p2), Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(L)) * R2D) };
}

/** Position and course after `m` metres along the geodesic from a with start course azi1 (deg), Vincenty direct */
export function gcDirect(a: LatLon, azi1: number, m: number): LatLon & { course: number } {
    const al = azi1 * D2R, sA1 = Math.sin(al), cA1 = Math.cos(al);
    const U1 = Math.atan((1 - F) * Math.tan(a.lat * D2R));
    const sU1 = Math.sin(U1), cU1 = Math.cos(U1);
    const sig1 = Math.atan2(Math.tan(U1), cA1);
    const sa = cU1 * sA1, c2a = 1 - sa * sa;
    const [Av, Bv] = vinAB(c2a);
    let sig = m / (BV * Av);
    let sS = 0, cS = 1, c2m = 0;
    for (let i = 0; i < 100; i++) {
        c2m = Math.cos(2 * sig1 + sig);
        sS = Math.sin(sig);
        cS = Math.cos(sig);
        const next = m / (BV * Av) + vinDs(Bv, sS, cS, c2m);
        if (Math.abs(next - sig) < 1e-12) {
            sig = next;
            break;
        }
        sig = next;
    }
    sS = Math.sin(sig);
    cS = Math.cos(sig);
    c2m = Math.cos(2 * sig1 + sig);
    const t = sU1 * sS - cU1 * cS * cA1;
    const lat = Math.atan2(sU1 * cS + cU1 * sS * cA1, (1 - F) * Math.hypot(sa, t));
    const lam = Math.atan2(sS * sA1, cU1 * cS - sU1 * sS * cA1);
    const C = (F / 16) * c2a * (4 + F * (4 - 3 * c2a));
    const L = lam - (1 - C) * F * sa * (sig + C * sS * (c2m + C * cS * (-1 + 2 * c2m * c2m)));
    return { lat: lat * R2D, lon: norm180(a.lon + L * R2D), course: norm360(Math.atan2(sa, -t) * R2D) };
}

/** Geometry of one leg from a to b. */
export function legGeometry(a: LatLon, b: LatLon, type: LegType): LegGeometry {
    if (type === 'GC') {
        const inv = gcInverse(a, b);
        const distNm = inv.m / NM;
        return {
            type,
            distNm,
            course: inv.azi1,
            pointAt(nm: number) {
                return gcDirect(a, inv.azi1, Math.min(Math.max(nm, 0), distNm) * NM);
            },
        };
    }
    const { distNm, course } = rhumbInverse(a, b);
    return {
        type,
        distNm,
        course,
        pointAt(nm: number) {
            const p = rhumbDirect(a, course, Math.min(Math.max(nm, 0), distNm));
            return { ...p, course };
        },
    };
}

/**
 * Points along a leg for drawing on a Mercator map. Longitudes are kept continuous
 * (they may go beyond ±180) so the line does not jump across the map at the date line.
 * RL legs are straight on Mercator, so two points are enough.
 */
export function legPolyline(a: LatLon, b: LatLon, type: LegType, maxStepNm = 20): [number, number][] {
    const g = legGeometry(a, b, type);
    const steps = type === 'RL' ? 1 : Math.max(1, Math.ceil(g.distNm / maxStepNm));
    const pts: [number, number][] = [];
    let prevLon = a.lon;
    for (let i = 0; i <= steps; i++) {
        const p = i === steps ? b : g.pointAt((g.distNm * i) / steps);
        const lon = prevLon + norm180(p.lon - prevLon);
        pts.push([p.lat, lon]);
        prevLon = lon;
    }
    return pts;
}

/** One leg made of two parts, a→via then via→b (e.g. through the ship's present position). */
export function viaGeometry(first: LegGeometry, second: LegGeometry): LegGeometry {
    const d1 = first.distNm;
    return {
        type: first.type,
        distNm: d1 + second.distNm,
        course: first.course,
        pointAt: nm => (nm <= d1 ? first.pointAt(nm) : second.pointAt(nm - d1)),
    };
}

/** Wrap longitude into [-180, 180). */
export const wrapLon = (lon: number): number => {
    const l = norm360(lon + 180) - 180;
    return l === 180 ? -180 : l;
};
