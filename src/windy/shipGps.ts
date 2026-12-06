// The ship's own GPS (NMEA 0183 or Signal K) as the position for Motion → Live, Drift, SAR and Port weather / Tides, and
// a small "own ship (GPS)" symbol on the map (owner, 2026-12-06: "also do the nmea"; forum topic 46467, Ejder Eldek).
// A web page cannot open a TCP or UDP socket, so two ways in:
//   COM port: the browser's Web Serial (Chrome / Edge on a computer; asks which port the first time)
//   Network:  a WebSocket on this computer (ws://localhost:…): a Signal K server, or the small bridge in
//             windy/tools/nmea-bridge (TCP / UDP NMEA → WebSocket). A page from https may only reach localhost this way.
// The link lives here, not in a panel, so it keeps running with the panel closed (MapKeeper starts / stops it).
// Every step guarded: no link, no harm (the plugin must always open).

import { get, writable } from 'svelte/store';

import { logEvent } from '../lib/activityLog';
import { mergeFix, parseChunk, type ShipFix } from '../lib/nmea';

export interface ShipGpsSettings {
    mode: 'off' | 'com' | 'ws';
    url: string;
    baud: number;
    /** draw the own-ship symbol on the map */
    showOnMap: boolean;
    /** when fresh, Live / Drift / SAR / Port weather use it before this device's location */
    preferShip: boolean;
}

export interface ShipGpsNow extends ShipFix {
    /** when the last sentence came in (this computer's clock) */
    at: number;
    /** sentences read so far */
    n: number;
    src: 'COM' | 'network';
}

const KEY = 'windy-plugin-passage-plan:shipGps';
const DEF: ShipGpsSettings = { mode: 'off', url: 'ws://localhost:10111', baud: 4800, showOnMap: true, preferShip: true };

function load(): ShipGpsSettings {
    try {
        const v = JSON.parse(localStorage.getItem(KEY) ?? 'null');
        return v && typeof v === 'object' ? { ...DEF, ...v } : { ...DEF };
    } catch {
        return { ...DEF };
    }
}
export const shipGpsSettings = writable<ShipGpsSettings>(load());
shipGpsSettings.subscribe(v => {
    try {
        localStorage.setItem(KEY, JSON.stringify(v));
    } catch {
        /* not kept after a reload */
    }
});

/** The ship's GPS now (null until a sentence with something useful came in) */
export const shipGps = writable<ShipGpsNow | null>(null);
/** The link: state and a line of words for the screen */
export const shipGpsLink = writable<{ state: 'off' | 'connecting' | 'on' | 'error'; msg: string }>({ state: 'off', msg: '' });

/** A position older than this is not used (the ship moves, the link may have died) */
export const SHIP_GPS_MAX_AGE = 30_000;

/** The ship's GPS position when it is fresh, else null */
export function freshShipFix(now = Date.now()): ShipGpsNow | null {
    const f = get(shipGps);
    return f && f.lat != null && f.lon != null && now - f.at <= SHIP_GPS_MAX_AGE ? f : null;
}

let ws: WebSocket | null = null;
let retry: ReturnType<typeof setTimeout> | null = null;
let port: SerialPortLike | null = null;
let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
let stopped = true;
let buf = '';
let lastLog = 0;

interface SerialPortLike {
    open(o: { baudRate: number }): Promise<void>;
    close(): Promise<void>;
    readable: ReadableStream<Uint8Array> | null;
}
interface SerialLike {
    requestPort(): Promise<SerialPortLike>;
    getPorts(): Promise<SerialPortLike[]>;
}
const serial = (): SerialLike | null => ((typeof navigator !== 'undefined' && (navigator as unknown as { serial?: SerialLike }).serial) || null);
export const hasWebSerial = () => !!serial();

function feed(text: string, src: ShipGpsNow['src']): void {
    buf += text;
    // Signal K sends one JSON message per frame; NMEA comes in lines
    const isJson = buf.trimStart().startsWith('{');
    let chunk = '';
    if (isJson) {
        chunk = buf;
        buf = '';
    } else {
        const cut = buf.lastIndexOf('\n');
        if (cut < 0) {
            if (buf.length > 4000) buf = '';
            return;
        }
        chunk = buf.slice(0, cut);
        buf = buf.slice(cut + 1);
    }
    const parts = parseChunk(chunk);
    if (!parts.length) return;
    const now = Date.now();
    shipGps.update(f => {
        let fix: ShipFix | null = f && now - f.at < 5 * 60e3 ? f : null;
        for (const p of parts) fix = mergeFix(fix, p);
        return { ...(fix as ShipFix), at: now, n: (f?.n ?? 0) + parts.length, src };
    });
    if (get(shipGpsLink).state !== 'on') shipGpsLink.set({ state: 'on', msg: `Receiving from the ship (${src === 'COM' ? 'COM port' : 'network'}).` });
    if (now - lastLog > 10 * 60e3) {
        lastLog = now;
        const g = get(shipGps);
        logEvent('gps', `Ship's GPS: ${g?.lat?.toFixed(4)}, ${g?.lon?.toFixed(4)} SOG ${g?.sog ?? '—'} COG ${g?.cog ?? '—'} HDG ${g?.hdg ?? '—'} (${src})`);
    }
}

function openWs(url: string): void {
    if (stopped) return;
    shipGpsLink.set({ state: 'connecting', msg: `Connecting to ${url}…` });
    try {
        ws = new WebSocket(url);
        ws.binaryType = 'arraybuffer';
    } catch (e) {
        shipGpsLink.set({ state: 'error', msg: `Cannot open ${url}: ${(e as Error).message}. It must start with ws://localhost or ws://127.0.0.1 (a page from the internet may only reach this computer).` });
        return;
    }
    const dec = new TextDecoder();
    ws.onmessage = ev => {
        try {
            feed(typeof ev.data === 'string' ? ev.data : dec.decode(ev.data as ArrayBuffer), 'network');
        } catch {
            /* one bad message */
        }
    };
    ws.onopen = () => shipGpsLink.set({ state: 'connecting', msg: `Connected to ${url}, waiting for a position…` });
    ws.onclose = () => {
        ws = null;
        if (stopped) return;
        shipGpsLink.set({ state: 'error', msg: `No link to ${url} (is the bridge or Signal K server running on this computer?). Trying again every 10 s.` });
        retry = setTimeout(() => openWs(url), 10_000);
    };
}

async function readSerial(p: SerialPortLike, baud: number): Promise<void> {
    await p.open({ baudRate: baud });
    port = p;
    shipGpsLink.set({ state: 'connecting', msg: `COM port open at ${baud} baud, waiting for a position…` });
    const dec = new TextDecoder();
    while (!stopped && p.readable) {
        reader = p.readable.getReader();
        try {
            for (;;) {
                const { value, done } = await reader.read();
                if (done) break;
                if (value) feed(dec.decode(value, { stream: true }), 'COM');
            }
        } catch (e) {
            if (!stopped) shipGpsLink.set({ state: 'error', msg: `COM port: ${(e as Error).message || 'read error'} (wrong baud rate, or the cable came out?).` });
            break;
        } finally {
            try {
                reader.releaseLock();
            } catch {
                /* gone */
            }
            reader = null;
        }
    }
}

/**
 * Start the link chosen in the settings. A COM port the browser has not been allowed to use yet needs `ask` = true,
 * and that must come straight from a button press (the browser shows its list of ports).
 */
export async function startShipGps(ask = false): Promise<void> {
    stopShipGps(false);
    const s = get(shipGpsSettings);
    if (s.mode === 'off') return;
    stopped = false;
    buf = '';
    if (s.mode === 'ws') {
        openWs(s.url.trim());
        logEvent('gps', `Ship's GPS: network link ${s.url}`);
        return;
    }
    const ser = serial();
    if (!ser) {
        shipGpsLink.set({ state: 'error', msg: 'This browser cannot open a COM port (Chrome or Edge on a computer can). Use the network link instead.' });
        return;
    }
    try {
        const known = await ser.getPorts();
        const p = known[0] ?? (ask ? await ser.requestPort() : null);
        if (!p) {
            shipGpsLink.set({ state: 'off', msg: 'Press Connect and choose the COM port of the GPS.' });
            return;
        }
        logEvent('gps', `Ship's GPS: COM port at ${s.baud} baud`);
        await readSerial(p, s.baud);
    } catch (e) {
        shipGpsLink.set({ state: 'error', msg: `COM port: ${(e as Error).message || 'not opened'}.` });
    }
}

export function stopShipGps(say = true): void {
    stopped = true;
    if (retry) clearTimeout(retry);
    retry = null;
    try {
        ws?.close();
    } catch {
        /* gone */
    }
    ws = null;
    try {
        reader?.cancel().catch(() => {});
    } catch {
        /* gone */
    }
    const p = port;
    port = null;
    if (p) setTimeout(() => p.close().catch(() => {}), 100);
    if (say) shipGpsLink.set({ state: 'off', msg: '' });
}

/**
 * The position for "My position" buttons: the ship's GPS when it is on and fresh (and preferred), else this device's
 * location. Resolves with the source in words, rejects with words a person can read.
 */
export function getPosition(): Promise<{ lat: number; lon: number; t: number; words: string; hdg: number | null }> {
    const f = freshShipFix();
    if (f && get(shipGpsSettings).preferShip)
        return Promise.resolve({ lat: f.lat!, lon: f.lon!, t: f.fixT ?? f.at, hdg: f.hdg, words: `the ship's GPS (${Math.round((Date.now() - f.at) / 1000)} s ago)` });
    return new Promise((res, rej) => {
        try {
            if (!navigator.geolocation) return rej(new Error('This device gives no position.'));
            navigator.geolocation.getCurrentPosition(
                g => res({ lat: g.coords.latitude, lon: g.coords.longitude, t: g.timestamp || Date.now(), hdg: null, words: `this device's location (± ${Math.round(g.coords.accuracy)} m)` }),
                e => rej(new Error(e.code === 1 ? 'Location permission refused' : e.message || 'no position')),
                { enableHighAccuracy: true, timeout: 20000 },
            );
        } catch {
            rej(new Error('This device gives no position.'));
        }
    });
}
