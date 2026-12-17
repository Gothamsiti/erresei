<template lang="pug">
ScrollStop.BodyHero(id="s2" label="Apertura" :f="92" :t="0" :h="1.1")
    .box.fx
        h1(ref="$h1") Strutturati
            br
            | per essere 
            span flessibili.
        .ctas
            MainCTA(href="#contatti") Parlaci del tuo progetto
            MainCTA(href="#contatti") Prenota una call da 30 minuti
</template>
<script setup>
    // sosta 1: la sfera, con il titolo e le due CTA
    const $h1 = ref();
    // il titolo non va mai a capo oltre le due righe: se non ci sta, rimpicciolisco il corpo
    function fitH1() {
        const h = $h1.value;
        if (!h) return;
        h.style.fontSize = '';
        const avail = Math.min(h.parentElement.clientWidth, innerWidth - 80);
        const rg = document.createRange();
        rg.selectNodeContents(h);
        const w = rg.getBoundingClientRect().width;
        if (w > avail) h.style.fontSize = (parseFloat(getComputedStyle(h).fontSize) * avail / w) + 'px';
    }
    onMounted(() => {
        fitH1();
        document.fonts?.ready.then(fitH1);
        addEventListener('resize', fitH1);
    });
    onBeforeUnmount(() => removeEventListener('resize', fitH1));
</script>
<style lang="scss">
.BodyHero{
    .box{
        align-self: flex-end;
        width: 100%;
        padding-bottom: 2vh;
    }
    .ctas{
        display: flex;
        flex-wrap: wrap;
        gap: 18px;
        margin-top: 54px;
        @include media(760){
            margin-top: 28px;
        }
    }
    // il secondo bottone gira sfasato di mezzo giro
    .ctas .MainCTA:nth-child(2){
        &::before, &::after{
            animation-delay: -2.5s;
        }
    }
}
</style>
