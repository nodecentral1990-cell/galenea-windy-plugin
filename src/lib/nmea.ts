// The ship's own GPS (and gyro) from NMEA 0183 sentences or Signal K messages (owner, 2026-12-06: "also do the nmea";
// forum topic 46467: Ejder Eldek feeds NMEA 0183 over TCP 127.0.0.1:10110 on Windy Desktop and asked for Motion → Live).
// Plain functions, no browser parts, so they can be unit-tested. The connection itself is in windy/shipGps.ts.
//
// Sentences read (any talker: GP, GN, GL, GA, II, IN, HE …):
//   RMC position, SOG, COG, UTC time (only when status A = valid)   GGA position (only with a fix, quality > 0)
//   GLL position (status A)   VTG COG true and SOG   HDT / THS true heading   HDG magnetic heading + deviation + variation
// A sentence with a wrong checksum is dropped; one without a checksum is read (some bridges strip it).
// Signal K (a common free boat server that turns NMEA into JSON): navigation.position, speedOverGround (m/s),
// courseOverGroundTrue and headingTrue (radians).

export interface ShipFix {
    lat: number | null;
    lon: number | null;
    /** speed over ground, kn */
    sog: number | null;
    /** course over ground, °T */
    cog: number | null;
    /** heading, °T (gyro or magnetic corrected) */
    hdg: number | null;
    /** UTC time of the position in the sentence (ms), when it says */
    fixT: number | null;
}

export type FixPart = Partial<ShipFix> & { kind: string };

const num = (s: string | undefined): number | null => {
    if (s == null || s.trim() === '') return null;
    const v = Number(s);
    return isFinite(v) ? v : null;
};
const norm360 = (d: number) => ((d % 360) + 360) % 360;

/** true when the *hh checksum matches (or there is none) */
export function nmeaChecksumOk(line: string): boolean {
    const s = line.trim();
    const star = s.lastIndexOf('*');
    if (star < 0) return true;
    const want = s.slice(star + 1, star + 3);
    if (!/^[0-9A-Fa-f]{2}$/.test(want)) return false;
    let x = 0;
    for (let i = 1; i < star; i++) x ^= s.charCodeAt(i);
    return x === parseInt(want, 16);
}

/** ddmm.mmmm + N/S (or dddmm.mmmm + E/W) → signed degrees */
export function nmeaAngle(v: string | undefined, hemi: string | undefined): number | null {
    if (!v || !hemi) return null;
    const n = Number(v);
    if (!isFinite(n)) return null;
    const deg = Math.floor(n / 100);
    const min = n - deg * 100;
    if (min >= 60) return null;
    const d = deg + min / 60;
    const sign = hemi === 'S' || hemi === 'W' ? -1 : 1;
    const out = sign * d;
    return (hemi === 'N' || hemi === 'S') && Math.abs(out) > 90 ? null : Math.abs(out) > 180 ? null : out;
}

/** hhmmss(.ss) + ddmmyy → UTC ms; without a date: today's UTC date (or yesterday, if that time is still ahead) */
export function nmeaTime(hms: string | undefined, dmy: string | undefined, now = Date.now()): number | null {
    if (!hms || hms.length < 6) return null;
    const h = Number(hms.slice(0, 2)), m = Number(hms.slice(2, 4)), s = Number(hms.slice(4));
    if (![h, m, s].every(isFinite) || h > 23 || m > 59 || s >= 61) return null;
    if (dmy && dmy.length === 6) {
        const d = Number(dmy.slice(0, 2)), mo = Number(dmy.slice(2, 4)), y = Number(dmy.slice(4, 6));
        if (![d, mo, y].every(isFinite)) return null;
        return Date.UTC(y < 80 ? 2000 + y : 1900 + y, mo - 1, d, h, m, 0) + s * 1000;
    }
    const n = new Date(now);
    let t = Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate(), h, m, 0) + s * 1000;
    if (t - now > 12 * 3600e3) t -= 86400e3;
    return t;
}

/** One NMEA 0183 line → what it tells, or null (not a sentence we read, no fix, or a bad checksum) */
export function parseNmea(line: string, now = Date.now()): FixPart | null {
    const s = line.trim();
    if (!s.startsWith('$') && !s.startsWith('!')) return null;
    if (!nmeaChecksumOk(s)) return null;
    const body = s.slice(1, s.lastIndexOf('*') > 0 ? s.lastIndexOf('*') : undefined);
    const f = body.split(',');
    const id = f[0] ?? '';
    const type = id.length >= 5 ? id.slice(-3) : id;
    switch (type) {
        case 'RMC': {
            if (f[2] !== 'A') return null; // V = void
            const lat = nmeaAngle(f[3], f[4]), lon = nmeaAngle(f[5], f[6]);
            if (lat == null || lon == null) return null;
            const cog = num(f[8]);
            return { kind: 'RMC', lat, lon, sog: num(f[7]), cog: cog == null ? null : norm360(cog), fixT: nmeaTime(f[1], f[9], now) };
        }
        case 'GGA': {
            const q = num(f[6]);
            if (!q) return null; // 0 = no fix
            const lat = nmeaAngle(f[2], f[3]), lon = nmeaAngle(f[4], f[5]);
            if (lat == null || lon == null) return null;
            return { kind: 'GGA', lat, lon, fixT: nmeaTime(f[1], undefined, now) };
        }
        case 'GLL': {
            if (f[6] && f[6] !== 'A') return null;
            const lat = nmeaAngle(f[1], f[2]), lon = nmeaAngle(f[3], f[4]);
            if (lat == null || lon == null) return null;
            return { kind: 'GLL', lat, lon, fixT: nmeaTime(f[5], undefined, now) };
        }
        case 'VTG': {
            const cog = num(f[1]);
            // old form without the T / N / K letters: COG, COG magnetic, SOG kn, SOG km/h
            const sog = f[2] === 'T' || f[6] === 'N' ? num(f[5]) : num(f[3]);
            if (cog == null && sog == null) return null;
            return { kind: 'VTG', cog: cog == null ? null : norm360(cog), sog };
        }
        case 'HDT':
        case 'THS': {
            const h = num(f[1]);
            if (h == null || (type === 'THS' && f[2] === 'V')) return null;
            return { kind: type, hdg: norm360(h) };
        }
        case 'HDG': {
            const h = num(f[1]);
            if (h == null) return null;
            const dev = (num(f[2]) ?? 0) * (f[3] === 'W' ? -1 : 1);
            const vari = num(f[4]);
            if (vari == null) return null; // magnetic only: not used as a true heading
            return { kind: 'HDG', hdg: norm360(h + dev + vari * (f[5] === 'W' ? -1 : 1)) };
        }
        default:
            return null;
    }
}

const RAD = 180 / Math.PI;

/** One Signal K delta message (JSON) → what it tells, or null */
export function parseSignalK(msg: unknown): FixPart | null {
    const m = msg as { updates?: { values?: { path?: string; value?: unknown }[]; timestamp?: string }[] };
    if (!m || !Array.isArray(m.updates)) return null;
    const out: FixPart = { kind: 'SK' };
    let any = false;
    for (const u of m.updates) {
        for (const v of u.values ?? []) {
            const val = v.value as { latitude?: number; longitude?: number } | number | null;
            if (v.path === 'navigation.position' && val && typeof val === 'object' && isFinite(val.latitude as number) && isFinite(val.longitude as number)) {
                out.lat = val.latitude as number;
                out.lon = val.longitude as number;
                const t = u.timestamp ? Date.parse(u.timestamp) : NaN;
                if (isFinite(t)) out.fixT = t;
                any = true;
            } else if (typeof val === 'number' && isFinite(val)) {
                if (v.path === 'navigation.speedOverGround') (out.sog = val * 1.943844), (any = true);
                else if (v.path === 'navigation.courseOverGroundTrue') (out.cog = norm360(val * RAD)), (any = true);
                else if (v.path === 'navigation.headingTrue') (out.hdg = norm360(val * RAD)), (any = true);
            }
        }
    }
    return any ? out : null;
}

/** A chunk of text from the link (several lines, or one Signal K JSON message) → the parts in it */
export function parseChunk(text: string, now = Date.now()): FixPart[] {
    const t = text.trim();
    if (t.startsWith('{')) {
        try {
            const p = parseSignalK(JSON.parse(t));
            return p ? [p] : [];
        } catch {
            return [];
        }
    }
    const out: FixPart[] = [];
    for (const line of t.split(/\r?\n/)) {
        const p = parseNmea(line, now);
        if (p) out.push(p);
    }
    return out;
}

/** Adds what a sentence told to the fix so far */
export function mergeFix(fix: ShipFix | null, part: FixPart): ShipFix {
    const f: ShipFix = fix ? { ...fix } : { lat: null, lon: null, sog: null, cog: null, hdg: null, fixT: null };
    for (const k of ['lat', 'lon', 'sog', 'cog', 'hdg', 'fixT'] as const) if (part[k] != null) f[k] = part[k] as number;
    return f;
}
