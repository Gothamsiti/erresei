# erresei-proposta

Home Erresei in Nuxt 4 + Pug + SCSS + GSAP, scena three.js in `app/webgl/erreseiScene.js`. Vedi README per la struttura.

- Template in Pug (`<template lang="pug">`), stili SCSS nel componente con classe radice uguale al nome del componente; i token sono in `app/assets/scss/vars.scss`, iniettato in ogni componente.
- Lo scroll è tutto in `useScrollStops.ts`: per cambiare tempi o soste si cambiano le props dei componenti Body (`f`, `t`, `h`, `on`, `keep`), non il codice.
- `erreseiScene.js` è il motore del prototipo: non riformattarlo, i parametri di resa (vetro, AO, orbita) sono tarati sul render di Blender.
- In dev `window.__stops`, `window.S`, `window.ScrollTrigger` servono per le verifiche dalla console.
- Il pannello del browser integrato rallenta requestAnimationFrame: tempi dell'intro e fps vanno giudicati in un browser vero.
