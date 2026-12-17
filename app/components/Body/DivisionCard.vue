<template lang="pug">
.DivisionCard
    span.mono {{ title }}
    .ph
        i Immagine da sostituire
    MainCTA(:href="href" size="small") Scopri
</template>
<script setup>
    defineProps({
        title: { type: String, required: true },
        href: { type: String, default: '#' },
    });
</script>
<style lang="scss">
.DivisionCard{
    display: flex;
    flex-direction: column;
    gap: 10px;
    position: relative;
    .ph{
        height: clamp(150px, 30vh, 330px);
        background: rgba($bkg, .9);
        @include media(760){
            height: 92px;
        }
    }
}
</style>
