<template lang="pug">
.index
    .scene
        HomeStage
        .track
            BodyHero
            BodyMetodo
            BodySostenibilita
            BodyDivisioni
</template>
<script setup>
    // home: la scena è un fondale sticky alto uno schermo; le sezioni scorrono sopra (la .track risale di uno schermo)
    useHead({ title: 'Erresei — Strutturati per essere flessibili' });
    const { stop } = useScrollStops();
    onBeforeUnmount(stop);
</script>
<style lang="scss">
.index{
    position: relative;
    z-index: 1;
    transition: filter $dt $de;
    // niente filtro a riposo: un filter qualsiasi (anche blur(0)) fa da contenitore ai .pin position: fixed dei testi
    filter: none;
    .scene{
        position: relative;
    }
    .track{
        position: relative;
        z-index: 5;
        margin-top: -100vh;
        margin-top: -100svh;
    }
}
</style>
