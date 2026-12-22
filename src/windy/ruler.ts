// Ruler on the map (owner, 2026-12-10: "a free hand rular - with option of gc or rl - and corresponding distance displayed
// on top of it"). Right-click → "Measure distance from here" (or from a waypoint): the line follows the mouse, each click
// adds a point, every leg shows its distance and course, the bar on the map shows the total and switches GC / RL.
// Done (or Esc) stops adding points and leaves the line to read; Clear takes it off. It never changes the route.
// Only L.polyline and L.marker + L.divIcon (proven in Windy); every step guarded. Started / stopped from MapKeeper.
// Owner, 2026-12-22: called "Divider" on screen; points can be dragged after plotting, a double click ends the plotting,
// right-click on a point offers to delete it. (Names in the code stay "ruler".)
import { map } from '@windy/map';
import { writable, get } from 'svelte/store';

import { logEvent } from '../lib/activityLog';
import { fmtLat, fmtLon } from '../lib/format';
import { legGeometry, legPolyline, type LatLon } from '../lib/geo';
import { quietClicks } from './clickGuard';
import { openMenu } from './contextMenu';

export type RulerMode = 'RL' | 'GC';
const KEY = 'windy-plugin-passage-plan:rulerMode';

function loadMode(): RulerMode {
    try {
        return localStorage.getItem(KEY) === 'GC' ? 'GC' : 'RL';
    } catch {
        return 'RL';
    }
}

/** The ruler: its points, the mode, and whether clicks still add points */
export const ruler = writable<{ pts: LatLon[]; mode: RulerMode; adding: boolean }>({ pts: [], mode: loadMode(), adding: false });

let cursor: LatLon | null = null;
let layers: { remove(): unknown }[] = [];
/** The point markers (draggable), kept between redraws so a drag is never broken */
let ptMarkers: L.Marker[] = [];
let dragIdx: number | null = null;
let bar: HTMLDivElement | null = null;
let raf = 0;

const fmtNm = (nm: number) => (nm < 10 ? nm.toFixed(2) : nm.toFixed(1));
const crs = (c: number) => `${String(Math.round(c) % 360).padStart(3, '0')}°`;

/** Each leg (distance, course at its start) and the total, for the points so far plus the mouse */
export function rulerLegs(pts: LatLon[], mode: RulerMode): { distNm: number; course: number }[] {
    const out: { distNm: number; course: number }[] = [];
    for (let i = 1; i < pts.length; i++) {
        const g = legGeometry(pts[i - 1], pts[i], mode);
        out.push({ distNm: g.distNm, course: g.course });
    }
    return out;
}

function clearLayers(): void {
    for (const l of layers)
        try {
            l.remove();
        } catch {
            /* gone */
        }
    layers = [];
}

function draw(): void {
    raf = 0;
    clearLayers();
    const r = get(ruler);
    const last = r.pts[r.pts.length - 1];
    // the line to the mouse only once it is away from the last point (no "0.00 nm" leg)
    const live = r.adding && cursor && last && legGeometry(last, cursor, r.mode).distNm > 0.05;
    const pts = live && cursor ? [...r.pts, cursor] : r.pts;
    try {
        for (let i = 1; i < pts.length; i++) {
            const line = legPolyline(pts[i - 1], pts[i], r.mode, 20);
            layers.push(L.polyline(line as never, { color: '#0b1116', weight: 5, opacity: 0.55, interactive: false }).addTo(map));
            layers.push(L.polyline(line as never, { color: '#ffd400', weight: 2.5, opacity: 1, dashArray: live && i === pts.length - 1 ? '6 5' : undefined, interactive: false }).addTo(map));
            const g = legGeometry(pts[i - 1], pts[i], r.mode);
            const mid = g.pointAt(g.distNm / 2);
            const html = `<b>${fmtNm(g.distNm)} nm</b> ${crs(g.course)}${r.mode === 'GC' ? ' GC' : ''}`;
            layers.push(L.marker([mid.lat, mid.lon], { icon: L.divIcon({ className: 'pp-ruler-lbl', html, iconSize: [0, 0], iconAnchor: [0, 0] }), interactive: false, keyboard: false, zIndexOffset: 1500 }).addTo(map));
        }
    } catch {
        /* the map can do without it */
    }
    drawPoints(r.pts);
    showBar(pts, r.mode, r.adding);
}

/** Point markers: made again only when their number changes, moved otherwise; never touched while one is dragged */
function drawPoints(pts: LatLon[]): void {
    if (dragIdx != null) return;
    try {
        if (ptMarkers.length !== pts.length) {
            removePoints();
            pts.forEach((p, i) => {
                const m = L.marker([p.lat, p.lon], {
                    icon: L.divIcon({ className: 'pp-ruler-pt', html: '<span title="Drag to move; right-click to delete"></span>', iconSize: [16, 16], iconAnchor: [8, 8] }),
                    draggable: true,
                    bubblingMouseEvents: false,
                    keyboard: false,
                    zIndexOffset: 1600,
                }).addTo(map);
                bindPoint(m, i);
                ptMarkers.push(m);
            });
        } else
            pts.forEach((p, i) => {
                const ll = ptMarkers[i].getLatLng();
                if (Math.abs(ll.lat - p.lat) > 1e-9 || Math.abs(ll.lng - p.lon) > 1e-9) ptMarkers[i].setLatLng([p.lat, p.lon]);
            });
    } catch {
        /* points not movable: the line still reads */
    }
}

function removePoints(): void {
    for (const m of ptMarkers)
        try {
            m.remove();
        } catch {
            /* gone */
        }
    ptMarkers = [];
}

function bindPoint(m: L.Marker, i: number): void {
    m.on('dragstart', () => {
        dragIdx = i;
        quietClicks(60_000);
        try {
            (map as unknown as { dragging?: { disable(): void } }).dragging?.disable();
        } catch {
            /* the map moves along */
        }
    });
    m.on('drag', () => {
        const ll = m.getLatLng();
        ruler.update(r => ({ ...r, pts: r.pts.map((p, k) => (k === i ? { lat: ll.lat, lon: ll.lng } : p)) }));
        later();
    });
    m.on('dragend', () => {
        const ll = m.getLatLng();
        dragIdx = null;
        try {
            (map as unknown as { dragging?: { enable(): void } }).dragging?.enable();
        } catch {
            /* never disabled */
        }
        quietClicks(800, true);
        ruler.update(r => ({ ...r, pts: r.pts.map((p, k) => (k === i ? { lat: ll.lat, lon: ll.lng } : p)) }));
        logEvent('click', `Divider point ${i + 1} moved to ${fmtLat(ll.lat, 1)} ${fmtLon(ll.lng, 1)}`);
        later();
    });
    m.on('click', () => {
        quietClicks();
        const p = get(ruler).pts[i];
        if (get(ruler).adding && p) rulerClickAt(p.lat, p.lon);
    });
    const el = m.getElement();
    el?.addEventListener('contextmenu', (ev: MouseEvent) => {
        ev.preventDefault();
        ev.stopPropagation();
        const r = get(ruler);
        openMenu(ev.clientX, ev.clientY, `Divider point ${i + 1}`, [
            ...(r.pts.length > 1 ? [{ label: 'Delete this point', danger: true, action: () => deleteRulerPoint(i) }] : []),
            ...(r.adding ? [{ label: 'Stop adding points', action: () => finishRuler() }] : []),
            { label: 'Clear the divider', danger: true, action: () => clearRuler() },
        ]);
    });
}

/** Take one point off (right-click on it); the legs on both sides join */
export function deleteRulerPoint(i: number): void {
    if (get(ruler).pts.length < 2) return;
    ruler.update(r => ({ ...r, pts: r.pts.filter((_, k) => k !== i) }));
    removePoints();
    logEvent('click', `Divider point ${i + 1} deleted`);
    later();
}

function later(): void {
    if (!raf) raf = requestAnimationFrame(draw);
}

function showBar(pts: LatLon[], mode: RulerMode, adding: boolean): void {
    try {
        if (!get(ruler).pts.length) {
            bar?.remove();
            bar = null;
            return;
        }
        if (!bar) {
            bar = document.createElement('div');
            bar.className = 'pp-ruler-bar';
            bar.setAttribute('data-g', 'ruler-bar');
            document.body.appendChild(bar);
            bar.addEventListener('click', e => {
                const b = (e.target as HTMLElement).closest('button');
                if (!b) return;
                e.stopPropagation();
                const what = b.getAttribute('data-act');
                if (what === 'RL' || what === 'GC') setRulerMode(what);
                else if (what === 'undo') undoRulerPoint();
                else if (what === 'done') finishRuler();
                else if (what === 'clear') clearRuler();
            });
        }
        const legs = rulerLegs(pts, mode);
        const total = legs.reduce((t, l) => t + l.distNm, 0);
        const last = pts[pts.length - 1];
        bar.innerHTML =
            `<span><b>Divider</b> · total <b data-g="ruler-total">${fmtNm(total)} nm</b> (${mode}) · ${legs.length} leg${legs.length === 1 ? '' : 's'}` +
            `${last ? ` · ${fmtLat(last.lat, 1)} ${fmtLon(last.lon, 1)}` : ''}${adding ? ' · click to add a point, double-click or Esc to stop' : ' · drag a point to move it, right-click it to delete'}</span>` +
            `<button type="button" data-act="RL" class="${mode === 'RL' ? 'on' : ''}" title="Rhumb line: constant course">RL</button>` +
            `<button type="button" data-act="GC" class="${mode === 'GC' ? 'on' : ''}" title="Great circle: shortest on the globe">GC</button>` +
            `${adding && get(ruler).pts.length > 1 ? '<button type="button" data-act="undo" title="Take off the last point">Undo point</button>' : ''}` +
            `${adding ? '<button type="button" data-act="done" title="Stop adding points (the line stays)">Done</button>' : ''}` +
            '<button type="button" data-act="clear" title="Take the divider off the map">Clear</button>';
    } catch {
        /* the ruler still works without its bar */
    }
}

const onMove = (e: { latlng?: { lat: number; lng: number } }) => {
    if (!get(ruler).adding || !e.latlng) return;
    cursor = { lat: e.latlng.lat, lon: e.latlng.lng };
    later();
};

const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || !get(ruler).pts.length) return;
    const t = e.target as HTMLElement | null;
    if (t?.closest?.('input, textarea, select, .pp-menu')) return;
    if (get(ruler).adding) finishRuler();
    else clearRuler();
};

/** Double click ends the plotting (owner, 2026-12-22): the two clicks before it may have added points there; one is kept */
const onDbl = (e: { latlng?: { lat: number; lng: number } }) => {
    if (!get(ruler).adding || !e.latlng) return;
    const at = e.latlng;
    try {
        const q = map.latLngToContainerPoint([at.lat, at.lng] as never);
        const near = (p: LatLon) => {
            const a = map.latLngToContainerPoint([p.lat, p.lon] as never);
            return Math.hypot(a.x - q.x, a.y - q.y) < 10;
        };
        ruler.update(r => {
            const pts = r.pts.slice();
            while (pts.length > 1 && near(pts[pts.length - 1])) pts.pop();
            if (!near(pts[pts.length - 1])) pts.push({ lat: at.lat, lon: at.lng });
            return { ...r, pts };
        });
    } catch {
        /* keep the points as they are */
    }
    finishRuler();
};

/** Windy zooms in on a double click: not while the divider is plotting */
function dblZoom(on: boolean): void {
    try {
        const z = (map as unknown as { doubleClickZoom?: { enable(): void; disable(): void } }).doubleClickZoom;
        if (on) z?.enable();
        else z?.disable();
    } catch {
        /* zooms as usual */
    }
}

let watching = false;
function watch(on: boolean): void {
    if (on === watching) return;
    watching = on;
    try {
        if (on) {
            map.on('mousemove', onMove as never);
            map.on('dblclick', onDbl as never);
            window.addEventListener('keydown', onKey, true);
        } else {
            map.off('mousemove', onMove as never);
            map.off('dblclick', onDbl as never);
            window.removeEventListener('keydown', onKey, true);
        }
    } catch {
        /* no map */
    }
}

/** Start measuring from a point (right-click menu) */
export function startRuler(lat: number, lon: number): void {
    ruler.update(r => ({ ...r, pts: [{ lat, lon }], adding: true }));
    cursor = null;
    removePoints();
    watch(true);
    dblZoom(false);
    logEvent('click', `Divider from ${fmtLat(lat, 1)} ${fmtLon(lon, 1)}`);
    later();
}

/** A click on the map while the ruler is adding points: true when it took the click */
export function rulerClickAt(lat: number, lon: number): boolean {
    if (!get(ruler).adding) return false;
    ruler.update(r => ({ ...r, pts: [...r.pts, { lat, lon }] }));
    later();
    return true;
}

export function setRulerMode(mode: RulerMode): void {
    ruler.update(r => ({ ...r, mode }));
    try {
        localStorage.setItem(KEY, mode);
    } catch {
        /* not kept */
    }
    later();
}

export function undoRulerPoint(): void {
    ruler.update(r => ({ ...r, pts: r.pts.length > 1 ? r.pts.slice(0, -1) : r.pts }));
    removePoints();
    later();
}

/** Stop adding points; the line stays to read */
export function finishRuler(): void {
    ruler.update(r => ({ ...r, adding: false }));
    cursor = null;
    // back to Windy's double-click zoom a moment later (the double click that ended it must not zoom)
    setTimeout(() => dblZoom(true), 400);
    const r = get(ruler);
    logEvent('click', `Divider: ${rulerLegs(r.pts, r.mode).reduce((t, l) => t + l.distNm, 0).toFixed(1)} nm ${r.mode}, ${r.pts.length} points`);
    watch(!!r.pts.length);
    later();
}

export function clearRuler(): void {
    ruler.update(r => ({ ...r, pts: [], adding: false }));
    cursor = null;
    watch(false);
    dblZoom(true);
    clearLayers();
    removePoints();
    dragIdx = null;
    bar?.remove();
    bar = null;
}

let css = false;
export function startRulerLayer(): void {
    if (css) return;
    css = true;
    try {
        const st = document.createElement('style');
        st.id = 'pp-ruler-css';
        st.textContent = `.pp-ruler-lbl{background:#ffd400!important;border:0!important;border-radius:4px;padding:1px 6px;width:max-content!important;height:auto!important;white-space:nowrap;pointer-events:none;transform:translate(-50%,-130%);font:600 12px/1.2 system-ui,sans-serif;color:#0b1116;box-shadow:0 1px 3px rgba(0,0,0,.5)}
.pp-ruler-pt{cursor:move}.pp-ruler-pt span{display:block;width:12px;height:12px;margin:2px;border-radius:50%;background:#ffd400;border:2px solid #0b1116;box-sizing:border-box}
.pp-ruler-bar{position:fixed;left:50%;bottom:150px;transform:translateX(-50%);z-index:1200;display:flex;align-items:center;gap:6px;flex-wrap:wrap;max-width:calc(100vw - 24px);background:rgba(12,18,24,.94);color:#f3f5f7;border:1px solid #ffd400;border-radius:8px;padding:6px 8px;font:13px/1.3 system-ui,sans-serif;box-shadow:0 6px 18px rgba(0,0,0,.45)}
.pp-ruler-bar button{font:600 12px/1 system-ui,sans-serif;min-height:26px;padding:0 9px;border-radius:6px;border:1px solid #4a5563;background:#21272e;color:#f3f5f7;cursor:pointer}
.pp-ruler-bar button.on{background:#ffd400;color:#0b1116;border-color:#ffd400}`;
        document.head.appendChild(st);
    } catch {
        /* no style: still works */
    }
}

export function stopRulerLayer(): void {
    clearRuler();
    try {
        document.getElementById('pp-ruler-css')?.remove();
    } catch {
        /* gone */
    }
    css = false;
}
