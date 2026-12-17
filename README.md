# Erresei — proposta home

Prototipo della home Erresei in Nuxt 4 (Vue, Pug, SCSS, GSAP), con la scena degli esagoni disegnata in tempo reale con three.js.
Viene dal prototipo HTML in `Modelli 3D/Erresei/prototipo_home_threejs` (online su erresei-proposta.gothamstudio.workers.dev).

## Avvio

```bash
pnpm install
pnpm dev        # https://localhost:3000 (certificati in ~/.certs, come borgorota e plisse)
pnpm build      # build node-server in .output
```

## Struttura

```
app/
  app.vue                      header, pagina, footer
  pages/index.vue              home: fondale sticky (HomeStage) + sezioni che scorrono sopra (.track)
  components/
    System/                    MainHeader (pillole + mega-menu), MainFooter, MainCTA (CTA glass con la luce che gira)
    Body/                      HomeStage (canvas, velo, bordeaux), ScrollStop (sezione con transizione + sosta),
                               BodyHero, BodyMetodo, BodySostenibilita, BodyDivisioni, DivisionCard
  composables/
    useScrollStops.ts          timeline GSAP legata allo scroll, testi on/past, onda di sosta, aggancio dopo 1 s, ancore
    useHomeIntro.ts            apertura: pop del rosso (0,35 s + 0,95 s), pausa 0,5 s, sfera in 1,6 s
    useErreseiScene.ts         carica la scena, la disegna sul ticker di GSAP, risoluzione adattiva
    useAppLayout.ts            stato del mega-menu
  webgl/erreseiScene.js        motore three.js (N8AO + vetro a due passate), invariato dal prototipo
  plugins/gsap.client.ts       registra ScrollTrigger
  assets/scss/                 vars.scss (token Figma, mixin glass/mono/media), main.scss (base, tipografia, slide .fx)
  assets/icons/                logo, logo footer, chevron, freccia (collezione `gotham:` di @nuxt/icon)
public/data/                   dati dell'animazione
```

I componenti sono registrati senza prefisso di cartella (`pathPrefix: false`), con nomi nello stile di
`app/storyblok/System` e `app/storyblok/Body` degli altri progetti, per poterli spostare lì se la home passa su Storyblok.

## Sezioni e soste

Ogni sezione è un `ScrollStop` con `f` (fotogramma di arrivo), `t` (transizione in schermi), `h` (sosta in schermi):

| Sezione | f | t | h | note |
|---|---|---|---|---|
| BodyHero (sfera) | 92 | 0 | 1.1 | |
| BodyMetodo (fila) | 184 | 1.6 | 1.3 | |
| BodySostenibilita (diagonale) | 284 | 1.4 | 1.1 | |
| BodyDivisioni (rosso pieno) | 387 | 3.6 | 2.6 | testi da 0.7 della transizione, restano fino al footer |

## Dati dell'animazione

Esportati da `esagoni_animazione.blend` (render v6) con gli script del prototipo:

- `anim.json`: camera, esagono principale e parametri per fotogramma (387 fotogrammi)
- `anim.bin`: matrici delle istanze per fotogramma
- `tile_matte_l0.bin`, `tile_glass.bin`: geometrie dell'esagono opaco e di vetro
- `lights.json`: luci di Blender, usate come pannelli emissivi per l'ambiente

I tre `.bin` originali, `anim.json` e `lights.json` stanno in `data-src/` e non vanno online. `pnpm pack-data` li impacchetta in `public/data/*.gz` (da rilanciare quando cambia l'esportazione da Blender):
- `anim.bin` passa nel formato compatto di `app/webgl/animPack.js` (colonne per campo, differenze tra fotogrammi) e poi in gzip: 4,4 MB → 0,55 MB. Lo script verifica che lo spacchettamento restituisca gli stessi identici byte.
- le geometrie, `anim.json` e `lights.json` vanno solo in gzip: 472 KB → 123 KB, 140 KB → 16 KB, 5 KB → 1 KB.
Il browser li apre con `DecompressionStream`; se un server li ha già decompressi in transito (lo fa il dev server di Nuxt), li usa così come sono.

Coordinate: Blender (Z su) → three (Y su) con (x, y, z) → (x, z, −y), dentro `erreseiScene.js`.
