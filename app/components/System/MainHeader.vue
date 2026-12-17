<template lang="pug">
header#mainHeader(:class="{open: menuOpen, in: headerIn}")
    .top
        a.logo(style="--i:0" href="#s2" aria-label="Erresei, torna all'inizio" @click.prevent="go('s2')")
            Icon(name="gotham:logo" mode="svg")
        .body(style="--i:1")
            nav.nav.mono(aria-label="Principale")
                button.dv.mono(style="--i:2" :aria-expanded="menuOpen" aria-controls="mega" @click.stop="menuOpen = !menuOpen")
                    | Divisioni
                    Icon(name="gotham:chevron" mode="svg")
                a(v-for="(l, k) of links" :key="l.id" :style="{'--i': 3 + k}" :href="'#'+l.id" @click.prevent="go(l.id)") {{ l.label }}
            a.cta-w.mono(style="--i:5" href="#contatti" @click.prevent="go('contatti')") Contattaci
            button.burger.mono(style="--i:2" :aria-expanded="menuOpen" aria-controls="mega" @click.stop="menuOpen = !menuOpen")
                | Menu
                Icon(name="gotham:chevron" mode="svg")
    #mega.mega(ref="$mega")
        .links
            a(v-for="l of [...links, {id:'contatti', label:'Contattaci'}]" :key="l.id" :href="'#'+l.id" @click.prevent="go(l.id)") {{ l.label }}
        .col(v-for="d of divisions" :key="d")
            span.mono {{ d }}
            .ph
                i Immagine da sostituire
            MainCTA(href="#s5" size="small") Scopri
</template>
<script setup>
    // header a pillole del Figma (MainHeader) con il mega-menu delle divisioni; sotto i 760px diventa "Menu"
    const { menuOpen, headerIn } = useAppLayout();
    const { goTo } = useScrollStops();
    const $mega = ref();
    const links = [
        { id: 's3', label: 'Metodo' },
        { id: 's4', label: 'Sostenibilità' },
    ];
    const divisions = ['Elettronica', 'Lighting', 'Elettromeccanica'];
    function go(id) {
        menuOpen.value = false;
        goTo(id);
    }
    const onKey = e => { if (e.key === 'Escape') menuOpen.value = false; };
    const onDoc = e => { if (!e.target.closest('#mega')) menuOpen.value = false; };
    onMounted(() => {
        addEventListener('keydown', onKey);
        document.addEventListener('click', onDoc);
    });
    onBeforeUnmount(() => {
        removeEventListener('keydown', onKey);
        document.removeEventListener('click', onDoc);
    });
</script>
<style lang="scss">
header#mainHeader{
    position: fixed;
    z-index: 40;
    top: $m;
    left: $m;
    right: $m;
    display: flex;
    flex-direction: column;
    gap: 18px;
    pointer-events: none;
    .top{
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        >*{
            pointer-events: auto;
        }
    }
    .logo{
        display: flex;
        align-items: center;
        height: 44px;
        padding: 12px 18px;
        border-radius: 6px;
        background: $black30;
        color: $white;
        svg{
            height: 20px;
            width: auto;
            display: block;
        }
    }
    .body{
        display: flex;
        align-items: center;
        gap: 18px;
        padding: 9px 9px 9px 18px;
        border-radius: 6px;
        background: $black50;
        color: $white;
        transition: background .3s;
    }
    .nav{
        display: flex;
        align-items: center;
        gap: 18px;
        a, button{
            display: flex;
            align-items: center;
            gap: 4px;
            height: 26px;
            transition: opacity .3s;
        }
    }
    .nav svg, .burger svg{
        width: 9px;
        height: 5px;
        transition: transform .3s;
    }
    .cta-w{
        display: flex;
        align-items: center;
        height: 26px;
        padding: 0 18px;
        border-radius: 6px;
        background: $white;
        color: $black;
    }
    .burger{
        display: none;
    }
    // entrata a fine intro (.in): dopo le parole del titolo della sosta 1, pillole e voci scendono una dopo l'altra (--i).
    // animazione e non transizione, così finita l'entrata restano le transizioni proprie (fondo, voci attenuate col menu aperto)
    &:not(.in){
        .logo, .body, .nav>*, .cta-w, .burger{
            opacity: 0;
        }
    }
    &.in{
        .logo, .body, .nav>*, .cta-w, .burger{
            animation: hdrIn .8s $ease-out backwards;
            animation-delay: calc(1.05s + var(--i) * .08s);
        }
    }
    @keyframes hdrIn{
        from{
            opacity: 0;
            transform: translateY(-14px);
        }
    }
    .mega{
        pointer-events: auto;
        background: $black;
        border-radius: 6px;
        padding: 18px;
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 18px;
        clip-path: inset(0 0 100% 0 round 6px);
        opacity: 0;
        visibility: hidden;
        transition: clip-path .45s cubic-bezier(.7,0,.2,1), opacity .3s, visibility 0s .45s;
        .col{
            display: flex;
            flex-direction: column;
            gap: 10px;
            color: $white;
            position: relative;
        }
        .ph{
            aspect-ratio: 1;
            max-height: 42vh;
        }
        .links{
            display: none;
            flex-direction: column;
            gap: 14px;
            color: $white;
            padding-bottom: 6px;
            a{
                font: 400 1.3rem/1 $font-mono;
                letter-spacing: .05em;
                text-transform: uppercase;
            }
        }
    }
    &.open{
        .body{
            background: $black;
        }
        .nav>:not(.dv){
            opacity: .5;
        }
        .dv svg, .burger svg{
            transform: rotate(180deg);
        }
        .mega{
            clip-path: inset(0 0 0 0 round 6px);
            opacity: 1;
            visibility: visible;
            transition: clip-path .45s cubic-bezier(.7,0,.2,1), opacity .3s;
        }
    }
    @include media(760){
        .nav, .cta-w{
            display: none;
        }
        .burger{
            display: flex;
            align-items: center;
            gap: 8px;
            height: 26px;
            padding: 0 9px;
        }
        .body{
            padding: 9px;
        }
        .mega{
            grid-template-columns: 1fr;
            max-height: calc(100svh - 100px);
            overflow: auto;
            .ph{
                aspect-ratio: auto;
                height: 120px;
            }
            .links{
                display: flex;
            }
        }
    }
    @media (prefers-reduced-motion: reduce){
        .mega{
            transition: none !important;
        }
        .logo, .body, .nav>*, .cta-w, .burger{
            animation: none !important;
        }
    }
}
</style>
