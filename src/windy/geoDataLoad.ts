// The land map (for the optimiser, safe plan, charts and drift) and the port list (names, search, distances, Ask) are
// data files, not part of the plugin since 0.39 (Windy's ~3 MB upload limit; they were 114 KB in each of the two copies):
// downloaded from the plugin's public code page once, kept in this browser for a year and used with no internet. The
// Galenea app has them inside (galenea-app/scripts/copy-data.mjs). Started when Galenea opens; anything that needs them
// waits for `ensureGeoData()`; `geoReady` tells the screens to work things out again once they are in.
import { writable } from 'svelte/store';

import { IS_APP } from '../lib/appMode';
import { idbGet, idbSet } from '../lib/idbCache';
import { landReady, setLandData, type LandData } from '../lib/landMask';
import { portsReady, setPortsData } from '../lib/seaNet';

const WEB = 'https://raw.githubusercontent.com/nodecentral1990-cell/galenea-windy-plugin/main/data/geo/';
const BASE = IS_APP ? 'data/geo/' : WEB;
const KEEP_MS = 365 * 86400e3;
/** Land map version wanted: 2 (2026-12-06) fixed two rows near 16°S that read as land round the world; an older kept copy
 *  is downloaded again (and still used if there is no internet) */
const LAND_V = 2;

/** True once the land map and the port list are loaded */
export const geoReady = writable(false);

async function one<T>(file: string, ok: (d: T) => boolean): Promise<T> {
    const url = BASE + file;
    if (IS_APP) {
        const r = await fetch(url);
        if (!r.ok) throw new Error(`${file} missing in the app`);
        return (await r.json()) as T;
    }
    const key = `geo:${file}`;
    const kept = await idbGet<{ at: number; data: T }>(key).catch(() => undefined);
    if (kept && Date.now() - kept.at < KEEP_MS && ok(kept.data)) return kept.data;
    try {
        const r = await fetch(url);
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const d = (await r.json()) as T;
        if (!ok(d)) throw new Error(`${file}: not the expected data`);
        idbSet(key, { at: Date.now(), data: d }).catch(() => {});
        return d;
    } catch (e) {
        if (kept) return kept.data;
        throw e;
    }
}

let loading: Promise<void> | null = null;
export function ensureGeoData(): Promise<void> {
    if (landReady() && portsReady()) return Promise.resolve();
    if (!loading)
        loading = Promise.all([
            landReady() ? null : one<LandData & { v?: number }>('land.json', d => !!d && d.w > 0 && typeof d.runs === 'string' && (d.v ?? 1) >= LAND_V).then(setLandData),
            portsReady() ? null : one<{ raw: string }>('ports.json', d => !!d && typeof d.raw === 'string').then(d => setPortsData(d.raw)),
        ])
            .then(() => geoReady.set(landReady() && portsReady()))
            .finally(() => {
                if (!(landReady() && portsReady())) loading = null;
            });
    return loading;
}
