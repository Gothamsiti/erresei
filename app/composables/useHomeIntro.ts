import { gsap } from 'gsap';
import { INTRO_FRAME } from './useScrollStops';

interface IntroScene {
    setPop: (scale: number, alpha: number) => void;
}

// Apertura automatica, con la pagina bloccata in alto:
// 1) dopo 0,35 s l'esagono rosso compare frontale con un piccolo rimbalzo (0,95 s) e una dissolvenza
// 2) senza pausa: la sfera parte mentre il rimbalzo si assesta (i fotogrammi 1-29 non hanno tessere, ~0,3 s),
//    così i primi esagoni arrivano quando il rosso si ferma
// 3) in 2,8 s la sfera si compone (fotogrammi 1 → 92): le tessere entrano a stagger dalle più vicine al rosso verso l'esterno mentre la camera arretra e gira di 40°
export function useHomeIntro() {
    const frameStart = ref(0);    // istante in cui partono i fotogrammi: da lì cresce l'onda della sfera

    const lock = (on: boolean) => { document.documentElement.style.overflow = on ? 'hidden' : ''; };

    function run(scene: IntroScene, frame: { f: number }, onDone: () => void) {
        if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
        if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
            scene.setPop(1, 1);
            frame.f = INTRO_FRAME;
            frameStart.value = performance.now() - 1e5;
            onDone();
            return null;
        }
        lock(true);
        scrollTo(0, 0);
        frame.f = 1;
        const pop = { s: .6, a: 0 };
        scene.setPop(pop.s, pop.a);
        const apply = () => scene.setPop(pop.s, pop.a);
        const tl = gsap.timeline({ delay: .35 });
        tl.to(pop, { s: 1, duration: .95, ease: 'back.out(1.70158)', onUpdate: apply }, 0)
          .to(pop, { a: 1, duration: .95 / 1.6, ease: 'power2.out', onUpdate: apply }, 0)
          .to(frame, {
              f: INTRO_FRAME, duration: 2.8, ease: 'power2.out',
              onStart: () => { frameStart.value = performance.now(); },
          }, .6)
          .call(() => { lock(false); scrollTo(0, 0); onDone(); });
        return tl;
    }

    return { run, frameStart };
}
