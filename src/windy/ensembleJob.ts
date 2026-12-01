// Downloads the ECMWF ensemble wind (51 runs) for the later forecast days (about day 7–15) at a few points along the
// route, from Open-Meteo's free Ensemble API, for the ETA range (lib/etaRange.ts; owner 2026-11-26, roadmap item 12).
// Kept small: at most 6 points, wind only (Open-Meteo counts each of the 51 runs as extra calls: about 11 calls a point),
// kept in this browser for 12 hours (ECMWF runs the ensemble twice a day) and reused while the route stays close.

import { get, writable } from 'svelte/store';

import { logEvent } from '../lib/activityLog';
import { ENS_FROM_D, ENS_TO_D, parseEnsemble, type EnsPoint, type EnsSet } from '../lib/etaRange';
import { idbGet, idbSet } from '../lib/idbCache';
import { positionAt } from '../lib/model';
import { basePlan, ensembleOn, ensWx, route } from '../state';

const DAY = 86400e3;
const KEEP_MS = 12 * 3600e3;
const MAX_POINTS = 6;
const MODELS = ['ecmwf_ifs025_ensemble', 'ecmwf_ifs025'];
export const ENS_LABEL = 'ECMWF IFS 0.25° ensemble, 51 runs (free)';

export const ensStatus = writable('');
const kept = new Map<string, { at: number; p: EnsPoint }>();
let busy = false;

const url = (pts: { lat: number; lon: number }[], model: string) =>
    `https://ensemble-api.open-meteo.com/v1/ensemble?latitude=${pts.map(p => p.lat).join(',')}&longitude=${pts.map(p => p.lon).join(',')}&hourly=wind_speed_10m,wind_direction_10m&models=${model}&forecast_days=${ENS_TO_D}&temporal_resolution=hourly_3&wind_speed_unit=kn&cell_selection=sea&timeformat=unixtime&timezone=GMT`;

async function update(): Promise<void> {
    if (busy) return;
    if (!get(ensembleOn)) {
        ensWx.set(null);
        ensStatus.set('Ensemble: switched off.');
        return;
    }
    const bp = get(basePlan);
    const now = Date.now();
    const from = now + ENS_FROM_D * DAY;
    const to = Math.min(bp.eta ?? 0, now + ENS_TO_D * DAY);
    if (bp.etd == null || to - from < 12 * 3600e3) {
        ensWx.set(null);
        ensStatus.set('');
        return;
    }
    // a few points spread over the ship's days 7–15, on a 1° grid so small route changes reuse them
    const n = Math.min(MAX_POINTS, Math.max(2, Math.ceil((to - from) / (36 * 3600e3)) + 1));
    const want = new Map<string, { lat: number; lon: number }>();
    const r = get(route);
    for (let i = 0; i < n; i++) {
        const pos = positionAt(r, bp, from + ((to - from) * i) / (n - 1));
        if (!pos) continue;
        const q = { lat: Math.round(pos.lat), lon: ((((Math.round(pos.lon) + 180) % 360) + 360) % 360) - 180 };
        want.set(`${q.lat},${q.lon}`, q);
    }
    const missing: { lat: number; lon: number; key: string }[] = [];
    for (const [key, q] of want) {
        const k = kept.get(key) ?? (await idbGet<{ at: number; p: EnsPoint }>(`ens:${key}`).catch(() => undefined));
        if (k && now - k.at < KEEP_MS) kept.set(key, k);
        else missing.push({ ...q, key });
    }
    busy = true;
    try {
        if (missing.length) {
            let pts: EnsPoint[] = [];
            let err = '';
            for (const m of MODELS) {
                const res = await fetch(url(missing, m));
                if (res.ok) {
                    pts = parseEnsemble(await res.json());
                    break;
                }
                err = res.status === 429 ? "the free daily limit is used up; it is tried again later" : `HTTP ${res.status}`;
                if (res.status !== 400) break;
            }
            if (!pts.length) throw new Error(err || 'no ensemble data');
            missing.forEach((q, i) => {
                const p = pts[i];
                if (!p) return;
                const v = { at: now, p };
                kept.set(q.key, v);
                idbSet(`ens:${q.key}`, v).catch(() => {});
            });
            logEvent('weather', `Ensemble wind downloaded: ${missing.length} point(s), ${pts[0].kn.length} runs`);
        }
        const points = [...want.keys()].map(k => kept.get(k)?.p).filter(Boolean) as EnsPoint[];
        const at = Math.min(...[...want.keys()].map(k => kept.get(k)?.at ?? now));
        const set: EnsSet = { label: ENS_LABEL, fetchedAt: at, from: at + ENS_FROM_D * DAY, to: Math.min(...points.map(p => p.ts[p.ts.length - 1])), points };
        ensWx.set(points.length ? set : null);
        ensStatus.set(points.length ? `Ensemble wind for days ${ENS_FROM_D}–${ENS_TO_D}: ${points.length} point(s) along the route, ${points[0].kn.length} runs.` : '');
    } catch (e) {
        ensStatus.set(`Ensemble could not be downloaded (${(e as Error).message}): the ETA range uses the climate table only.`);
        logEvent('error', `Ensemble: ${(e as Error).message}`);
    } finally {
        busy = false;
    }
}

let unsubs: (() => void)[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
const soon = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void update(), 3000);
};

export function startEnsemble(): void {
    if (unsubs.length) return;
    // once an hour as well: the kept ensemble is renewed after 12 hours
    const hourly = setInterval(soon, 3600e3);
    unsubs = [basePlan.subscribe(soon), ensembleOn.subscribe(soon), () => clearInterval(hourly)];
}

export function stopEnsemble(): void {
    unsubs.forEach(u => u());
    unsubs = [];
    if (timer) clearTimeout(timer);
}
