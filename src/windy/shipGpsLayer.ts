// The ship's own GPS on the map (owner, 2026-12-06: "also do the nmea"): a small ship arrow along the heading (or the
// course over ground when there is no gyro), "GPS" and the UTC time of the fix, grey when older than 30 s.
// It never moves the map (Ship Position and other plugins may be following the ship: no fight over the map).
// Started from MapKeeper (stays with the panel closed). Only L.marker + L.divIcon; every step guarded.
import { map } from '@windy/map';
import { get } from 'svelte/store';

import { SHIP_GPS_MAX_AGE, shipGps, shipGpsSettings, type ShipGpsNow } from './shipGps';

let marker: { remove(): unknown } | null = null;
let unsubs: (() => void)[] = [];
let last = 0;
let timer: ReturnType<typeof setTimeout> | null = null;
let ageTick: ReturnType<typeof setInterval> | null = null;

function clear(): void {
    try {
        marker?.remove();
    } catch {
        /* gone */
    }
    marker = null;
}

const hhmmss = (t: number) => new Date(t).toISOString().slice(11, 19);

function draw(): void {
    timer = null;
    last = Date.now();
    clear();
    const f: ShipGpsNow | null = get(shipGps);
    if (!f || f.lat == null || f.lon == null || !get(shipGpsSettings).showOnMap || get(shipGpsSettings).mode === 'off') return;
    try {
        const old = Date.now() - f.at > SHIP_GPS_MAX_AGE;
        const dir = f.hdg ?? f.cog;
        const col = old ? '#9aa4ad' : '#ffd166';
        const arrow = `<svg width="26" height="26" viewBox="-13 -13 26 26" style="transform:rotate(${dir ?? 0}deg)"><path d="M0 -11 L6 8 L0 4 L-6 8 Z" fill="${col}" stroke="#0b1116" stroke-width="1.6"/></svg>`;
        const what = `GPS ${hhmmss(f.fixT ?? f.at)} UTC${f.sog != null ? ` · ${f.sog.toFixed(1)} kn` : ''}${old ? ' · old' : ''}`;
        marker = L.marker([f.lat, f.lon], {
            icon: L.divIcon({ html: `${arrow}<b>${what}</b>`, className: 'pp-shipgps', iconSize: [26, 26], iconAnchor: [13, 13] }),
            interactive: false,
            keyboard: false,
            zIndexOffset: 900,
        }).addTo(map);
    } catch {
        /* the map can do without it */
    }
}

/** at most every 2 s (a GPS may send several sentences a second) */
function later(): void {
    if (timer) return;
    timer = setTimeout(draw, Math.max(0, 2000 - (Date.now() - last)));
}

function css(): void {
    if (document.getElementById('pp-shipgps-css')) return;
    const st = document.createElement('style');
    st.id = 'pp-shipgps-css';
    st.textContent = `.pp-shipgps{background:none!important;border:0!important}
.pp-shipgps b{position:absolute;left:24px;top:3px;white-space:nowrap;font:600 11px/1.3 system-ui,sans-serif;color:#fff;background:rgba(12,18,24,.85);padding:1px 5px;border-radius:4px;pointer-events:none}`;
    document.head.appendChild(st);
}

export function startShipGpsLayer(): void {
    if (unsubs.length) return;
    css();
    unsubs = [shipGps.subscribe(later), shipGpsSettings.subscribe(later)];
    ageTick = setInterval(later, 15_000); // turns grey when the GPS goes quiet
}

export function stopShipGpsLayer(): void {
    for (const u of unsubs) u();
    unsubs = [];
    if (timer) clearTimeout(timer);
    if (ageTick) clearInterval(ageTick);
    timer = null;
    ageTick = null;
    clear();
}
