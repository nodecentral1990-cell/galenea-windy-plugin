// What changed in each version, shown after an update ("What's new") and in the Info tab.
// Newest first. Add an entry with every release.
// Only the latest version is in the plugin (Windy's ~3 MB upload limit, 2026-12-01): 0.23.0 to 0.46.3 are the data file
// data/help/release-history.json (downloaded when needed, windy/helpLoad.ts), 0.22.0 and older RELEASE-HISTORY.md.

export interface ReleaseNote {
    version: string;
    /** UTC date of the release */
    date: string;
    notes: string[];
}

export const RELEASE_NOTES: ReleaseNote[] = [
    {
        version: '0.47.0',
        date: '2026-12-14',
        notes: [
            'Simplified view for small craft (the sail button in the header, or Settings → Map display): for vessels with no ECDIS (small ships, yachts, sailing and rowing boats). Sea-green colours and a band under the header; the ECDIS route files, the RPM / fuel table, the optimiser and the engine figures are left out. Full view brings everything back.',
            'Boat types: Sailing yacht and Ocean rowing boat (Settings → Ship particulars). The boxes change with the type (a boat: LOA, waterline length, beam, one draft) and a small drawing of the type is shown.',
            'Sailing yacht: the boat speed on each leg is worked out from the forecast wind and its angle (a generic yacht shape, or your own polar file), tacking upwind; optionally motoring when the wind is light.',
            'Settings → Weather limits: starting points for a ship, sailing yacht, rowing boat or motor yacht in one click (with Undo).',
            'Optimise → Departure times: the same route leaving at several times, with the arrival, the worst wind and waves and the hours over your limits; the best one marked, Use sets it.',
            'The ⓘ explanations now come with the help files (downloaded once and kept), to keep the plugin within Windy\'s size limit.',
        ],
    },
];

/** Newest version whose notes are in data/help/release-history.json (downloaded only when a user comes from before it) */
export const NEWEST_IN_HISTORY = '0.46.3';

/** -1 / 0 / 1 for semantic versions "a.b.c" */
export function compareVersions(a: string, b: string): number {
    const pa = a.split('.').map(n => parseInt(n, 10) || 0);
    const pb = b.split('.').map(n => parseInt(n, 10) || 0);
    for (let i = 0; i < 3; i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) < (pb[i] ?? 0) ? -1 : 1;
    return 0;
}

/** Versions to try after `v` when looking for a newer one: the next patch, minor and major numbers */
export function nextCandidates(v: string): string[] {
    const [a, b, c] = v.split('.').map(n => parseInt(n, 10) || 0);
    // Wide on purpose (owner's report 2026-11-02: 0.17.0 never found 0.23.0 because 0.18–0.22 were not published):
    // the next 3 patch numbers, the next 12 minor numbers (x.y.0 and x.y.1) and the next major.
    const out = [1, 2, 3].map(d => `${a}.${b}.${c + d}`);
    for (let d = 1; d <= 12; d++) out.push(`${a}.${b + d}.0`, `${a}.${b + d}.1`);
    out.push(`${a + 1}.0.0`, `${a + 1}.1.0`);
    return out;
}

/** Notes of the versions after `from` up to and including `to` (newest first); `list` = the notes known (bundled + downloaded) */
export function notesBetween(from: string | null, to: string, list: ReleaseNote[] = RELEASE_NOTES): ReleaseNote[] {
    return list.filter(n => compareVersions(n.version, to) <= 0 && (from == null || compareVersions(n.version, from) > 0));
}
