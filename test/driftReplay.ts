// Replay a recorded drift offline (owner, 2026-11-26: "check against real drift"). Input: the drift log CSV the plugin
// saves (Drift tab → Save drift log), one row per interval between position updates, with the positions, times, the
// weather used and the ship's figures. Output: the model run again over the same intervals, and how good it was.
// Test helper only (not in the plugin bundle).
import { driftSkill, learnFromFixes, type DriftParams, type DriftWx, type Side } from '../src/lib/drift';

export function parseCsv(text: string): Record<string, string>[] {
    const rows: string[][] = [];
    let row: string[] = [];
    let cell = '';
    let q = false;
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (q) {
            if (c === '"' && text[i + 1] === '"') {
                cell += '"';
                i++;
            } else if (c === '"') q = false;
            else cell += c;
        } else if (c === '"') q = true;
        else if (c === ',') {
            row.push(cell);
            cell = '';
        } else if (c === '\n' || c === '\r') {
            if (c === '\r' && text[i + 1] === '\n') i++;
            row.push(cell);
            cell = '';
            if (row.some(x => x !== '')) rows.push(row);
            row = [];
        } else cell += c;
    }
    if (cell || row.length) rows.push([...row, cell]);
    const [head, ...body] = rows;
    return body.map(r => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}

const num = (x: string | undefined): number | null => (x == null || x.trim() === '' || !isFinite(Number(x)) ? null : Number(x));
const time = (x: string) => Date.parse(x.trim().replace(' ', 'T') + 'Z');

/** The drift log as fixes, weather by interval and the model's settings; replayed with the plugin's own model */
export function replayDriftLog(csv: string, side?: Side) {
    const all = parseCsv(csv);
    const s = (side ?? (all[0]?.side as Side)) || 'stbd';
    const rows = all.filter(r => r.side === s).sort((a, b) => time(a['from UTC']) - time(b['from UTC']));
    if (!rows.length) throw new Error('no intervals in the drift log');
    const fix = (r: Record<string, string>, k: 'from' | 'to') => ({ lat: num(r[`${k} lat`])!, lon: num(r[`${k} lon`])!, t: time(r[`${k} UTC`]) });
    const fixes = [fix(rows[0], 'from'), ...rows.map(r => fix(r, 'to'))];
    const wx: { from: number; to: number; wx: DriftWx }[] = rows.map(r => {
        const waves = (['Wind sea', 'Swell 1', 'Swell 2'] as const).map(w => ({ h: num(r[`${w} m`]), period: num(r[`${w} s`]), dir: num(r[`${w} from`]) })).filter(w => w.h != null && w.h > 0.05 && w.dir != null);
        const swh = { h: num(r['SWH m']), period: num(r['SWH s']), dir: num(r['SWH from']) };
        const use = waves.length ? waves : swh.h != null && swh.dir != null ? [swh] : [];
        const ck = num(r['current kn']);
        const cs = num(r['current set']);
        return {
            from: time(r['from UTC']),
            to: time(r['to UTC']),
            wx: { windKn: num(r['wind kn']), windDir: num(r['wind from']), gustKn: num(r['gust kn']), cur: ck != null && cs != null ? { kn: ck, set: cs } : null, waves: use.map(w => ({ h: w.h!, period: w.period, dir: w.dir! })) },
        };
    });
    const wxAt = (_p: { lat: number; lon: number }, t: number) => (wx.find(x => t >= x.from && t < x.to) ?? wx[wx.length - 1]).wx;
    const r0 = rows[0];
    const L = num(r0.LBP);
    const T = num(r0.draft);
    const params: DriftParams = {
        leewayPct: num(r0['leeway %']) ?? 3,
        leewayHow: 'from the log',
        theta: num(r0['wind on bow']) ?? 75,
        thetaHow: 'from the log',
        delta: num(r0['drift off downwind']) ?? 8,
        deltaHow: 'from the log',
        factor: 1,
        turn: 0,
        wave: r0['wave drift on'] === 'yes' && L && T ? { L, B: num(r0.breadth) ?? L / 6.5, T } : null,
    };
    const res = learnFromFixes(fixes, wxAt, s, params);
    return { side: s, fixes, params, wxAt, ...res, skill: driftSkill(res.intervals) };
}
