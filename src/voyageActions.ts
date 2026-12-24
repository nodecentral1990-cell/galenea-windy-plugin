// Voyage plan actions (owner, 2026-12-20): open a passage in the Route tab, make the list from the route, add and
// remove passages, port times. The passage on screen is the ordinary route; state.ts writes it back into the list.

import { get } from 'svelte/store';

import { computePlan, type Route } from './lib/model';
import { chainTimes, mergeAtPort, nextPassage, shiftFrom, splitAtStops, voyageFromRoute, type PortStay, type Voyage } from './lib/voyage';
import { logEvent } from './lib/activityLog';
import { replaceRoute } from './routeHistory';
import { route, selectedUids, syncVoyage, vessel, voyage } from './state';

/** Put passage j on screen (the one there is written back first) */
export function openPassage(j: number): void {
    syncVoyage();
    const v = get(voyage);
    if (!v || !v.passages[j]) return;
    const c = chainTimes(v);
    voyage.set({ ...c, active: j });
    replaceRoute(JSON.parse(JSON.stringify(c.passages[j])) as Route);
    selectedUids.set([]);
    logEvent('voyage', `Passage ${j + 1} opened: ${c.passages[j].name}`);
}

/** The route on screen becomes passage 1 of a voyage list */
export function startVoyage(): void {
    voyage.set(voyageFromRoute(get(route)));
    logEvent('voyage', 'Voyage list made from the route');
}

/** The route on screen cut at its planned stops (each stop = a port); false when it has none */
export function splitRoute(): boolean {
    const r = get(route);
    const v = splitAtStops(r, computePlan(r, get(vessel)));
    if (!v) return false;
    voyage.set(v);
    replaceRoute(JSON.parse(JSON.stringify(v.passages[0])) as Route);
    logEvent('voyage', `Route cut at its stops into ${v.passages.length} passages`);
    return true;
}

/** A new passage from the last port, put on screen to be drawn (map clicks, route file, Distances → Route options) */
export function addPassage(): void {
    syncVoyage();
    const v = get(voyage);
    if (!v) return;
    const p = nextPassage(v);
    const next: Voyage = { ...v, passages: [...v.passages, p], stays: [...v.stays, { name: '', etb: null, etd: null }] };
    voyage.set(next);
    openPassage(next.passages.length - 1);
    logEvent('voyage', `Passage ${next.passages.length} added from ${p.waypoints[0]?.name || 'the last port'}`);
}

/** Leave passage j out (its port with it); the one before or after goes on screen */
export function removePassage(j: number): void {
    syncVoyage();
    const v = get(voyage);
    if (!v || v.passages.length < 2) return;
    const passages = v.passages.filter((_, i) => i !== j);
    const stays = v.stays.filter((_, i) => i !== j);
    const active = Math.min(v.active > j ? v.active - 1 : v.active, passages.length - 1);
    voyage.set({ ...v, passages, stays, active });
    if (v.active === j) openPassage(active);
    logEvent('voyage', `Passage ${j + 1} removed`);
}

/** Take out port j between two passages (owner, 2026-12-24: "cross button to delete a passage or port entry"): they join */
export function removePort(j: number): void {
    syncVoyage();
    const v = get(voyage);
    if (!v || j >= v.passages.length - 1) return;
    const was = v.active;
    const m = mergeAtPort(v, j);
    voyage.set(m);
    if (was === j || was === j + 1) replaceRoute(JSON.parse(JSON.stringify(m.passages[m.active])) as Route);
    logEvent('voyage', `Port ${j + 1} taken out: passages ${j + 1} and ${j + 2} joined`);
}

/** Port i's name or times; its ETD is also the next passage's ETD */
export function setStay(i: number, patch: Partial<PortStay>): void {
    syncVoyage();
    const v = get(voyage);
    if (!v || !v.stays[i]) return;
    const stays = v.stays.slice();
    stays[i] = { ...stays[i], ...patch };
    const c = chainTimes({ ...v, stays });
    voyage.set(c);
    if (patch.etd !== undefined && v.active === i + 1 && c.passages[i + 1]) replaceRoute(JSON.parse(JSON.stringify(c.passages[i + 1])) as Route);
    logEvent('voyage', `Port ${i + 1}: ${Object.keys(patch).join(', ')} changed`);
}

/** Move the rest of the voyage (port j's ETB on) by `hours` */
export function shiftVoyage(j: number, hours: number): void {
    syncVoyage();
    const v = get(voyage);
    if (!v) return;
    const c = chainTimes(shiftFrom(v, j, hours * 3600e3));
    voyage.set(c);
    if (c.active > j) replaceRoute(JSON.parse(JSON.stringify(c.passages[c.active])) as Route);
    logEvent('voyage', `Rest of the voyage from port ${j + 1} moved by ${hours.toFixed(1)} h`);
}

/** Back to a single route: the passage on screen stays */
export function endVoyageList(): void {
    syncVoyage();
    voyage.set(null);
    logEvent('voyage', 'Voyage list closed (the route on screen stays)');
}
