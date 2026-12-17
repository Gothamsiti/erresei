import { gsap } from 'gsap';
import { LAST_FRAME } from './useScrollStops';

// Scena three.js degli esagoni (app/webgl/erreseiScene.js), guidata da GSAP:
// a ogni tick del ticker legge il fotogramma corrente, calcola l'ampiezza dell'onda di sosta,
// aggiorna il velo chiaro dietro il titolo e il fondo bordeaux, e disegna.
const sst = (a: number, b: number, x: number) => {
    x = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return x * x * (3 - 2 * x);
};

export function useErreseiScene() {
    const ready = ref(false);
    let S: any = null;
    let tick: ((time: number, delta: number) => void) | null = null;
    let onResize: (() => void) | null = null;

    async function mount(opts: {
        canvas: HTMLCanvasElement;
        veil?: HTMLElement | null;
        bord?: HTMLElement | null;
        frame: { f: number };
        idleWeight: () => number;    // 0..1: intro e posizione di scroll
        leafIn?: () => number | null;  // 0..1: entrata delle foglie di sostenibilità legata allo scroll (null = dai fotogrammi)
    }) {
        const { createScene } = await import('~/webgl/erreseiScene.js');
        const small = matchMedia('(max-width:700px),(pointer:coarse)').matches;
        const sceneOpts = small ? { pr: Math.min(1.5, devicePixelRatio || 1), shadowSize: 512, quality: 'Medium' } : {};
        S = await createScene(opts.canvas, sceneOpts);
        if (import.meta.dev) (window as any).S = S;
        const size = () => S.resize(opts.canvas.clientWidth, opts.canvas.clientHeight);
        size();
        // anche qui: il ridimensionamento svuota il canvas (su mobile succede scorrendo, quando la barra degli indirizzi si chiude)
        onResize = () => { size(); S.render(true); };
        addEventListener('resize', onResize);

        const RM = matchMedia('(prefers-reduced-motion: reduce)');
        // risoluzione adattiva: se i fotogrammi disegnati superano ~21 ms, abbasso la densità di pixel (fino a 1)
        let lastDraw = 0, slow = 0, drawn = 0, idleT = 0;
        const prMin = 1;

        tick = (time, delta) => {
            const cur = Math.max(1, Math.min(LAST_FRAME, opts.frame.f));
            idleT += Math.min(.1, delta / 1000);    // il tempo dell'onda scorre sempre
            const w = RM.matches ? 0 : opts.idleWeight();
            if (opts.veil) opts.veil.style.opacity = (sst(40, 92, cur) * (1 - sst(98, 130, cur))).toFixed(3);
            if (opts.bord) opts.bord.style.opacity = String(Math.max(0, Math.min(1, (cur - 372) / 14)));
            if (opts.leafIn) S.setLeafIn(opts.leafIn());
            S.setFrame(cur, idleT, w);
            const did = S.render();
            const t = time * 1000;
            if (did && lastDraw && !document.hidden) {
                const dt = t - lastDraw;
                if (dt < 200) { drawn++; if (dt > 21) slow++; }
                if (drawn >= 40) {
                    // cambiare la densità ridimensiona il canvas e lo svuota: ridisegno subito, se no per un fotogramma si vede il fondo
                    if (slow > 24 && S.P.pr > prMin) { S.setPR(Math.max(prMin, S.P.pr - .25)); S.render(true); }
                    drawn = 0; slow = 0;
                }
            }
            lastDraw = did ? t : 0;
        };
        S.setFrame(1);
        S.render(true);
        ready.value = true;
        gsap.ticker.add(tick);
        return S;
    }

    function unmount() {
        if (tick) gsap.ticker.remove(tick);
        if (onResize) removeEventListener('resize', onResize);
        // dispose() non libera il contesto WebGL: senza forceContextLoss ogni ricarica a caldo (HMR) ne lascia uno vivo
        S?.renderer?.dispose?.();
        S?.renderer?.forceContextLoss?.();
        S = null;
    }

    return { mount, unmount, ready };
}
