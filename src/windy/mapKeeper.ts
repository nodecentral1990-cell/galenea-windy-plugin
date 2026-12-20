// Starts and stops the map part (src/MapKeeper.svelte): one copy only, kept in a hidden box of its own outside the panel,
// so it lives on when Windy closes the panel on a phone (owner's report, 2026-11-26).

import '../lib/cssPack';
import { startLanguage } from './langLoad';
import MapKeeper from '../MapKeeper.svelte';
import MapWindows from '../MapWindows.svelte';

let inst: MapKeeper | null = null;
let host: HTMLElement | null = null;
/** The floating windows (graphs, ship window, weather bar, settings window): kept with the map part (owner, 2026-11-30) */
let wins: MapWindows | null = null;
let winHost: HTMLElement | null = null;

/** Start the map part (nothing happens when it is already running) */
export function startMapKeeper(): void {
    if (inst) return;
    try {
        startLanguage();
    } catch {
        /* English stays */
    }
    try {
        host = document.createElement('div');
        host.className = 'pp-mapkeeper';
        host.style.display = 'none';
        document.body.appendChild(host);
        inst = new MapKeeper({ target: host });
    } catch (e) {
        console.error('[galenea] map part failed to start', e);
    }
    try {
        winHost = document.createElement('div');
        winHost.className = 'pp-mapwindows';
        document.body.appendChild(winHost);
        wins = new MapWindows({ target: winHost });
    } catch (e) {
        console.error('[galenea] floating windows failed to start', e);
    }
}

/** Stop the map part: the route, ships and charts leave the map */
export function stopMapKeeper(): void {
    try {
        wins?.$destroy();
    } catch {
        /* gone */
    }
    wins = null;
    try {
        winHost?.remove();
    } catch {
        /* gone */
    }
    winHost = null;
    try {
        inst?.$destroy();
    } catch {
        /* gone */
    }
    inst = null;
    try {
        host?.remove();
    } catch {
        /* gone */
    }
    host = null;
}

export const mapKeeperRunning = (): boolean => inst != null;
