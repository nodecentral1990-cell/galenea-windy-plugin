// What changed in each version, shown after an update ("What's new") and in the Info tab.
// Newest first. Add an entry with every release.
// Only the latest version is in the plugin (Windy's ~3 MB upload limit, 2026-12-01): 0.23.0 to 0.38.0 are the data file
// data/help/release-history.json (downloaded when needed, windy/helpLoad.ts), 0.22.0 and older RELEASE-HISTORY.md.

export interface ReleaseNote {
    version: string;
    /** UTC date of the release */
    date: string;
    notes: string[];
}

export const RELEASE_NOTES: ReleaseNote[] = [
    {
        version: '0.41.0',
        date: '2026-12-04',
        notes: [
            'Drift: "Pick on the map" next to My position (GPS) and Map centre: click it, then click the map where the ship is stopped, and the position fills in. While drifting, "Pick the position on the map" does the same for a position update (check the time, then press Update position). The click never adds a waypoint; Esc or Cancel stops it. On computers only: on a phone Windy hides the map while the plugin is open.',
        ],
    },
    {
        version: '0.40.0',
        date: '2026-12-02',
        notes: [
            'Weather → Tides now shows the currents at the same place too: the rate in knots and the direction it sets (°T) every hour for 7 days, with arrows, the strongest each day, and a PDF. Model current (Météo-France marine model), not tidal stream data: near the coast and in tidal streams it can be far out.',
            'Ship window: the current set and rate (orange dashed arrow in the diagram, and the line under it) now show from the downloaded forecast too, the same current the Motion tab and the speeds use. Before, it showed only after Windy\'s own current map was read. Thanks to Ejder Eldek for the report.',
        ],
    },
    {
        version: '0.39.0',
        date: '2026-12-01',
        notes: [
            'New name: Galenea is now Passagewise – Ship weather & motion planner, so the name says what it does. Your routes, ship and settings are kept; the install link stays the same.',
            'New SAR section: the IAMSAR Vol. III search patterns on the map with UTC times at every turn: expanding square, sector search (with the second search turned 30°), track line return and non-return, parallel track for 1 to 8 ships (IAMSAR\'s patterns for 2, 3, 4 and 5+ ships, or sub-areas), creeping line, ship and aircraft together (ship speed from Vs = S × Va / (L + S)) and the radar search. Track spacing from IAMSAR\'s sweep width tables, the datum moved with leeway and current, a table of legs, "Use as my route". Several units: names and call signs, for each a route file (any format) or a place in one user map (GPX / KML), and the whole search plan as a PDF. Right-click on the sea: "SAR datum here". A planning aid only: follow the SMC / OSC instructions and IAMSAR Vol. III. The drifting datum carries its UTC time stamps along its track.',
            'Route → Voyage: "End voyage" now sits at the top of the card where "Start voyage" was, and asks again inside the panel (no pop-up, which some phones do not show). The route stays; only the sailed part and your position are cleared.',
            'Close the panel and a small Passagewise button stays on the map (now on computers too, like on phones): the route, the ships with their weather, the charts, the graph window and the ship window stay on screen. Click the button to open the panel again; drag it out of the way; its ✕ closes Passagewise fully. Switch: Settings → Map display.',
            'Drift: the waves now push the ship too (wind sea and swells, the way they go), drawn as a brown arrow in the drift polar; drift over the ground = wind drift + wave drift + current. After two or more position updates the Drift tab says how good the estimate was, and "Save drift log" gives a file to send. The land warning waits for the land map to load and says so if it cannot.',
            'Long voyages: an ETA range in Route → Times (early side, likely, slow case, and the fuel for each), from the usual weather of the month beyond the forecast and the spread of 51 ECMWF ensemble runs for days 7–15. A planning estimate, never a forecast.',
            'Graphs: grey dashed marks where the current forecast ends and where the forecast ends (switch in the graph window and in Settings → Map display). The graph and the strip under the header say when the speed over ground has no weather slow-down because the ship\'s length, breadth or drafts are missing.',
            '"Sea" is now "Wind sea" everywhere (graphs, weather table, Excel, flag keys, settings), to tell it apart from SWH.',
            'Roll check: Settings → Roll and pitch → Observed rolls now compares every roll you logged with the estimate for that time, heading, speed and loading, in % ("Diff."), with a summary in words and a file to send. Each roll now uses the loading of its own time.',
        ],
    },
];

/** Newest version whose notes are in data/help/release-history.json (downloaded only when a user comes from before it) */
export const NEWEST_IN_HISTORY = '0.38.0';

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
