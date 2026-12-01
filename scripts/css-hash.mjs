// Short names for the scoped CSS classes Svelte adds to every styled element (2026-12-01, Windy's ~3 MB upload limit):
// "svelte-1rhee0w" (13 characters, about 3,400 times in each copy of the code, 45 KB) becomes "pw" + 4 characters of the
// same hash ("pw1rhe"). Kept unique: if two components with different styles would get the same short name, the later
// one takes more characters of its hash. Used by rollup.config.js and harness/rollup.config.js.
const seen = new Map();

/** Svelte compilerOptions.cssHash */
export function cssHash({ hash, css, filename }) {
    const full = hash(css);
    for (let n = 4; ; n++) {
        const id = `pw${full.slice(0, n)}`;
        const prev = seen.get(id);
        if (!prev || prev === (filename ?? css) || n >= full.length) {
            seen.set(id, filename ?? css);
            return id;
        }
    }
}
