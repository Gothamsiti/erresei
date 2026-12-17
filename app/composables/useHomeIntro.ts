import { gsap } from 'gsap';
import { INTRO_FRAME } from './useScrollStops';

interface IntroScene {
    setPop: (scale: number, alpha: number) => void;
    mainOutline: () => number[][];   // 6 spigoli a schermo (px) della tessera rossa a scala piena
}

const PRE_MIN = .9;   // il preloader gira almeno così (s dal caricamento), anche se la scena è già pronta
export const PRE_ROUND = .09;   // raggio degli angoli del preloader, in raggi dell'esagono (come lo smusso della tessera)

// esagono del preloader: vertici a punta in alto, raggio 1, centrato in 0
export const HEX_PTS = Array.from({ length: 6 }, (_, k) => { const a = Math.PI / 2 + k * Math.PI / 3; return [Math.cos(a), Math.sin(a)]; });

// tracciato SVG di un poligono con gli angoli arrotondati: ogni spigolo diventa una curva tra i due punti a distanza r lungo i lati
export function roundedPath(pts: number[][], r = PRE_ROUND) {
    const n = pts.length, f = (v: number) => v.toFixed(4);
    const at = (a: number[], b: number[]) => { const l = Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!), t = Math.min(.5, r / l); return [a[0]! + (b[0]! - a[0]!) * t, a[1]! + (b[1]! - a[1]!) * t]; };
    let d = '';
    for (let i = 0; i < n; i++) {
        const P = pts[i]!, A = at(P, pts[(i + n - 1) % n]!), B = at(P, pts[(i + 1) % n]!);
        d += `${i ? 'L' : 'M'}${f(A[0]!)},${f(A[1]!)}Q${f(P[0]!)},${f(P[1]!)} ${f(B[0]!)},${f(B[1]!)}`;
    }
    return d + 'Z';
}

// Apertura automatica, con la pagina bloccata in alto:
// 0) preloader 2D (HomeStage .pre): contorno rosso dell'esagono con un tratto che gira, finché la scena non è pronta
// 1) il tratto si allunga fino a chiudere il contorno, che si aggancia ai vertici esatti della tessera 3D (0,55 s)
// 2) l'esagono si riempie di rosso dal centro (0,4 s), poi il pieno 2D sfuma e sotto compare il vetro 3D
//    con un piccolo rimbalzo, mentre il contorno si allarga e svanisce come un'onda
// 3) senza pausa la sfera si compone in 2,8 s (fotogrammi 1 → 92): le tessere entrano a stagger dalle più vicine al rosso
//    verso l'esterno mentre la camera arretra e gira di 40°
export function useHomeIntro() {
    const frameStart = ref(0);    // istante in cui partono i fotogrammi: da lì cresce l'onda della sfera

    const lock = (on: boolean) => { document.documentElement.style.overflow = on ? 'hidden' : ''; };

    function run(scene: IntroScene, frame: { f: number }, onDone: () => void, pre?: SVGSVGElement | null) {
        if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
        if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
            pre?.remove();
            scene.setPop(1, 1);
            frame.f = INTRO_FRAME;
            frameStart.value = performance.now() - 1e5;
            onDone();
            return null;
        }
        lock(true);
        scrollTo(0, 0);
        frame.f = 1;
        const pop = { s: .9, a: 0 };
        scene.setPop(pop.s, pop.a);
        const apply = () => scene.setPop(pop.s, pop.a);

        const tl = gsap.timeline({ delay: Math.max(0, PRE_MIN - performance.now() / 1000) });
        let t = 0;
        if (pre) {
            const [base, fill, ring] = [...pre.querySelectorAll('path')] as SVGPathElement[];
            // dai px dello schermo alle unità del preloader: centro del palco, 1 = raggio (15% dell'altezza)
            const W = pre.parentElement!.clientWidth, H = pre.parentElement!.clientHeight, u = .15 * H;
            const from = HEX_PTS;
            const raw = scene.mainOutline().map(([x, y]) => [(x! - W / 2) / u, (y! - H / 2) / u]);
            // stesso ordine dei vertici del preloader (il più vicino a ciascuno), se no nel passaggio i lati si incrociano
            const to = from.map(p => raw.reduce((b, q) => Math.hypot(q[0]! - p[0]!, q[1]! - p[1]!) < Math.hypot(b[0]! - p[0]!, b[1]! - p[1]!) ? q : b));
            const shape = { k: 0 };
            const morph = () => {
                const d = roundedPath(from.map((p, i) => [p[0]! + (to[i]![0]! - p[0]!) * shape.k, p[1]! + (to[i]![1]! - p[1]!) * shape.k]));
                [base, fill, ring].forEach(el => el!.setAttribute('d', d));
            };
            // il tratto che gira: fermo l'animazione CSS dov'è e da lì lo allungo fino a chiudere il contorno
            const cs = getComputedStyle(ring!);
            const dash = { len: parseFloat(cs.strokeDasharray) || .2, off: parseFloat(cs.strokeDashoffset) || 0 };
            const setDash = () => { ring!.style.strokeDasharray = `${dash.len} ${Math.max(0, 1 - dash.len)}`; ring!.style.strokeDashoffset = String(dash.off); };
            tl.call(() => { ring!.style.animation = 'none'; setDash(); }, [], 0)
              .to(dash, { len: 1, off: dash.off - .35, duration: .55, ease: 'power2.inOut', onUpdate: setDash }, 0)
              .to(shape, { k: 1, duration: .55, ease: 'power2.inOut', onUpdate: morph }, 0)
              .to(base!, { opacity: 0, duration: .4 }, .15)
              .fromTo(fill!, { scale: 0, opacity: 1, svgOrigin: '0 0' }, { scale: 1, duration: .4, ease: 'power3.in' }, .45)
              // cambio di mano: il pieno 2D sfuma sul vetro 3D, il contorno si allarga e svanisce
              .to(fill!, { opacity: 0, duration: .5, ease: 'power1.out' }, .85)
              .to(ring!, { scale: 1.35, opacity: 0, svgOrigin: '0 0', duration: .8, ease: 'power3.out' }, .85)
              .set(pre, { display: 'none' }, 1.7);
            t = .85;
        }
        tl.to(pop, { s: 1, duration: .8, ease: 'back.out(1.7)', onUpdate: apply }, t)
          .to(pop, { a: 1, duration: .3, ease: 'power2.out', onUpdate: apply }, t)
          .to(frame, {
              f: INTRO_FRAME, duration: 2.8, ease: 'power2.out',
              onStart: () => { frameStart.value = performance.now(); },
          }, t + .3)
          .call(() => { lock(false); scrollTo(0, 0); onDone(); });
        return tl;
    }

    return { run, frameStart };
}
