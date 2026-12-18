// Screen languages (src/lib/i18n.ts, windy/i18n/build-lang.mjs)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { get } from 'svelte/store';
import { _, dict, hashKey, LANGS, pickLang, tx } from '../src/lib/i18n';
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
