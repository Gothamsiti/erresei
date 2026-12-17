<template lang="pug">
ScrollStop.BodySostenibilita(id="s4" label="Sostenibilità" :f="284" :t="1.4" :h="1.1")
    .box.fx
        span.label.mono Sostenibilità
        h3
            b Cresciamo 
            br
            b valorizzando l’ambiente, 
            br
            | le persone e 
            br
            | il 
            span territorio
        //- p Crediamo in una crescita industriale attenta all'ambiente, alle persone e al territorio. Per questo investiamo costantemente nel miglioramento dei processi produttivi, nell'utilizzo responsabile delle risorse e nella valorizzazione delle competenze, integrando la sostenibilità nelle nostre scelte quotidiane.
        MainCTA(href="#s4") Scopri
</template>
<script setup>
    // sosta 3: la diagonale, con il riquadro sulla sostenibilità
</script>
<style lang="scss">
.BodySostenibilita{
    .box{
        align-self: center;
        margin-left: auto;
        width: min(620px, 100%);
        display: flex;
        flex-direction: column;
        gap: 36px;
        align-items: flex-start;
        background: rgba($stage, .8);
        backdrop-filter: blur(6px);
        -webkit-backdrop-filter: blur(6px);
        padding: 36px;
        border-radius: 6px;
        // il riquadro ha lo sfondo: entra ed esce con i testi (le regole .fx di main.scss animano solo i figli)
        opacity: 0;
        transform: translateX(-40px);
        transition: opacity .5s ease .12s, transform .5s ease .12s, visibility 0s .75s;
        &.past{
            transform: translateX(40px);
        }
        &.on{
            opacity: 1;
            transform: none;
            transition: opacity .6s ease, transform .8s $ease-out;
        }
        @media (prefers-reduced-motion: reduce){
            transform: none !important;
        }
        @include media(760){
            align-self: flex-end;
            padding: 22px;
            gap: 22px;
        }
    }
    .label{
        margin: 0;
    }
}
</style>
