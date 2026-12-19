// Loads the chosen screen language (src/lib/i18n.ts): its file from the public code page (data/i18n/<code>.json), kept in this
// browser per plugin version so it also works without internet later; inside the Galenea app the file is in the APK.
// Any failure leaves the screens in English and says so in the activity log.
import store from '@windy/store';
import { IS_APP } from '../lib/appMode';
import { idbGet, idbSet } from '../lib/idbCache';
import { dict, lang, patterns, pickLang } from '../lib/i18n';
import { langPref } from '../state';
import { logEvent } from '../lib/activityLog';
import config from '../pluginConfig';
import { startDomTranslate } from './domTranslate';

const WEB = 'https://raw.githubusercontent.com/nodecentral1990-cell/galenea-windy-plugin/main/data/i18n/';
const BASE = IS_APP ? 'data/i18n/' : WEB;

type LangFile = { v: number; lang: string; strings: Record<string, string>; patterns?: [string, string][] };
const ok = (d: unknown, code: string): d is LangFile => !!d && (d as LangFile).lang === code && typeof (d as LangFile).strings === 'object';

function windyLang(): string | null {
    try {
        return (store.get('usedLang' as never) as string) ?? null;
    } catch {
        return null;
    }
}

async function load(code: string): Promise<LangFile> {
    const key = `i18n:${code}`;
    if (!IS_APP) {
        const kept = await idbGet<LangFile & { pv: string }>(key).catch(() => undefined);
        if (kept && kept.pv === config.version && ok(kept, code)) return kept;
        try {
            const r = await fetch(BASE + code + '.json', { cache: 'no-cache' });
            if (!r.ok) throw new Error(`HTTP ${r.status}`);
            const d = await r.json();
            if (!ok(d, code)) throw new Error('not that language file');
            idbSet(key, { ...d, pv: config.version }).catch(() => {});
            return d;
        } catch (e) {
            if (kept && ok(kept, code)) return kept;
            throw e;
        }
    }
    const r = await fetch(BASE + code + '.json');
    const d = r.ok ? await r.json() : null;
    if (!ok(d, code)) throw new Error('language file missing in the app');
    return d;
}

let started = false;
/** start following the language setting (once) */
export function startLanguage(): void {
    if (started) return;
    started = true;
    try {
        startDomTranslate();
    } catch {
        /* the wired parts still change */
    }
    let seq = 0;
    langPref.subscribe(pref => {
        const code = pickLang(pref, windyLang());
        const my = ++seq;
        if (code === 'en') {
            patterns.set(null);
            dict.set(null);
            lang.set('en');
            return;
        }
        load(code)
            .then(f => {
                if (my !== seq) return;
                patterns.set(f.patterns ?? null);
                dict.set(f.strings);
                lang.set(code);
                logEvent('setting', `Screen language: ${code} (${Object.keys(f.strings).length} texts, ${f.patterns?.length ?? 0} sentences with figures)`);
            })
            .catch(e => {
                if (my !== seq) return;
                patterns.set(null);
                dict.set(null);
                lang.set('en');
                logEvent('error', `Screen language ${code} could not be loaded (${(e as Error).message}): English shown`);
            });
    });
}
