// SAR search pattern on the map (owner, 2026-12-01): the search area (dashed), each unit's track in its own colour with
// its leg numbers and UTC times at the turns, the commence search point and the end, the datum as IAMSAR draws it (a
// triangle) and, when the drift is on, the datum moved to the commence search time and its drift during the search.
// Started from MapKeeper (stays on the map with the panel closed). Only L.polyline, L.polygon and L.marker + L.divIcon
// (the building blocks proven in Windy; CLAUDE.md); every step guarded.
import { map } from '@windy/map';
import { get } from 'svelte/store';

import { datumAt } from '../lib/sar';
import { sarResult, sarSettings, sarState, type SarResult } from './sarJob';

type Lyr = { remove(): unknown };
let layers: Lyr[] = [];
let unsubs: (() => void)[] = [];
let raf = 0;
let logged = false;

function clear(): void {
    for (const l of layers)
        try {
            l.remove();
        } catch {
            /* gone */
        }
    layers = [];
}

const hhmm = (t: number) => new Date(t).toISOString().slice(11, 16).replace(':', '') + 'Z';
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c);

function mk(lat: number, lon: number, html: string, cls: string, size: [number, number], anchor: [number, number], z = 0): void {
    layers.push(
        L.marker([lat, lon], {
            icon: L.divIcon({ html, className: `pp-sar-ic ${cls}`, iconSize: size, iconAnchor: anchor }),
            interactive: false,
            keyboard: false,
            zIndexOffset: z,
        }).addTo(map),
    );
}

const triangle = (fill: string) => `<svg width="20" height="18" viewBox="0 0 20 18"><path d="M10 1 L19 17 L1 17 Z" fill="${fill}" stroke="#0b1116" stroke-width="1.6"/></svg>`;

function draw(r: SarResult | null): void {
    clear();
    if (!r || !get(sarState).shown) return;
    try {
        const s = get(sarSettings);
        if (s.area && r.areaLL.length > 2)
            layers.push(L.polygon(r.areaLL.map(p => [p.lat, p.lon]) as never, { color: '#e8eef3', weight: 1.5, opacity: 0.8, dashArray: '6 5', fillColor: '#e8eef3', fillOpacity: 0.06, interactive: false }).addTo(map));
        // the datum's drift: to the commence search time (solid) and on during the search (dashed), a dot every hour
        if (s.driftTrack && r.driftPts.length > 1) {
            const before = r.driftPts.filter(p => p.t <= r.datumCst.t).map(p => [p.lat, p.lon]);
            before.push([r.datumCst.lat, r.datumCst.lon]);
            const after = [[r.datumCst.lat, r.datumCst.lon], ...r.driftPts.filter(p => p.t > r.datumCst.t).map(p => [p.lat, p.lon])];
            if (before.length > 1) layers.push(L.polyline(before as never, { color: '#ff8fab', weight: 2.5, opacity: 0.95, interactive: false }).addTo(map));
            if (after.length > 1) layers.push(L.polyline(after as never, { color: '#ff8fab', weight: 2, opacity: 0.9, dashArray: '3 6', interactive: false }).addTo(map));
            // time stamps on the moving datum (owner, 2026-12-01: "put the time stamps on the datum that is moving"): a dot and
            // its UTC time at even steps along the drift, 30 min on a short drift up to 6 h on a long one; none right next to
            // the two datum labels (they carry their own time)
            const t0 = r.driftPts[0].t;
            const t1 = r.driftPts[r.driftPts.length - 1].t;
            const span = t1 - t0;
            const step = (span <= 3 * 3600e3 ? 0.5 : span <= 12 * 3600e3 ? 1 : span <= 36 * 3600e3 ? 3 : 6) * 3600e3;
            const near = (t: number) => Math.abs(t - r.datum0.t) < step / 3 || Math.abs(t - r.datumCst.t) < step / 3;
            for (let t = Math.ceil((t0 + 1) / step) * step; t < t1; t += step) {
                const p = datumAt(r.driftPts, t);
                if (!p || near(t)) continue;
                mk(p.lat, p.lon, `<span></span><b>${hhmm(t)}</b>`, 'pp-sar-ddot', [6, 6], [3, 3], 150);
            }
        }
        for (const u of r.units) {
            const pts = [[u.start.lat, u.start.lon], ...u.legs.map(l => [l.b.lat, l.b.lon])];
            layers.push(L.polyline(pts as never, { color: '#0b1116', weight: 5, opacity: 0.55, interactive: false }).addTo(map));
            layers.push(L.polyline(pts as never, { color: u.color, weight: 2.8, opacity: 0.98, interactive: false, ...(u.kind === 'aircraft' ? { dashArray: '9 5' } : {}) }).addTo(map));
            u.legs.forEach((l, i) => {
                if (s.legNumbers) mk((l.a.lat + l.b.lat) / 2, (l.a.lon + l.b.lon) / 2, `<i style="background:${u.color}">${l.n}</i>`, 'pp-sar-num', [18, 18], [9, 9], 200);
                if (i < u.legs.length - 1) mk(l.b.lat, l.b.lon, `<span style="border-color:${u.color}"></span>${s.turnTimes ? `<b>${hhmm(l.t1)}</b>` : ''}`, 'pp-sar-turn', [8, 8], [4, 4], 100);
            });
            mk(u.start.lat, u.start.lon, `<span style="background:${u.color}"></span><b>CSP ${esc(u.label.replace(/ \(own ship\)/, ''))} ${hhmm(u.start.t)}</b>`, 'pp-sar-csp', [12, 12], [6, 6], 400);
            mk(u.end.lat, u.end.lon, `<span style="border-color:${u.color}"></span><b>End ${r.units.length > 1 ? esc(u.label.replace(/ \(own ship\)/, '')) + ' ' : ''}${hhmm(u.end.t)}</b>`, 'pp-sar-end', [12, 12], [6, 6], 300);
        }
        const moved = r.moved && r.moved.distNm > 0.05;
        mk(r.datum0.lat, r.datum0.lon, `${triangle(moved ? '#ffffff' : '#ff8fab')}<b>Datum ${hhmm(r.datum0.t)}</b>`, 'pp-sar-datum', [20, 18], [10, 12], 500);
        if (moved) mk(r.datumCst.lat, r.datumCst.lon, `${triangle('#ff8fab')}<b>Datum at ${hhmm(r.datumCst.t)} (drifted ${r.moved!.distNm.toFixed(1)} nm)</b>`, 'pp-sar-datum', [20, 18], [10, 12], 500);
    } catch (e) {
        if (!logged) console.error('[galenea] SAR on the map', e);
        logged = true;
    }
}

const later = () => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => draw(get(sarResult)));
};

export function startSarLayer(): void {
    if (unsubs.length) return;
    css();
    unsubs = [sarResult.subscribe(later), sarSettings.subscribe(later)];
}

export function stopSarLayer(): void {
    for (const u of unsubs) u();
    unsubs = [];
    cancelAnimationFrame(raf);
    clear();
}

/** Zoom the map to the search (area, tracks, datum and its drift) */
export function fitSar(): void {
    const r = get(sarResult);
    if (!r) return;
    const pts = [...r.areaLL.map(p => [p.lat, p.lon]), ...r.units.flatMap(u => [[u.start.lat, u.start.lon], ...u.legs.map(l => [l.b.lat, l.b.lon])]), [r.datum0.lat, r.datum0.lon], [r.datumCst.lat, r.datumCst.lon]];
    try {
        map.fitBounds(pts as never, { padding: [40, 40], maxZoom: 12 } as never);
    } catch {
        /* the map is not ready */
    }
}

function css(): void {
    if (document.getElementById('pp-sar-css')) return;
    const st = document.createElement('style');
    st.id = 'pp-sar-css';
    st.textContent = `
.pp-sar-ic{background:none!important;border:0!important}
.pp-sar-ic b{position:absolute;left:12px;top:-7px;white-space:nowrap;font:600 11px/1.3 system-ui,sans-serif;color:#fff;background:rgba(12,18,24,.8);padding:1px 5px;border-radius:4px;pointer-events:none}
.pp-sar-num i{display:flex;align-items:center;justify-content:center;width:18px;height:18px;border-radius:50%;color:#0b1116;font:700 10px/1 system-ui,sans-serif;font-style:normal;border:1px solid #0b1116}
.pp-sar-turn span{display:block;width:8px;height:8px;border-radius:50%;background:#0b1116;border:2px solid}
.pp-sar-turn b{left:9px;top:-15px;font-size:10px;padding:0 4px}
.pp-sar-csp span{display:block;width:12px;height:12px;border:2px solid #0b1116}
.pp-sar-end span{display:block;width:12px;height:12px;background:#0b1116;border:3px solid;border-radius:2px}
.pp-sar-datum b{left:-6px;top:19px;background:#5a1830}
.pp-sar-ddot b{left:8px;top:-7px;background:#5a1830;font-size:10px}
.pp-sar-ddot span{display:block;width:6px;height:6px;border-radius:50%;background:#ff8fab;border:1px solid #0b1116}
`;
    document.head.appendChild(st);
}
