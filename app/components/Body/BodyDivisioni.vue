<template lang="pug">
ScrollStop.BodyDivisioni(id="s5" label="Divisioni" :f="387" :t="2.2" :h="1.6" :on=".7" keep)
    .intro.fx
        div
            span.label.mono Divisioni
            p.h3
                b Tre divisioni,
                br
                | competenze complementari.
        p.lp Elettronica, lighting ed elettromeccanica: tre divisioni specializzate che operano in sinergia, condividendo esperienza, know-how e tecnologie produttive.
    .cards.fx
        DivisionCard(v-for="d of divisions" :key="d" :title="d" href="#s5")
</template>
<script setup>
    // sosta finale: l'esagono rosso copre tutto, il fondo diventa bordeaux; testi e card restano fino al footer
    const divisions = ['Elettronica', 'Lighting', 'Elettromeccanica'];
</script>
<style lang="scss">
.BodyDivisioni{
    .pin{
        flex-direction: column;
        justify-content: flex-end;
        gap: 36px;
        color: $white;
    }
    .label{
        color: $white50;
    }
    .intro{
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;
        align-items: flex-end;
        gap: 18px 72px;
    }
    .h3{
        max-width: 820px;
    }
    .lp{
        width: 360px;
        max-width: 100%;
        @include media(760){
            display: none;
        }
    }
    .cards{
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 18px;
        @include media(760){
            grid-template-columns: 1fr;
            gap: 10px;
        }
    }
}
</style>
