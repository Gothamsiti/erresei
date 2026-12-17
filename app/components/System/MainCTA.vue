<template lang="pug">
a.MainCTA.mono(:href="href" :class="[size]" @click="onClick")
    span
        slot
    Icon.arr(name="gotham:arrow-right" mode="svg")
</template>
<script setup>
    // CTA in vetro scuro con la luce che gira sul bordo. size: "big" (sezioni) o "small" (card e mega-menu)
    const props = defineProps({
        href: { type: String, default: '#' },
        size: { type: String, default: 'big' },
    });
    const { goTo } = useScrollStops();
    const { menuOpen } = useAppLayout();
    function onClick(e) {
        if (!props.href.startsWith('#') || props.href.length < 2) return;
        e.preventDefault();
        menuOpen.value = false;
        goTo(props.href.slice(1));
    }
</script>
<style lang="scss">
.MainCTA{
    @include glass;
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 16px;
    border-radius: 999px;
    white-space: nowrap;
    &.big{
        height: 64px;
        padding: 0 30px 0 34px;
        @include media(760){
            height: 56px;
            padding: 0 22px;
        }
    }
    &.small{
        position: absolute;
        left: 50%;
        top: 50%;
        translate: -50% -50%;
        padding: 16px 28px;
    }
    .arr{
        width: 24px;
        height: 14px;
        display: block;
        flex: none;
        color: $white;
        transition: transform .35s cubic-bezier(.2,.8,.2,1);
    }
    &:hover .arr{
        transform: translateX(5px);
    }
}
</style>
