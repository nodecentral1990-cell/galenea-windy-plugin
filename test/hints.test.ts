// The ⓘ explanations moved to data/help/hints.json at build time (scripts/hints.mjs): the file must match the sources,
// else a button would show an old text or "could not be downloaded".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
// @ts-ignore plain JavaScript build script
import { hintsFile, strip } from '../scripts/hints.mjs';

test('data/help/hints.json matches the explanations in the sources (run: node scripts/hints.mjs)', () => {
    assert.equal(fs.readFileSync('data/help/hints.json', 'utf8'), hintsFile());
});

test('only fixed explanations move; ones with live figures stay', () => {
    const found: Record<string, string> = {};
    const out = strip('<Hint title="A"><p>Plain <b>text</b>.</p></Hint> <Hint title="B"><p>{x} kn</p></Hint>', found);
    assert.match(out, /^<Hint title="A" hk="[0-9a-f]{10}" \/> <Hint title="B"><p>\{x\} kn<\/p><\/Hint>$/);
    assert.deepEqual(Object.values(found), ['<p>Plain <b>text</b>.</p>']);
});
