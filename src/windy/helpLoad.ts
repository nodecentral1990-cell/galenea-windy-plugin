// Help → Guide: the plain-text chapters are a data file, not part of the plugin since 0.39 (Windy's ~3 MB upload limit;
// they were about 30 KB in each of the two copies). Downloaded from the plugin's public code page when the Guide is first
// opened, kept in this browser (the copy of the newest version seen is used with no internet); inside the Galenea app the
// file is in the APK. The text is put on screen through a whitelist: only the tags and attributes the guide uses (no links,
// no scripts, no styles, no event handlers), so a changed file can never run anything.
import { IS_APP } from '../lib/appMode';
import { idbGet, idbSet } from '../lib/idbCache';
import config from '../pluginConfig';
import { NEWEST_IN_HISTORY, type ReleaseNote } from '../lib/releaseNotes';

const WEB = 'https://raw.githubusercontent.com/nodecentral1990-cell/galenea-windy-plugin/main/data/help/';
const BASE = IS_APP ? 'data/help/' : WEB;
const KEY = 'help:guide';

const TAGS = new Set(['DETAILS', 'SUMMARY', 'DIV', 'P', 'UL', 'OL', 'LI', 'B', 'I', 'EM', 'STRONG', 'SMALL', 'SUB', 'SUP', 'BR', 'SPAN', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TH', 'TD', 'CODE']);
const ATTRS = new Set(['class', 'data-g', 'data-only', 'colspan', 'rowspan']);

/** The guide's chapters as safe DOM: allowed tags and attributes only, everything else dropped (its text kept) */
export function safeGuide(html: string, doc: Document = document): DocumentFragment {
    const src = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html').body;
    const out = doc.createDocumentFragment();
    const copy = (from: Node, to: Node) => {
        for (const n of Array.from(from.childNodes)) {
            if (n.nodeType === 3) to.appendChild(doc.createTextNode(n.textContent ?? ''));
            else if (n.nodeType === 1) {
                const e = n as Element;
                if (/^(SCRIPT|STYLE|TEMPLATE|IFRAME|OBJECT)$/.test(e.tagName)) continue;
                if (!TAGS.has(e.tagName)) {
                    copy(e, to);
                    continue;
                }
                const c = doc.createElement(e.tagName.toLowerCase());
                for (const a of Array.from(e.attributes)) if (ATTRS.has(a.name)) c.setAttribute(a.name, a.value);
                copy(e, c);
                to.appendChild(c);
            }
        }
    };
    copy(src, out);
    return out;
}

const looksRight = (s: unknown): s is string => typeof s === 'string' && s.includes('<details class="gd"');

let loading: Promise<string> | null = null;
/** The guide's chapters (HTML text); the kept copy when there is no internet; throws when there is none at all */
export function loadGuide(): Promise<string> {
    if (!loading)
        loading = (async () => {
            if (IS_APP) {
                const r = await fetch(BASE + 'guide.html');
                if (!r.ok) throw new Error('guide missing in the app');
                return r.text();
            }
            const kept = await idbGet<{ v: string; html: string }>(KEY).catch(() => undefined);
            if (kept && kept.v === config.version && looksRight(kept.html)) return kept.html;
            try {
                const r = await fetch(BASE + 'guide.html', { cache: 'no-cache' });
                if (!r.ok) throw new Error(`HTTP ${r.status}`);
                const t = await r.text();
                if (!looksRight(t)) throw new Error('not the guide');
                idbSet(KEY, { v: config.version, html: t }).catch(() => {});
                return t;
            } catch (e) {
                if (kept && looksRight(kept.html)) return kept.html;
                throw e;
            }
        })().catch(e => {
            loading = null;
            throw e;
        });
    return loading;
}

let hintsP: Promise<Record<string, string>> | null = null;
const hintsOk = (d: unknown): d is { hints: Record<string, string> } => !!d && typeof (d as { hints?: unknown }).hints === 'object';
/** The ⓘ explanations (data/help/hints.json, made by scripts/hints.mjs): key → html; the kept copy when there is no internet */
export function loadHints(): Promise<Record<string, string>> {
    if (!hintsP)
        hintsP = (async () => {
            if (IS_APP) {
                const r = await fetch(BASE + 'hints.json');
                const d = r.ok ? await r.json() : null;
                if (!hintsOk(d)) throw new Error('hints missing in the app');
                return d.hints;
            }
            const kept = await idbGet<{ v: string; hints: Record<string, string> }>('help:hints').catch(() => undefined);
            if (kept && kept.v === config.version && hintsOk(kept)) return kept.hints;
            try {
                const r = await fetch(BASE + 'hints.json', { cache: 'no-cache' });
                if (!r.ok) throw new Error(`HTTP ${r.status}`);
                const d = await r.json();
                if (!hintsOk(d)) throw new Error('not the explanations');
                idbSet('help:hints', { v: config.version, hints: d.hints }).catch(() => {});
                return d.hints;
            } catch (e) {
                if (kept && hintsOk(kept)) return kept.hints;
                throw e;
            }
        })().catch(e => {
            hintsP = null;
            throw e;
        });
    return hintsP;
}

let older: Promise<ReleaseNote[]> | null = null;
/** Release notes of the versions no longer in the plugin (0.23.0 to 0.38.0), newest first; [] when they cannot be had */
export function loadOlderNotes(): Promise<ReleaseNote[]> {
    const ok = (d: unknown): d is { notes: ReleaseNote[] } => !!d && Array.isArray((d as { notes?: unknown }).notes) && (d as { notes: ReleaseNote[] }).notes.every(n => typeof n?.version === 'string' && Array.isArray(n.notes));
    if (!older)
        older = (async () => {
            if (IS_APP) {
                const r = await fetch(BASE + 'release-history.json');
                const d = r.ok ? await r.json() : null;
                return ok(d) ? d.notes : [];
            }
            const kept = await idbGet<{ notes: ReleaseNote[] }>('help:releases').catch(() => undefined);
            // a kept copy from before more notes moved out of the plugin is fetched again
            if (ok(kept) && kept.notes.some(n => n.version === NEWEST_IN_HISTORY)) return kept.notes;
            const r = await fetch(BASE + 'release-history.json');
            const d = r.ok ? await r.json() : null;
            if (!ok(d)) throw new Error('no release history');
            idbSet('help:releases', { notes: d.notes }).catch(() => {});
            return d.notes;
        })().catch(() => {
            older = null;
            return [];
        });
    return older;
}
