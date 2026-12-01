// Sea areas and limits: how each kind is drawn (colours, dashes, casing, shade) and in which order the shades go
// (owner's correction, 2026-12-01). No map code here, so the unit tests can check it. Map part: src/windy/seaAreasLayer.ts.

import type { SeaAreaLayers } from '../state';

export interface ImoArea {
    id: string;
    name: string;
    /** eca, a1 (Annex I), a2, a4, a5 */
    g: 'eca' | 'a1' | 'a2' | 'a4' | 'a5';
    /** flat [lat, lon, lat, lon, ...] */
    lines: number[][];
    label: [number, number][];
    note: string;
    src: string;
    sox?: number;
    nox?: number;
    future?: number;
}
/** imo-fill.json (windy/tools/sea-areas/build_fills.py): the water of each area as polygons; `same` = shape of another area */
export interface FillData {
    v: number;
    areas: Record<string, { a: number; p?: number[][][]; same?: string }>;
}
export type ZoneKind = 'nm3' | 'ts12' | 'cz24' | 'nm50' | 'nm200' | 'eez';

export const ZONE_KINDS: ZoneKind[] = ['nm3', 'ts12', 'cz24', 'nm50', 'nm200', 'eez'];
/** Zoom from which each line is drawn (finer lines only when zoomed in) */
export const ZONE_MIN_ZOOM: Record<ZoneKind, number> = {
    nm3: 6,
    ts12: 5,
    cz24: 5,
    nm50: 4,
    nm200: 3,
    eez: 3,
};
export const ZONE_LABEL: Record<ZoneKind, string> = {
    nm3: '3 nm from land',
    ts12: '12 nm: territorial sea limit',
    cz24: '24 nm: contiguous zone limit',
    nm50: '50 nm from land',
    nm200: '200 nm from land',
    eez: 'EEZ limits (200 nm or agreed boundaries)',
};

export type Style = { color: string; weight: number; dashArray?: string; opacity: number };
// Colours (owner's correction, 2026-12-01: white lines vanished on Windy's white layers): mid-dark colours that show on a
// white map, each drawn over a thin white casing so it also shows on dark and blue layers; a dash pattern per kind as well
// as a colour (colour-blind users); no red or amber (the plugin's warning colours). IMO areas magenta / blue / teal / purple
// / green (magenta as ECDIS uses for regulated areas); distances from land in greys, legal limits (12 / 24 nm, EEZ) in
// indigo. Notes: windy/notes/sea-area-styling.md.
export const AREA_STYLE: Record<ImoArea['g'], Style> = {
    eca: { color: '#b0169a', weight: 2.6, opacity: 0.95 },
    a1: { color: '#1f4fd1', weight: 2.2, dashArray: '10 4', opacity: 0.95 },
    a2: { color: '#0b7a75', weight: 2.2, dashArray: '2 5 8 5', opacity: 0.95 },
    a4: { color: '#6b3fa0', weight: 2.2, dashArray: '6 3', opacity: 0.95 },
    a5: { color: '#1e7d36', weight: 2.2, dashArray: '4 4', opacity: 0.95 },
};
export const ZONE_STYLE: Record<ZoneKind, Style> = {
    nm3: { color: '#263238', weight: 1.8, dashArray: '1 5', opacity: 0.95 },
    ts12: { color: '#3f2a9e', weight: 2, opacity: 0.95 },
    cz24: { color: '#3f2a9e', weight: 1.7, dashArray: '8 4', opacity: 0.95 },
    nm50: { color: '#546e7a', weight: 1.7, dashArray: '3 4', opacity: 0.95 },
    nm200: { color: '#37474f', weight: 1.8, dashArray: '12 6', opacity: 0.95 },
    eez: { color: '#3f2a9e', weight: 1.7, dashArray: '12 4 2 4', opacity: 0.95 },
};
/** The casing under every line: white, a little wider, so a dark line shows on a dark map too */
export const CASING = { color: '#ffffff', extra: 2.5, opacity: 0.8 };
/** The shade inside an IMO area: its line colour, see-through so Windy's weather colours still read under it */
export const FILL_OPACITY: Record<SeaAreaLayers['shadeStrength'], number> = {
    light: 0.1,
    medium: 0.18,
};
/** Which kind's colour shades water that several shown areas share exactly (the Baltic is in five annexes) */
export const SHADE_FIRST: ImoArea['g'][] = ['eca', 'a1', 'a2', 'a4', 'a5'];

/**
 * The shades to draw, widest first (owner, 2026-12-01: "a shorter / smaller range is not hiding under a larger"): the
 * smaller areas come later, so they lie on top. Water that several shown areas share exactly is shaded once, in the colour
 * of the first kind in SHADE_FIRST (their lines, in their own colours and dashes, still show each one).
 */
export function shadeOrder(
    shown: ImoArea[],
    f: FillData,
): { id: string; g: ImoArea['g']; area: number; polys: number[][][]; future: boolean }[] {
    const byShape = new Map<
        string,
        { id: string; g: ImoArea['g']; area: number; polys: number[][][]; future: boolean }
    >();
    for (const a of shown) {
        const e = f.areas[a.id];
        if (!e) continue;
        const key = e.same ?? a.id;
        const polys = e.p ?? f.areas[key]?.p;
        if (!polys?.length) continue;
        const had = byShape.get(key);
        if (!had || SHADE_FIRST.indexOf(a.g) < SHADE_FIRST.indexOf(had.g))
            byShape.set(key, { id: a.id, g: a.g, area: e.a, polys, future: !!a.future });
    }
    return [...byShape.values()].sort((x, y) => y.area - x.area);
}

/** First point in 0.001°, the rest as steps in 0.001° → flat [lat, lon, …] in degrees */
export function unpack(l: number[]): number[] {
    const out: number[] = [];
    let la = 0;
    let lo = 0;
    for (let i = 0; i + 1 < l.length; i += 2) {
        la += l[i];
        lo += l[i + 1];
        out.push(la / 1000, lo / 1000);
    }
    return out;
}
