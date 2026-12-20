// Short names for the scoped CSS classes Svelte adds to every styled element (2026-12-01, Windy's ~3 MB upload limit):
// "svelte-1rhee0w" (13 characters, about 3,400 times in each copy of the code, 45 KB) becomes "pw" + 4 characters of the
// same hash ("pw1rhe"). Kept unique: if two components with different styles would get the same short name, the later
// one takes more characters of its hash. Used by rollup.config.js and harness/rollup.config.js.
// 2026-12-21 (voyage list, size room again): from 1 character of the hash up ("pz3", "pzk1": "pz", because the screens use "pw1" … "pw5" for wave power), not 4: the same name is
// written about 3,500 times in each copy, so each character less is about 3.5 KB per copy.
const seen = new Map();

/** Svelte compilerOptions.cssHash */
export function cssHash({ hash, css, filename }) {
    // a 32-bit hash in base 36 nearly always starts with "1": skip it
    const h = hash(css);
    const full = h.length > 2 ? h.slice(1) : h;
    for (let n = 1; ; n++) {
        const id = `pz${full.slice(0, n)}`;
        const prev = seen.get(id);
        if (!prev || prev === (filename ?? css) || n >= full.length) {
            seen.set(id, filename ?? css);
            return id;
        }
    }
}
