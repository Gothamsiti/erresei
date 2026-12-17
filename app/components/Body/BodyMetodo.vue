<template lang="pug">
ScrollStop.BodyMetodo(id="s3" label="Metodo" :f="184" :t="1.6" :h="1.3")
    .fx
        span.label.mono Metodo
        p.h3
            b Ci adattiamo alle esigenze 
            br
            | e anticipiamo le soluzioni
            //- |  Affianchiamo i nostri clienti in ogni fase del progetto, con tecnologie avanzate, competenze trasversali e la capacità di soddisfare le peculiarità di ogni richiesta.
    .steps.fx
        .step(v-for="(s, i) of steps" :key="s")
            span.mono {{ s }}
            b .0{{ i + 1 }}
</template>
<script setup>
    // sosta 2: la fila orizzontale, con il metodo in quattro passi
    const steps = [
        'Concept e definizione degli obiettivi',
        'Analisi delle alternative',
        'Progettazione e ingegnerizzazione',
        'Prototipazione e campionatura',
    ];
</script>
<style lang="scss">
.BodyMetodo{
    .pin{
        flex-direction: column;
        justify-content: space-between;
    }
    .h3{
        max-width: 1100px;
    }
    .steps{
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 18px;
        @include media(980){
            grid-template-columns: repeat(2, minmax(0, 1fr));
        }
        @include media(760){
            gap: 10px;
        }
    }
    .step{
        background: $white50;
        backdrop-filter: blur(10px);
        -webkit-backdrop-filter: blur(10px);
        border-radius: 6px;
        padding: 18px;
        min-height: 150px;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        gap: 24px;
        .mono{
            color: $black50;
            line-height: 1.35;
        }
        b{
            font: 300 50px/1 $font-sans;
            color: $bordeaux;
        }
        @include media(980){
            min-height: 0;
        }
        @include media(760){
            padding: 12px;
            gap: 12px;
            b{
                font-size: 32px;
            }
        }
    }
}
</style>
