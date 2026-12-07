import './geo-setup';
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { readFileSync } from 'node:fs';
import { distanceRow, findPorts, keepOffLand, laneWaypoints, nearestNode, plotRoute, ports, seaRoute, seaRouteOptions, setSeaNetData, unwrapPath } from '../src/lib/seaNet';
import { isLand } from '../src/lib/landMask';
setSeaNetData(JSON.parse(readFileSync(new URL('../data/seanet/seanet.json', import.meta.url), 'utf8')));

const port = (code: string) => {
    const p = ports().find(x => x.code === code);
    assert.ok(p, code);
    return p!;
};
const route = (a: string, b: string) => {
    const r = seaRoute(port(a), port(b));
    assert.ok(r, `${a}-${b}`);
    return r!;
};

test('port list loads and can be searched', () => {
    assert.ok(ports().length > 1500);
    assert.equal(findPorts('NLRTM')[0].name, 'Rotterdam');
    assert.equal(findPorts('rotter')[0].code, 'NLRTM');
    assert.ok(findPorts('nhava').some(p => p.code === 'INNSA'));
});

test('sea distances are sensible and pass the right canals (sanity bounds, not exact figures)', () => {
    const t0 = Date.now();
    const sinRtm = route('SGSIN', 'NLRTM');
    // well over the great circle (~5,600 nm) and through Suez
    assert.ok(sinRtm.distNm > 7800 && sinRtm.distNm < 8800, `${sinRtm.distNm}`);
    assert.ok(sinRtm.via.includes('Suez Canal'), sinRtm.via.join());
    assert.ok(sinRtm.via.includes('Strait of Gibraltar'));
    const colNyc = route('PAONX', 'USNYC');
    assert.ok(colNyc.distNm > 1800 && colNyc.distNm < 2150, `${colNyc.distNm}`);
    const rtmNyc = route('NLRTM', 'USNYC');
    assert.ok(rtmNyc.distNm > 3200 && rtmNyc.distNm < 3700, `${rtmNyc.distNm}`);
    assert.ok(rtmNyc.via.includes('Dover Strait'), rtmNyc.via.join());
    // across the Pacific (date line): Los Angeles to Tokyo, roughly 4,800–5,200 nm
    const laxTyo = route('USLAX', 'JPTYO');
    assert.ok(laxTyo.distNm > 4500 && laxTyo.distNm < 5400, `${laxTyo.distNm}`);
    const nsaJea = route('INNSA', 'AEJEA');
    assert.ok(nsaJea.via.includes('Strait of Hormuz'), nsaJea.via.join());
    assert.ok(Date.now() - t0 < 3000, 'fast enough');
});

test('distance row gives GC ≤ RL and sea ≥ GC; drawing path has no date-line jump', () => {
    const a = port('USLAX');
    const b = port('JPTYO');
    const r = distanceRow('LA', a, 'Tokyo', b);
    assert.ok(r.gcNm <= r.rlNm + 1e-6);
    assert.ok(r.sea && r.sea.distNm >= r.gcNm - 1);
    const pts = unwrapPath(r.sea!.path);
    for (let i = 1; i < pts.length; i++) assert.ok(Math.abs(pts[i][1] - pts[i - 1][1]) < 180);
    assert.ok(nearestNode({ lat: 0, lon: -30 })!.nm < 200);
});

test('places along a planned route: ports and straits in route order with distance to go', async () => {
    const { computePlan, newRoute, newWaypoint } = await import('../src/lib/model');
    const { placesAlongRoute } = await import('../src/lib/distances');
    const r = newRoute('Gib');
    // west of Gibraltar to east of it, through the strait
    r.waypoints = [newWaypoint(36.0, -7.0), newWaypoint(35.95, -5.6), newWaypoint(36.2, -3.0)];
    r.etd = Date.UTC(2026, 10, 2, 0);
    r.defaultSpeed = 12;
    const plan = computePlan(r);
    const pl = placesAlongRoute(plan);
    const gib = pl.find(p => p.name === 'Strait of Gibraltar');
    assert.ok(gib, pl.map(p => p.name).join());
    assert.ok(gib!.alongNm > 40 && gib!.alongNm < 90, `${gib!.alongNm}`);
    assert.ok(Math.abs(gib!.alongNm + gib!.toGoNm - plan.totalNm) < 1e-6);
    assert.ok(gib!.etaMs != null && gib!.etaMs > r.etd!);
    for (let i = 1; i < pl.length; i++) assert.ok(pl[i].alongNm >= pl[i - 1].alongNm);
    assert.ok(pl.some(p => p.kind === 'port'), 'some port near the strait');
});

test('route options (owner, 2026-12-06): Singapore – Rotterdam via Suez, or round the Cape of Good Hope', () => {
    const opts = seaRouteOptions(port('SGSIN'), port('NLRTM'));
    assert.ok(opts.length >= 2, opts.map(o => o.label).join());
    assert.equal(opts[0].label, 'Shortest');
    assert.ok(opts[0].route.via.includes('Suez Canal'));
    const cape = opts.find(o => o.avoid.includes('Suez Canal'));
    assert.ok(cape, 'an option without Suez');
    assert.ok(!cape!.route.via.includes('Suez Canal') && cape!.route.via.includes('Cape of Good Hope'), cape!.route.via.join());
    // round the Cape is roughly 11,000–12,500 nm
    assert.ok(cape!.route.distNm > 10500 && cape!.route.distNm < 13000, `${cape!.route.distNm}`);
    // Balboa / New York: through Panama, and an option without it (round South America)
    const pan = seaRouteOptions(port('USLAX'), port('USNYC'));
    assert.ok(pan[0].route.via.includes('Panama Canal'), pan[0].route.via.join());
    const noPan = pan.find(o => o.avoid.includes('Panama Canal'));
    assert.ok(noPan && !noPan.route.via.includes('Panama Canal') && noPan.route.distNm > pan[0].route.distNm + 3000, noPan?.route.via.join());
});

test('route waypoints keep every leg off land (owner, 2026-12-06: "it shouldnt pass over the islands")', () => {
    const sgRtm = seaRouteOptions(port('SGSIN'), port('NLRTM'))[0].route.path;
    // the plain thinning cut corners over land (Cape Guardafui, Cape St Vincent ...)
    const plain = laneWaypoints(sgRtm, 8, null).pts;
    assert.ok(laneWaypoints(plain, 0, isLand, 12).landLegs > 0, 'the old way crossed land');
    const w = laneWaypoints(keepOffLand(sgRtm, isLand, 12), 8, isLand, 12);
    assert.equal(w.landLegs, 0);
    assert.ok(w.pts.length < 80, `${w.pts.length} waypoints`);
    // round the tip of Somalia: no waypoint on land there, and the leg past Cape Guardafui stays at sea
    // (lane points inside canals and narrow straits read as land on the coarse map, so only the Gulf of Aden is checked here)
    assert.ok(w.pts.filter(p => p.lat > 8 && p.lat < 16 && p.lon > 44 && p.lon < 56).every(p => !isLand(p.lat, p.lon)));
    const gr = laneWaypoints(keepOffLand(seaRouteOptions(port('GRPIR'), port('ITGOA')).find(o => o.label === 'No Corinth Canal')!.route.path, isLand, 12), 8, isLand, 12);
    assert.equal(gr.landLegs, 0);
});
test('plotted route keeps sea room off coasts and capes (owner, 2026-12-06: "i am not happy with auto route that was generated")', () => {
    /** true when land (coarse map) is within `nm` of the point */
    const landNear = (lat: number, lon: number, nm: number) => {
        for (let dy = -nm; dy <= nm; dy += 2)
            for (let dx = -nm; dx <= nm; dx += 2) if (Math.hypot(dx, dy) <= nm && isLand(lat + dy / 60, lon + dx / 60 / Math.cos((lat * Math.PI) / 180))) return true;
        return false;
    };
    /** points every ~3 nm along the waypoints inside a box */
    const along = (pts: { lat: number; lon: number }[], box: [number, number, number, number]) => {
        const out: { lat: number; lon: number }[] = [];
        for (let k = 1; k < pts.length; k++) {
            const p = pts[k - 1], q = pts[k];
            const n = Math.max(1, Math.ceil(sphere(p, q) / 3));
            for (let j = 0; j <= n; j++) {
                const s = { lat: p.lat + ((q.lat - p.lat) * j) / n, lon: p.lon + ((q.lon - p.lon) * j) / n };
                if (s.lat > box[0] && s.lat < box[1] && s.lon > box[2] && s.lon < box[3]) out.push(s);
            }
        }
        return out;
    };
    const sgRtm = seaRouteOptions(port('SGSIN'), port('NLRTM'))[0].route.path;
    const w = plotRoute(sgRtm, isLand, 12);
    assert.ok(w.pts.length < 45, `${w.pts.length} waypoints`);
    // only the port approaches / Suez are left touching the coarse map
    assert.ok(w.landLegs <= 2, `${w.landLegs} legs on land`);
    // off Portugal (Cabo da Roca to Cape St Vincent) and round Sri Lanka: at least 8 nm off on the land map all the way
    for (const [name, box] of [['Portugal', [37.3, 42.5, -10.5, -8.0]], ['Sri Lanka', [5.0, 7.5, 78.5, 83.0]], ['Gulf of Aden', [11.0, 14.0, 45.0, 51.0]]] as const) {
        const s = along(w.pts, box as unknown as [number, number, number, number]);
        assert.ok(s.length > 5, `${name}: route passes`);
        assert.ok(s.every(p => !landNear(p.lat, p.lon, 8)), `${name}: closer than 8 nm`);
    }
    // the lanes themselves did not keep that room (a few miles off Portugal)
    assert.ok(along(sgRtm, [37.3, 42.5, -10.5, -8.0]).some(p => landNear(p.lat, p.lon, 8)), 'the lane was close inshore');
    // a short sea passage keeps working
    const gr = plotRoute(seaRouteOptions(port('GRPIR'), port('ITGOA')).find(o => o.label === 'No Corinth Canal')!.route.path, isLand, 12);
    assert.equal(gr.landLegs, 0);
});

test('route options: no Panama also offers round Cape Horn instead of the Strait of Magellan', () => {
    const list = seaRouteOptions(port('USLAX'), port('USNYC'));
    const mag = list.find(o => o.avoid.length === 1 && o.avoid[0] === 'Panama Canal');
    const horn = list.find(o => o.avoid.includes('Panama Canal') && o.avoid.includes('Strait of Magellan'));
    assert.ok(mag && mag.route.via.includes('Strait of Magellan'), mag?.route.via.join());
    assert.ok(horn && !horn.route.via.includes('Strait of Magellan') && horn.route.via.includes('Cape Horn'), horn?.route.via.join());
    assert.ok(horn!.route.distNm > mag!.route.distNm, 'round the Horn is longer');
});

const sphere = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => Math.hypot(a.lat - b.lat, (a.lon - b.lon) * Math.cos((a.lat * Math.PI) / 180)) * 60;
