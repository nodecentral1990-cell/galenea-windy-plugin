// Phones (owner, 2026-11-25: "when we lower the screen further down - it disappears and then we have to start the plug in
// again by going in menu"): Windy's phone panel can be pulled half way down to see the map, but pulled further Windy
// closes the plugin; a plugin cannot stop that. So when the panel closes on a phone, a small "Galenea" tab is left at the
// bottom of the map; one tap opens the plugin again (route, ship and settings are kept, as after any reopening). It goes
// away when the plugin is open again, or with its own ✕, which closes Galenea fully (route and charts leave the map).
// While the tab is shown, everything on the map keeps working (MapKeeper.svelte). Switch: Settings → Map display.
// Opening: Windy's documented message bcast 'rqstOpen' with the plugin's name; if Windy has not opened it within 2 s, the
// plugin object in window.W is asked directly; failing both, the tab says to use Windy's menu ☰.

import bcast from '@windy/broadcast';
import { get } from 'svelte/store';

import config from '../pluginConfig';
import { logEvent } from '../lib/activityLog';
import { reopenTab } from '../state';
import { stopMapKeeper } from './mapKeeper';

let el: HTMLElement | null = null;
let opened = false;
let timer: ReturnType<typeof setTimeout> | null = null;

const UP =
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 15l6-6 6 6"/></svg>';

function openAgain(): void {
    opened = false;
    logEvent('click', 'Reopen tab: open the plugin again');
    try {
        bcast.emit('rqstOpen' as never, config.name as never);
    } catch {
        /* Windy refused: try the plugin object below */
    }
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
        if (opened) return;
        try {
            const W = (window as unknown as { W?: { plugins?: Record<string, { open?: () => unknown }> } }).W;
            const p = W?.plugins?.[config.name];
            if (p?.open) {
                void p.open();
                return;
            }
        } catch {
            /* not there */
        }
        const msg = el?.querySelector('.pp-reopen__msg');
        if (msg) msg.textContent = "Open Passagewise from Windy's menu ☰";
    }, 2000);
}

const POS_KEY = 'windy-plugin-passage-plan:reopenPos';
/** Computer: where the button was dragged to (px from the right edge and from the top), kept in this browser */
function savedPos(): { right: number; top: number } | null {
    try {
        const p = JSON.parse(localStorage.getItem(POS_KEY) || 'null');
        return p && isFinite(p.right) && isFinite(p.top) ? p : null;
    } catch {
        return null;
    }
}
function placeDesk(box: HTMLElement): void {
    const p = savedPos();
    const W = window.innerWidth;
    const H = window.innerHeight;
    const r = Math.max(0, Math.min(W - 160, p ? p.right : 12));
    const t = Math.max(60, Math.min(H - 120, p ? p.top : Math.round(H * 0.42)));
    box.style.right = `${r}px`;
    box.style.top = `${t}px`;
}
/** Computer: drag the button by itself (a press that moves more than 5 px is a drag, not a click) */
function dragDesk(box: HTMLElement, onClick: () => void): void {
    const btn = box.querySelector('.pp-reopen__open') as HTMLElement | null;
    if (!btn) return;
    btn.addEventListener('pointerdown', (e: PointerEvent) => {
        const x0 = e.clientX;
        const y0 = e.clientY;
        const b = box.getBoundingClientRect();
        const r0 = window.innerWidth - b.right;
        const t0 = b.top;
        let moved = false;
        const mv = (ev: PointerEvent) => {
            const dx = ev.clientX - x0;
            const dy = ev.clientY - y0;
            if (!moved && Math.hypot(dx, dy) < 5) return;
            moved = true;
            box.style.right = `${Math.max(0, Math.min(window.innerWidth - b.width, r0 - dx))}px`;
            box.style.top = `${Math.max(0, Math.min(window.innerHeight - b.height, t0 + dy))}px`;
        };
        const up = () => {
            window.removeEventListener('pointermove', mv);
            window.removeEventListener('pointerup', up);
            if (!moved) return onClick();
            try {
                localStorage.setItem(POS_KEY, JSON.stringify({ right: parseFloat(box.style.right), top: parseFloat(box.style.top) }));
            } catch {
                /* not kept */
            }
            logEvent('ui', 'Passagewise button moved');
        };
        window.addEventListener('pointermove', mv);
        window.addEventListener('pointerup', up);
        e.preventDefault();
    });
}

/** The plugin was closed: leave the Passagewise button on the map (if switched on). Phones since 0.34; computers too
 *  since the owner asked on 2026-11-30 ("for the web interface add the small button Passagewise, like the way you did
 *  for mobile view ... and data on the screen like route extra are still visible"). */
export function showReopenTab(isPhone: boolean): void {
    try {
        if (!get(reopenTab) || typeof document === 'undefined') return;
        hideReopenTab();
        if (!document.getElementById('pp-reopen-css')) {
            const st = document.createElement('style');
            st.id = 'pp-reopen-css';
            st.textContent = REOPEN_CSS;
            document.head.appendChild(st);
        }
        el = document.createElement('div');
        el.className = isPhone ? 'pp-reopen' : 'pp-reopen pp-reopen--desk';
        el.innerHTML = `<button type="button" class="pp-reopen__open" aria-label="Open Passagewise again">${UP}<span>Passagewise</span><span class="pp-reopen__msg"></span></button><button type="button" class="pp-reopen__x" aria-label="Close Passagewise" title="Close Passagewise: the route, windows and charts leave the map (Settings → Map display: switch this button off for good)">✕</button>`;
        if (isPhone) el.querySelector('.pp-reopen__open')?.addEventListener('click', openAgain);
        else {
            placeDesk(el);
            dragDesk(el, openAgain);
            el.querySelector('.pp-reopen__open')?.setAttribute('title', 'Open the Passagewise panel again (drag to move this button)');
        }
        el.querySelector('.pp-reopen__x')?.addEventListener('click', () => {
            // ✕ = close Galenea fully: the route, ships and charts leave the map too (owner, 2026-11-26)
            logEvent('click', 'Passagewise tab ✕: closed fully (map part stopped)');
            hideReopenTab();
            stopMapKeeper();
        });
        document.body.appendChild(el);
        logEvent('ui', `Panel closed${isPhone ? ' on a phone' : ''}: Passagewise button left on the map`);
    } catch {
        /* never let this stop Windy closing the plugin */
    }
}

/** The plugin is open (again): no tab */
export function hideReopenTab(): void {
    opened = true;
    if (timer) clearTimeout(timer);
    timer = null;
    try {
        el?.remove();
    } catch {
        /* gone */
    }
    el = null;
}

/** Style for the tab: it lives outside the plugin's panel, so it brings its own (class names start with pp-reopen) */
export const REOPEN_CSS = `
.pp-reopen{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(env(safe-area-inset-bottom, 0px) + 128px);z-index:2000;display:flex;align-items:stretch;gap:0;
 background:#16222f;border:1px solid #4aa3ff;border-radius:22px;box-shadow:0 4px 14px rgba(0,0,0,.45);overflow:hidden;font:600 15px/1 system-ui,sans-serif}
.pp-reopen button{background:none;border:0;color:#fff;cursor:pointer;min-height:44px;font:inherit}
.pp-reopen__open{display:flex;align-items:center;gap:6px;padding:0 14px 0 12px}
.pp-reopen__open svg{color:#4aa3ff}
.pp-reopen__msg:not(:empty){font-weight:400;font-size:12px;opacity:.85;margin-left:6px}
.pp-reopen--desk{left:auto;transform:none;bottom:auto;z-index:1200;font-size:14px;cursor:grab;touch-action:none}
.pp-reopen--desk button{min-height:36px}
.pp-reopen__x{padding:0 12px;border-left:1px solid #2c3e52 !important;color:#9fb3c8 !important;font-size:14px !important}
`;
