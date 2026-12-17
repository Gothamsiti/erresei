import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

// La home è una sequenza di "soste". Ogni sezione (componente ScrollStop) dichiara:
//   f  il fotogramma dell'animazione su cui si ferma
//   t  la lunghezza della transizione che ci arriva, in altezze di schermo
//   h  la lunghezza della sosta, in altezze di schermo
//   on (opz.) a che frazione della transizione entrano i testi (default: 1/4 di schermo prima della sosta)
//   keep (opz.) i testi restano anche oltre la fine della sosta (ultima sezione)
// Da queste misure costruiamo una timeline GSAP legata allo scroll (scrub) che porta il fotogramma
// da una sosta all'altra, un ScrollTrigger per i testi di ogni sezione e l'aggancio automatico.

export interface Stop {
    el: HTMLElement;
    id: string;
    f: number;
    t: number;
    h: number;
    on?: number;
    keep?: boolean;
}
export interface Mark {
    a: number;    // inizio della transizione (px di scroll)
    b: number;    // inizio della sosta
    e: number;    // fine della sosta
    o: number;    // entrata dei testi
    f0: number;
    f1: number;
    keep: boolean;
    fx: HTMLElement[];
}

export const INTRO_FRAME = 92;
export const LAST_FRAME = 387;
// quanto prima della fine della sosta escono i testi, in altezze di schermo
const TEXT_EXIT = .15;
// attesa prima dell'aggancio alla sosta più vicina, in secondi
const SNAP_DELAY = 1;

// stato di modulo: esiste solo nel browser (le sezioni si registrano in onMounted)
const stops: Stop[] = [];
let marks: Mark[] = [];
const frame = { f: 1 };        // fotogramma corrente, letto dalla scena a ogni tick
let triggers: ScrollTrigger[] = [];
let started = false;

const sst = (a: number, b: number, x: number) => {
    x = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return x * x * (3 - 2 * x);
};
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function register(stop: Stop) {
    stops.push(stop);
}
function unregister(el: HTMLElement) {
    const i = stops.findIndex(s => s.el === el);
    if (i >= 0) stops.splice(i, 1);
}

// altezze delle sezioni e posizioni delle soste: va rifatto a ogni resize (refreshInit di ScrollTrigger)
function layout() {
    const vh = innerHeight;
    stops.sort((p, q) => p.el.compareDocumentPosition(q.el) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1);
    stops.forEach(s => { s.el.style.height = (s.t + s.h) * vh + 'px'; });
    let prev = INTRO_FRAME;
    marks = stops.map(s => {
        const a = s.el.getBoundingClientRect().top + scrollY;
        const b = a + s.t * vh;
        const m: Mark = {
            a, b, e: b + s.h * vh,
            o: s.on != null ? a + (b - a) * s.on : b - vh * .25,
            f0: prev, f1: s.f, keep: !!s.keep,
            fx: [...s.el.querySelectorAll<HTMLElement>('.fx')],
        };
        prev = s.f;
        return m;
    });
}

// ampiezza dell'onda di sosta in base alla posizione: piena finché ci sono i testi,
// cala da quando escono fino a un terzo della transizione successiva, risale nella seconda parte della transizione d'arrivo
function idleAt(y: number) {
    if (!marks.length) return 1;
    const vh = innerHeight;
    let w = 0;
    marks.forEach((m, i) => {
        if (y < m.a) return;
        let c: number;
        if (y < m.b) c = sst(m.a + (m.b - m.a) * .4, m.b, y);
        else if (m.keep) c = 1;
        else {
            const n = marks[i + 1], len = n ? n.b - n.a : vh;
            c = 1 - sst(m.e - vh * TEXT_EXIT, m.e + len * .35, y);
        }
        w = Math.max(w, c);
    });
    return w;
}

// punto più vicino a y in cui una sezione è in sosta con i testi visibili; y stesso se ci siamo già
function nearestRest(y: number) {
    const vh = innerHeight;
    if (marks.some(m => y >= m.b - 2 && y <= (m.keep ? Infinity : m.e - vh * .2))) return y;
    const targets = marks.map(m => {
        const lo = m.b + Math.min(vh * .3, (m.e - m.b) * .3);
        const hi = m.keep ? lo : Math.max(lo, m.e - vh * .25);
        return Math.max(lo, Math.min(hi, y));
    });
    return targets.reduce((best, v) => Math.abs(v - y) < Math.abs(best - y) ? v : best, y + Infinity);
}

function setFx(m: Mark, on: boolean, past: boolean) {
    m.fx.forEach(el => {
        el.classList.toggle('on', on);
        el.classList.toggle('past', past);
    });
}

// parte alla fine dell'intro: da qui lo scroll guida il fotogramma
function start() {
    if (started || !stops.length) return;
    started = true;
    ScrollTrigger.addEventListener('refreshInit', layout);
    layout();

    const tl = gsap.timeline();
    let prev = INTRO_FRAME;
    for (const s of stops) {
        tl.fromTo(frame, { f: prev }, { f: s.f, duration: s.t, ease: 'power2.inOut', immediateRender: false });
        tl.to({}, { duration: s.h });
        prev = s.f;
    }

    const span = (self: ScrollTrigger) => self.end - self.start;
    triggers.push(ScrollTrigger.create({
        start: () => marks[0]!.a,
        end: () => marks[marks.length - 1]!.e,
        animation: tl,
        scrub: true,
        snap: {
            snapTo: (progress: number, self?: ScrollTrigger) => {
                if (!self) return progress;
                const y = self.start + progress * span(self);
                return (nearestRest(y) - self.start) / span(self);
            },
            delay: SNAP_DELAY,
            duration: reducedMotion() ? 0 : { min: .8, max: 1.5 },
            ease: 'power2.inOut',
            inertia: false,
        },
    }));

    marks.forEach((_, i) => {
        triggers.push(ScrollTrigger.create({
            start: () => marks[i]!.o,
            end: () => marks[i]!.keep ? ScrollTrigger.maxScroll(window) + 1 : marks[i]!.e - innerHeight * TEXT_EXIT,
            onToggle: self => setFx(marks[i]!, self.isActive, !marks[i]!.keep && !self.isActive && self.progress >= 1),
        }));
    });
    ScrollTrigger.refresh();
}

function stop() {
    triggers.forEach(t => t.kill());
    triggers = [];
    ScrollTrigger.removeEventListener('refreshInit', layout);
    started = false;
}

// ancore: portano all'inizio della sosta della sezione, o al footer
function goTo(id: string) {
    const k = stops.findIndex(s => s.id === id);
    const el = document.getElementById(id);
    const top = k >= 0 ? marks[k]!.b + 2 : (el ? el.getBoundingClientRect().top + scrollY : 0);
    scrollTo({ top, behavior: reducedMotion() ? 'auto' : 'smooth' });
}

export const useScrollStops = () => ({
    frame,
    register,
    unregister,
    layout,
    idleAt,
    start,
    stop,
    goTo,
    isStarted: () => started,
});
