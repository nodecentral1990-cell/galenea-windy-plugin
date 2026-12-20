// The screens' own style rules, packed at build time by scripts/css-pack.mjs (Windy's upload size limit, 2026-12-21),
// unpacked once into <style id="pz-css"> when the plugin's code is loaded, before any screen is drawn. Other builds
// (the Android app) leave the mark as it is: then nothing happens here and Svelte puts the styles in as before.
import { inflateSync, strFromU8 } from 'fflate';

const PACK: string = '__PZ_CSS__';

export function installComponentCss(): void {
    try {
        if (PACK.length < 20 || typeof document === 'undefined' || document.getElementById('pz-css')) return;
        const bin = atob(PACK);
        const u = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
        const el = document.createElement('style');
        el.id = 'pz-css';
        el.textContent = strFromU8(inflateSync(u));
        document.head.appendChild(el);
    } catch {
        /* no styles is better than no plugin */
    }
}
installComponentCss();
