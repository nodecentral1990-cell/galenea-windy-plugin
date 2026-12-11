// Windy's weather flag ("picker") on a left click (owner, 2026-12-10: "the windy small flag comes up!!! ... this is
// troublesome sometime when i am moving waypoint using left click"). Windy sends a map click to a plugin registered for
// single clicks instead of opening its flag (@windy/singleclick, 'low' priority = a map layer). Passagewise registers, and
// for a click that is not ours it opens Windy's flag itself, so Windy's own feature stays; for a click that is ours (just
// after dragging a waypoint, on a waypoint, while adding waypoints, picking a place, the SAR datum, the drift position or
// using the ruler) the flag stays shut. Every step guarded: if Windy's module is not there, Windy works as before.
import bcast from '@windy/broadcast';
import { register, release, singleclick } from '@windy/singleclick';
import { get } from 'svelte/store';

import config from '../pluginConfig';
import { addMode } from '../state';
import { picking } from './placeJob';
import { sarPicking } from './sarJob';
import { driftPicking } from './driftPick';
import { ruler } from './ruler';

let quietUntil = 0;
let nearOurs: ((x: number, y: number) => boolean) | null = null;
let on = false;

/** No Windy flag for clicks in the next `ms` (a waypoint was just dragged or clicked) */
export function quietClicks(ms = 700, exact = false): void {
    quietUntil = exact ? Date.now() + ms : Math.max(quietUntil, Date.now() + ms);
}

/** Whether a screen point (map container pixels) is on one of our map symbols (a waypoint) */
export function setNearOurs(f: ((x: number, y: number) => boolean) | null): void {
    nearOurs = f;
}

/** True when the click belongs to Passagewise and Windy's flag must not open */
export function clickIsOurs(x: number, y: number, now = Date.now()): boolean {
    if (now < quietUntil) return true;
    if (get(addMode) || get(picking) || get(sarPicking) || get(driftPicking) || get(ruler).adding) return true;
    try {
        return !!nearOurs?.(x, y);
    } catch {
        return false;
    }
}

const onSingle = (ev: { lat: number; lon: number; x: number; y: number }) => {
    if (clickIsOurs(ev.x, ev.y)) return;
    // not ours: Windy's own flag, as without the plugin
    try {
        bcast.emit('rqstOpen' as never, 'picker' as never, { lat: ev.lat, lon: ev.lon } as never);
    } catch {
        /* no flag this time */
    }
};

export function startClickGuard(): void {
    if (on) return;
    try {
        register(config.name as never, 'low');
        singleclick.on(config.name as never, onSingle as never);
        on = true;
    } catch {
        /* Windy opens its flag as before */
    }
}

export function stopClickGuard(): void {
    if (!on) return;
    on = false;
    try {
        singleclick.off(config.name as never, onSingle as never);
        release(config.name as never, 'low');
    } catch {
        /* gone */
    }
}
