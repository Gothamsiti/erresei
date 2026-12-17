<template lang="pug">
.HomeStage(aria-hidden="true")
    canvas(ref="$canvas" :class="{ready}")
    .veil(ref="$veil")
    .bord(ref="$bord")
</template>
<script setup>
    // fondale fisso della home: la scena three.js, il velo chiaro dietro il titolo e il bordeaux finale
    const emit = defineEmits(['ready']);
    const $canvas = ref();
    const $veil = ref();
    const $bord = ref();
    const stops = useScrollStops();
    const { frame, idleAt, start, isStarted, sectionIn } = stops;
    if (import.meta.dev && import.meta.client) window.__stops = stops;    // per le verifiche dalla console
    const { run, frameStart } = useHomeIntro();
    const { mount, unmount, ready } = useErreseiScene();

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
            run(S, frame, start);
            emit('ready');
        } catch (e) {
            console.error(e);
            document.documentElement.style.overflow = '';
            start();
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
