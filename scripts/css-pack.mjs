// Rollup plugin (2026-12-21, Windy's ~3 MB upload limit; the voyage list made the package 3.02 MB): the screens' own
// style rules (each .svelte file's <style>, about 70 KB in each copy of the code) are collected into one text, packed
// (deflate, the same fflate the plugin already uses for zip files) and written in place of the mark '__PZ_CSS__' in
// src/lib/cssPack.ts, which unpacks them into one <style id="pz-css"> when the plugin starts. About 15 KB packed.
// The rules themselves are untouched (same order as the components are loaded). Needs rollup-plugin-svelte with
// emitCss: true. Used by rollup.config.js and harness/rollup.config.js.
import { deflateSync, strToU8 } from 'fflate';

export function cssPack() {
    const css = new Map();
    return {
        name: 'passagewise-css-pack',
        buildStart() {
            css.clear();
        },
        transform(code, id) {
            // the virtual 'Component.css' files rollup-plugin-svelte makes (no real .css files are imported)
            if (!/\.css$/.test(id) || id.includes('node_modules')) return null;
            css.set(id, code);
            return { code: 'export {};', map: null };
        },
        renderChunk(code) {
            if (!code.includes('__PZ_CSS__')) return null;
            const all = [...css.values()].join('\n');
            const packed = Buffer.from(deflateSync(strToU8(all), { level: 9 })).toString('base64');
            return { code: code.replace(/(["'`])__PZ_CSS__\1/, JSON.stringify(packed)), map: null };
        },
    };
}
