<template lang="pug">
.HomeStage(aria-hidden="true")
    canvas(ref="$canvas" :class="{ready}")
    //- preloader: contorno rosso dell'esagono, centrato dove nascerà la tessera 3D (raggio = 15% dell'altezza)
    svg.pre(ref="$pre" viewBox="-1.15 -1.15 2.3 2.3")
        polygon.base(:points="HEX")
        polygon.fill(:points="HEX")
        polygon.run(:points="HEX" pathLength="1")
    .veil(ref="$veil")
    .bord(ref="$bord")
</template>
<script setup>
    // fondale fisso della home: la scena three.js, il velo chiaro dietro il titolo e il bordeaux finale
    const emit = defineEmits(['ready']);
    const $canvas = ref();
    const $veil = ref();
    const $bord = ref();
    const $pre = ref();
    const HEX = Array.from({ length: 6 }, (_, k) => { const a = Math.PI / 2 + k * Math.PI / 3; return `${Math.cos(a).toFixed(4)},${Math.sin(a).toFixed(4)}`; }).join(' ');
    const stops = useScrollStops();
    const { frame, idleAt, start, isStarted, sectionIn } = stops;
    if (import.meta.dev && import.meta.client) window.__stops = stops;    // per le verifiche dalla console
    const { run, frameStart } = useHomeIntro();
    const { mount, unmount, ready } = useErreseiScene();
    const { headerIn } = useAppLayout();
    // fine intro: parte lo scroll (e con lui i testi della sosta 1), l'header entra subito dopo
    const begin = () => { start(); headerIn.value = true; };

    onMounted(async () => {
        try {
            const S = await mount({
                canvas: $canvas.value,
                veil: $veil.value,
                bord: $bord.value,
                frame,
                // in apertura l'onda cresce mentre la sfera si compone; poi dipende dalla posizione
                // foglie di sostenibilità: entrano dal 35% della transizione d'arrivo e finiscono a metà della sosta
                leafIn: () => isStarted() ? sectionIn('s4', .35, .5) : null,
                idleWeight: () => {
                    const introW = frameStart.value ? Math.max(0, Math.min(1, (performance.now() - frameStart.value) / 2800)) : 0;
                    const k = introW * introW * (3 - 2 * introW);
                    return k * (isStarted() ? idleAt(scrollY) : 1);
                },
            });
            run(S, frame, begin, $pre.value);
            emit('ready');
        } catch (e) {
            console.error(e);
            document.documentElement.style.overflow = '';
            $pre.value?.remove();
            begin();
        }
    });
    onBeforeUnmount(unmount);
</script>
<style lang="scss">
.HomeStage{
    position: sticky;
    top: 0;
    height: 100vh;
    height: 100svh;
    overflow: hidden;
    z-index: 0;
    background: $stage;
    canvas{
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        display: block;
        opacity: 0;
        transition: opacity .6s;
        &.ready{
            opacity: 1;
        }
    }
    // preloader: contorno tenue fisso + un tratto che gira e respira, finché la scena non è pronta (poi lo guida useHomeIntro)
    .pre{
        position: absolute;
        top: 50%;
        left: 50%;
        height: 34.5%;
        aspect-ratio: 1;
        transform: translate(-50%, -50%);
        overflow: visible;
        pointer-events: none;
        animation: preIn .5s ease both;
        polygon{
            fill: none;
            stroke: $rosso;
            stroke-width: .016;    // unità del disegno (1 = raggio): ~2px su 900px d'altezza; niente non-scaling-stroke, se no il tratteggio va in px
            stroke-linejoin: round;
        }
        .base{
            opacity: .18;
        }
        .fill{
            fill: $rosso;
            stroke: none;
            opacity: 0;
        }
        .run{
            stroke-dasharray: .2 .8;
            animation: preRun 1.2s linear infinite, preLen 1.8s ease-in-out infinite alternate;
        }
    }
    @keyframes preIn{
        from{ opacity: 0; }
    }
    @keyframes preRun{
        to{ stroke-dashoffset: -1; }
    }
    @keyframes preLen{
        to{ stroke-dasharray: .5 .5; }
    }
    .veil{
        position: absolute;
        inset: 0;
        pointer-events: none;
        opacity: 0;
        background: linear-gradient(90deg, rgba($stage, .72) 0%, rgba($stage, .5) 30%, rgba($stage, 0) 58%);
        @include media(760){
            background: linear-gradient(0deg, rgba($stage, .7) 0%, rgba($stage, .45) 35%, rgba($stage, 0) 60%);
        }
    }
    .bord{
        position: absolute;
        inset: 0;
        background: $bordeaux;
        opacity: 0;
        pointer-events: none;
    }
}
</style>
