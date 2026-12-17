<template lang="pug">
section.ScrollStop(ref="$el" :id="id" :aria-label="label")
    .pin(:class="{sticky: keep}")
        slot
</template>
<script setup>
    // una sezione della home: transizione di `t` schermi verso il fotogramma `f`, poi sosta di `h` schermi.
    // I figli con classe .fx entrano ed escono con lo slide (vedi main.scss e useScrollStops).
    const props = defineProps({
        id: { type: String, required: true },
        label: String,
        f: { type: Number, required: true },
        t: { type: Number, default: 0 },
        h: { type: Number, default: 1 },
        on: { type: Number, default: undefined },
        keep: { type: Boolean, default: false },
    });
    const $el = ref();
    const { register, unregister } = useScrollStops();
    onMounted(() => register({ el: $el.value, id: props.id, f: props.f, t: props.t, h: props.h, on: props.on, keep: props.keep }));
    onBeforeUnmount(() => unregister($el.value));
</script>
<style lang="scss">
.ScrollStop{
    position: relative;
    pointer-events: none;
    // il testo resta fermo sullo schermo per tutta la sezione
    .pin{
        position: fixed;
        inset: 0;
        height: 100vh;
        height: 100svh;
        display: flex;
        padding: 98px $m $m;
        pointer-events: none;
        >*{
            pointer-events: auto;
        }
        // l'ultima sezione è sticky, così il footer la spinge su
        &.sticky{
            position: sticky;
            inset: auto;
            top: 0;
        }
        @include media(760){
            padding-top: 80px;
        }
    }
}
</style>
