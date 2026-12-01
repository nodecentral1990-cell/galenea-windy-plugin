// SAR (owner, 2026-12-01): names of the units, a route file per unit in any route format, user maps (GPX / KML) with the
// per-unit choice and presets, the zip, and the search plan as a PDF. Notes: windy/notes/sar-user-maps.md.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { strFromU8, unzipSync } from 'fflate';

import { EXPORT_FORMATS, importRoute } from '../src/lib/formats';
import { XMLValidator } from 'fast-xml-parser';
import { buildSar, defaultSarInputs, placeUnits, toLatLon, type PlacedUnit, type SarInputs } from '../src/lib/sar';
import { choiceOf, safePart, sarFileSet, sarPreset, sarUnitFile, sarUnitRoute, sarUserMap, unitTitle, utcStamp } from '../src/lib/sarExport';
import { sarPdfFrom, sarPlanPdf } from '../src/lib/sarPdf';

const CST = Date.UTC(2026, 11, 1, 14, 30);
const DATUM = { lat: 45, lon: -30 };
const COLORS = ['#ffd400', '#00e5ff', '#7cfc00', '#da70d6'];

function plan(o: Partial<SarInputs>, names: [string, string][] = []) {
    const inp = { ...defaultSarInputs(), ...o };
    const geom = buildSar(inp);
    const units = placeUnits(geom, DATUM, CST, geom.units.map((u, i) => (u.kind === 'aircraft' ? '#ff4fd8' : COLORS[i % 4])));
    units.forEach((u, i) => {
        if (names[i]) [u.name, u.call] = names[i];
        if (u.name) u.label = u.name;
    });
    const r = { geom, units, datum0: { ...DATUM, t: CST - 2 * 3600e3 }, datumCst: { ...DATUM, t: CST }, driftPts: [], driftMissing: false, wxCst: null, driftNow: null, moved: null, end: CST, areaLL: geom.area.map(p => toLatLon(DATUM, p)), warnings: geom.warnings, source: '' };
    const st = { datum: { ...DATUM, t: CST - 2 * 3600e3, source: 'typed in' }, cst: CST, inp, drift: { on: false, object: 'piw', ownPct: null, wind: 'forecast', windDir: null, windKn: null, current: 'none', curSet: null, curKn: null, withWater: false }, shown: true };
    return { r, st, units };
}

/** The text drawn in a PDF made by lib/pdf (literal strings, octal escapes back to Latin-1) */
function pdfText(bytes: Uint8Array): string[] {
    const s = Buffer.from(bytes).toString('latin1');
    return [...s.matchAll(/\(((?:\\.|[^\\)])*)\) Tj/g)].map(m => Buffer.from(m[1].replace(/\\([0-7]{3})/g, (_, o) => String.fromCharCode(parseInt(o, 8))).replace(/\\(.)/g, '$1'), 'latin1').toString('latin1').replace(/\x96/g, '–'));
}

test('SAR files: names are safe, <pattern>-<unit>-<commence search time UTC>.<ext>', () => {
    assert.equal(utcStamp(CST), '20261201T1430Z');
    assert.equal(safePart('MV Atlantic Star'), 'MV_Atlantic_Star');
    assert.equal(safePart('Rescue 116 / "Coastguard"'), 'Rescue_116_Coastguard');
    assert.equal(safePart('Мир'), 'unit');
    const { units } = plan({ pattern: 'SS' }, [['MV Atlantic Star', '9HA1234']]);
    assert.equal(sarUnitFile('SS', units[0], 'rtz')!.name, 'SS-MV_Atlantic_Star-20261201T1430Z.rtz');
    assert.equal(sarUnitFile('SS', units[0], 'gpx')!.name, 'SS-MV_Atlantic_Star-20261201T1430Z.gpx');
    assert.equal(sarUnitFile('SS', units[0], 'furuno')!.name, 'SS-MV_Atlantic_Star-20261201T1430Z_furuno.rtz');
    assert.equal(sarUnitFile('SS', units[0], 'jrc')!.name, 'SS-MV_Atlantic_Star-20261201T1430Z_jrc.csv');
    // no name typed: the unit's part in the pattern
    const { units: u2 } = plan({ pattern: 'RS', ships: 2 });
    assert.deepEqual(u2.map(u => unitTitle(u)), ['Own ship', 'Ship 2']);
    assert.equal(sarUnitFile('RS', u2[1], 'rtz')!.name, 'Radar-Ship_2-20261201T1430Z.rtz');
});

test('SAR route per unit: its waypoints are its legs (CSP, T1 … END); route name = unit name + pattern; aircraft marked', () => {
    const { units } = plan({ pattern: 'PS', ships: 3 }, [['MV Atlantic Star', ''], ['MV Nordic Spirit', 'LAXY7'], ['Kota Mas', '']]);
    assert.equal(units.length, 3);
    for (const u of units) {
        const rt = sarUnitRoute('PS', u)!;
        assert.equal(rt.waypoints.length, u.legs.length + 1);
        assert.deepEqual(rt.waypoints.map(w => w.name), ['CSP', ...u.legs.slice(0, -1).map((_, i) => `T${i + 1}`), 'END']);
        assert.ok(Math.abs(rt.waypoints[0].lat - u.start.lat) < 1e-9 && Math.abs(rt.waypoints[0].lon - u.start.lon) < 1e-9);
        u.legs.forEach((l, i) => assert.ok(Math.abs(rt.waypoints[i + 1].lat - l.b.lat) < 1e-9 && Math.abs(rt.waypoints[i + 1].lon - l.b.lon) < 1e-9));
        assert.match(rt.name, new RegExp(`^${u.name} .*SAR Parallel track \\(PS\\)$`));
        // the file read back: same waypoints and name
        const f = sarUnitFile('PS', u, 'rtz')!;
        const back = importRoute(f.name, new TextEncoder().encode(f.data as string));
        assert.equal(back.waypoints.length, u.legs.length + 1);
        assert.match(back.name, new RegExp(u.name));
        assert.ok(Math.abs(back.waypoints.at(-1)!.lat - u.end.lat) < 1e-5);
    }
    assert.match(sarUnitRoute('PS', units[1])!.name, /^MV Nordic Spirit LAXY7 /);
    const { units: csc } = plan({ pattern: 'CSC' }, [['MV Atlantic Star', ''], ['Rescue 116', '']]);
    const air = sarUnitRoute('CSC', csc[1])!;
    assert.match(air.name, /^Rescue 116 AIRCRAFT TRACK - SAR Ship \+ aircraft \(CSC\)$/);
    assert.equal(air.defaultSpeed, 120);
    const gpx = sarUnitFile('CSC', csc[1], 'gpx')!;
    assert.equal((String(gpx.data).match(/<rtept /g) ?? []).length, csc[1].legs.length + 1);
});

const EXTRA = { datum: { ...DATUM, t: CST }, area: [] as { lat: number; lon: number }[] };

test('SAR "every unit its own route": one zip, one file per unit, each with its own legs', () => {
    const { units } = plan({ pattern: 'PS', ships: 4 }, [['A', ''], ['B', ''], ['C', ''], ['C', '']]);
    const z = sarFileSet('PS', units, sarPreset(units, 'all'), 'rtz', 'gpx', EXTRA)!;
    assert.equal(z.name, 'PS-all-units-20261201T1430Z.zip');
    const files = unzipSync(z.data as Uint8Array);
    const names = Object.keys(files);
    assert.deepEqual(names, ['PS-A-20261201T1430Z.rtz', 'PS-B-20261201T1430Z.rtz', 'PS-C-20261201T1430Z.rtz', 'PS-C-20261201T1430Z-2.rtz']);
    names.forEach((n, i) => assert.equal((strFromU8(files[n]).match(/<waypoint /g) ?? []).length, units[i].legs.length + 1));
    // every route format of the plugin works for a SAR unit
    for (const f of EXPORT_FORMATS) assert.ok(sarUnitFile('PS', units[0], f.id), f.id);
});

test('SAR files per vessel: own ship = route + the others as one user map; "for ship X" the other way round; leave out', () => {
    const { r, units } = plan({ pattern: 'PS', ships: 3 }, [['MV Atlantic Star', ''], ['MV Nordic Spirit', 'LAXY7'], ['Kota Mas', '']]);
    const e = { datum: r.datumCst, area: r.areaLL };
    // default (nothing chosen): own ship's route, ships 2 and 3 in the user map
    assert.deepEqual(units.map(u => choiceOf({}, u.id)), ['r', 'm', 'm']);
    let z = sarFileSet('PS', units, {}, 'rtz', 'gpx', e)!;
    assert.equal(z.name, 'PS-files-for-MV_Atlantic_Star-20261201T1430Z.zip');
    let files = unzipSync(z.data as Uint8Array);
    assert.deepEqual(Object.keys(files), ['PS-MV_Atlantic_Star-20261201T1430Z.rtz', 'PS-user-map-for-MV_Atlantic_Star-20261201T1430Z.gpx']);
    const gpx = strFromU8(files['PS-user-map-for-MV_Atlantic_Star-20261201T1430Z.gpx']);
    assert.ok(!gpx.includes('MV Atlantic Star'), 'own ship is not in its own user map');
    assert.match(gpx, /<trk><name>MV Nordic Spirit LAXY7 - SAR PS<\/name>/);
    // for ship 2: its route, own ship and ship 3 in the user map
    const c2 = sarPreset(units, 'ship2');
    assert.deepEqual(c2, { ship1: 'm', ship2: 'r', ship3: 'm' });
    z = sarFileSet('PS', units, c2, 'rt3', 'kml', e)!;
    files = unzipSync(z.data as Uint8Array);
    assert.deepEqual(Object.keys(files), ['PS-MV_Nordic_Spirit-20261201T1430Z.rt3', 'PS-user-map-for-MV_Nordic_Spirit-20261201T1430Z.kml']);
    const kml = strFromU8(files['PS-user-map-for-MV_Nordic_Spirit-20261201T1430Z.kml']);
    assert.ok(kml.includes('MV Atlantic Star') && kml.includes('Kota Mas') && !kml.includes('<name>MV Nordic Spirit'));
    // only a user map (everyone else left out): one file, no zip
    const one = sarFileSet('PS', units, { ship1: '-', ship2: 'm', ship3: '-' }, 'rtz', 'gpx', e)!;
    assert.equal(one.name, 'PS-user-map-20261201T1430Z.gpx');
    assert.equal(sarFileSet('PS', units, { ship1: '-', ship2: '-', ship3: '-' }, 'rtz', 'gpx', e), null);
});

test('SAR user map GPX 1.1: a track per unit through CSP, turns and END, labelled points with UTC times, datum, area', () => {
    const { r, units } = plan({ pattern: 'CSC' }, [['MV Atlantic Star', ''], ['Rescue 116', '']]);
    const gpx = sarUserMap('CSC', units, 'gpx', { datum: r.datumCst, area: r.areaLL });
    assert.match(gpx, /^<\?xml version="1\.0" encoding="UTF-8"\?>\n<gpx version="1\.1" creator="Passagewise Windy plugin" xmlns="http:\/\/www\.topografix\.com\/GPX\/1\/1">/);
    assert.match(gpx, /Planning aid only\. Follow the SMC \/ OSC instructions and IAMSAR Vol\. III\./);
    // GPX's order: metadata, wpt, rte, trk
    assert.ok(gpx.lastIndexOf('<wpt ') < gpx.indexOf('<trk>'));
    assert.equal(XMLValidator.validate(gpx), true, 'well-formed XML');
    const trks = [...gpx.matchAll(/<trk><name>([^<]*)<\/name><trkseg>(.*?)<\/trkseg><\/trk>/g)];
    assert.deepEqual(trks.map(t => t[1]), ['MV Atlantic Star - SAR CSC', 'Rescue 116 AIRCRAFT TRACK - SAR CSC', 'Search area']);
    units.forEach((u, i) => {
        const pts = [...trks[i][2].matchAll(/<trkpt lat="([-\d.]+)" lon="([-\d.]+)"><time>([^<]+)<\/time>/g)];
        assert.equal(pts.length, u.legs.length + 1);
        assert.ok(Math.abs(Number(pts[0][1]) - u.start.lat) < 1e-6 && Math.abs(Number(pts[0][2]) - u.start.lon) < 1e-6);
        assert.ok(Math.abs(Number(pts.at(-1)![1]) - u.end.lat) < 1e-6 && Math.abs(Number(pts.at(-1)![2]) - u.end.lon) < 1e-6);
        assert.equal(pts.at(-1)![3], new Date(u.end.t).toISOString().replace(/\.\d+Z$/, 'Z'));
    });
    assert.ok(gpx.includes('<name>MV Atlantic Star CSP 1430Z</name>') && gpx.includes('<name>Rescue 116 T1 '));
    assert.match(gpx, /<name>Rescue 116 END \d{4}Z<\/name>/);
    assert.match(gpx, /<wpt lat="45\.000000" lon="-30\.000000"><time>2026-12-01T14:30:00Z<\/time><name>Datum 1430Z<\/name><\/wpt>/);
    assert.equal((trks[2][2].match(/<trkpt /g) ?? []).length, 5, 'the area closed (4 corners + the first again)');
});

test('SAR user map KML 2.2: a line per unit in its colour, points with times, datum, area polygon; names escaped', () => {
    const { r, units } = plan({ pattern: 'PS', ships: 2 }, [['A & B <Rescue>', ''], ['Kota Mas', '']]);
    const kml = sarUserMap('PS', units, 'kml', { datum: r.datumCst, area: r.areaLL });
    assert.match(kml, /<kml xmlns="http:\/\/www\.opengis\.net\/kml\/2\.2"><Document><name>SAR PS user map<\/name>/);
    assert.ok(kml.includes('A &#38; B &#60;Rescue&#62;') && !kml.includes('<Rescue>'));
    assert.equal((kml.match(/<LineString>/g) ?? []).length, 2);
    // yellow #ffd400 as KML aabbggrr
    assert.ok(kml.includes('<color>ff00d4ff</color>'));
    const lines = [...kml.matchAll(/<LineString><tessellate>1<\/tessellate><coordinates>([^<]*)<\/coordinates>/g)].map(m => m[1].split(' '));
    units.forEach((u, i) => {
        assert.equal(lines[i].length, u.legs.length + 1);
        const [lo, la] = lines[i][0].split(',').map(Number);
        assert.ok(Math.abs(la - u.start.lat) < 1e-6 && Math.abs(lo - u.start.lon) < 1e-6, 'KML is lon,lat');
    });
    assert.equal((kml.match(/<Point>/g) ?? []).length, units.reduce((s, u) => s + u.legs.length + 1, 0) + 1, 'every CSP / turn / END + the datum');
    assert.match(kml, /<TimeStamp><when>2026-12-01T14:30:00Z<\/when><\/TimeStamp>/);
    assert.equal((kml.match(/<Polygon>/g) ?? []).length, 1);
    assert.equal(XMLValidator.validate(kml), true, 'well-formed XML');
});

test('SAR search plan PDF: title, the planning-aid line, datum, numbers, area, one table per unit, UTC positions', () => {
    const { r, st, units } = plan({ pattern: 'CSC' }, [['MV Atlantic Star', '9HA1234'], ['Rescue 116', '']]);
    const bytes = sarPlanPdf(sarPdfFrom(r as never, st as never, 0, Date.UTC(2026, 11, 1, 12, 5)));
    if (process.env.SAR_PDF_OUT) writeFileSync(process.env.SAR_PDF_OUT, bytes);
    const txt = pdfText(bytes);
    const all = txt.join('\n');
    assert.ok(Buffer.from(bytes).toString('latin1').startsWith('%PDF-1.4'));
    assert.ok(txt.includes('Search plan – Co-ordinated vessel-aircraft search (CSC)'));
    assert.ok(txt.includes('Planning aid only. Follow the SMC / OSC instructions and IAMSAR Vol. III.'));
    assert.match(all, /Created 2026-12-01 12:05 UTC/);
    assert.match(all, /Datum 45°00\.000'N 030°00\.000'W at 2026-12-01 12:30 UTC \(typed in\)/);
    assert.match(all, /Aircraft: 120 kn TAS, track spacing S 2 NM, leg length L 20 NM, 10 legs\./);
    assert.match(all, /Vs = \(S × Va\) \/ \(L \+ S\)/);
    assert.match(all, /Coverage: not worked out here/);
    assert.equal(txt.filter(t => /^[A-D] \d{2}°\d{2}\.\d{3}'[NS] \d{3}°\d{2}\.\d{3}'[EW]$/.test(t)).length, 4, 'four corners of the area');
    assert.ok(txt.includes('MV Atlantic Star  ·  call sign 9HA1234') && txt.includes('Rescue 116'));
    assert.equal(txt.filter(t => t === 'Commence search point').length, units.length, 'one table per unit');
    assert.ok(txt.filter(t => t === 'Turn at (UTC)').length >= units.length);
    for (const u of units) for (const l of u.legs) assert.ok(txt.includes(`${String(Math.round(l.course) % 360).padStart(3, '0')}°`));
    assert.ok(txt.filter(t => /^\d{2}°\d{2}\.\d{3}'[NS] \d{3}°\d{2}\.\d{3}'[EW]$/.test(t)).length >= units.reduce((s, u) => s + u.legs.length + 1, 0));
    assert.ok(txt.includes('Drawing of the pattern (north up)') && txt.some(t => / NM$/.test(t)), 'the drawing with a scale bar');
    assert.ok(!/ship's time|local time|LT\b/i.test(all));
    assert.ok(!all.includes('?'), 'no letter lost');
});

test('SAR search plan PDF: the drift used (leeway + current, source) and a coverage from the sweep width', () => {
    const { r, st } = plan({ pattern: 'SS', S: 4.2 }, [['Мир', '']]);
    Object.assign(st.drift, { on: true, object: 'raft', wind: 'observed', windDir: 270, windKn: 20, current: 'observed', curSet: 180, curKn: 0.5 });
    Object.assign(r, { driftNow: { kn: Math.hypot(1.42, 0.5), toward: (Math.atan2(1.42, -0.5) * 180) / Math.PI, leeKn: 1.42, leeToward: 90 }, wxCst: { windKn: 20, windDir: 270, cur: { kn: 0.5, set: 180 } }, moved: { distNm: 3, course: 109 }, source: 'wind as observed; current as observed' });
    (st as Record<string, unknown>).sw = { wc: 4.2, what: '4-person liferaft, visibility 10 NM, fw 1' };
    const txt = pdfText(sarPlanPdf(sarPdfFrom(r as never, st as never, 0.071, CST))).join('\n');
    assert.match(txt, /leeway 7\.1 % of the wind/);
    assert.match(txt, /Wind 270° 20 kn \(observed on scene\): leeway 1\.42 kn toward 090°/);
    assert.match(txt, /Total water current \(observed on scene\): 0\.50 kn setting 180°/);
    assert.match(txt, /Drift = leeway \+ current \(vector sum\): 1\.51 kn toward 109°; the datum moved 3\.0 NM on 109°/);
    assert.match(txt, /Source: wind as observed; current as observed\./);
    assert.match(txt, /Coverage C = W \/ S = 4\.2 \/ 4\.2 = 1\.00/);
    assert.match(txt, /Letters outside the Latin alphabet in the names are shown as "\?"/);
});
