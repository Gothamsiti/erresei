<template lang="pug">
footer#contatti.MainFooter
    .row
        .t
            span.d Contatti
            br
            b T. +39 0346 52800
                br
                | info@erresei.com
        .cols
            .t(v-for="p of plants" :key="p.name")
                b.d {{ p.name }}
                br
                | {{ p.street }}
                br
                component(:is="p.bold ? 'b' : 'span'") {{ p.city }}
            .t.r
                template(v-for="(l, i) of policies" :key="l")
                    br(v-if="i")
                    a(href="#") {{ l }}
    .row.bottom
        .legal
            b Erresei Srl Unipersonale
            br
            | Cap.So. I.v. 0000000
            br
            | REA 0000000000
            br
            | P.IVA/C.F. 03113170165
            br
            | Cod. SDI M5UXCR1
        Icon.big(name="gotham:logo-footer" mode="svg" role="img" aria-label="erresei")
</template>
<script setup>
    // footer bordeaux del Figma (MainFooter). Arriva in flusso dopo l'ultima sezione e la spinge su
    const plants = [
        { name: 'Plant 1', street: 'Località Ponte Formello, 6', city: '24020 – Vilminore di Scalve (Bg)', bold: true },
        { name: 'Plant 2', street: 'Via Lesa 5/a', city: '24020 – Schilpario (Bg)' },
    ];
    const policies = ['Privacy policy', 'Cookie policy', 'Quality policy'];
</script>
<style lang="scss">
.MainFooter{
    position: relative;
    z-index: 6;
    min-height: 640px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 72px;
    padding: 72px $m 90px;
    color: $white;
    background: radial-gradient(120% 140% at 13% 6%, $bordeaux 0, $bordeauxDark 100%);
    .row{
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;
        gap: 36px;
    }
    .cols{
        display: flex;
        flex-wrap: wrap;
        gap: 36px;
    }
    .t{
        font: 400 1.3rem/1.25 $font-sans;
        text-transform: uppercase;
        width: 234px;
        b{
            font-weight: 700;
        }
        .d{
            color: $white50;
        }
        &.r{
            text-align: right;
            font-weight: 700;
        }
    }
    .legal{
        font: 400 1.3rem/1.25 $font-sans;
        color: $white50;
        b{
            color: $white;
            text-transform: uppercase;
        }
    }
    .big{
        width: min(777px, 58vw);
        height: auto;
        display: block;
    }
    .bottom{
        align-items: flex-end;
    }
    @include media(760){
        padding: 48px $m;
        .t.r{
            text-align: left;
        }
        .big{
            width: 100%;
        }
    }
}
</style>
