// Screen language, the rest of the screens (2026-12-18): instead of wrapping every one of ~3,000 texts in $_() (that would
// push the plugin over Windy's size limit), the plugin's own screen parts are watched and every text that is exactly an
// English text of the catalogue (windy/i18n/en.json) is shown in the chosen language. Sentences built with live figures are
// not matched here (they need $_() with placeholders in the code). Only Passagewise's own elements are touched (ROOTS),
// never Windy's, never what the user types (inputs), and English comes back exactly when the language is set to English.
import { dict, hashKey, normText } from '../lib/i18n';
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
let busy = false;

const inRoot = (n: Node): boolean => {
    const el = n.nodeType === 1 ? (n as Element) : n.parentElement;
    return !!el && !!el.closest(ROOTS) && !el.closest(SKIP);
};
const look = (en: string): string | undefined => (d && LETTER.test(en) ? d[hashKey(en)] : undefined);

function doText(t: Text): void {
    const kept = origText.get(t);
    const en = kept && kept.shown === t.data ? kept.en : t.data;
    const tr = look(en);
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
        const tr = look(en);
        if (!tr) continue;
        if (v !== tr) el.setAttribute(a, tr);
        rec[a] = { en, shown: tr };
        origAttr.set(el, rec);
    }
}

function walk(root: Node): void {
    if (root.nodeType === 3) {
        if (inRoot(root)) doText(root as Text);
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
                if (doElement(e)) {
                    n = nextOutside(tw, e);
                    continue;
                }
            } else if (n.nodeType === 3 && !(n.parentElement && INLINE.has(n.parentElement.tagName) && origHtml.has(n.parentElement.parentElement!))) {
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
                        } else m.addedNodes.forEach(n => walk(n));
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
