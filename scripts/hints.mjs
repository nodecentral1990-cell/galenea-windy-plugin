// The ⓘ explanations (src/ui/base/Hint.svelte) as a data file (2026-12-14, Windy's ~3 MB upload limit: about 24 KB in each of
// the two copies of the plugin). The texts stay written in the .svelte files where they belong; at build time:
//   - stripHints() (rollup plugin) replaces every explanation with fixed text (no {…} inside) by <Hint … hk="key" />;
//   - `node scripts/hints.mjs` writes data/help/hints.json { v: 1, hints: { key: html } } from the same sources.
// The plugin downloads that file with the help files (src/windy/helpLoad.ts) and keeps it in the browser; a unit test checks
// that the file matches the sources. Explanations with {…} inside (live figures) stay in the plugin.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const HINT = /<Hint\b([^>]*?)(?<!\/)>([\s\S]*?)<\/Hint>/g;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const clean = body => body.replace(/\s+/g, ' ').trim();
const movable = body => !body.includes('{') && !body.includes('<Hint') && !body.includes('<script');
export const hintKey = (attrs, body) => crypto.createHash('sha1').update(attrs.trim() + '\n' + clean(body)).digest('hex').slice(0, 10);

/** One .svelte file's text with the fixed explanations replaced; `found` gets key → html */
export function strip(code, found = {}) {
    return code.replace(HINT, (all, attrs, body) => {
        if (!movable(body) || /\shk=/.test(attrs)) return all;
        const k = hintKey(attrs, body);
        found[k] = clean(body);
        return `<Hint${attrs.replace(/\s*\/$/, '')} hk="${k}" />`;
    });
}

/** key → html for every fixed explanation under src/ */
export function collect(dir = path.join(ROOT, 'src')) {
    const found = {};
    const walk = d => {
        for (const e of fs.readdirSync(d, { withFileTypes: true })) {
            const p = path.join(d, e.name);
            if (e.isDirectory()) walk(p);
            else if (e.name.endsWith('.svelte') && e.name !== 'Hint.svelte') strip(fs.readFileSync(p, 'utf8'), found);
        }
    };
    walk(dir);
    return Object.fromEntries(Object.entries(found).sort(([a], [b]) => a.localeCompare(b)));
}

export const hintsFile = () => JSON.stringify({ v: 1, hints: collect() }, null, 0) + '\n';

/** Rollup plugin: put before rollup-plugin-svelte */
export function stripHints() {
    return {
        name: 'passagewise-strip-hints',
        transform(code, id) {
            if (!id.endsWith('.svelte') || /Hint\.svelte$/.test(id) || !/[\\/]src[\\/]/.test(id)) return null;
            if (!code.includes('<Hint')) return null;
            const out = strip(code);
            return out === code ? null : { code: out, map: null };
        },
    };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const file = path.join(ROOT, 'data/help/hints.json');
    fs.writeFileSync(file, hintsFile());
    console.log(`${file}: ${Object.keys(collect()).length} explanations`);
}
