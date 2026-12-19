// Screen language, the rest of the screens (2026-12-18): instead of wrapping every one of ~3,000 texts in $_() (that would
// push the plugin over Windy's size limit), the plugin's own screen parts are watched and every text that is exactly an
// English text of the catalogue (windy/i18n/en.json) is shown in the chosen language. Sentences with live figures (2026-12-19,
// owner: "wire the numbers sentences into chinese next") are matched against the English shapes in the language file
// ("SOG {sog} kn at {rpm} RPM") and the figures put into the translation; a sentence the screen builds from several pieces
// (text + <b>figure</b> + text) has each piece rewritten in place, so the screen keeps updating the figures. Only
// Passagewise's own elements are touched (ROOTS),
// never Windy's, never what the user types (inputs), and English comes back exactly when the language is set to English.
import { get } from 'svelte/store';
import { dict, hashKey, normText, patterns } from '../lib/i18n';
import { safeGuide } from './helpLoad';

const ROOTS = '.pp, .g-pop, .g-fw, .pp-menu, .pp-reopen, .pp-ctx, .pp-maplabel';
const SKIP = 'script, style, textarea, input, [contenteditable="true"], [data-no-tr], .g-pop__body code';
const ATTRS = ['title', 'placeholder', 'aria-label'];
const INLINE = new Set(['B', 'I', 'EM', 'STRONG', 'SPAN', 'BR', 'SMALL', 'SUB', 'SUP', 'CODE']);
const LETTER = /\p{L}/u;

let d: Record<string, string> | null = null;
/** what each translated node said in English (text nodes) / its English HTML (elements) / attributes */
let origText = new Map<Text, { en: string; shown: string }>();
let origHtml = new Map<Element, { en: string; shown: string }>();
let origAttr = new Map<Element, Record<string, { en: string; shown: string }>>();
let obs: MutationObserver | null = null;
/** sentences split over several pieces: element → its text pieces, what they said in English and what is shown */
let splitRec = new Map<Element, { nodes: Text[]; en: string[]; shown: string[] }>();
let owner = new Map<Text, Element>();
const ZW = '\u200b';

// ---- sentences with figures
interface Pat {
    re: RegExp;
    names: string[];
    tr: string;
    chunk: string;
    plural: Set<string>;
}
let pats: Pat[] = [];
let cache = new Map<string, string | null>();
const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function compile(list: [string, string][] | null): Pat[] {
    const out: Pat[] = [];
    for (const [en0, tr] of list ?? []) {
        const en = en0.includes('<') ? plainHtml(en0) : en0;
        const parts = en.split(/(\{\w+\})/);
        let src = '^';
        let chunk = '';
        const names: string[] = [];
        const plural = new Set<string>();
        parts.forEach((p, i) => {
            if (i % 2) {
                const n = p.slice(1, -1);
                names.push(n);
                const pl = /[A-Za-z]$/.test(parts[i - 1] ?? '') && !/^\w/.test(parts[i + 1] ?? '');
                if (pl) plural.add(n);
                src += pl ? '((?:e?s)?)' : '([\\s\\S]*?)';
            } else {
                src += esc(p);
                if (p.trim().length > chunk.length) chunk = p.trim();
            }
        });
        if (chunk.replace(/[^A-Za-z]/g, '').length < 2) continue;
        try {
            out.push({ re: new RegExp(src + '$'), names, tr, chunk, plural });
        } catch {
            /* a shape that cannot be read is left out */
        }
    }
    return out.sort((a, b) => b.chunk.length - a.chunk.length);
}
/** the translation of a sentence with figures, or null */
function byPattern(en: string): string | null {
    if (!pats.length || !/[A-Za-z]/.test(en) || en.length > 600) return null;
    const hit = cache.get(en);
    if (hit !== undefined) return hit;
    let res: string | null = null;
    for (const p of pats) {
        if (!en.includes(p.chunk)) continue;
        const m = p.re.exec(en);
        if (!m) continue;
        const vals: Record<string, string> = {};
        p.names.forEach((n, i) => (vals[n] ??= m[i + 1]));
        res = p.tr.replace(/\{(\w+)\}/g, (all, n: string) => {
            const v = vals[n];
            if (v == null) return all;
            if (p.plural.has(n) && /^(e?s)?$/.test(v)) return ''; // the English plural "s" glued on by the code
            return v.length < en.length ? keepSpace(v, trText(v)) : v; // English words inside a figure (port, gust 49 …)
        });
        break;
    }
    if (cache.size > 4000) cache = new Map();
    cache.set(en, res);
    return res;
}

/** HTML of a sentence for matching: tags without attributes (the screen adds its own style names), no empty marks or boxes */
const plainHtml = (h: string): string =>
    normText(
        h
            .replace(/<br\s*\/?>/g, '<br />')
            .replace(/<(input|img)\b[^>]*>/g, '')
            .replace(/<(\w+)\b[^>]*>\s*<\/\1>/g, '')
            .replace(/<(\w+)\s[^>]*>/g, '<$1>')
            .replace(/&nbsp;/g, '\u00a0'),
    );

/** a translation with the original's leading / trailing spaces, or the original */
const keepSpace = (orig: string, tr: string | null): string => (tr ? orig.match(/^\s*/)![0] + tr + orig.match(/\s*$/)![0] : orig);

/** a whole text, else the parts of a text the code joined with " · " (each part on its own) */
function trText(en: string): string | null {
    const n = normText(en);
    const whole = look(n) ?? byPattern(n);
    if (whole) return whole;
    for (const sep of [' · ', ', ']) {
        if (!n.includes(sep)) continue;
        let any = false;
        const out = n.split(sep).map(p => {
            const t = look(p) ?? byPattern(p);
            if (t) any = true;
            return t ?? p;
        });
        if (any) return out.join(sep);
    }
    return null;
}

/** pieces of a sentence: text runs between tags, and the tag layout, of a live element or of a parsed translation */
function layout(root: Node, live: boolean): { shape: string; runs: (Text[] | string)[] } | null {
    let shape = '';
    const runs: (Text[] | string)[] = [];
    let cur: Text[] | string | null = null;
    const visit = (n: Node): boolean => {
        for (const c of Array.from(n.childNodes)) {
            if (c.nodeType === 3) {
                if ((c as Text).data === '') continue; // the screen's place markers
                if (cur == null) {
                    cur = live ? [] : '';
                    runs.push(cur);
                    shape += 'T';
                }
                if (live) (cur as Text[]).push(c as Text);
                else runs[runs.length - 1] = (runs[runs.length - 1] as string) + (c as Text).data;
            } else if (c.nodeType === 1) {
                const t = (c as Element).tagName;
                if (t === 'INPUT' || t === 'IMG' || (t !== 'BR' && !(c as Element).textContent)) continue; // boxes and empty marks
                if (!INLINE.has(t) && t !== 'LABEL') return false;
                cur = null;
                shape += '<' + t;
                if (!visit(c)) return false;
                shape += '>';
                cur = null;
            } else return false;
        }
        return true;
    };
    return visit(root) ? { shape, runs } : null;
}

function restoreSplit(el: Element): void {
    const r = splitRec.get(el);
    if (!r) return;
    r.nodes.forEach((t, i) => {
        if (t.data === r.shown[i]) t.data = r.en[i];
        else if (t.data !== ZW) r.en[i] = t.data; // the screen wrote a new figure there
        owner.delete(t);
    });
    splitRec.delete(el);
}

/** a sentence the screen builds from several pieces: rewritten piece by piece (the figures keep updating) */
function doSplit(el: Element): boolean {
    if (el.childNodes.length < 2 || el.childNodes.length > 24 || !pats.length) return false;
    const r = splitRec.get(el);
    if (r) {
        // put the English back first (with any figure the screen changed meanwhile)
        r.nodes.forEach((t, i) => {
            if (t.data !== r.shown[i] && t.data !== ZW) r.en[i] = t.data;
            if (t.isConnected) t.data = r.en[i];
        });
        r.nodes.forEach(t => owner.delete(t));
        splitRec.delete(el);
    }
    for (const c of Array.from(el.childNodes)) if (c.nodeType === 8) return false;
    const live = layout(el, true);
    if (!live || live.runs.length === 0) return false;
    const en = plainHtml(el.innerHTML);
    const tr = byPattern(en) ?? byPattern(en.replace(/&amp;/g, '&'));
    if (!tr) return false;
    const tpl = document.createElement('template');
    tpl.innerHTML = tr;
    const want = layout(tpl.content, false);
    if (!want || want.shape !== live.shape) return false;
    const nodes: Text[] = [];
    const enTexts: string[] = [];
    const shown: string[] = [];
    live.runs.forEach((run, i) => {
        const ts = run as Text[];
        const text = want.runs[i] as string;
        const runText = /[A-Za-z]{2}/.test(text) && !/<\w/.test(text) ? keepSpace(text, trText(text)) : text; // English left inside
        ts.forEach((t, j) => {
            nodes.push(t);
            enTexts.push(t.data);
            const v = j === 0 ? runText : ZW;
            if (t.data !== v) t.data = v;
            shown.push(v);
            owner.set(t, el);
        });
    });
    splitRec.set(el, { nodes, en: enTexts, shown });
    return true;
}
let busy = false;

const inRoot = (n: Node): boolean => {
    const el = n.nodeType === 1 ? (n as Element) : n.parentElement;
    return !!el && !!el.closest(ROOTS) && !el.closest(SKIP);
};
const look = (en: string): string | undefined => (d && LETTER.test(en) ? d[hashKey(en)] : undefined);

function doText(t: Text): void {
    const kept = origText.get(t);
    const en = kept && kept.shown === t.data ? kept.en : t.data;
    const tr = look(en) ?? trText(en);
    if (!tr) {
        if (kept && kept.shown !== t.data) origText.delete(t);
        return;
    }
    const lead = en.match(/^\s*/)![0];
    const trail = en.match(/\s*$/)![0];
    const shown = lead + tr + trail;
    if (t.data !== shown) t.data = shown;
    origText.set(t, { en, shown });
}

/** an element holding a sentence with inline tags (e.g. "Use <b>Settings</b> …"): matched as a whole */
function doElement(el: Element): boolean {
    if (!el.firstElementChild || el.childNodes.length > 40) return false;
    for (const c of Array.from(el.childNodes)) {
        if (c.nodeType === 8) return false; // Svelte block anchors: never replace those children
        if (c.nodeType === 3 && (c as Text).data === '') return false;
        if (c.nodeType === 1 && (!INLINE.has((c as Element).tagName) || (c as Element).querySelector('*:not(b):not(i):not(br)'))) return false;
    }
    const kept = origHtml.get(el);
    const en = kept && kept.shown === el.innerHTML ? kept.en : el.innerHTML;
    const k = normText(en.replace(/<br\s*\/?>/g, '<br />'));
    const tr = look(k) ?? look(k.replace(/&amp;/g, '&'));
    if (!tr) return false;
    el.replaceChildren(safeGuide(tr));
    origHtml.set(el, { en, shown: el.innerHTML });
    return true;
}

function doAttrs(el: Element): void {
    for (const a of ATTRS) {
        const v = el.getAttribute(a);
        if (!v) continue;
        const rec = origAttr.get(el) ?? {};
        const kept = rec[a];
        const en = kept && kept.shown === v ? kept.en : v;
        const tr = look(en) ?? byPattern(normText(en));
        if (!tr) continue;
        if (v !== tr) el.setAttribute(a, tr);
        rec[a] = { en, shown: tr };
        origAttr.set(el, rec);
    }
}

function walk(root: Node): void {
    if (root.nodeType === 3) {
        const o = owner.get(root as Text);
        if (o) doSplit(o);
        else if (inRoot(root)) {
            const p = (root as Text).parentElement;
            if (!(p && doSplit(p))) doText(root as Text);
        }
        return;
    }
    if (root.nodeType !== 1) return;
    const el = root as Element;
    if (el.closest(SKIP)) return;
    const rooted = !!el.closest(ROOTS);
    const inner = rooted ? [el] : Array.from(el.querySelectorAll(ROOTS));
    for (const r of inner) {
        const tw = document.createTreeWalker(r, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
        let n: Node | null = tw.currentNode;
        while (n) {
            if (n.nodeType === 1) {
                const e = n as Element;
                if (e.matches(SKIP)) {
                    n = nextOutside(tw, e);
                    continue;
                }
                doAttrs(e);
                if (doElement(e) || doSplit(e)) {
                    n = nextOutside(tw, e);
                    continue;
                }
            } else if (n.nodeType === 3 && !owner.has(n as Text) && !(n.parentElement && INLINE.has(n.parentElement.tagName) && origHtml.has(n.parentElement.parentElement!))) {
                doText(n as Text);
            }
            n = tw.nextNode();
        }
    }
}

function nextOutside(tw: TreeWalker, e: Element): Node | null {
    let n: Node | null = e;
    while (n) {
        if (n.nextSibling) return (tw.currentNode = n.nextSibling);
        n = n.parentNode;
        if (!n || n === tw.root) return null;
    }
    return null;
}

function restore(): void {
    for (const [t, o] of origText) if (t.data === o.shown) t.data = o.en;
    for (const [el, o] of origHtml) if (el.innerHTML === o.shown) el.innerHTML = o.en;
    for (const [el, rec] of origAttr) for (const [a, o] of Object.entries(rec)) if (el.getAttribute(a) === o.shown) el.setAttribute(a, o.en);
    for (const el of Array.from(splitRec.keys())) restoreSplit(el);
    splitRec = new Map();
    owner = new Map();
    origText = new Map();
    origHtml = new Map();
    origAttr = new Map();
}

let started = false;
/** start following the chosen language (once) */
export function startDomTranslate(): void {
    if (started || typeof MutationObserver === 'undefined') return;
    started = true;
    dict.subscribe(nd => {
        try {
            obs?.disconnect();
            obs = null;
            busy = true;
            restore();
            d = nd;
            pats = nd ? compile(get(patterns)) : [];
            cache = new Map();
            if (!d) return;
            walk(document.body);
            obs = new MutationObserver(list => {
                if (busy) return;
                busy = true;
                try {
                    for (const m of list) {
                        if (m.type === 'characterData') walk(m.target);
                        else if (m.type === 'attributes') {
                            if (inRoot(m.target)) doAttrs(m.target as Element);
                        } else {
                            const t = m.target as Element;
                            if (splitRec.has(t)) doSplit(t);
                            m.addedNodes.forEach(n => walk(n));
                        }
                    }
                } catch {
                    /* never stop the screens for a translation */
                } finally {
                    obs?.takeRecords();
                    busy = false;
                }
            });
            obs.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
        } catch {
            /* English stays */
        } finally {
            busy = false;
        }
    });
}

/** for the unit test: the translation of one sentence with figures against a list of shapes */
export function fitForTest(list: [string, string][], en: string, words: Record<string, string> = {}): string | null {
    pats = compile(list);
    cache = new Map();
    d = words;
    const r = byPattern(en);
    pats = [];
    d = null;
    return r;
}
