// What changed in each version, shown after an update ("What's new") and in the Info tab.
// Newest first. Add an entry with every release.
// Only the latest version is in the plugin (Windy's ~3 MB upload limit, 2026-12-01): 0.23.0 to 0.48.2 are the data file
// data/help/release-history.json (downloaded when needed, windy/helpLoad.ts), 0.22.0 and older RELEASE-HISTORY.md.

export interface ReleaseNote {
    version: string;
    /** UTC date of the release */
    date: string;
    notes: string[];
}

export const RELEASE_NOTES: ReleaseNote[] = [
    {
        version: '0.49.2',
        date: '2026-12-24',
        notes: [
            'Voyage list: Full-size table opens the whole table in its own window; move it, and resize it from any edge or corner.',
            'Voyage list: ✕ takes out a passage, or a port between two passages (they join into one; the port stays as a waypoint).',
        ],
    },
    {
        version: '0.49.1',
        date: '2026-12-22',
        notes: [
            'Wave and roll chart lines: the progress now shows in the panel under the button, not in a window over the map.',
            'The ruler is now called Divider: drag its points to move them (also after plotting), double-click to end the plotting, right-click a point to delete it.',
        ],
    },
    {
        version: '0.49.0',
        date: '2026-12-20',
        notes: [
            'Voyage list (Route → Waypoints, at the top): several port-to-port passages, each with its own ETD, ETA, speed, fuel and weather, and a port stay between them with ETB and ETD. Make it from your route, cut a route at its planned stops, or add the next passage from the last port.',
            'Each port: ETB, ETD and time in port; a red line when a passage arrives after the ETB, with one button to move the rest of the voyage; "Weather in port" for the stay (hour by hour, not a harbour forecast; tide above mean sea level, not chart datum).',
            'Get weather for all passages, and Save all passages (one zip, a route file per passage; check each on the ECDIS before use). The other passages show on the map as dotted lines.',
            'One place for the route: Speed & course, Change the track, Compare and Departure times are now under the waypoints (Route → Waypoints → Work on this route). The Optimise section is gone from the section bar.',
            'Greek: more of the screen in Greek (sentences built with figures). Still a draft translation.',
        ],
    },
];

/** Newest version whose notes are in data/help/release-history.json (downloaded only when a user comes from before it) */
export const NEWEST_IN_HISTORY = '0.48.2';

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
