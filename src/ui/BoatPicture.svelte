<!-- A side-view drawing of the chosen ship / boat type (owner, 2026-12-14: "it shall show the actual image of the boat if size
     permits"). Drawings, not photos: a photo of every type would not fit Windy's upload size limit. Sea level at y = 30. -->
<svg class="bp" viewBox="0 0 120 40" role="img" aria-label="Drawing of a {label}" data-g="boat-picture" data-type={type}>
    <rect x="0" y="30" width="120" height="10" class="bp__sea" />
    {#if type === 'sail'}
        <path d="M30 30 L88 30 L95 25 L24 25 Z" class="bp__hull" />
        <path d="M60 25 V3" class="bp__line" />
        <path d="M60 4 L60 24 L38 24 Z" class="bp__sail" />
        <path d="M61 6 L61 24 L82 24 Z" class="bp__sail bp__sail--2" />
        <path d="M60 3 L94 25" class="bp__line bp__thin" />
        <path d="M58 30 L60 36 L66 36 L64 30 Z" class="bp__hull" />
    {:else if type === 'row'}
        <path d="M22 30 L98 30 L102 26 L18 26 Z" class="bp__hull" />
        <path d="M24 26 L24 21 Q28 18 36 20 L38 26 Z" class="bp__deck" />
        <path d="M80 26 L82 20 Q90 18 96 22 L96 26 Z" class="bp__deck" />
        <circle cx="58" cy="23" r="2" class="bp__deck" />
        <path d="M50 24 L70 33 M56 24 L40 33" class="bp__line bp__thin" />
    {:else if type === 'yacht'}
        <path d="M12 30 L96 30 L108 22 L16 22 Z" class="bp__hull" />
        <path d="M30 22 L34 15 L74 15 L84 22 Z" class="bp__deck" />
        <path d="M40 15 L44 10 L66 10 L70 15 Z" class="bp__deck" />
        <path d="M40 18 H78" class="bp__win" />
    {:else}
        <path d="M6 30 L104 30 L114 20 L4 20 Z" class="bp__hull" />
        {#if type === 'container' || type === 'feeder'}
            {#each [16, 26, 36, 46, 56, 66, 76, 86] as x, i}<rect x={x} y={type === 'feeder' ? 14 : 10 + (i % 2)} width="9" height={type === 'feeder' ? 6 : 10 - (i % 2)} class="bp__box bp__box--{i % 3}" />{/each}
            <rect x="96" y="8" width="7" height="12" class="bp__deck" />
        {:else if type === 'tanker' || type === 'bulk'}
            {#if type === 'bulk'}{#each [20, 36, 52, 68] as x}<rect x={x} y="17" width="10" height="3" class="bp__box bp__box--1" />{/each}{:else}<path d="M12 18 H88" class="bp__line" />{/if}
            <rect x="92" y="10" width="10" height="10" class="bp__deck" />
        {:else if type === 'lng' || type === 'lpg'}
            {#each [24, 44, 64] as x}<path d="M{x} 20 a9 9 0 0 1 18 0 Z" class="bp__box bp__box--2" />{/each}
            <rect x="94" y="10" width="9" height="10" class="bp__deck" />
        {:else if type === 'pctc' || type === 'roro'}
            <path d="M8 20 L12 {type === 'pctc' ? 4 : 10} L100 {type === 'pctc' ? 4 : 10} L110 20 Z" class="bp__deck" />
        {:else if type === 'passenger'}
            <path d="M12 20 L16 7 L94 7 L104 20 Z" class="bp__deck" />
            <path d="M20 11 H92 M18 15 H98" class="bp__win" />
        {:else if type === 'offshore'}
            <rect x="72" y="8" width="18" height="12" class="bp__deck" />
            <path d="M12 20 V16 H70" class="bp__line" />
        {:else}
            <path d="M30 20 V6 L46 16 M60 20 V6 L76 16" class="bp__line" />
            {#each [22, 52] as x}<rect x={x} y="15" width="22" height="5" class="bp__box bp__box--0" />{/each}
            <rect x="92" y="9" width="10" height="11" class="bp__deck" />
        {/if}
    {/if}
</svg>

<script lang="ts">
    /** Ship type id (lib/shipTypes.ts) */
    export let type: string;
    export let label = 'ship';
</script>

<style lang="less">
    .bp {
        width: 168px;
        max-width: 100%;
        height: 56px;
        flex: 0 0 auto;
    }
    .bp__sea {
        fill: rgba(70, 150, 220, 0.35);
    }
    .bp__hull {
        fill: #c9473f;
        stroke: #222;
        stroke-width: 0.6;
    }
    .bp__deck {
        fill: #e8e8e8;
        stroke: #333;
        stroke-width: 0.5;
    }
    .bp__win {
        stroke: #3a6da0;
        stroke-width: 1.4;
    }
    .bp__line {
        stroke: #ddd;
        stroke-width: 1.2;
        fill: none;
    }
    .bp__thin {
        stroke-width: 0.6;
    }
    .bp__sail {
        fill: #f4f4f4;
        stroke: #999;
        stroke-width: 0.5;
    }
    .bp__sail--2 {
        fill: #dfe8f2;
    }
    .bp__box {
        stroke: #222;
        stroke-width: 0.4;
    }
    .bp__box--0 {
        fill: #2f7ac0;
    }
    .bp__box--1 {
        fill: #d9902a;
    }
    .bp__box--2 {
        fill: #3c9a62;
    }
</style>
