// Drift tab: pick the stopped position (or a position update) with one click on the map (owner, 2026-12-03: "why isnt there
// an option to click on map or a point on map, where i can click on the map to get the position - in the drift tab").
// Same one-click pick as the SAR datum: the click never adds a waypoint; Esc or Cancel on the map note stops it.

import { map } from '@windy/map';
import { get, writable } from 'svelte/store';

import { logEvent } from '../lib/activityLog';

/** What the click is for: the stopped position (before the drift starts) or a position update while drifting */
export type DriftPickFor = 'start' | 'fix';

/** Non-null while waiting for the click */
export const driftPicking = writable<DriftPickFor | null>(null);
/** The point clicked, read (and cleared) by the Drift tab */
export const driftPicked = writable<{ lat: number; lon: number; for: DriftPickFor } | null>(null);

const cursor = (c: string) => {
    try {
        (map.getContainer() as HTMLElement).style.cursor = c;
    } catch {
        /* the map can do without it */
    }
};

export function startDriftPick(what: DriftPickFor): void {
    driftPicking.set(what);
    cursor('crosshair');
    logEvent('click', `Drift: pick on the map (${what})`);
}
export function cancelDriftPick(): void {
    driftPicking.set(null);
    cursor('');
}
/** Called by the map's click handler first: true when the click was for the Drift tab */
export function driftPickAt(lat: number, lon: number): boolean {
    const what = get(driftPicking);
    if (!what) return false;
    cancelDriftPick();
    driftPicked.set({ lat, lon: ((((lon + 180) % 360) + 360) % 360) - 180, for: what });
    return true;
}
