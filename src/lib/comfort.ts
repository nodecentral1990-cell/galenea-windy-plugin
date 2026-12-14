// Comfort limits for small craft (owner, 2026-12-14: "comfort limits for wind and waves"): starting points the user then
// adjusts, by kind of craft. They are the plugin's own round figures, NOT a standard. For context (research 2026-12-14,
// windy/notes/simplified-view-research-2026-12-14.md): the Australian Bureau of Meteorology says winds above 15 kn are
// generally not suitable for small vessels; PredictWind's comfort routing lets the limits go down to 25 kn wind and 2.5 m swell.
import type { Craft } from './shipTypes';
import { defaultThresholds, SECTORS, type Sector, type SectorLimits, type Thresholds } from './weather';

interface Preset {
    hs: [number, number];
    /** wind sea, swell, wind: alert and limit; head / bow sectors take the "into" wind values */
    seas: [number, number];
    swell: [number, number];
    wind: [number, number];
    windInto: [number, number];
}
export const COMFORT: Record<Exclude<Craft, 'ship'>, Preset> = {
    sail: { hs: [2.5, 3.5], seas: [2, 3], swell: [3, 4.5], wind: [20, 30], windInto: [18, 25] },
    row: { hs: [2.5, 4], seas: [2, 3], swell: [3, 4.5], wind: [15, 25], windInto: [12, 18] },
    motor: { hs: [2, 3], seas: [1.5, 2.5], swell: [2.5, 3.5], wind: [20, 28], windInto: [18, 25] },
};

/** The limits with the starting points for this kind of craft (ship = the plugin's defaults); resonance and cold kept */
export function comfortLimits(craft: Craft, cur: Thresholds): Thresholds {
    const d = defaultThresholds();
    if (craft === 'ship') return { ...cur, hsAlert: d.hsAlert, hsLimit: d.hsLimit, alert: d.alert, limit: d.limit };
    const p = COMFORT[craft];
    const lv = (k: 0 | 1) =>
        Object.fromEntries(
            SECTORS.map((s: Sector) => [s, { seas: p.seas[k], swell: p.swell[k], wind: s === 'head' || s === 'bow' ? p.windInto[k] : p.wind[k] } satisfies SectorLimits]),
        ) as Record<Sector, SectorLimits>;
    return { ...cur, hsAlert: p.hs[0], hsLimit: p.hs[1], alert: lv(0), limit: lv(1) };
}
