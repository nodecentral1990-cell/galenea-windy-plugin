import { test } from 'node:test';
import assert from 'node:assert/strict';

test('an inland patch of "sea" is left out, the open sea at the edge is kept (owner, 2026-12-09: box on Portugal)', async () => {
    const { dropInlandPatches } = await import('../src/lib/contours');
    const N = NaN;
    // 10 × 10: sea on the left (touches the edge), land on the right with one lone "water" cell reading 6.5 m
    const values = Array.from({ length: 10 }, (_, r) => Array.from({ length: 10 }, (_, c) => (c < 4 ? 2 : r === 5 && c === 7 ? 6.5 : N)));
    const out = dropInlandPatches({ lat0: 0, lon0: 0, dLat: 1, dLon: 1, values });
    assert.ok(Number.isNaN(out.values[5][7]), 'lone inland cell dropped');
    assert.equal(out.values[5][0], 2, 'open sea kept');
    assert.equal(out.values.flat().filter(Number.isFinite).length, 40);
});
