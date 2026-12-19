// Screen languages (src/lib/i18n.ts, windy/i18n/build-lang.mjs)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { get } from 'svelte/store';
import { _, dict, hashKey, LANGS, pickLang, tx } from '../src/lib/i18n';
import { fitForTest } from '../src/windy/domTranslate';
// @ts-ignore plain JavaScript build script
import { hashKey as buildKey } from '../../i18n/build-lang.mjs';

test('the plugin and the build script make the same keys', () => {
    for (const s of ['Route', 'Set the ETD', '  Planning aid only:\n not ECDIS ', 'Wind sea {h} m', '航线']) assert.equal(hashKey(s), buildKey(s));
    assert.equal(hashKey('a  b'), hashKey(' a b '));
});

test('drafts are used only when picked; Automatic takes a checked language only', () => {
    assert.equal(pickLang('auto', 'ru'), 'en');
    assert.equal(pickLang('auto', 'zh'), 'en');
    assert.equal(pickLang('ru', 'en'), 'ru');
    assert.equal(pickLang('xx', 'en'), 'en');
    assert.equal(pickLang('auto', null), 'en');
});

test('texts missing from the file stay English; placeholders filled in either language', () => {
    dict.set({ [hashKey('Route')]: 'Маршрут', [hashKey('{n} waypoints')]: '{n} точек' });
    assert.equal(get(_)('Route'), 'Маршрут');
    assert.equal(tx('{n} waypoints', { n: 4 }), '4 точек');
    assert.equal(tx('Weather'), 'Weather');
    assert.equal(tx('{a} of {b}', { a: 1 }), '1 of {b}');
    dict.set(null);
    assert.equal(tx('Route'), 'Route');
});

test('each draft language has its file, and the safety line is in it', () => {
    for (const l of LANGS.filter(x => x.code !== 'en')) {
        const f = JSON.parse(fs.readFileSync(`data/i18n/${l.code}.json`, 'utf8'));
        assert.equal(f.lang, l.code);
        assert.ok(f.strings[hashKey('Planning aid only: not ECDIS, official charts or official weather routing.')], l.code);
    }
});

test('sentences with figures: the figures go into the translation, the English plural "s" is dropped', () => {
    const list: [string, string][] = [
        ['your limits broken at {limitRows} table time{0}', '您的限值在 {limitRows} 个表格时次被超出'],
        ['SOG for this ETA <b>{sog} kn</b>', '此 ETA 的 SOG <b>{sog} kn</b>'],
        ['{offTo} nm {offTo2} of the track', '在航迹{offTo2}侧 {offTo} nm'],
    ];
    assert.equal(fitForTest(list, 'your limits broken at 18 table times'), '您的限值在 18 个表格时次被超出');
    assert.equal(fitForTest(list, 'SOG for this ETA <b>9.7 kn</b>'), '此 ETA 的 SOG <b>9.7 kn</b>');
    assert.equal(fitForTest(list, '12 nm starboard of the track', { [hashKey('starboard')]: '右' }), '在航迹右侧 12 nm');
    assert.equal(fitForTest(list, 'something else 12 nm'), null);
    assert.equal(fitForTest(list, 'your limits broken at 18 table times · IMO warnings at 6'), null, 'the plural slot takes only s / es');
});

test('every language file carries the English shapes of its sentences with figures', () => {
    for (const l of LANGS.filter(x => x.code !== 'en')) {
        const f = JSON.parse(fs.readFileSync(`data/i18n/${l.code}.json`, 'utf8'));
        assert.ok(Array.isArray(f.patterns) && f.patterns.length > 400, l.code);
        for (const [en] of f.patterns) assert.match(en, /\{\w+\}|</);
    }
});
