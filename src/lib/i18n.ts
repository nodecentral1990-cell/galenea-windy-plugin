// Screen languages (owner, 2026-12-17: "start wiring in the languages"). English is written in the code and is always the
// fallback. A language file holds { <key>: translation }, where key = hashKey(English text); it is NOT part of the plugin (Windy's
// ~3 MB upload limit) but downloaded when that language is chosen (src/windy/langLoad.ts) from the public code page
// (data/i18n/<lang>.json, made by windy/i18n/build-lang.mjs from the translators' files in windy/i18n/).
// Use in Svelte: {$_('Set the ETD')}, {$_('{n} waypoints', { n })}; in .ts: tx('…'). A text missing from the file stays English.
import { derived, get, writable } from 'svelte/store';

export interface LangInfo {
    code: string;
    /** the language's own name */
    name: string;
    /** checked = a native deck officer has reviewed it; draft = not yet: only used when the user picks it */
    status: 'checked' | 'draft';
    /** Windy's language codes that mean this language (store 'usedLang') */
    windy: string[];
}

export const LANGS: LangInfo[] = [
    { code: 'en', name: 'English', status: 'checked', windy: ['en'] },
    { code: 'zh-Hans', name: '中文（简体）', status: 'draft', windy: ['zh'] },
    { code: 'ru', name: 'Русский', status: 'draft', windy: ['ru'] },
    { code: 'es', name: 'Español', status: 'draft', windy: ['es'] },
    { code: 'fr', name: 'Français', status: 'draft', windy: ['fr'] },
    { code: 'el', name: 'Ελληνικά', status: 'draft', windy: ['el'] },
];

/** the English text as the catalogue keys it (windy/i18n/extract.mjs): runs of white space as one space, ends trimmed */
export const normText = (s: string): string => s.replace(/\s+/g, ' ').trim();

/** short key of an English text: FNV-1a 32-bit of the normalised text, base 36 (the build script checks for clashes) */
export function hashKey(s: string): string {
    const t = normText(s);
    let h = 0x811c9dc5;
    for (let i = 0; i < t.length; i++) {
        h ^= t.charCodeAt(i);
        h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(36);
}

/** the language to show: the user's pick, else Windy's language if that translation is checked, else English */
export function pickLang(pref: string, windyLang: string | null | undefined): string {
    if (pref && pref !== 'auto' && LANGS.some(l => l.code === pref)) return pref;
    const l = LANGS.find(x => windyLang && x.windy.includes(windyLang));
    return l && l.status === 'checked' ? l.code : 'en';
}

/** the language now on screen and its texts (null = English) */
export const lang = writable<string>('en');
export const dict = writable<Record<string, string> | null>(null);
/** sentences with live figures: [English with {placeholders}, translation] (screen translator, src/windy/domTranslate.ts) */
export const patterns = writable<[string, string][] | null>(null);

function fill(s: string, vars?: Record<string, unknown>): string {
    return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k] ?? '') : m)) : s;
}

function translate(d: Record<string, string> | null, en: string, vars?: Record<string, unknown>): string {
    const tr = d ? d[hashKey(en)] : undefined;
    return fill(tr ?? en, vars);
}

/** for Svelte: $_('text', { name: value }) */
export const _ = derived(dict, d => (en: string, vars?: Record<string, unknown>) => translate(d, en, vars));

/** for TypeScript outside components (not reactive: read when called) */
export const tx = (en: string, vars?: Record<string, unknown>): string => translate(get(dict), en, vars);
