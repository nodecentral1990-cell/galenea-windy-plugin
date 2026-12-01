import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { AREA_STYLE, CASING, FILL_OPACITY, ZONE_STYLE, shadeOrder, unpack, type FillData, type ImoArea } from '../src/lib/seaAreaStyle';

// How the sea areas are drawn (owner's correction, 2026-12-01: "the 3nm, and few other which are shown as white line are
// not visible as the background are also white ... research some shade ... a shorter / smaller range is not hiding under a
// larger"). Shades: data/seaareas/imo-fill.json, made by windy/tools/sea-areas/build_fills.py.

const rgb = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
/** WCAG relative luminance (0 black … 1 white) */
const lum = (h: string) => {
    const [r, g, b] = rgb(h).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
    const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
    return (x + 0.05) / (y + 0.05);
};
const hue = (h: string) => {
    const [r, g, b] = rgb(h);
    const mx = Math.max(r, g, b);
    const mn = Math.min(r, g, b);
    const d = mx - mn;
    if (d < 0.12) return -1; // grey
    const x = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return (x * 60 + 360) % 360;
};

test('sea area lines: none white; every line shows on a white map (contrast ≥ 3 : 1) and has a white casing for dark maps', () => {
    const all = { ...AREA_STYLE, ...ZONE_STYLE };
    for (const [k, st] of Object.entries(all)) {
        assert.ok(lum(st.color) < 0.3, `${k}: ${st.color} is too light`);
        assert.ok(contrast(st.color, '#ffffff') >= 3, `${k}: ${st.color} on white ${contrast(st.color, '#ffffff').toFixed(2)} : 1`);
    }
    assert.equal(CASING.color.toLowerCase(), '#ffffff');
    assert.ok(CASING.extra >= 2 && CASING.opacity >= 0.6);
});

test('sea area lines: no red or amber (the plugin warning colours); each kind differs by colour or dash', () => {
    const all = { ...AREA_STYLE, ...ZONE_STYLE };
    for (const [k, st] of Object.entries(all)) {
        const h = hue(st.color);
        assert.ok(h < 0 || (h > 75 && h < 320), `${k}: ${st.color} (hue ${h.toFixed(0)}) is red / orange / amber / yellow`);
    }
    const keys = Object.values(all).map(st => `${st.color}|${st.dashArray ?? ''}`);
    assert.equal(new Set(keys).size, keys.length, 'two kinds look the same');
});

const imo = JSON.parse(readFileSync(new URL('../data/seaareas/imo.json', import.meta.url), 'utf8')) as { areas: ImoArea[] };
const fill = JSON.parse(readFileSync(new URL('../data/seaareas/imo-fill.json', import.meta.url), 'utf8')) as FillData;
/** point in polygon with holes (even-odd), rings as [lat, lon] pairs */
const inside = (rings: number[][][], la: number, lo: number) => {
    let c = false;
    for (const r of rings)
        for (let i = 0, j = r.length - 1; i < r.length; j = i++)
            if (r[i][0] > la !== r[j][0] > la && lo < ((r[j][1] - r[i][1]) * (la - r[i][0])) / (r[j][0] - r[i][0]) + r[i][1]) c = !c;
    return c;
};
const ringsOf = (polys: number[][][]) =>
    polys.map(pl =>
        pl.map(r => {
            const f = unpack(r);
            const out: number[][] = [];
            for (let i = 0; i < f.length; i += 2) out.push([f[i], f[i + 1]]);
            return out;
        }),
    );
const shapeOf = (id: string) => ringsOf((fill.areas[id].p ?? fill.areas[fill.areas[id].same!].p)!);
const inShape = (id: string, la: number, lo: number) => shapeOf(id).some(pl => inside(pl, la, lo));

test('shaded IMO areas: every area has a shade with sane positions, and each shade holds its own label', () => {
    for (const a of imo.areas) {
        const e = fill.areas[a.id];
        assert.ok(e, `${a.id}: no shade`);
        assert.ok((e.p ?? fill.areas[e.same!]?.p)?.length, `${a.id}: shade empty (same: ${e.same})`);
        assert.ok(e.a > 1000, `${a.id}: area ${e.a} km²`);
        for (const pl of shapeOf(a.id)) for (const r of pl) assert.ok(r.length >= 3 && r.every(([la, lo]) => Math.abs(la) <= 90 && Math.abs(lo) <= 180.001), a.id);
        assert.ok(
            a.label.some(([la, lo]) => inShape(a.id, la, lo)),
            `${a.id}: no label inside the shade`,
        );
    }
});

test('shaded IMO areas: neighbours do not spill into each other; the Suez entrance box is outside the Mediterranean ECA', () => {
    const lab = (id: string) => imo.areas.find(a => a.id === id)!.label;
    for (const [x, y] of [
        ['eca-nea', 'eca-northsea'],
        ['eca-nea', 'eca-norwegian'],
        ['eca-baltic', 'eca-northsea'],
        ['eca-northsea', 'eca-baltic'],
        ['a1-red', 'a1-aden'],
        ['a1-aden', 'a1-red'],
        ['a1-med', 'a1-black'],
        ['a1-gulfs', 'a1-oman'],
    ])
        for (const [la, lo] of lab(y)) assert.ok(!inShape(x, la, lo), `${y} label inside ${x}`);
    // open ocean far from every area is not shaded
    for (const id of ['eca-na', 'eca-nea', 'a5-wcr', 'a1-nwe']) assert.ok(!inShape(id, 30, -40), `${id} covers the mid-Atlantic`);
    // MEPC.361(79): the northern entrance of the Suez Canal (box) is not in the Mediterranean ECA
    assert.ok(!inShape('eca-med', 31.4, 32.33) && inShape('eca-med', 34, 25));
});

test('shades in order: widest first (smaller ones on top), the same water shaded once in the first kind (ECA)', () => {
    const pick = (...ids: string[]) => imo.areas.filter(a => ids.includes(a.id));
    const o = shadeOrder(pick('a5-wcr', 'eca-uscar', 'eca-na', 'a1-baltic', 'eca-baltic', 'a5-baltic', 'a4-baltic'), fill);
    for (let i = 1; i < o.length; i++) assert.ok(o[i - 1].area >= o[i].area, 'not widest first');
    assert.ok(o.findIndex(x => x.id === 'eca-uscar') > o.findIndex(x => x.id === 'a5-wcr'), 'US Caribbean ECA under the Wider Caribbean');
    const baltic = o.filter(x => /baltic/.test(x.id));
    assert.equal(baltic.length, 1, 'the Baltic shaded once');
    assert.equal(baltic[0].g, 'eca');
    assert.ok(shadeOrder(pick('eca-nea'), fill)[0].future, 'the adopted, not yet in force ECA is marked (shaded lighter)');
    assert.ok(FILL_OPACITY.light < FILL_OPACITY.medium && FILL_OPACITY.medium <= 0.25, 'shades light enough to read the weather under them');
});
