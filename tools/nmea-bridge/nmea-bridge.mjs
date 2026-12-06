#!/usr/bin/env node
// Passagewise NMEA bridge: passes NMEA 0183 from a TCP stream or UDP port on to a WebSocket on this computer, so the
// Passagewise plugin in Windy (a web page, which cannot read TCP or UDP) can use the ship's GPS.
// No extra packages: only Node.js (https://nodejs.org, the LTS version). Planning aid only.
//
//   node nmea-bridge.mjs                      TCP 127.0.0.1:10110 → ws://localhost:10111
//   node nmea-bridge.mjs --tcp 192.168.1.20:10110
//   node nmea-bridge.mjs --udp 10110          listen for UDP NMEA (e.g. a multiplexer broadcasting on the LAN)
//   node nmea-bridge.mjs --ws 10111           the WebSocket port (Passagewise: Settings → Ship's GPS → ws://localhost:10111)
//
// The WebSocket listens on 127.0.0.1 only (this computer). It sends; it never writes anything back to the ship's network.

import { createHash } from 'node:crypto';
import { createSocket } from 'node:dgram';
import { createServer } from 'node:http';
import { connect } from 'node:net';

const args = process.argv.slice(2);
const opt = name => {
    const i = args.indexOf(`--${name}`);
    return i >= 0 ? args[i + 1] : undefined;
};
const udpPort = opt('udp') ? Number(opt('udp')) : null;
const [tcpHost, tcpPortS] = (opt('tcp') ?? '127.0.0.1:10110').split(':');
const tcpPort = Number(tcpPortS || 10110);
const wsPort = Number(opt('ws') ?? 10111);

const clients = new Set();
let lines = 0;

function frame(text) {
    const data = Buffer.from(text, 'utf8');
    const n = data.length;
    const head = n < 126 ? Buffer.from([0x81, n]) : n < 65536 ? Buffer.from([0x81, 126, n >> 8, n & 255]) : Buffer.concat([Buffer.from([0x81, 127, 0, 0, 0, 0]), Buffer.from([(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255])]);
    return Buffer.concat([head, data]);
}
function send(text) {
    if (!text) return;
    lines += text.split('\n').length;
    const f = frame(text);
    for (const c of clients) {
        try {
            c.write(f);
        } catch {
            clients.delete(c);
        }
    }
}

// complete lines only
let pending = '';
function feed(chunk) {
    pending += chunk.toString('latin1');
    const cut = pending.lastIndexOf('\n');
    if (cut < 0) {
        if (pending.length > 8000) pending = '';
        return;
    }
    send(pending.slice(0, cut + 1));
    pending = pending.slice(cut + 1);
}

const http = createServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'text/plain' });
    res.end(`Passagewise NMEA bridge: ${clients.size} plugin(s) connected, ${lines} lines passed on.\n`);
});
http.on('upgrade', (req, socket) => {
    const key = req.headers['sec-websocket-key'];
    if (!key) return socket.destroy();
    const accept = createHash('sha1').update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    clients.add(socket);
    console.log(`Plugin connected (${clients.size} now).`);
    socket.on('data', b => {
        if ((b[0] & 0x0f) === 8) socket.end(); // close frame
    });
    const gone = () => clients.delete(socket);
    socket.on('close', gone);
    socket.on('error', gone);
});
http.listen(wsPort, '127.0.0.1', () => console.log(`WebSocket ready: ws://localhost:${wsPort}  (Passagewise → Settings → Ship's GPS → Network)`));

if (udpPort) {
    const u = createSocket({ type: 'udp4', reuseAddr: true });
    u.on('message', m => feed(m.toString('latin1').endsWith('\n') ? m : Buffer.concat([m, Buffer.from('\r\n')])));
    u.on('error', e => console.error(`UDP: ${e.message}`));
    u.bind(udpPort, () => console.log(`Listening for UDP NMEA on port ${udpPort}`));
} else {
    const go = () => {
        const s = connect(tcpPort, tcpHost, () => console.log(`Reading NMEA from TCP ${tcpHost}:${tcpPort}`));
        s.on('data', feed);
        s.on('error', e => console.error(`TCP ${tcpHost}:${tcpPort}: ${e.message}`));
        s.on('close', () => {
            console.log('TCP closed, trying again in 5 s');
            setTimeout(go, 5000);
        });
    };
    go();
}
setInterval(() => console.log(`${new Date().toISOString().slice(11, 19)} UTC · ${clients.size} plugin(s) · ${lines} lines passed on`), 60_000);
