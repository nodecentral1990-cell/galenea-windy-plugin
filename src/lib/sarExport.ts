// SAR: each unit's pattern as a route file (owner, 2026-12-01: "if multiple ships or crafts are engaged then put an option
// to add the name of the craft - and this should be exportable as a pdf and the chosen format as route, for own vessel and
// other vessel as well"). One route per unit (its commence search point, every turn, the end), in any of the plugin's
// route formats; file names <pattern>-<unit name>-<commence search time UTC>.<ext>; "Save all" = one zip, a file per unit.
import { strToU8, zipSync } from 'fflate';

import { exportRoute, type ExportedFile, type ExportFormat } from './formats';
import { computePlan, newRoute, newWaypoint, type Route } from './model';
import { SAR_PATTERNS, type PlacedUnit, type SarPatternId } from './sar';

const p2 = (v: number) => String(v).padStart(2, '0');
/** 20261201T1430Z */
export const utcStamp = (t: number) => {
    const d = new Date(t);
    return `${d.getUTCFullYear()}${p2(d.getUTCMonth() + 1)}${p2(d.getUTCDate())}T${p2(d.getUTCHours())}${p2(d.getUTCMinutes())}Z`;
};
/** Letters, digits, "-" and "_" only (anything else, spaces included, becomes "_") */
export const safePart = (s: string) => s.replace(/[^A-Za-z0-9-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'unit';
export const patternCode = (p: SarPatternId) => (p === 'RS' ? 'Radar' : p);

/** The unit's name as written everywhere: the name typed in, else its part in the pattern ("Own ship", "Ship 2", "Aircraft") */
export const unitTitle = (u: Pick<PlacedUnit, 'name' | 'role'>) => u.name.trim() || u.role.replace(/^Ship 1 \(own ship\)$/, 'Own ship');

/** One unit's pattern as a route: CSP, T1, T2 … END, at the unit's speed from the commence search time */
export function sarUnitRoute(pattern: SarPatternId, u: PlacedUnit): Route | null {
    if (!u.legs.length) return null;
    const p = SAR_PATTERNS.find(x => x.id === pattern);
    const wrap = (lon: number) => ((((lon + 180) % 360) + 360) % 360) - 180;
    const name = `${unitTitle(u)}${u.call.trim() ? ` ${u.call.trim()}` : ''}${u.kind === 'aircraft' ? ' AIRCRAFT TRACK' : ''} - SAR ${p?.short ?? ''} (${patternCode(pattern)})`;
    const rt: Route = { ...newRoute(name), defaultSpeed: Math.round(u.speedKn * 10) / 10, etd: u.start.t, lossMethod: 'manual', useCurrents: false };
    rt.waypoints.push(newWaypoint(u.start.lat, wrap(u.start.lon), 'RL', 'CSP'));
    u.legs.forEach((l, i) => {
        const w = newWaypoint(l.b.lat, wrap(l.b.lon), 'RL', i === u.legs.length - 1 ? 'END' : `T${i + 1}`);
        w.speed = Math.round(u.speedKn * 100) / 100;
        rt.waypoints.push(w);
    });
    rt.source = { format: 'SAR pattern' };
    return rt;
}

/** One unit's route file, named <pattern>-<unit>-<commence search time>.<ext> */
export function sarUnitFile(pattern: SarPatternId, u: PlacedUnit, fmt: ExportFormat, ctx: Parameters<typeof exportRoute>[3] = {}): ExportedFile | null {
    const rt = sarUnitRoute(pattern, u);
    if (!rt) return null;
    const f = exportRoute(fmt, rt, computePlan(rt), ctx);
    // the format's own ending ("_jrc.csv", ".rtz", …) after the file's base name
    const m = f.name.match(/(_furuno|_jrc)?\.[a-z0-9]+$/i);
    return { ...f, name: `${patternCode(pattern)}-${safePart(unitTitle(u))}-${utcStamp(u.start.t)}${m ? m[0] : ''}` };
}

// ---------- user maps (owner, 2026-12-01: "export the other vessels route as a single user map ... so that as a primary
// vessel i can monitor other vessels ... flexible not a hard written rule"). Each unit: its own route file, in the user
// map, or not saved. The user map holds every chosen unit's track (a line), its CSP, turns (with UTC times) and END as
// labelled points, the datum and the search area. Open formats only (GPX 1.1, KML 2.2): no ECDIS maker's own user-chart
// layout could be read and checked here (windy/notes/sar-search-patterns.md, "User maps").

/** r = its own route file, m = in the user map, - = not saved */
export type SarFileChoice = 'r' | 'm' | '-';
export type SarMapFormat = 'gpx' | 'kml';
export interface SarMapExtra {
    datum: { lat: number; lon: number; t: number };
    area: { lat: number; lon: number }[];
}

/** Files for the unit `id`: its track as the route, everyone else in the user map; 'all': every unit its own route */
export const sarPreset = (units: PlacedUnit[], id: string): Record<string, SarFileChoice> => Object.fromEntries(units.map(u => [u.id, id === 'all' || u.id === id ? 'r' : 'm']));
/** The choice for a unit: as set, else as for own ship (own ship the route, the others the user map) */
export const choiceOf = (c: Record<string, SarFileChoice | undefined>, id: string): SarFileChoice => c[id] ?? (id === 'ship1' ? 'r' : 'm');

const x = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const iso = (t: number) => new Date(t).toISOString().replace(/\.\d+Z$/, 'Z');
const hm = (t: number) => `${iso(t).slice(11, 16).replace(':', '')}Z`;
type Pt = [string, { lat: number; lon: number }, number];
/** The labelled points of a unit's track: [label, position, UTC ms] */
const points = (u: PlacedUnit): Pt[] => [['CSP', u.start, u.start.t], ...u.legs.map((l, i): Pt => [i === u.legs.length - 1 ? 'END' : `T${i + 1}`, l.b, l.t1])];
const lon = (p: { lon: number }) => (((((p.lon + 180) % 360) + 360) % 360) - 180).toFixed(6);
const ll = (p: { lat: number; lon: number }) => `lat="${p.lat.toFixed(6)}" lon="${lon(p)}"`;
const kc = (p: { lat: number; lon: number }) => `${lon(p)},${p.lat.toFixed(6)}`;
const NOTE = 'SAR search plan. Planning aid only. Follow the SMC / OSC instructions and IAMSAR Vol. III. Times UTC.';

/** The user map: the units given, the datum and the search area */
export function sarUserMap(pattern: SarPatternId, units: PlacedUnit[], fmt: SarMapFormat, e: SarMapExtra): string {
    const code = patternCode(pattern);
    const what = (u: PlacedUnit) => `${unitTitle(u)}${u.call ? ` ${u.call}` : ''}${u.kind === 'aircraft' ? ' AIRCRAFT TRACK' : ''} - SAR ${code}`;
    const label = (u: PlacedUnit, q: Pt) => `${unitTitle(u)} ${q[0]} ${hm(q[2])}`;
    const ring = e.area.length > 2 ? [...e.area, e.area[0]] : [];
    if (fmt === 'kml') {
        // KML colours are aabbggrr
        const col = (h: string) => `ff${h.slice(5, 7)}${h.slice(3, 5)}${h.slice(1, 3)}`;
        const pt = (n: string, p: { lat: number; lon: number }, t: number) => `<Placemark><name>${x(n)}</name><TimeStamp><when>${iso(t)}</when></TimeStamp><Point><coordinates>${kc(p)}</coordinates></Point></Placemark>`;
        const line = (u: PlacedUnit, i: number) =>
            `<Folder><name>${x(what(u))}</name><Placemark><name>${x(what(u))}</name><Style><LineStyle><color>${col(u.color)}</color><width>3</width></LineStyle></Style><LineString><tessellate>1</tessellate><coordinates>${points(u)
                .map(q => kc(q[1]))
                .join(' ')}</coordinates></LineString></Placemark>${points(u)
                .map(q => pt(label(u, q), q[1], q[2]))
                .join('')}</Folder>\n`;
        return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>SAR ${code} user map</name><description>${x(NOTE)}</description>\n${units.map(line).join('')}${pt(`Datum ${hm(e.datum.t)}`, e.datum, e.datum.t)}${
            ring.length ? `<Placemark><name>Search area</name><Style><LineStyle><color>ff808080</color><width>2</width></LineStyle><PolyStyle><fill>0</fill></PolyStyle></Style><Polygon><outerBoundaryIs><LinearRing><coordinates>${ring.map(kc).join(' ')}</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>` : ''
        }\n</Document></kml>\n`;
    }
    // GPX 1.1: the labelled points first, then a track (a line) per unit and the search area, in the schema's order
    const wpt = (n: string, p: { lat: number; lon: number }, t: number) => `<wpt ${ll(p)}><time>${iso(t)}</time><name>${x(n)}</name></wpt>\n`;
    const trk = (n: string, pts: string) => `<trk><name>${x(n)}</name><trkseg>${pts}</trkseg></trk>\n`;
    return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Passagewise Windy plugin" xmlns="http://www.topografix.com/GPX/1/1">\n<metadata><name>SAR ${code} user map</name><desc>${x(NOTE)}</desc></metadata>\n${wpt(`Datum ${hm(e.datum.t)}`, e.datum, e.datum.t)}${units
        .map(u => points(u).map(q => wpt(label(u, q), q[1], q[2])).join(''))
        .join('')}${units.map(u => trk(what(u), points(u).map(q => `<trkpt ${ll(q[1])}><time>${iso(q[2])}</time></trkpt>`).join(''))).join('')}${ring.length ? trk('Search area', ring.map(p => `<trkpt ${ll(p)}/>`).join('')) : ''}</gpx>\n`;
}

/**
 * The files the choices ask for: a route file (format `fmt`) per unit marked 'r' and one user map (`mapFmt`) of the units
 * marked 'm'. A single file is given as it is; several come in one zip.
 */
export function sarFileSet(pattern: SarPatternId, units: PlacedUnit[], choice: Record<string, SarFileChoice | undefined>, fmt: ExportFormat, mapFmt: SarMapFormat, e: SarMapExtra, ctx: Parameters<typeof exportRoute>[3] = {}): ExportedFile | null {
    const code = patternCode(pattern);
    const stamp = utcStamp(units[0]?.start.t ?? e.datum.t);
    const rt = units.filter(u => choiceOf(choice, u.id) === 'r');
    const mp = units.filter(u => choiceOf(choice, u.id) === 'm');
    const who = rt.length === 1 ? `-for-${safePart(unitTitle(rt[0]))}` : '';
    const out = rt.map(u => sarUnitFile(pattern, u, fmt, ctx)).filter((f): f is ExportedFile => !!f);
    if (mp.length) out.push({ name: `${code}-user-map${who}-${stamp}.${mapFmt}`, mime: mapFmt === 'kml' ? 'application/vnd.google-earth.kml+xml' : 'application/gpx+xml', data: sarUserMap(pattern, mp, mapFmt, e) });
    if (out.length < 2) return out[0] ?? null;
    const files: Record<string, Uint8Array> = {};
    for (const f of out) {
        let n = f.name;
        for (let k = 2; files[n]; k++) n = f.name.replace(/(\.[^.]+)$/, `-${k}$1`);
        files[n] = typeof f.data === 'string' ? strToU8(f.data) : f.data;
    }
    return { name: `${code}-${rt.length === units.length ? 'all-units' : `files${who}`}-${stamp}.zip`, mime: 'application/zip', data: zipSync(files) };
}

