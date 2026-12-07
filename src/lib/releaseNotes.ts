// What changed in each version, shown after an update ("What's new") and in the Info tab.
// Newest first. Add an entry with every release.
// Only the latest version is in the plugin (Windy's ~3 MB upload limit, 2026-12-01): 0.23.0 to 0.42.0 are the data file
// data/help/release-history.json (downloaded when needed, windy/helpLoad.ts), 0.22.0 and older RELEASE-HISTORY.md.

export interface ReleaseNote {
    version: string;
    /** UTC date of the release */
    date: string;
    notes: string[];
}

export const RELEASE_NOTES: ReleaseNote[] = [
    {
        version: '0.43.0',
        date: '2026-12-07',
        notes: [
            'Route → Distances → Route options: the route is now drawn the way a ship would steer it: about 12 nm off coasts and capes where there is room, mid-channel in narrow waters, straight legs and far fewer waypoints (Singapore – Rotterdam 37 instead of 50). The distance shown is the route as drawn. "No Panama" now also offers "round Cape Horn" beside the Strait of Magellan.',
            'Land map corrected: two strips near 16° S counted as land right round the world. This affected the route options, Optimise (Change the track), the safe speed and course plan and the drift land warnings. The corrected map downloads by itself.',
        ],
    },
];

/** Newest version whose notes are in data/help/release-history.json (downloaded only when a user comes from before it) */
export const NEWEST_IN_HISTORY = '0.42.0';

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
