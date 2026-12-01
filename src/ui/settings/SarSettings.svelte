<!-- Settings → SAR search patterns (owner, 2026-12-01): what the search pattern shows on the map. -->
<div class="pp-note g-hl">What the search pattern shows on the map. The pattern itself (datum, track spacing, speed, ships) is set in the SAR section.</div>
<div class="gs-toggles">
    <label class="gs-switch switch" data-g="sar-set-num"><input type="checkbox" bind:checked={$sarSettings.legNumbers} /><span class="gs-knob" />Leg numbers on the tracks</label>
    <label class="gs-switch switch"><input type="checkbox" bind:checked={$sarSettings.turnTimes} /><span class="gs-knob" />UTC time at every turn</label>
    <label class="gs-switch switch"><input type="checkbox" bind:checked={$sarSettings.area} /><span class="gs-knob" />Search area outline</label>
    <label class="gs-switch switch"><input type="checkbox" bind:checked={$sarSettings.driftTrack} /><span class="gs-knob" />The datum's drift (to the commence search time, and on during the search)</label>
</div>
<p class="pp-note">Each unit has its own colour (the aircraft dashed); the datum is a triangle, as in IAMSAR.</p>

<script lang="ts">
    import { sarSettings } from '../../windy/sarJob';
</script>
