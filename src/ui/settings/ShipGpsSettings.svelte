<!-- Settings → Ship's GPS (NMEA) (owner, 2026-12-06: "also do the nmea"). The link itself: windy/shipGps.ts. -->
<div class="pp-note g-hl">
    The ship's own GPS (and gyro) instead of this device's location.
    <Hint title="Ship's GPS (NMEA)" width={380}
        ><p><b>COM port</b>: a GPS or NMEA multiplexer on a USB / serial port of this computer. Chrome or Edge ask which port the first time. Usual speed 4800 baud (38400 for AIS / some multiplexers).</p>
        <p><b>Network</b>: a web page cannot read TCP or UDP. Run a small program on this computer that passes the NMEA on as a WebSocket: a <b>Signal K</b> server (free; address like ws://localhost:3000/signalk/v1/stream?subscribe=self), or the Passagewise <b>NMEA bridge</b> (Help → Guide → Ship's GPS) for a TCP stream such as 127.0.0.1:10110 or UDP. Only <b>ws://localhost</b> or <b>ws://127.0.0.1</b> works from windy.com; the browser may ask to allow access to this computer.</p>
        <p>Read: RMC, GGA, GLL, VTG (position, SOG, COG) and HDT / THS / HDG (heading). Used for Motion → Live, the "My position" buttons (Drift, SAR, Port weather) and a small symbol on the map. A planning aid: not a replacement for the ECDIS or the GPS itself.</p></Hint
    >
</div>
<div class="gs-grid">
    <label
        >Source
        <select data-g="shipgps-mode" value={$shipGpsSettings.mode} on:change={e => setMode(e.currentTarget.value)}>
            <option value="off">Off (this device's location)</option>
            <option value="com" disabled={!hasWebSerial()}>COM port{hasWebSerial() ? '' : ' (not in this browser)'}</option>
            <option value="ws">Network (WebSocket on this computer)</option>
        </select>
    </label>
    {#if $shipGpsSettings.mode === 'com'}
        <label
            >Baud rate
            <select bind:value={$shipGpsSettings.baud}>
                {#each [4800, 9600, 19200, 38400, 57600, 115200] as b}<option value={b}>{b}</option>{/each}
            </select>
        </label>
    {:else if $shipGpsSettings.mode === 'ws'}
        <label>Address <input data-g="shipgps-url" type="text" spellcheck="false" bind:value={$shipGpsSettings.url} placeholder="ws://localhost:10111" /></label>
    {/if}
</div>
{#if $shipGpsSettings.mode !== 'off'}
    <div class="g-row">
        <button type="button" class="g-btn g-btn--s g-btn--primary" data-g="shipgps-connect" on:click={connect}><Icon name="crosshair" size={14} /> {$shipGpsLink.state === 'off' ? 'Connect' : 'Connect again'}</button>
        {#if $shipGpsLink.state !== 'off'}<button type="button" class="g-btn g-btn--s" on:click={() => stopShipGps()}>Disconnect</button>{/if}
    </div>
{/if}
{#if $shipGpsLink.msg}<p class="g-status{$shipGpsLink.state === 'error' ? ' g-status--warn' : ''}" data-g="shipgps-status">{$shipGpsLink.msg}</p>{/if}
{#if $shipGps && $shipGps.lat != null && $shipGps.lon != null}
    <p class="g-status" data-g="shipgps-fix">
        <b class="mono">{fmtPos($shipGps.lat, $shipGps.lon)}</b>{$shipGps.sog != null ? ` · SOG ${$shipGps.sog.toFixed(1)} kn` : ''}{$shipGps.cog != null ? ` · COG ${d3($shipGps.cog)}` : ''}{$shipGps.hdg != null ? ` · HDG ${d3($shipGps.hdg)}` : ''}
        · {age < 120 ? `${age} s ago` : `${Math.round(age / 60)} min ago (old)`}
    </p>
{/if}
<div class="gs-toggles">
    <label class="gs-switch switch"><input type="checkbox" bind:checked={$shipGpsSettings.showOnMap} /><span class="gs-knob" />Show the ship's GPS position on the map</label>
    <label class="gs-switch switch"><input type="checkbox" bind:checked={$shipGpsSettings.preferShip} /><span class="gs-knob" />Use it for "My position" and Motion → Live when it is fresh (else this device's location)</label>
</div>

<script lang="ts">
    import { onDestroy } from 'svelte';
    import Hint from '../base/Hint.svelte';
    import Icon from '../base/Icon.svelte';
    import { fmtPos } from '../../lib/format';
    import { logEvent } from '../../lib/activityLog';
    import { hasWebSerial, shipGps, shipGpsLink, shipGpsSettings, startShipGps, stopShipGps } from '../../windy/shipGps';

    const d3 = (v: number) => `${String(Math.round(v) % 360).padStart(3, '0')}°`;
    let now = Date.now();
    const tick = setInterval(() => (now = Date.now()), 1000);
    onDestroy(() => clearInterval(tick));
    $: age = $shipGps ? Math.max(0, Math.round((now - $shipGps.at) / 1000)) : 0;

    function setMode(v: string) {
        const mode = v === 'com' || v === 'ws' ? v : 'off';
        shipGpsSettings.update(s => ({ ...s, mode }));
        logEvent('setting', `Ship's GPS source: ${mode}`);
        if (mode === 'off') stopShipGps();
    }
    function connect() {
        // straight from the button press: the browser may show its list of COM ports
        void startShipGps(true);
    }
</script>
