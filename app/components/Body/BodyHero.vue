<template lang="pug">
ScrollStop.BodyHero(id="s2" label="Apertura" :f="92" :t="0" :h=".3")
    .box.fx
        //- una maschera per parola: la parola sale dal 100% sotto il bordo, una dopo l'altra (--i)
        h1(ref="$h1")
            span.m: span.w(style="--i:0") Strutturati
            br
            span.m: span.w(style="--i:1") per
            | 
            span.m: span.w(style="--i:2") essere
            | 
            span.m: span.w(style="--i:3")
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
    // titolo: niente slide orizzontale del blocco, le parole salgono da mascherate con stagger
    .fx > h1{
        opacity: 1;
        transform: none;
        transition: none;
    }
    // la maschera sborda un po' sopra e sotto (margini negativi): accenti e discendenti non vengono tagliati
    h1 .m{
        display: inline-block;
        overflow: hidden;
        vertical-align: top;
        padding: .06em 0 .16em;
        margin: -.06em 0 -.16em;
        color: inherit;
    }
    h1 .w{
        display: inline-block;
        color: inherit;
        transform: translateY(110%);
        transition: transform .5s $ease-out;
        transition-delay: calc(var(--i) * .04s);
    }
    .fx.past h1 .w{
        transform: translateY(-110%);
    }
    .fx.on h1 .w{
        transform: none;
        transition: transform 1s $ease-out;
        transition-delay: calc(var(--i) * .09s);
    }
    @media (prefers-reduced-motion: reduce){
        h1 .w{
            transition: none !important;
            transform: none !important;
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
