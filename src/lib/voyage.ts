// Voyage plan: several passages with port stays between them (owner, 2026-12-20: "multiple routes ... PTP to FdF, FdF
// to JMKIN, JMKIN to COCTG ... each with their own ETA ETD, speed required ... and the weather for the port as well for
// the duration of the time ETB and ETD"). Each passage is an ordinary route; the one on screen is the Route tab's route.
// Plan and limits: windy/notes/multi-port-voyage-plan.md.

import { newRoute, newWaypoint, type PlanCalc, type Route } from './model';

const HOUR = 3600e3;

export interface PortStay {
    /** Port name ('' = the passage's last waypoint name) */
    name: string;
    /** Planned berthing (arrival) time, UTC ms; null = the passage's worked-out arrival */
    etb: number | null;
    /** Planned departure, UTC ms; it is also the next passage's ETD */
    etd: number | null;
}

export interface Voyage {
    name: string;
    passages: Route[];
    /** stays[i] = the port at the end of passages[i] (the last one is the final port: only its ETB matters) */
    stays: PortStay[];
    /** The passage shown in the Route tab */
    active: number;
}

/** Port times in whole minutes (as typed and shown) */
const minute = (t: number | null): number | null => (t == null ? null : Math.floor(t / 60e3) * 60e3);
const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
const uid = () => `w${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

/** Port at the end of a passage: its name, else the last waypoint's, else "Port n" */
export function stayName(v: Voyage, i: number): string {
    const s = v.stays[i];
    const last = v.passages[i]?.waypoints.slice(-1)[0];
    return s?.name || last?.name || `Port ${i + 1}`;
}

/** Where the port is (the passage's last waypoint) */
export function stayPos(v: Voyage, i: number): { lat: number; lon: number } | null {
    const w = v.passages[i]?.waypoints.slice(-1)[0];
    return w ? { lat: w.lat, lon: w.lon } : null;
}

/** A voyage of one passage: the route as it is */
export function voyageFromRoute(r: Route): Voyage {
    const last = r.waypoints.slice(-1)[0];
    return { name: r.name || 'Voyage', passages: [copy(r)], stays: [{ name: last?.name ?? '', etb: null, etd: null }], active: 0 };
}

/**
 * One route with planned stops (hours at a waypoint) cut into passages: each waypoint with a stop becomes a port, its
 * ETB = the arrival worked out, its ETD = ETB + the stop. The stop leaves the waypoint (it is the port stay now).
 * Null when the route has no stop between its ends.
 */
export function splitAtStops(r: Route, plan: PlanCalc): Voyage | null {
    const n = r.waypoints.length;
    const cuts: number[] = [];
    for (let k = 1; k < n - 1; k++) if ((r.waypoints[k].delayH ?? 0) > 0) cuts.push(k);
    if (!cuts.length) return null;
    const arrive = (k: number) => plan.legs.find(l => l.index === k)?.arriveMs ?? null;
    const passages: Route[] = [];
    const stays: PortStay[] = [];
    let from = 0;
    let etd = r.etd;
    for (const k of [...cuts, n - 1]) {
        const wps = copy(r.waypoints.slice(from, k + 1));
        if (from > 0) wps[0] = { ...wps[0], uid: uid(), delayH: null, fixedEta: null };
        const end = wps[wps.length - 1];
        const stopH = k < n - 1 ? (end.delayH ?? 0) : 0;
        end.delayH = null;
        const isLast = k === n - 1;
        const p: Route = { ...copy(r), waypoints: wps, etd, name: `${wps[0].name || `WP${from + 1}`} to ${end.name || `WP${k + 1}`}` };
        // an ETA kept only by the last passage; the others arrive when they arrive (their 📌 times stay)
        if (!isLast) {
            p.mode = 'speed';
            p.eta = null;
        }
        delete p.voyage;
        passages.push(p);
        const etb = minute(arrive(k));
        const out = etb != null ? etb + Math.round(stopH * 60) * 60e3 : null;
        stays.push({ name: end.name || `WP${k + 1}`, etb, etd: isLast ? null : out });
        etd = out;
        from = k;
    }
    return { name: r.name || 'Voyage', passages, stays, active: 0 };
}

/** A new passage from the last port: one waypoint there, departing at that port's ETD */
export function nextPassage(v: Voyage): Route {
    const i = v.passages.length - 1;
    const prev = v.passages[i];
    const last = prev?.waypoints.slice(-1)[0];
    const r = newRoute(`${stayName(v, i)} to …`);
    r.defaultSpeed = prev?.defaultSpeed ?? r.defaultSpeed;
    r.defaultLegType = prev?.defaultLegType ?? r.defaultLegType;
    if (prev?.color) r.color = prev.color;
    if (last) r.waypoints = [newWaypoint(last.lat, last.lon, r.defaultLegType, stayName(v, i))];
    r.etd = v.stays[i]?.etd ?? null;
    return r;
}

/** Passage j's ETD follows the port before it (when that port has an ETD) */
export function chainTimes(v: Voyage): Voyage {
    const out = { ...v, passages: v.passages.slice() };
    for (let j = 1; j < out.passages.length; j++) {
        const t = v.stays[j - 1]?.etd;
        if (t != null && out.passages[j].etd !== t) out.passages[j] = { ...out.passages[j], etd: t };
    }
    return out;
}

/** Move every port time after passage j's arrival (its ETB on), and the later passages, by `ms` */
export function shiftFrom(v: Voyage, j: number, ms0: number): Voyage {
    // whole minutes, as the times are shown (a delay of 24 h 00 min 40 s moves by 24 h)
    const ms = Math.floor(ms0 / 60e3 + 1e-9) * 60e3;
    const stays = v.stays.map((s, i) => (i < j ? s : { ...s, etb: s.etb != null ? s.etb + ms : null, etd: s.etd != null ? s.etd + ms : null }));
    const passages = v.passages.map((p, i) => (i <= j ? p : { ...p, etd: p.etd != null ? p.etd + ms : null, eta: p.eta != null ? p.eta + ms : null, waypoints: p.waypoints.map(w => (w.fixedEta != null ? { ...w, fixedEta: w.fixedEta + ms } : w)) }));
    return { ...v, stays, passages };
}

/** Take out port j (between passage j and j + 1): the two passages become one; the port stays as an ordinary waypoint */
export function mergeAtPort(v: Voyage, j: number): Voyage {
    const a = v.passages[j];
    const b = v.passages[j + 1];
    if (!a || !b) return v;
    const wps = [...copy(a.waypoints), ...copy(b.waypoints.slice(1))];
    const first = wps[0]?.name || 'WP1';
    const last = wps[wps.length - 1]?.name || `WP${wps.length}`;
    const joined: Route = { ...copy(b), waypoints: wps, etd: a.etd, name: `${first} to ${last}` };
    const passages = [...v.passages.slice(0, j), joined, ...v.passages.slice(j + 2)];
    const stays = v.stays.filter((_, i) => i !== j);
    const active = v.active > j ? v.active - 1 : v.active;
    return { ...v, passages, stays, active };
}

/** Hours between two times, or null */
export const hoursBetween = (a: number | null, b: number | null): number | null => (a != null && b != null ? (b - a) / HOUR : null);
