// The plugin's own XML reader / writer (src/lib/formats/xml.ts) against the fast-xml-parser library it replaced
// (kept as a test-only package for this check), with the settings the plugin used (2026-12-11).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { unzipSync, strFromU8 } from 'fflate';
import { XMLBuilder, XMLParser } from 'fast-xml-parser';
import { buildXml, parseXml } from '../src/lib/formats/xml';
import { parseRtz, writeRtz } from '../src/lib/formats/rtz';
import { writeGpx } from '../src/lib/formats/gpx';
import { writeXlsx } from '../src/lib/formats/xlsx';
import { writeFurunoRtz, writeKml } from '../src/lib/formats/more';

const ARR = ['waypoint', 'scheduleElement', 'sheduleElement', 'schedule', 'extension', 'rte', 'rtept', 'trk', 'trkseg', 'trkpt', 'wpt', 'row', 'c', 'si', 'r', 'sheet', 'Relationship'];
const lib = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_', removeNSPrefix: true, parseTagValue: false, parseAttributeValue: false, isArray: (n: string) => ARR.includes(n) });
const libB = new XMLBuilder({ ignoreAttributes: false, attributeNamePrefix: '@_', format: true, indentBy: '  ', suppressEmptyNode: true });
const plain = (o: unknown) => JSON.parse(JSON.stringify(o));

function samples(): [string, string][] {
    const dir = new URL('./fixtures/', import.meta.url);
    const out: [string, string][] = readdirSync(dir).map(f => [f, readFileSync(new URL(f, dir), 'utf8')]);
    const r = parseRtz(out.find(s => s[0].endsWith('.rtz'))![1]);
    r.name = 'Test <A> & "B" ’s route';
    r.etd = Date.UTC(2026, 11, 11, 6);
    out.push(['writeRtz', writeRtz(r, { etd: r.etd, eta: r.etd + 5 * 86400e3, sog: r.waypoints.map(() => 12.5) })]);
    out.push(['writeGpx', writeGpx(r)]);
    out.push(['writeKml', writeKml(r)]);
    out.push(['writeFurunoRtz', writeFurunoRtz(r)]);
    const z = unzipSync(writeXlsx([['Name', 'Lat'], ['WP <1> & two', 12.5], ['', -3]]));
    for (const [k, v] of Object.entries(z)) if (k.endsWith('.xml') || k.endsWith('.rels')) out.push([k, strFromU8(v)]);
    out.push(['edges', `<?xml version="1.0"?>\n<!DOCTYPE x [<!ENTITY a "b">]>\n<!-- c --><a:root xmlns="u" xmlns:a="v" a:id='1' x="&lt;&amp;&quot;">\n <b>  text &amp; more  </b><c/><c></c><d k="1"/><d k="2">t</d>\n <g><![CDATA[ <cdata> ]]></g><wpt lat="1" lon="2"><name>A</name></wpt><h>  </h><i a = "x y" b='q"z'>v</i></a:root>`]);
    return out;
}

test('reads every sample exactly as the library did', () => {
    for (const [name, s] of samples()) assert.deepStrictEqual(parseXml(s, n => ARR.includes(n)), plain(lib.parse(s)), name);
});

test('writes every sample exactly as the library did (RTZ export, unknown data kept)', () => {
    for (const [name, s] of samples()) assert.equal(buildXml(lib.parse(s)), libB.build(lib.parse(s)), name);
});

test('character references are read (the library left them as typed)', () => {
    assert.deepEqual(parseXml('<n a="5&#176;">&#x41;&#66;</n>'), { n: { '@_a': '5°', '#text': 'AB' } });
});
