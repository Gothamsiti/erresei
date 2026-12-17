# Recap per Claude Code — erresei-proposta

## Cos'è
Home di Erresei (azienda manifatturiera: elettronica, lighting, elettromeccanica) in Nuxt 4 + Pug + SCSS + GSAP.
La scena è un'animazione di esagoni disegnata in tempo reale con three.js:
apertura → sfera → fila orizzontale → diagonale → esagono rosso a tutto schermo → footer bordeaux.
È il porting del prototipo HTML in `~/Library/Mobile Documents/com~apple~CloudDocs/Modelli 3D/Erresei/prototipo_home_threejs`
(online su https://erresei-proposta.gothamstudio.workers.dev). Struttura e file: vedi README.md e CLAUDE.md.

## Regole di Roberto
- Mai `git add`, `commit` o `push`: la storia git la gestisce lui. Il repo non è ancora inizializzato.
- Niente deploy senza una sua richiesta esplicita. Il worker Cloudflare `erresei-proposta` oggi serve il prototipo HTML, non questo progetto.
- Il prototipo, il worker e i file .blend non vanno toccati.
- Se chiede un parere, va dato il parere e basta, senza modificare nulla.

## Comportamento voluto (deciso con Roberto, da mantenere)

### Intro automatica
La pagina resta bloccata in alto durante l'intro.
0. Preloader 2D (`.pre` in HomeStage): contorno rosso dell'esagono, centrato dove nascerà la tessera 3D (raggio 15% dell'altezza), con un tratto che gira. Resta almeno 0,9 s dal caricamento, finché la scena non è pronta.
1. Il tratto si allunga e chiude il contorno, che si aggancia ai vertici esatti della tessera (`mainOutline()` in erreseiScene) in 0,55 s; poi l'esagono si riempie di rosso dal centro (0,4 s).
2. Cambio di mano: il pieno 2D sfuma, sotto compare il vetro 3D con un piccolo rimbalzo; il contorno si allarga e svanisce come un'onda. Senza pausa, 0,3 s dopo parte la sfera.
3. In 2,8 s la sfera si compone (fotogrammi 1 → 92): le tessere entrano a stagger dalle più vicine al rosso verso l'esterno (calcolato in erreseiScene, non il volo di Blender). Intanto la camera fa un piccolo zoom out e gira di 40° dal lato opposto, con easing in uscita.

### Soste
Ogni sezione ha:
- una transizione di `t` schermi;
- una sosta di `h` schermi, in cui i testi sono sticky.

| Sezione | t | h | Note |
|---|---|---|---|
| Sfera | 0 | 0.3 | Sosta corta: la transizione verso Metodo parte subito |
| Fila | 1.0 | 0.9 | |
| Diagonale | 1.5 | 0.8 | Transizione da Metodo allungata su richiesta di Roberto |
| Rosso | 2.2 | 1.6 | Transizione più lunga delle altre su richiesta di Roberto; tutte accorciate di ~1/3 (dic. 2026) |

### Testi e footer
- I testi entrano ed escono con slide orizzontale, sfalsati.
- Escono 0,15 schermi prima della fine della sosta.
- Sull'ultima sezione restano: arriva il footer e li spinge su, senza sovrapporsi.
- Quando l'esagono rosso copre tutto, il fondo diventa bordeaux e prosegue nel footer.

### Onda di sosta
- Sulla sfera è un'onda radiale sinuosa. Sulla fila le tessere si sollevano e si inclinano, sulla diagonale si inclinano. Sul rosso c'è una lieve rotazione e una deriva della camera.
- Non deve mai partire o finire di colpo: la sua ampiezza dipende dalla posizione di scroll.
- È piena per tutta la sosta, anche mentre i testi escono.
- Cala, con smoothstep, da quando i testi sono usciti fino al 35% della transizione successiva.
- Risale nel 60% finale della transizione di arrivo.

### Aggancio
- Nessuno: scroll libero (aggancio automatico e salto tra sezioni tolti su richiesta di Roberto, dic. 2026).

### Header e CTA
- Header a pillole del Figma, con mega-menu delle tre divisioni. Su mobile diventa "Menu".
- CTA in vetro scuro con testo chiaro: blur vero di ciò che c'è dietro, poco opacizzato, con una luce leggera che gira sul bordo.

### Stile
- Font Reddit Sans e IBM Plex Mono.
- Colori: bordeaux #4f1122, fondo scena #f3f3f3.
- Token in `app/assets/scss/vars.scss`.

## Scena three.js (`app/webgl/erreseiScene.js`)

### Dati e coordinate
- I dati sono esportati da `esagoni_animazione.blend` (render v6) e stanno in `public/data`.
- Le coordinate Blender si convertono in three con (x, y, z) → (x, z, −y).

### Rendering
- N8AOPass disegna la scena opaca. Poi viene il vetro, in una scena a parte: due passate (moltiplica e somma), con depth test manuale sul depth texture di N8AO. Infine OutputPass.
- Il vetro è tarato sul render di Blender: emis .5, refl .2, tPow 2.7, haze .004, kFarM 1.8, envRotMode −1. Non cambiare questi valori senza confronto.
- N8AO dà un'immagine nera se `transparencyAware` non viene commutato dopo il primo render: c'è già il fix `aoFix`.

### Comandi
`setFrame(f, t, w)` riceve il fotogramma, il tempo dell'onda e l'ampiezza dell'onda. `setPop(scala, alpha)` regola il rosso dell'intro.

### Avvisi e prestazioni
- L'avviso in console "UniformsUtils: Textures of render targets cannot be cloned…" c'era già nel prototipo. È innocuo.
- La densità di pixel è adattiva: se i fotogrammi superano 21 ms, scende di 0,25 alla volta fino a 1.

## Dove sta cosa
- Scroll, soste, testi, onda, aggancio e ancore: `app/composables/useScrollStops.ts`
- Intro: `app/composables/useHomeIntro.ts`
- Loop di disegno sul ticker di GSAP, velo dietro il titolo e fondo bordeaux: `app/composables/useErreseiScene.ts`
- Componenti: `app/components/System` (MainHeader, MainFooter, MainCTA) e `app/components/Body` (HomeStage, ScrollStop, BodyHero, BodyMetodo, BodySostenibilita, BodyDivisioni, DivisionCard)

## Verifiche fatte (17/12)
- Nel browser, sul dev server: intro, fotogrammi, uscita dei testi e ampiezza dell'onda coincidono con il prototipo alle stesse posizioni di scroll.
- Aggancio: 3287 → 2880, 3932 → 4378 e 1300 → 653, su una finestra alta 768 px.
- Mega-menu e mobile a 375 px funzionano.
- `pnpm build` termina senza errori.
- Attenzione: il pannello browser integrato rallenta requestAnimationFrame. Fluidità e tempi dell'intro vanno giudicati in un browser vero.

## Da fare o da verificare
- Provare l'aggancio su un iPhone vero: lo snap di ScrollTrigger gestisce a modo suo il dito sullo schermo e lo scroll inerziale.
- Le immagini di mega-menu e card sono segnaposto ("Immagine da sostituire").
- I link delle policy nel footer sono vuoti.
- Si potrebbe portare i contenuti su Storyblok come negli altri progetti. Componenti e nomi sono già pronti per `app/storyblok`.
- Se serve il deploy su Cloudflare, il preset di Nitro va deciso con Roberto. Oggi la build è node-server, come borgorota.
- Il JS di three.js pesa circa 1 MB (356 kB compressi). È già caricato dinamicamente solo nel browser.
