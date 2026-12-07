// Distances (owner, 2026-11-02, point 8): port-to-port sea distance along the shipping-lane network, next to the
// great-circle and rhumb-line distances, with the canals and straits passed. Approximate: the network is Eurostat's
// SeaRoute / MARNET (built for statistics and pictures, "not for navigation"), merged on a 0.2° grid; the port
// positions are approximate (sea-ports list). Tested in test/seanet.test.ts.

import { legGeometry, type LatLon } from './geo';

/** The packed sea-lane network (data/seanet/seanet.json): not in the plugin since 0.29.0 (Windy's upload size limit),
 *  downloaded on first use of Distances and kept in the browser (src/windy/seaNetLoad.ts) */
export interface SeaNetData {
    nodes: number;
    b64: string;
}
let netData: SeaNetData | null = null;
export function setSeaNetData(d: SeaNetData | null): void {
    netData = d;
    net = null;
}
export const seaNetReady = (): boolean => netData != null;

export interface Port {
    code: string;
    name: string;
    /** Two-letter country code (first letters of the UN/LOCODE) */
    country: string;
    lat: number;
    lon: number;
}

/** Canals and main straits / capes (approximate positions; for the picture and the "via" list) */
export interface Passage {
    name: string;
    kind: 'canal' | 'strait' | 'cape';
    /** Ends of a canal, or one point for a strait / cape */
    points: LatLon[];
    /** Length for canals (approximate, from public figures; see windy/notes/data-sources-research.md E) */
    lengthNote?: string;
}

export const PASSAGES: Passage[] = [
    { name: 'Suez Canal', kind: 'canal', points: [{ lat: 31.25, lon: 32.31 }, { lat: 29.93, lon: 32.56 }], lengthNote: 'about 104 nm with the approach channels (193 km)' },
    { name: 'Panama Canal', kind: 'canal', points: [{ lat: 9.36, lon: -79.92 }, { lat: 8.95, lon: -79.57 }], lengthNote: 'about 44 nm deep water to deep water (82 km)' },
    { name: 'Kiel Canal', kind: 'canal', points: [{ lat: 53.89, lon: 9.14 }, { lat: 54.36, lon: 10.14 }], lengthNote: 'about 53 nm (98 km)' },
    // 2026-12-06 (route builder): the lanes use them; Corinth is narrow and shallow and takes only small ships (check the
    // canal authority's current limits), so it is also an option to avoid
    { name: 'Corinth Canal', kind: 'canal', points: [{ lat: 37.95, lon: 22.96 }, { lat: 37.92, lon: 23.01 }] },
    { name: 'Strait of Messina', kind: 'strait', points: [{ lat: 38.2, lon: 15.63 }] },
    { name: 'Strait of Gibraltar', kind: 'strait', points: [{ lat: 35.96, lon: -5.6 }] },
    { name: 'Dover Strait', kind: 'strait', points: [{ lat: 51.0, lon: 1.4 }] },
    { name: 'Singapore Strait', kind: 'strait', points: [{ lat: 1.18, lon: 103.9 }] },
    { name: 'Malacca Strait', kind: 'strait', points: [{ lat: 2.5, lon: 101.3 }] },
    { name: 'Strait of Hormuz', kind: 'strait', points: [{ lat: 26.55, lon: 56.45 }] },
    { name: 'Bab-el-Mandeb', kind: 'strait', points: [{ lat: 12.58, lon: 43.33 }] },
    { name: 'Bosporus', kind: 'strait', points: [{ lat: 41.12, lon: 29.07 }] },
    // 2026-12-06: the lanes take the Strait of Magellan (pilotage, narrow) for "no Panama"; avoiding it goes round Cape Horn
    { name: 'Strait of Magellan', kind: 'strait', points: [{ lat: -52.5, lon: -69.2 }, { lat: -53.6, lon: -71.6 }, { lat: -52.8, lon: -74.3 }] },
    { name: 'Cape of Good Hope', kind: 'cape', points: [{ lat: -34.6, lon: 18.4 }] },
    { name: 'Cape Horn', kind: 'cape', points: [{ lat: -56.2, lon: -67.3 }] },
];

const D2R = Math.PI / 180;
/** Great-circle distance on a sphere, nm (fast; for the network) */
export function sphereNm(a: LatLon, b: LatLon): number {
    const la1 = a.lat * D2R;
    const la2 = b.lat * D2R;
    const dLa = la2 - la1;
    const dLo = (b.lon - a.lon) * D2R;
    const h = Math.sin(dLa / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLo / 2) ** 2;
    return 2 * Math.asin(Math.min(1, Math.sqrt(h))) * 3440.065;
}

interface Net {
    lat: Float32Array;
    lon: Float32Array;
    /** CSR adjacency: neighbours of i are nbr[off[i]..off[i+1]) with lengths len[] */
    off: Int32Array;
    nbr: Int32Array;
    len: Float32Array;
    /** 2° cells → node ids, to find the nearest node quickly */
    cells: Map<number, number[]>;
}

let net: Net | null = null;

function decode(): Net {
    if (!netData) throw new Error('sea-lane network not loaded');
    const bin = atob(netData.b64);
    let p = 0;
    const vu = () => {
        let x = 0;
        let s = 0;
        for (;;) {
            const b = bin.charCodeAt(p++);
            x += (b & 127) * 2 ** s;
            if (b < 128) return x;
            s += 7;
        }
    };
    const vs = () => {
        const u = vu();
        return u % 2 ? -(u + 1) / 2 : u / 2;
    };
    const n = netData.nodes;
    const lat = new Float32Array(n);
    const lon = new Float32Array(n);
    let x = 0;
    let y = 0;
    for (let i = 0; i < n; i++) {
        x += vs();
        y += vs();
        lon[i] = x / 100;
        lat[i] = y / 100;
    }
    const edges: [number, number][] = [];
    for (let i = 0; i < n; i++) {
        const k = vu();
        let j = i;
        for (let m = 0; m < k; m++) {
            j += vu();
            edges.push([i, j]);
        }
    }
    const deg = new Int32Array(n + 1);
    for (const [a, b] of edges) {
        deg[a]++;
        deg[b]++;
    }
    const off = new Int32Array(n + 1);
    for (let i = 0; i < n; i++) off[i + 1] = off[i] + deg[i];
    const fill = off.slice(0, n);
    const nbr = new Int32Array(off[n]);
    const len = new Float32Array(off[n]);
    for (const [a, b] of edges) {
        const d = sphereNm({ lat: lat[a], lon: lon[a] }, { lat: lat[b], lon: lon[b] });
        nbr[fill[a]] = b;
        len[fill[a]++] = d;
        nbr[fill[b]] = a;
        len[fill[b]++] = d;
    }
    const cells = new Map<number, number[]>();
    for (let i = 0; i < n; i++) {
        const c = cellOf(lat[i], lon[i]);
        const l = cells.get(c);
        if (l) l.push(i);
        else cells.set(c, [i]);
    }
    return { lat, lon, off, nbr, len, cells };
}

const cellOf = (lat: number, lon: number) => Math.floor((lat + 90) / 2) * 1000 + Math.floor((((lon + 180) % 360) + 360) % 360 / 2);

function getNet(): Net {
    if (!net) net = decode();
    return net;
}

/** Nearest network node to a position (searching outwards in 2° cells), with its distance in nm */
export function nearestNode(p: LatLon): { id: number; nm: number } | null {
    if (!netData) return null;
    const g = getNet();
    const r0 = Math.floor((p.lat + 90) / 2);
    const c0 = Math.floor((((p.lon + 180) % 360) + 360) % 360 / 2);
    let best = -1;
    let bd = Infinity;
    for (let ring = 0; ring <= 12; ring++) {
        for (let dr = -ring; dr <= ring; dr++)
            for (let dc = -ring; dc <= ring; dc++) {
                if (Math.max(Math.abs(dr), Math.abs(dc)) !== ring) continue;
                const r = r0 + dr;
                if (r < 0 || r >= 90) continue;
                const c = (((c0 + dc) % 180) + 180) % 180;
                for (const i of g.cells.get(r * 1000 + c) ?? []) {
                    const d = sphereNm(p, { lat: g.lat[i], lon: g.lon[i] });
                    if (d < bd) {
                        bd = d;
                        best = i;
                    }
                }
            }
        // a cell is at least ~ring × 2° × 60 × cos(lat) nm away: stop when nothing nearer can be found
        if (best >= 0 && bd < ring * 120 * Math.max(0.2, Math.cos(p.lat * D2R))) break;
    }
    return best < 0 ? null : { id: best, nm: bd };
}

export interface SeaRoute {
    /** Total: from the start to the network, along it, and from it to the end */
    distNm: number;
    path: LatLon[];
    via: string[];
    /** How far the start / end were from the lane network, nm */
    offStartNm: number;
    offEndNm: number;
}

/**
 * Arctic lanes in the network (owner's route builder, 2026-12-06: Shanghai – New York came out "shortest" through the
 * ice). Left out unless asked for, or unless the start or end is up there; when used, named in "via".
 */
export const ARCTIC: { name: string; test: (lat: number, lon: number) => boolean }[] = [
    { name: 'Northern Sea Route', test: (lat, lon) => lat > 66.5 && (lon > 55 || lon < -168) },
    { name: 'Northwest Passage', test: (lat, lon) => lat > 66.5 && lon >= -168 && lon < -50 },
];
const inArctic = (lat: number, lon: number) => ARCTIC.some(r => r.test(lat, lon));

/** How close to a canal / strait / cape a lane point counts as going through it (for "avoid"), nm */
const AVOID_NM: Record<Passage['kind'], number> = { canal: 25, strait: 40, cape: 60 };

/**
 * Shortest way along the shipping-lane network (A*), or null if none.
 * `avoid`: names of passages (PASSAGES) the route must not go through (owner, 2026-12-06: route options such as
 * Suez or the Cape of Good Hope).
 */
export function seaRoute(a: LatLon, b: LatLon, avoid: string[] = [], arctic = false): SeaRoute | null {
    if (!netData) return null;
    const g = getNet();
    const s = nearestNode(a);
    const t = nearestNode(b);
    if (!s || !t) return null;
    const n = g.lat.length;
    const blocked = new Uint8Array(n);
    for (const name of avoid) {
        const ps = PASSAGES.find(x => x.name === name);
        if (!ps) continue;
        for (let i = 0; i < n; i++) if (!blocked[i] && ps.points.some(q => sphereNm(q, { lat: g.lat[i], lon: g.lon[i] }) < AVOID_NM[ps.kind])) blocked[i] = 1;
    }
    if (!arctic && !inArctic(g.lat[s.id], g.lon[s.id]) && !inArctic(g.lat[t.id], g.lon[t.id]))
        for (let i = 0; i < n; i++) if (inArctic(g.lat[i], g.lon[i])) blocked[i] = 1;
    if (blocked[s.id] || blocked[t.id]) return null;
    const dist = new Float64Array(n).fill(Infinity);
    const prev = new Int32Array(n).fill(-1);
    const done = new Uint8Array(n);
    const tp = { lat: g.lat[t.id], lon: g.lon[t.id] };
    const h = (i: number) => sphereNm({ lat: g.lat[i], lon: g.lon[i] }, tp);
    // binary heap of [f, node]
    const heapF: number[] = [];
    const heapN: number[] = [];
    const push = (f: number, v: number) => {
        let i = heapF.length;
        heapF.push(f);
        heapN.push(v);
        while (i > 0) {
            const q = (i - 1) >> 1;
            if (heapF[q] <= f) break;
            heapF[i] = heapF[q];
            heapN[i] = heapN[q];
            i = q;
        }
        heapF[i] = f;
        heapN[i] = v;
    };
    const pop = (): number => {
        const top = heapN[0];
        const lf = heapF.pop() as number;
        const ln = heapN.pop() as number;
        if (heapF.length) {
            let i = 0;
            for (;;) {
                const l = 2 * i + 1;
                if (l >= heapF.length) break;
                const r = l + 1;
                const c = r < heapF.length && heapF[r] < heapF[l] ? r : l;
                if (heapF[c] >= lf) break;
                heapF[i] = heapF[c];
                heapN[i] = heapN[c];
                i = c;
            }
            heapF[i] = lf;
            heapN[i] = ln;
        }
        return top;
    };
    dist[s.id] = 0;
    push(h(s.id), s.id);
    while (heapF.length) {
        const u = pop();
        if (done[u]) continue;
        done[u] = 1;
        if (u === t.id) break;
        for (let k = g.off[u]; k < g.off[u + 1]; k++) {
            const v = g.nbr[k];
            if (blocked[v]) continue;
            const d = dist[u] + g.len[k];
            if (d < dist[v]) {
                dist[v] = d;
                prev[v] = u;
                push(d + h(v), v);
            }
        }
    }
    if (!isFinite(dist[t.id])) return null;
    const ids: number[] = [];
    for (let v = t.id; v >= 0; v = prev[v]) ids.push(v);
    ids.reverse();
    const path: LatLon[] = [a, ...ids.map(i => ({ lat: g.lat[i], lon: g.lon[i] })), b];
    return { distNm: s.nm + dist[t.id] + t.nm, path, via: passagesOn(path), offStartNm: s.nm, offEndNm: t.nm };
}

/** Canals, straits and capes a path passes (in order) */
export function passagesOn(path: LatLon[]): string[] {
    const hits: { name: string; at: number }[] = [];
    for (const ps of PASSAGES) {
        // capes: the lanes pass well off them (round the Cape of Good Hope near Agulhas, round the Horn by Drake Passage)
        const lim = ps.kind === 'canal' ? 20 : ps.kind === 'strait' ? 45 : 200;
        const idx = ps.points.map(q => {
            let bi = -1;
            let bd = Infinity;
            path.forEach((p, i) => {
                const d = sphereNm(p, q);
                if (d < bd) {
                    bd = d;
                    bi = i;
                }
            });
            return bd <= lim ? bi : -1;
        });
        if (idx.every(i => i >= 0)) hits.push({ name: ps.name, at: Math.min(...idx) });
    }
    for (const r of ARCTIC) {
        const at = path.findIndex(p => r.test(p.lat, p.lon));
        if (at >= 0) hits.push({ name: r.name, at });
    }
    return hits.sort((x, y) => x.at - y.at).map(h => h.name);
}

/** Longitudes made continuous for drawing (no jump at the date line) */
export function unwrapPath(path: LatLon[]): [number, number][] {
    const out: [number, number][] = [];
    let prev: number | null = null;
    for (const p of path) {
        let lon = p.lon;
        if (prev != null) {
            while (lon - prev > 180) lon -= 360;
            while (lon - prev < -180) lon += 360;
        }
        out.push([p.lat, lon]);
        prev = lon;
    }
    return out;
}

let portList: Port[] | null = null;
let portsRaw: string | null = null;
/** Give the port list (data/geo/ports.json, "code|name|lon|lat;…"; loaded by windy/geoDataLoad.ts since 0.39) */
export function setPortsData(raw: string | null): void {
    portsRaw = raw && raw.includes('|') ? raw : null;
    portList = null;
}
export const portsReady = (): boolean => portsRaw != null;
/** The port list (about 1,600 ports; approximate positions); empty until it is loaded */
export function ports(): Port[] {
    if (!portsRaw) return [];
    if (!portList)
        portList = portsRaw.split(';').map(r => {
            const [code, name, lon, lat] = r.split('|');
            return { code, name, country: code.slice(0, 2), lat: Number(lat), lon: Number(lon) };
        });
    return portList;
}

/** Ports matching a search (name or UN/LOCODE), best first */
export function findPorts(q: string, max = 12): Port[] {
    const s = q.trim().toLowerCase();
    if (!s) return [];
    const out: { p: Port; score: number }[] = [];
    for (const p of ports()) {
        const n = p.name.toLowerCase();
        const c = p.code.toLowerCase();
        const score = c === s ? 0 : n === s ? 1 : n.startsWith(s) ? 2 : c.startsWith(s) ? 3 : n.includes(s) ? 4 : -1;
        if (score >= 0) out.push({ p, score });
    }
    return out
        .sort((a, b) => a.score - b.score || a.p.name.localeCompare(b.p.name))
        .slice(0, max)
        .map(o => o.p);
}

export interface DistanceRow {
    from: string;
    to: string;
    gcNm: number;
    rlNm: number;
    sea: SeaRoute | null;
}

/** Great circle, rhumb line and along the sea lanes between two places */
export function distanceRow(fromName: string, a: LatLon, toName: string, b: LatLon): DistanceRow {
    return { from: fromName, to: toName, gcNm: legGeometry(a, b, 'GC').distNm, rlNm: legGeometry(a, b, 'RL').distNm, sea: seaRoute(a, b) };
}

/** Passages a route may be asked to avoid, with the usual other way round (for the label; the search finds the way) */
export const AVOIDABLE: { name: string; label: string }[] = [
    { name: 'Suez Canal', label: 'no Suez' },
    { name: 'Bab-el-Mandeb', label: 'no Red Sea / Gulf of Aden' },
    { name: 'Panama Canal', label: 'no Panama' },
    { name: 'Kiel Canal', label: 'no Kiel Canal' },
    { name: 'Corinth Canal', label: 'no Corinth Canal' },
    { name: 'Malacca Strait', label: 'no Malacca Strait' },
    { name: 'Dover Strait', label: 'no Dover Strait' },
    { name: 'Strait of Magellan', label: 'round Cape Horn (no Strait of Magellan)' },
];

export interface SeaRouteOption {
    label: string;
    avoid: string[];
    route: SeaRoute;
    arctic?: boolean;
}

/**
 * Route options between two places (owner, 2026-12-06): the shortest along the lanes, then the same avoiding each
 * avoidable passage it uses (e.g. Suez → round the Cape of Good Hope), and avoiding all of them; the same way twice is
 * listed once. Approximate (statistics network), never for navigation.
 */
export function seaRouteOptions(a: LatLon, b: LatLon): SeaRouteOption[] {
    const base = seaRoute(a, b);
    if (!base) return [];
    const out: SeaRouteOption[] = [{ label: 'Shortest', avoid: [], route: base }];
    const used = AVOIDABLE.filter(x => base.via.includes(x.name));
    const tries: { label: string; avoid: string[] }[] = used.map(x => ({ label: x.label, avoid: [x.name] }));
    if (used.length > 1) tries.push({ label: used.map(x => x.label).join(', '), avoid: used.map(x => x.name) });
    const same = (r: SeaRoute) => out.some(o => Math.abs(o.route.distNm - r.distNm) < Math.max(5, r.distNm * 0.005));
    const cap = (l: string) => l[0].toUpperCase() + l.slice(1);
    for (const t of tries) {
        const r = seaRoute(a, b, t.avoid);
        if (!r || same(r)) continue;
        out.push({ label: cap(t.label), avoid: t.avoid, route: r });
        // one step further: the other way may itself use a passage that can be avoided (no Panama → Strait of Magellan →
        // round Cape Horn)
        for (const x of AVOIDABLE.filter(y => r.via.includes(y.name) && !t.avoid.includes(y.name))) {
            const r2 = seaRoute(a, b, [...t.avoid, x.name]);
            if (r2 && !same(r2)) out.push({ label: cap(`${t.label}, ${x.label}`), avoid: [...t.avoid, x.name], route: r2 });
        }
    }
    // through the Arctic, only when clearly shorter: ice, season, ice class, permits and escorts decide, not this list
    const ar = seaRoute(a, b, [], true);
    if (ar && ar.via.some(v => ARCTIC.some(r => r.name === v)) && ar.distNm < base.distNm * 0.95 && !same(ar)) out.push({ label: 'Arctic (ice, season, permits)', avoid: [], route: ar, arctic: true });
    return out;
}

/** Canals and narrow straits read as land on the 0.1° land map: not counted (the lane goes through them on purpose) */
function inNarrows(s: LatLon): boolean {
    for (const ps of PASSAGES) {
        if (ps.kind === 'cape') continue;
        const r = ps.kind === 'canal' ? 15 : 20;
        if (ps.points.some(q => sphereNm(q, s) < r)) return true;
        if (ps.kind === 'canal' && ps.points.length === 2) {
            // along the canal between its two ends
            const [a, b] = ps.points;
            const t = Math.max(0, Math.min(1, ((s.lat - a.lat) * (b.lat - a.lat) + (s.lon - a.lon) * (b.lon - a.lon)) / ((b.lat - a.lat) ** 2 + (b.lon - a.lon) ** 2)));
            if (sphereNm({ lat: a.lat + t * (b.lat - a.lat), lon: a.lon + t * (b.lon - a.lon) }, s) < 8) return true;
        }
    }
    return false;
}

/** Points every ~2 nm along a straight (rhumb) leg on land, ignoring land within `freeNm` of the given ends (ports) */
function legOnLand(p: LatLon, q: LatLon, landAt: (lat: number, lon: number) => boolean, ends: LatLon[], freeNm: number): boolean {
    let dLon = q.lon - p.lon;
    if (dLon > 180) dLon -= 360;
    if (dLon < -180) dLon += 360;
    const nm = sphereNm(p, q);
    const n = Math.max(1, Math.ceil(nm / 2));
    for (let i = 1; i < n; i++) {
        const f = i / n;
        const s = { lat: p.lat + (q.lat - p.lat) * f, lon: p.lon + dLon * f };
        if (ends.some(e => sphereNm(e, s) < freeNm) || inNarrows(s)) continue;
        if (landAt(s.lat, ((((s.lon + 180) % 360) + 360) % 360) - 180)) return true;
    }
    return false;
}

/**
 * Waypoints for a route along the lanes (owner, 2026-12-06: "it shouldnt pass over the islands"): as few points as keep
 * the route within `tolNm` of the lane AND every leg off land on the land map (0.1° squares; land within `freeNm` of the
 * start and end, the ports, is not counted). Where even the lane itself touches land on that coarse map, the leg is kept
 * and counted in `landLegs` so the screen can say so.
 */
export function laneWaypoints(path: LatLon[], tolNm: number, landAt: ((lat: number, lon: number) => boolean) | null, freeNm = 8): { pts: LatLon[]; landLegs: number } {
    if (path.length < 3) return { pts: path, landLegs: landAt && path.length === 2 && legOnLand(path[0], path[1], landAt, path, freeNm) ? 1 : 0 };
    const ends = [path[0], path[path.length - 1]];
    const keep = new Uint8Array(path.length);
    keep[0] = keep[path.length - 1] = 1;
    const xy = path.map(p => [p.lon * 60 * Math.cos((p.lat * Math.PI) / 180), p.lat * 60]);
    // unwrap longitudes so a leg across the date line is not measured the long way round
    for (let i = 1; i < xy.length; i++) {
        const span = 360 * 60 * Math.cos((path[i].lat * Math.PI) / 180);
        while (xy[i][0] - xy[i - 1][0] > span / 2) xy[i][0] -= span;
        while (xy[i][0] - xy[i - 1][0] < -span / 2) xy[i][0] += span;
    }
    const stack: [number, number][] = [[0, path.length - 1]];
    while (stack.length) {
        const [a, b] = stack.pop() as [number, number];
        if (b <= a + 1) continue;
        let best = -1;
        let bd = -1;
        const [x1, y1] = xy[a];
        const [x2, y2] = xy[b];
        const L = Math.hypot(x2 - x1, y2 - y1) || 1;
        for (let k = a + 1; k < b; k++) {
            const d = Math.abs((x2 - x1) * (y1 - xy[k][1]) - (x1 - xy[k][0]) * (y2 - y1)) / L;
            if (d > bd) {
                bd = d;
                best = k;
            }
        }
        if (bd > tolNm || (landAt && legOnLand(path[a], path[b], landAt, ends, freeNm))) {
            keep[best] = 1;
            stack.push([a, best], [best, b]);
        }
    }
    const pts = path.filter((_, k) => keep[k]);
    let landLegs = 0;
    if (landAt) for (let i = 1; i < pts.length; i++) if (legOnLand(pts[i - 1], pts[i], landAt, ends, freeNm)) landLegs++;
    return { pts, landLegs };
}

/** First point every ~2 nm along a leg that is on land (not near the ends, not in canals / narrow straits), or null */
function firstLand(p: LatLon, q: LatLon, landAt: (lat: number, lon: number) => boolean, ends: LatLon[], freeNm: number): { lat: number; lon: number; f: number } | null {
    let dLon = q.lon - p.lon;
    if (dLon > 180) dLon -= 360;
    if (dLon < -180) dLon += 360;
    const n = Math.max(1, Math.ceil(sphereNm(p, q) / 2));
    for (let i = 1; i < n; i++) {
        const f = i / n;
        const s = { lat: p.lat + (q.lat - p.lat) * f, lon: p.lon + dLon * f };
        if (ends.some(e => sphereNm(e, s) < freeNm) || inNarrows(s)) continue;
        if (landAt(s.lat, ((((s.lon + 180) % 360) + 360) % 360) - 180)) return { ...s, f };
    }
    return null;
}

/**
 * Pushes legs that cut across land out to sea (owner, 2026-12-06: "it shouldnt pass over the islands"): where a leg of the
 * lane crosses land on the land map, a point is put abeam that land on the nearer open-water side (at least 3 nm off, up
 * to 60 nm), and both new legs are checked again (a few times). Legs that cannot be cleared are left and counted by
 * laneWaypoints. Coarse land map (0.1°): small islands and rocks are not in it.
 */
export function keepOffLand(path: LatLon[], landAt: (lat: number, lon: number) => boolean, freeNm = 8): LatLon[] {
    const ends = [path[0], path[path.length - 1]];
    const water = (lat: number, lon: number) => !landAt(lat, ((((lon + 180) % 360) + 360) % 360) - 180);
    const onLand = (s: LatLon) => !water(s.lat, s.lon) && !inNarrows(s) && !ends.some(e => sphereNm(e, s) < freeNm);
    /** share of the leg on land: a headland clipped by a long leg is a small share; a lane up a channel that the coarse map
     *  fills in is most of it, or starts / ends on "land" (then the lane is followed as it is, and the screen warns) */
    const landShare = (p: LatLon, q: LatLon) => {
        const n = Math.max(2, Math.ceil(sphereNm(p, q) / 2));
        let k = 0;
        let dLon = q.lon - p.lon;
        if (dLon > 180) dLon -= 360;
        if (dLon < -180) dLon += 360;
        for (let i = 1; i < n; i++) if (onLand({ lat: p.lat + ((q.lat - p.lat) * i) / n, lon: p.lon + (dLon * i) / n })) k++;
        return k / (n - 1);
    };
    const fix = (p: LatLon, q: LatLon, depth: number): LatLon[] => {
        const hit = depth < 6 ? firstLand(p, q, landAt, ends, freeNm) : null;
        if (!hit || (depth === 0 && (onLand(p) || onLand(q) || landShare(p, q) > 0.4))) return [q];
        // perpendicular to the leg (flat, nm), both sides, nearest open water with 3 nm of water beyond it
        const k = Math.cos((hit.lat * Math.PI) / 180) || 1e-6;
        let ex = (q.lon - p.lon) * k;
        if (ex > 180 * k) ex -= 360 * k;
        if (ex < -180 * k) ex += 360 * k;
        const ey = q.lat - p.lat;
        const L = Math.hypot(ex, ey) || 1;
        const nx = -ey / L, ny = ex / L;
        // one point abeam the land, the nearest (4–80 nm off, either side) from which BOTH new legs are clear of land
        // with 3 nm of water beyond it: a clean way round a headland; failing that, the nearest open water and try again
        const at = (side: number, o: number) => ({ lat: hit.lat + (side * ny * o) / 60, lon: hit.lon + (side * nx * o) / 60 / k });
        let fallback: LatLon | null = null;
        for (let off = 4; off <= 80; off += 2)
            for (const side of [1, -1]) {
                const w = at(side, off);
                if (![off, off + 3].every(o => water(at(side, o).lat, at(side, o).lon))) continue;
                if (!firstLand(p, w, landAt, ends, freeNm) && !firstLand(w, q, landAt, ends, freeNm)) return [w, q];
                fallback ??= w;
            }
        return fallback ? [...fix(p, fallback, depth + 1), ...fix(fallback, q, depth + 1)] : [q];
    };
    const out: LatLon[] = [path[0]];
    for (let i = 1; i < path.length; i++) out.push(...fix(path[i - 1], path[i], 0));
    return out;
}

/**
 * The route a ship would steer along a lane (owner, 2026-12-06: "i am not happy with auto route that was generated": the
 * statistics lanes run a few miles off Portugal and Sri Lanka and through coastal port points). The lane only shows the
 * way; the route is plotted again on the land map's 0.1° (6 nm) squares within `bandNm` of it: shortest way where running
 * within ~12 nm of land costs extra (so the route keeps sea room off coasts and capes, and goes mid-channel where it must
 * pass close), never across land squares except where the lane itself does (channels, canals, port approaches: there it
 * follows the lane, and those legs are counted in `landLegs`). Then as few waypoints as keep the plotted line within
 * `tolNm`, off land, and no closer to land than the plotted line. Canals, narrow straits and `freeNm` round the ends (the
 * ports) are not charged. Coarse: small islands, rocks, banks, depths and traffic separation schemes are not in it.
 */
export function plotRoute(path: LatLon[], landAt: (lat: number, lon: number) => boolean, freeNm = 12, tolNm = 4, bandNm = 45): { pts: LatLon[]; landLegs: number } {
    if (path.length < 2) return { pts: path, landLegs: 0 };
    const ends = [path[0], path[path.length - 1]];
    const R = 0.1, W = 3600;
    const rowOf = (lat: number) => Math.min(1799, Math.max(0, Math.floor((lat + 90) / R)));
    const colOf = (lon: number) => (((Math.floor((lon + 180) / R)) % W) + W) % W;
    const latOf = (r: number) => -90 + (r + 0.5) * R;
    const lonOf = (c: number) => -180 + (c + 0.5) * R;
    const key = (r: number, c: number) => r * W + ((c % W) + W) % W;
    const free = (lat: number, lon: number) => inNarrows({ lat, lon }) || ends.some(e => sphereNm(e, { lat, lon }) < freeNm);
    // the lane every ~3 nm: its squares may be used even where the coarse map says land
    const laneCells = new Set<number>();
    const dense: LatLon[] = [];
    for (let i = 1; i < path.length; i++) {
        const p = path[i - 1], q = path[i];
        const dLon = unw(q.lon - p.lon);
        const n = Math.max(1, Math.ceil(sphereNm(p, q) / 3));
        for (let j = i === 1 ? 0 : 1; j <= n; j++) dense.push({ lat: p.lat + ((q.lat - p.lat) * j) / n, lon: wrap(p.lon + (dLon * j) / n) });
    }
    for (const d of dense) laneCells.add(key(rowOf(d.lat), colOf(d.lon)));
    // the band round the lane
    const band = new Set<number>();
    const bR = Math.ceil(bandNm / 6);
    let lastKey = -1;
    for (const d of dense) {
        const r0 = rowOf(d.lat), c0 = colOf(d.lon);
        if (key(r0, c0) === lastKey) continue;
        lastKey = key(r0, c0);
        const kc = Math.max(0.1, Math.cos(d.lat * D2R));
        const cR = Math.min(300, Math.ceil(bR / kc));
        for (let i = -bR; i <= bR; i++) for (let j = -cR; j <= cR; j++) if (i * i + (j * kc) ** 2 <= bR * bR && r0 + i >= 0 && r0 + i < 1800) band.add(key(r0 + i, c0 + j));
    }
    const landC = new Map<number, boolean>();
    const isLandCell = (k: number) => {
        let v = landC.get(k);
        if (v === undefined) landC.set(k, (v = landAt(latOf(Math.floor(k / W)), lonOf(k % W))));
        return v;
    };
    // nm to the nearest land square (centre to centre), up to 18 nm
    const clrC = new Map<number, number>();
    const clr = (k: number) => {
        let v = clrC.get(k);
        if (v !== undefined) return v;
        const r = Math.floor(k / W), c = k % W, kc = Math.max(0.1, Math.cos(latOf(r) * D2R));
        v = 18;
        for (let i = -3; i <= 3; i++) {
            const cR = Math.min(60, Math.ceil(3 / kc));
            for (let j = -cR; j <= cR; j++) {
                const d = Math.hypot(i * 6, j * 6 * kc);
                if (d < v && (i || j) && r + i >= 0 && r + i < 1800 && isLandCell(key(r + i, c + j))) v = d;
            }
        }
        clrC.set(k, v);
        return v;
    };
    const freeC = new Map<number, boolean>();
    const isFree = (k: number) => {
        let v = freeC.get(k);
        if (v === undefined) freeC.set(k, (v = free(latOf(Math.floor(k / W)), lonOf(k % W))));
        return v;
    };
    const passable = (k: number) => band.has(k) && (!isLandCell(k) || laneCells.has(k));
    const mult = (k: number) => {
        if (isFree(k)) return 1;
        if (isLandCell(k)) return 8;
        const d = clr(k);
        return d <= 6.5 ? 4 : d <= 9 ? 2.6 : d <= 12.5 ? 1.7 : 1;
    };
    // A* (16 directions, so the plotted line is not stuck to 45° steps)
    const sK = key(rowOf(ends[0].lat), colOf(ends[0].lon)), gK = key(rowOf(ends[1].lat), colOf(ends[1].lon));
    band.add(sK), band.add(gK), laneCells.add(sK), laneCells.add(gK);
    const goal = { lat: latOf(Math.floor(gK / W)), lon: lonOf(gK % W) };
    const g = new Map<number, number>([[sK, 0]]);
    const from = new Map<number, number>();
    const heap: [number, number][] = [[sphereNm(ends[0], goal), sK]];
    const push = (f: number, k: number) => {
        heap.push([f, k]);
        let i = heap.length - 1;
        while (i > 0) {
            const pI = (i - 1) >> 1;
            if (heap[pI][0] <= heap[i][0]) break;
            [heap[pI], heap[i]] = [heap[i], heap[pI]];
            i = pI;
        }
    };
    const pop = (): [number, number] => {
        const top = heap[0], last = heap.pop() as [number, number];
        if (heap.length) {
            heap[0] = last;
            let i = 0;
            for (;;) {
                const l = 2 * i + 1, rr = l + 1;
                let m = i;
                if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
                if (rr < heap.length && heap[rr][0] < heap[m][0]) m = rr;
                if (m === i) break;
                [heap[m], heap[i]] = [heap[i], heap[m]];
                i = m;
            }
        }
        return top;
    };
    const STEPS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1], [2, 1], [2, -1], [-2, 1], [-2, -1], [1, 2], [1, -2], [-1, 2], [-1, -2]];
    const closed = new Set<number>();
    let found = false;
    while (heap.length) {
        const [, k] = pop();
        if (closed.has(k)) continue;
        if (k === gK) {
            found = true;
            break;
        }
        closed.add(k);
        const r = Math.floor(k / W), c = k % W;
        const kc = Math.max(0.1, Math.cos(latOf(r) * D2R));
        const gk = g.get(k) as number;
        for (const [di, dj] of STEPS) {
            if (r + di < 0 || r + di >= 1800) continue;
            const n = key(r + di, c + dj);
            if (closed.has(n) || !passable(n)) continue;
            // a knight's move passes two squares: both must be usable
            if (Math.abs(di) + Math.abs(dj) === 3) {
                const m1 = key(r + Math.sign(di) * (Math.abs(di) === 2 ? 1 : 0), c + Math.sign(dj) * (Math.abs(dj) === 2 ? 1 : 0));
                const m2 = key(r + Math.sign(di), c + Math.sign(dj));
                if (!passable(m1) || !passable(m2)) continue;
            }
            const step = Math.hypot(di * 6, dj * 6 * kc);
            const ng = gk + step * (mult(k) + mult(n)) / 2;
            if (ng < (g.get(n) ?? Infinity)) {
                g.set(n, ng);
                from.set(n, k);
                push(ng + sphereNm({ lat: latOf(r + di), lon: lonOf(((c + dj) % W + W) % W) }, goal), n);
            }
        }
    }
    if (!found) return laneWaypoints(keepOffLand(path, landAt, freeNm), 8, landAt, freeNm);
    const cells: number[] = [gK];
    while (cells[cells.length - 1] !== sK) cells.push(from.get(cells[cells.length - 1]) as number);
    cells.reverse();
    const line: LatLon[] = cells.map(k => ({ lat: latOf(Math.floor(k / W)), lon: lonOf(k % W) }));
    line[0] = ends[0];
    line[line.length - 1] = ends[1];
    const cellAt = (s: LatLon) => key(rowOf(s.lat), colOf(s.lon));
    const charged = (k: number) => !isFree(k);
    // a straight leg is fine when it stays on usable squares and no closer to land than the plotted line it replaces
    const legOk = (a: number, b: number): boolean => {
        let need = 18;
        for (let i = a; i <= b; i++) if (charged(cells[i]) && !isLandCell(cells[i])) need = Math.min(need, clr(cells[i]));
        const p = line[a], q = line[b];
        const dLon = unw(q.lon - p.lon);
        const n = Math.max(1, Math.ceil(sphereNm(p, q) / 2));
        for (let i = 1; i < n; i++) {
            const k = cellAt({ lat: p.lat + ((q.lat - p.lat) * i) / n, lon: wrap(p.lon + (dLon * i) / n) });
            if (!passable(k) && !isFree(k)) return false;
            if (isLandCell(k) && !isFree(k) && !laneCells.has(k)) return false;
            if (charged(k) && !isLandCell(k) && clr(k) < Math.min(need, 12.5) - 3) return false;
        }
        return true;
    };
    const xy = line.map(p => [p.lon * 60 * Math.cos(p.lat * D2R), p.lat * 60]);
    for (let i = 1; i < xy.length; i++) {
        const span = 360 * 60 * Math.cos(line[i].lat * D2R);
        while (xy[i][0] - xy[i - 1][0] > span / 2) xy[i][0] -= span;
        while (xy[i][0] - xy[i - 1][0] < -span / 2) xy[i][0] += span;
    }
    const keep = new Uint8Array(line.length);
    keep[0] = keep[line.length - 1] = 1;
    const stack: [number, number][] = [[0, line.length - 1]];
    while (stack.length) {
        const [a, b] = stack.pop() as [number, number];
        if (b <= a + 1) continue;
        let best = a + 1, bd = -1;
        const [x1, y1] = xy[a], [x2, y2] = xy[b];
        const L = Math.hypot(x2 - x1, y2 - y1) || 1;
        for (let k = a + 1; k < b; k++) {
            const d = Math.abs((x2 - x1) * (y1 - xy[k][1]) - (x1 - xy[k][0]) * (y2 - y1)) / L;
            if (d > bd) (bd = d), (best = k);
        }
        if (bd > tolNm || !legOk(a, b)) {
            keep[best] = 1;
            stack.push([a, best], [best, b]);
        }
    }
    // then leave out every waypoint the ship does not need: a straight leg past it that keeps the same sea room is shorter
    let idx: number[] = [];
    for (let k = 0; k < line.length; k++) if (keep[k]) idx.push(k);
    for (let changed = true, round = 0; changed && round < 4; round++) {
        changed = false;
        const out = [idx[0]];
        for (let i = 1; i < idx.length - 1; i++) {
            if (legOk(out[out.length - 1], idx[i + 1])) changed = true;
            else out.push(idx[i]);
        }
        out.push(idx[idx.length - 1]);
        idx = out;
    }
    const pts = idx.map(k => line[k]);
    let landLegs = 0;
    for (let i = 1; i < pts.length; i++) if (legOnLand(pts[i - 1], pts[i], landAt, ends, freeNm)) landLegs++;
    return { pts, landLegs };
}
const wrap = (lon: number) => ((((lon + 180) % 360) + 360) % 360) - 180;
const unw = (d: number) => (d > 180 ? d - 360 : d < -180 ? d + 360 : d);
