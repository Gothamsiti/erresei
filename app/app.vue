<template lang="pug">
  main#app(:class="{menuOpen}")
    NuxtRouteAnnouncer
    MainHeader
    NuxtPage
    MainFooter
</template>
<script setup>
    const { menuOpen } = useAppLayout();
</script>
<style lang="scss">
  #app{
    position: relative;
    background-color: $stage;
    z-index: 1;
  }
</style>
