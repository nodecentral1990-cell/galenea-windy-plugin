import assert from 'node:assert/strict';
import { test } from 'node:test';

import { mergeFix, nmeaChecksumOk, parseChunk, parseNmea, parseSignalK } from '../src/lib/nmea';

/** adds the right *hh checksum to a sentence body */
const cs = (body: string) => {
    let x = 0;
    for (let i = 1; i < body.length; i++) x ^= body.charCodeAt(i);
    return `${body}*${x.toString(16).toUpperCase().padStart(2, '0')}`;
};
const near = (a: number | null | undefined, b: number, tol = 1e-6) => assert.ok(a != null && Math.abs(a - b) < tol, `${a} ≠ ${b}`);

test('NMEA: the textbook RMC and GGA sentences (48°07.038N 011°31.000E, 22.4 kn, 084.4°)', () => {
    const rmc = '$GPRMC,123519,A,4807.038,N,01131.000,E,022.4,084.4,230394,003.1,W*6A';
    assert.ok(nmeaChecksumOk(rmc));
    const r = parseNmea(rmc)!;
    near(r.lat, 48 + 7.038 / 60);
    near(r.lon, 11 + 31 / 60);
    near(r.sog, 22.4);
    near(r.cog, 84.4);
    assert.equal(r.fixT, Date.UTC(1994, 2, 23, 12, 35, 19));
    const g = parseNmea('$GPGGA,123519,4807.038,N,01131.000,E,1,08,0.9,545.4,M,46.9,M,,*47')!;
    near(g.lat, 48 + 7.038 / 60);
    assert.equal(g.kind, 'GGA');
});

test('NMEA: west and south, other talkers, void fixes and bad checksums', () => {
    const r = parseNmea(cs('$GNRMC,101500.00,A,1613.842,N,06132.553,W,12.1,275.0,061226,,,A'))!;
    near(r.lat, 16 + 13.842 / 60);
    near(r.lon, -(61 + 32.553 / 60));
    const s = parseNmea(cs('$GPGLL,3351.120,S,01825.300,E,091500,A,A'))!;
    near(s.lat, -(33 + 51.12 / 60));
    assert.equal(parseNmea(cs('$GPRMC,101500,V,1613.842,N,06132.553,W,,,061226,,')), null, 'status V = no fix');
    assert.equal(parseNmea(cs('$GPGGA,101500,1613.842,N,06132.553,W,0,00,,,M,,M,,')), null, 'quality 0 = no fix');
    assert.equal(parseNmea('$GPRMC,123519,A,4807.038,N,01131.000,E,022.4,084.4,230394,003.1,W*6B'), null, 'wrong checksum dropped');
    assert.ok(parseNmea('$GPRMC,123519,A,4807.038,N,01131.000,E,022.4,084.4,230394,003.1,W'), 'no checksum: read');
    assert.equal(parseNmea('hello'), null);
});

test('NMEA: heading (HDT, THS, HDG with variation) and VTG (new and old form)', () => {
    near(parseNmea(cs('$HEHDT,274.5,T'))!.hdg, 274.5);
    near(parseNmea(cs('$INTHS,12.0,A'))!.hdg, 12);
    assert.equal(parseNmea(cs('$INTHS,12.0,V')), null);
    // 350 magnetic, deviation 2 E, variation 15 W → 337 true
    near(parseNmea(cs('$HCHDG,350.0,2.0,E,15.0,W'))!.hdg, 337);
    assert.equal(parseNmea(cs('$HCHDG,350.0,,,,')), null, 'magnetic only: not a true heading');
    const v = parseNmea(cs('$GPVTG,054.7,T,034.4,M,005.5,N,010.2,K'))!;
    near(v.cog, 54.7);
    near(v.sog, 5.5);
    const old = parseNmea(cs('$GPVTG,054.7,034.4,005.5,010.2'))!;
    near(old.sog, 5.5);
});

test('Signal K: position, SOG (m/s), COG and heading (radians)', () => {
    const p = parseSignalK({ updates: [{ timestamp: '2026-12-06T10:00:00Z', values: [{ path: 'navigation.position', value: { latitude: 45.5, longitude: -30.25 } }, { path: 'navigation.speedOverGround', value: 5 }, { path: 'navigation.courseOverGroundTrue', value: Math.PI / 2 }, { path: 'navigation.headingTrue', value: Math.PI }] }] })!;
    near(p.lat, 45.5);
    near(p.lon, -30.25);
    near(p.sog, 9.71922);
    near(p.cog, 90);
    near(p.hdg, 180);
    assert.equal(p.fixT, Date.UTC(2026, 11, 6, 10));
    assert.equal(parseSignalK({ hello: 1 }), null);
});

test('a chunk of several lines builds one fix', () => {
    const parts = parseChunk([cs('$GPRMC,101500,A,1613.842,N,06132.553,W,12.1,275.0,061226,,'), cs('$HEHDT,280.0,T'), 'junk', ''].join('\r\n'));
    assert.equal(parts.length, 2);
    const fix = parts.reduce((f, p) => mergeFix(f, p), null as ReturnType<typeof mergeFix> | null)!;
    near(fix.hdg, 280);
    near(fix.cog, 275);
    near(fix.sog, 12.1);
    assert.equal(parseChunk('{"updates":[{"values":[{"path":"navigation.headingTrue","value":0}]}]}').length, 1);
});
