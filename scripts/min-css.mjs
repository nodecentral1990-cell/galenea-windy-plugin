// Rollup plugin: the plugin's main stylesheet (src/ui/theme.ts, `const CSS = String.raw\`…\``) without its comments and
// extra white space in the build (2026-12-01, Windy's ~3 MB upload limit; terser does not touch text inside strings).
// Only that one string is changed; the rules themselves are untouched. Used by rollup.config.js and harness/rollup.config.js.
export function minCss() {
    return {
        name: 'passagewise-min-css',
        transform(code, id) {
            if (!/[\\/]src[\\/]ui[\\/]theme\.ts$/.test(id)) return null;
            const start = code.indexOf('String.raw`');
            const end = start < 0 ? -1 : code.indexOf('`;', start + 11);
            if (start < 0 || end < 0) return null;
            const css = code
                .slice(start + 11, end)
                .replace(/\/\*[\s\S]*?\*\//g, '')
                .replace(/\s+/g, ' ')
                .replace(/\s*([{};,>])\s*/g, '$1')
                .replace(/:\s+/g, ':')
                .trim();
            return { code: code.slice(0, start + 11) + css + code.slice(end), map: null };
        },
    };
}
