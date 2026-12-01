// SAR: the search plan as a PDF (owner, 2026-12-01: names of the units, "exportable as a pdf"). A4 portrait: the
// planning-aid line, datum and its drift with the source, the pattern's numbers, the search area, a drawing of all
// units (north up, scale bar), then for each unit its name, call sign, colour, CSP, speed and table of legs. UTC only.
import { fmtLat, fmtLon, fmtTime } from './format';
import { Pdf, fitText, notLatin, wrapText, type RGB } from './pdf';
import { LEEWAY_OBJECTS, SAR_PATTERNS, type PlacedUnit, type SarPatternId } from './sar';
import type { SarResult, SarState } from '../windy/sarJob';
import { unitTitle } from './sarExport';

export interface SarPdfData {
    pattern: SarPatternId;
    /** UTC ms the PDF is made */
    created: number;
    datum0: { lat: number; lon: number; t: number; source?: string };
    datumCst: { lat: number; lon: number; t: number };
    /** Lines on the drift of the datum (leeway + current and where they come from); empty = not moved */
    drift: string[];
    /** The pattern's numbers (track spacing, speed, first course, legs / area, coverage) */
    params: string[];
    /** Corners of the search area, or a circle (sector search) */
    area: { lat: number; lon: number }[];
    circleR?: number;
    units: PlacedUnit[];
    warnings: string[];
}

const GREY: RGB = [105, 105, 105];
const LINE: RGB = [190, 196, 204];
const HEAD: RGB = [232, 238, 246];
const WARN: RGB = [170, 70, 0];
export const SAR_AID = 'Planning aid only. Follow the SMC / OSC instructions and IAMSAR Vol. III.';
const COLOR_WORDS: Record<string, string> = { '#ffd400': 'yellow', '#00e5ff': 'cyan', '#7cfc00': 'green', '#da70d6': 'violet', '#ff9f1c': 'orange', '#ffffff': 'white', '#4f8cff': 'blue', '#2ee6a8': 'teal', '#ff4fd8': 'magenta, dashed' };
const rgb = (h: string): RGB => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)) as RGB;
/** 2026-12-01 14:30 UTC */
export const utc = (t: number) => `${new Date(t).toISOString().slice(0, 16).replace('T', ' ')} UTC`;
const pos = (p: { lat: number; lon: number }) => `${fmtLat(p.lat)} ${fmtLon(p.lon)}`;
const deg = (d: number) => `${String(Math.round(((d % 360) + 360) % 360) % 360).padStart(3, '0')}°`;

export function sarPlanPdf(d: SarPdfData): Uint8Array {
    const pdf = new Pdf(false);
    const M = 36;
    const W = pdf.w - 2 * M;
    const label = SAR_PATTERNS.find(p => p.id === d.pattern)?.label ?? d.pattern;
    let y = 0;
    const need = (h: number) => {
        if (y + h > pdf.h - 40) {
            pdf.addPage();
            y = 40;
        }
    };
    const para = (s: string, o: { size?: number; bold?: boolean; color?: RGB; ind?: number } = {}) => {
        const size = o.size ?? 8.5;
        for (const l of wrapText(s, W - (o.ind ?? 0), size, o.bold)) {
            need(size + 3);
            pdf.text(M + (o.ind ?? 0), y, l, { size, bold: o.bold, color: o.color });
            y += size + 3;
        }
    };
    const head = (s: string) => {
        need(30);
        y += 8;
        pdf.text(M, y, s, { size: 11, bold: true });
        y += 14;
    };
    pdf.text(M, 44, `Search plan – ${label}`, { size: 16, bold: true });
    y = 62;
    para(SAR_AID, { bold: true, color: WARN, size: 10 });
    para(`Created ${utc(d.created)}. All times UTC. Positions WGS 84. Courses °T and distances over the ground, as the pattern is drawn; turns not allowed for in the times.`, { color: GREY });
    if (d.units.some(u => notLatin(u.name + u.call).length)) para('Letters outside the Latin alphabet in the names are shown as "?".', { color: WARN });
    head('Datum');
    para(`Datum ${pos(d.datum0)} at ${utc(d.datum0.t)}${d.datum0.source ? ` (${d.datum0.source})` : ''}.`);
    if (d.drift.length) {
        para(`Drifted datum at the commence search time: ${pos(d.datumCst)} at ${utc(d.datumCst.t)}.`, { bold: true });
        for (const l of d.drift) para(l, { ind: 10 });
    } else para(`Commence search time ${utc(d.datumCst.t)}. The datum is not moved with the drift.`);
    head('Pattern');
    for (const l of d.params) para(l);
    for (const w of d.warnings) para(w, { color: WARN });
    head('Search area');
    if (d.circleR) para(`Circle of radius ${d.circleR} NM centred on the datum at the commence search time.`);
    else d.area.forEach((p, i) => para(`${String.fromCharCode(65 + i)} ${pos(p)}`));
    drawing(pdf, d, M, y + 6, W, need);
    y = drawY;
    for (const u of d.units) unitBlock(u);
    // page numbers and the aid line on every page
    const n = pdf.pageCount;
    for (let i = 0; i < n; i++) {
        pdf.setPage(i);
        pdf.line(M, pdf.h - 26, pdf.w - M, pdf.h - 26, 0.4, LINE);
        pdf.text(M, pdf.h - 15, `Search plan (${d.pattern}) · Passagewise · ${SAR_AID}`, { size: 7, color: GREY });
        pdf.text(pdf.w - M, pdf.h - 15, `page ${i + 1} of ${n}`, { size: 7, color: GREY, align: 'right' });
    }
    return pdf.output();

    function unitBlock(u: PlacedUnit) {
        need(90);
        y += 10;
        pdf.rect(M, y - 9, 10, 10, rgb(u.color), [0, 0, 0]);
        pdf.text(M + 16, y, `${unitTitle(u)}${u.call.trim() ? `  ·  call sign ${u.call.trim()}` : ''}`, { size: 11, bold: true });
        y += 13;
        para(`${u.kind === 'aircraft' ? 'Aircraft' : 'Ship'}${u.role !== 'Aircraft' ? `: ${u.role}` : ''} · colour ${COLOR_WORDS[u.color] ?? u.color} · speed ${u.speedKn.toFixed(1)} kn · ${u.legs.length} leg${u.legs.length > 1 ? 's' : ''}, ${u.totalNm.toFixed(1)} NM · CSP ${pos(u.start)} at ${utc(u.start.t)} · end ${utc(u.end.t)}`);
        const cols: [string, number][] = [['Leg', 28], ['What', 188], ['Course °T', 46], ['Dist NM', 40], ['Turn at (UTC)', 70], ['Position', 151]];
        const row = (v: string[], bold = false, fill?: RGB) => {
            need(13);
            if (fill) pdf.rect(M, y - 9, W, 12, fill);
            let x = M;
            v.forEach((s, i) => {
                pdf.text(x + 2, y, fitText(s, cols[i][1] - 4, 7.5, bold), { size: 7.5, bold });
                x += cols[i][1];
            });
            y += 12;
        };
        const th = () => row(cols.map(c => c[0]), true, HEAD);
        need(40);
        th();
        row(['CSP', 'Commence search point', '', '', fmtTime(u.start.t), pos(u.start)]);
        u.legs.forEach((l, i) => {
            if (y + 13 > pdf.h - 40) {
                need(999);
                th();
            }
            row([String(l.n), l.name + (i === u.legs.length - 1 ? ' (END)' : ''), deg(l.course), l.nm.toFixed(2), fmtTime(l.t1), pos(l.b)], false, i % 2 ? [246, 248, 251] : undefined);
        });
    }
}

let drawY = 0;
/** All units' tracks, north up, same colours as on the map, with a scale bar */
function drawing(pdf: Pdf, d: SarPdfData, x: number, y0: number, w: number, need: (h: number) => void): void {
    const h = Math.min(330, w * 0.62);
    if (y0 + h + 20 > pdf.h - 40) {
        need(999);
        y0 = 40;
    }
    const o = d.datumCst;
    const k = Math.cos((o.lat * Math.PI) / 180);
    const xy = (p: { lat: number; lon: number }): [number, number] => [((((p.lon - o.lon + 540) % 360) - 180) * 60 * k), (p.lat - o.lat) * 60];
    const all = [...d.area, d.datum0, ...d.units.flatMap(u => [u.start, ...u.legs.map(l => l.b)])].map(xy);
    const xs = all.map(p => p[0]);
    const ys = all.map(p => p[1]);
    const [x0, x1, y1, y2] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const pad = 16;
    const s = Math.min((w - 2 * pad) / Math.max(x1 - x0, 0.01), (h - 2 * pad - 14) / Math.max(y2 - y1, 0.01));
    const cx = x + w / 2 - ((x0 + x1) / 2) * s;
    const cy = y0 + (h - 14) / 2 + ((y1 + y2) / 2) * s;
    const P = (p: { lat: number; lon: number }): [number, number] => {
        const q = xy(p);
        return [cx + q[0] * s, cy - q[1] * s];
    };
    pdf.rect(x, y0, w, h, [250, 252, 255], LINE);
    pdf.text(x + 6, y0 + 12, 'Drawing of the pattern (north up)', { size: 8, bold: true, color: GREY });
    const a = d.area.map(P);
    a.forEach((p, i) => {
        const q = a[(i + 1) % a.length];
        pdf.line(p[0], p[1], q[0], q[1], 0.6, [120, 120, 120], [3, 3]);
    });
    const tracks = d.units.map(u => [P(u.start), ...u.legs.map(l => P(l.b))]);
    for (const pts of tracks) pdf.polyline(pts, 2.6, [20, 24, 30]);
    // the aircraft first, the ships on top (own ship last), each in its colour on a dark casing
    const order = d.units.map((u, i) => i).sort((a, b) => (d.units[b].kind === 'aircraft' ? 1 : 0) - (d.units[a].kind === 'aircraft' ? 1 : 0) || b - a);
    const used: [number, number][] = [];
    const place = (x: number, y: number) => {
        while (used.some(q => Math.abs(q[0] - x) < 60 && Math.abs(q[1] - y) < 8)) y += 8;
        used.push([x, y]);
        return y;
    };
    for (const i of order) {
        const u = d.units[i];
        const pts = tracks[i];
        for (let j = 1; j < pts.length; j++) pdf.line(pts[j - 1][0], pts[j - 1][1], pts[j][0], pts[j][1], 1.4, rgb(u.color), u.kind === 'aircraft' ? [5, 3] : undefined);
    }
    d.units.forEach((u, i) => {
        const pts = tracks[i];
        const [sx, sy] = pts[0];
        pdf.rect(sx - 3, sy - 3, 6, 6, rgb(u.color), [0, 0, 0]);
        pdf.text(sx + 5, place(sx, sy + 9), `CSP ${unitTitle(u)}`, { size: 6.5, bold: true });
        const [ex, ey] = pts[pts.length - 1];
        pdf.rect(ex - 2.5, ey - 2.5, 5, 5, [20, 24, 30]);
        pdf.text(ex + 5, place(ex, ey - 3), d.units.length > 1 ? `END ${unitTitle(u)}` : 'END', { size: 6, color: GREY });
    });
    const [dx, dy] = P(d.datum0);
    pdf.polyline([[dx, dy - 5], [dx + 5, dy + 4], [dx - 5, dy + 4]], 0.8, [0, 0, 0], true, [255, 143, 171]);
    if (d.drift.length) {
        const [ex, ey] = P(d.datumCst);
        pdf.polyline([[ex, ey - 5], [ex + 5, ey + 4], [ex - 5, ey + 4]], 0.8, [0, 0, 0], true, [200, 40, 90]);
    }
    // north arrow and scale bar (a round number of NM, about a quarter of the width)
    pdf.arrow(x + w - 14, y0 + 22, 0, 16, [0, 0, 0], 1);
    pdf.text(x + w - 14, y0 + 40, 'N', { size: 8, bold: true, align: 'center' });
    const want = w / 4 / s;
    const step = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500].find(v => v >= want * 0.6) ?? 1000;
    const bx = x + 10;
    const by = y0 + h - 10;
    pdf.line(bx, by, bx + step * s, by, 1.6, [0, 0, 0]);
    pdf.line(bx, by - 3, bx, by + 3, 1, [0, 0, 0]);
    pdf.line(bx + step * s, by - 3, bx + step * s, by + 3, 1, [0, 0, 0]);
    pdf.text(bx + step * s + 5, by + 3, `${step} NM`, { size: 7.5 });
    pdf.text(x + w - 6, by + 3, 'Datum: triangle · CSP: square · END: black square', { size: 6.5, color: GREY, align: 'right' });
    drawY = y0 + h + 6;
}

const vec = (kn: number, to: number) => [kn * Math.sin((to * Math.PI) / 180), kn * Math.cos((to * Math.PI) / 180)];
export const COURSE_W: Record<SarPatternId, string> = { SS: 'First leg', VS: 'First leg', TSR: "Missing craft's course", TSN: "Missing craft's course", PS: 'Direction of the first leg', CS: 'Direction of creep', CSC: "Ship's course, direction of creep", RS: 'Course of the line' };
const SRC = { forecast: 'forecast', observed: 'observed on scene', none: 'none' } as const;

/** The PDF's contents from what the SAR section worked out */
export function sarPdfFrom(r: SarResult, st: SarState, leeK: number, created: number): SarPdfData {
    const i = st.inp;
    const p = r.geom.pattern;
    const dr = st.drift;
    const drift: string[] = [];
    if (dr.on && r.driftNow) {
        const n = r.driftNow;
        const obj = LEEWAY_OBJECTS.find(o => o.id === dr.object)?.label ?? dr.object;
        const w = r.wxCst;
        const lee = n.leeToward != null ? vec(n.leeKn, n.leeToward) : [0, 0];
        const tot = vec(n.kn, n.toward);
        const cx = tot[0] - lee[0];
        const cy = tot[1] - lee[1];
        const ck = Math.hypot(cx, cy);
        drift.push(`Search object: ${obj}; leeway ${(leeK * 100).toFixed(1)} % of the wind, downwind.`);
        drift.push(`Wind ${w?.windDir != null ? deg(w.windDir) : '-'} ${w?.windKn != null ? w.windKn.toFixed(0) : '-'} kn (${SRC[dr.wind]}): leeway ${n.leeKn.toFixed(2)} kn${n.leeToward != null && n.leeKn > 0 ? ` toward ${deg(n.leeToward)}` : ''}.`);
        drift.push(`Total water current (${SRC[dr.current]}): ${ck.toFixed(2)} kn${ck > 0.005 ? ` setting ${deg((Math.atan2(cx, cy) * 180) / Math.PI)}` : ''}.`);
        drift.push(`Drift = leeway + current (vector sum): ${n.kn.toFixed(2)} kn toward ${deg(n.toward)}${r.moved ? `; the datum moved ${r.moved.distNm.toFixed(1)} NM on ${deg(r.moved.course)} from ${utc(r.datum0.t)}` : ''}.`);
        if (r.source) drift.push(`Source: ${r.source}.`);
        if (dr.withWater) drift.push('During the search the turn points are moved with the current (DR navigation).');
    }
    const params: string[] = [];
    if (!/VS|CSC|RS/.test(p)) params.push(`Track spacing S ${i.S} NM.`);
    params.push(`${p === 'CSC' ? "Ship's top search speed" : 'Search speed'} ${i.speedKn} kn. ${COURSE_W[p]} ${deg(i.course)}.`);
    if (p === 'CSC') params.push(`Aircraft: ${i.airKn} kn TAS, track spacing S ${i.airS} NM, leg length L ${i.airL} NM, ${i.airLegs} legs.`);
    if (p === 'VS') params.push(`Radius ${i.vsR} NM${i.vsAircraft ? `; aircraft radius ${i.vsAirR} NM, ${i.airKn} kn` : ''}.`);
    if (p === 'TSR' || p === 'TSN') params.push(`Length of the track searched ${i.tsL} NM.`);
    if (p === 'CS' || (p === 'PS' && (i.ships < 2 || i.multi === 'subareas'))) params.push(`Area ${i.areaAlong} × ${i.areaAcross} NM.`);
    const S = p === 'CSC' ? i.airS : i.S;
    params.push(st.sw && S > 0 ? `Coverage C = W / S = ${st.sw.wc} / ${S} = ${(st.sw.wc / S).toFixed(2)} (W: ${st.sw.what}).` : 'Coverage: not worked out here (IAMSAR: C = W / S; 1.0 recommended for most situations).');
    params.push(...r.geom.info);
    return {
        pattern: p,
        created,
        datum0: { ...r.datum0, source: st.datum?.source },
        datumCst: r.datumCst,
        drift,
        params,
        area: r.areaLL,
        circleR: p === 'VS' ? Math.max(i.vsR, i.vsAircraft ? i.vsAirR : 0) : undefined,
        units: r.units,
        warnings: r.warnings,
    };
}
