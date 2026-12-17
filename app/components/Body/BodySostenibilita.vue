<template lang="pug">
ScrollStop.BodySostenibilita(id="s4" label="Sostenibilità" :f="284" :t="1.4" :h="1.1")
    .box.fx
        span.label.mono Sostenibilità
        h2 Innovare in modo responsabile
        p Crediamo in una crescita industriale attenta all'ambiente, alle persone e al territorio. Per questo investiamo costantemente nel miglioramento dei processi produttivi, nell'utilizzo responsabile delle risorse e nella valorizzazione delle competenze, integrando la sostenibilità nelle nostre scelte quotidiane.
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
