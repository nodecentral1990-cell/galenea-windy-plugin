# Passagewise NMEA bridge

Passes the ship's GPS (NMEA 0183) from a **TCP stream or UDP port** to the Passagewise plugin in Windy. A web page
cannot read TCP or UDP itself; this small program on the same computer hands the sentences on as a WebSocket.
Planning aid only: it never replaces the ECDIS or the GPS. It only reads; it never sends anything to the ship's network.

You do **not** need it for a GPS on a **COM port** (USB / serial): Passagewise reads that directly in Chrome or Edge
(Settings → Ship's GPS (NMEA) → Source: COM port). You do not need it for a **Signal K** server either.

## Steps (Windows, once)

1. Install **Node.js** (the "LTS" version) from https://nodejs.org (Next, Next, Finish).
2. Save `nmea-bridge.mjs` from this folder (on GitHub: the file, then the download button) into a folder, for example
   `C:\nmea`.
3. Open that folder in File Explorer, click the address bar, type `cmd` and press Enter. A black window opens.
4. Type one of these and press Enter, then leave the window open:
   - the NMEA comes as TCP on this computer, port 10110 (OpenCPN, a phone app, a multiplexer driver):
     `node nmea-bridge.mjs`
   - TCP from another device: `node nmea-bridge.mjs --tcp 192.168.1.20:10110` (its address and port)
   - UDP broadcast on the network, port 10110: `node nmea-bridge.mjs --udp 10110`
   It shows `WebSocket ready: ws://localhost:10111` and, once the plugin connects, `Plugin connected`.
5. In Windy, Passagewise → Settings → **Ship's GPS (NMEA)** → Source **Network** → address `ws://localhost:10111` →
   **Connect**. The browser may ask to let windy.com reach apps on this computer: allow it.

The bridge listens on this computer only (127.0.0.1). Company computers may not allow installing Node.js: ask the IT
department, or use the COM-port way.
