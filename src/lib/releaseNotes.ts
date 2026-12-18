// What changed in each version, shown after an update ("What's new") and in the Info tab.
// Newest first. Add an entry with every release.
// Only the latest version is in the plugin (Windy's ~3 MB upload limit, 2026-12-01): 0.23.0 to 0.47.0 are the data file
// data/help/release-history.json (downloaded when needed, windy/helpLoad.ts), 0.22.0 and older RELEASE-HISTORY.md.

export interface ReleaseNote {
    version: string;
    /** UTC date of the release */
    date: string;
    notes: string[];
}

export const RELEASE_NOTES: ReleaseNote[] = [
    {
        version: '0.48.0',
        date: '2026-12-18',
        notes: [
            'Screen language (Settings → Map display → Screen language): Greek, Chinese (simplified), Russian, Spanish and French, as drafts not yet checked by a native seafarer. So far the section names, view buttons, safety line, Help and the Settings headings change; the rest of the screens stay in English for now. The English text is the one that counts.',
            'Only the language you pick is downloaded (once, then kept), so the plugin stays within Windy\'s size limit. "Automatic" stays in English until a translation has been checked.',
        ],
    },
];

/** Newest version whose notes are in data/help/release-history.json (downloaded only when a user comes from before it) */
export const NEWEST_IN_HISTORY = '0.47.0';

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
