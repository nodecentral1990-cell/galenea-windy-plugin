// Night colours (owner, 2026-12-08: "add a dark mode also"): a class on the page while Passagewise runs, so the panel, the
// floating windows (they live outside the panel) and, if chosen, Windy's map are all darkened together. The colours are in
// theme.ts (.pp-night). Started from MapKeeper (stays with the panel closed); the classes go when Passagewise closes.
import { nightMap, nightMode, simpleView } from '../state';

let unsubs: (() => void)[] = [];
let on = false;
let map = true;
let simple = false;

function apply(): void {
    try {
        const c = document.documentElement.classList;
        c.toggle('pp-night', on);
        c.toggle('pp-night-map', on && map);
        // simplified view (owner, 2026-12-14): its own colours, on the panel and the floating windows alike
        c.toggle('pp-simple', simple);
    } catch {
        /* no page */
    }
}

export function startNightMode(): void {
    if (unsubs.length) return;
    unsubs = [nightMode.subscribe(v => ((on = !!v), apply())), nightMap.subscribe(v => ((map = !!v), apply())), simpleView.subscribe(v => ((simple = !!v), apply()))];
}

export function stopNightMode(): void {
    for (const u of unsubs) u();
    unsubs = [];
    on = false;
    simple = false;
    apply();
}
