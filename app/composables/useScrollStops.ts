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
// scrollata secca: se in FLICK_MS si accumulano più di FLICK_PX (rotellina/trackpad) si passa alla sosta successiva/precedente.
// Un solo scatto di rotellina (~100px) o lo scroll lento del trackpad restano scroll normale
const FLICK_PX = 260;
const FLICK_MS = 220;
const BURST_GAP = 180;          // ms senza eventi wheel che chiudono una raffica (la coda d'inerzia del trackpad ne fa parte)
const SWIPE_V = 1.1;            // touch: velocità minima a fine swipe, px/ms
const SWIPE_PX = 50;
// durata del salto: secondi per altezza di schermo percorsa, con minimo e massimo (l'animazione della transizione deve vedersi)
const JUMP_PER_VH = 1.3;
const JUMP_MIN = 1.8;
const JUMP_MAX = 4;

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

// punti di sosta in ordine: cima (intro), ogni sezione con i testi visibili, fondo pagina
function restPoints() {
    const vh = innerHeight, max = ScrollTrigger.maxScroll(window);
    const pts = [0, ...marks.map(m => Math.min(max, m.b + Math.min(vh * .3, (m.e - m.b) * .3)))];
    if (max > pts[pts.length - 1]! + vh * .5) pts.push(max);
    return pts;
}

let jump: gsap.core.Tween | null = null;
function jumpFrom(y: number, dir: number) {
    const pts = restPoints();
    const gap = innerHeight * .5;   // soste più vicine di mezzo schermo hanno la stessa inquadratura: si va alla successiva
    const target = dir > 0 ? pts.find(p => p > y + gap) : [...pts].reverse().find(p => p < y - gap);
    if (target == null) return false;
    jump?.kill();
    const proxy = { y: scrollY };
    const go = () => window.scrollTo({ top: proxy.y, behavior: 'instant' as ScrollBehavior });
    if (reducedMotion()) { proxy.y = target; go(); return true; }
    const dur = Math.max(JUMP_MIN, Math.min(JUMP_MAX, Math.abs(target - scrollY) / innerHeight * JUMP_PER_VH));
    jump = gsap.to(proxy, { y: target, duration: dur, ease: 'sine.inOut', onUpdate: go, onComplete: () => { jump = null; } });
    return true;
}

// rotellina e trackpad: una raffica di eventi è un gesto; se è secca salta, e il resto della raffica (inerzia) non scorre
let bT = 0, bT0 = 0, bY = 0, bSum = 0, bFired = false;
function onWheel(e: WheelEvent) {
    if (e.ctrlKey) return;                                   // zoom del trackpad
    const now = performance.now();
    const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1);
    if (now - bT > BURST_GAP) { bT0 = now; bY = scrollY; bSum = 0; bFired = false; }
    bT = now;
    if (bFired || jump) { e.preventDefault(); return; }
    bSum += dy;
    if (now - bT0 <= FLICK_MS && Math.abs(bSum) > FLICK_PX && jumpFrom(bY, Math.sign(bSum))) { bFired = true; e.preventDefault(); }
}

// touch: swipe veloce a fine gesto
let tY = 0, tPts: { y: number; t: number }[] = [];
function onTouchStart(e: TouchEvent) {
    jump?.kill(); jump = null;
    tY = scrollY; tPts = [{ y: e.touches[0]!.clientY, t: performance.now() }];
}
function onTouchMove(e: TouchEvent) {
    if (jump) { e.preventDefault(); return; }
    tPts.push({ y: e.touches[0]!.clientY, t: performance.now() });
    if (tPts.length > 8) tPts.shift();
}
function onTouchEnd() {
    if (tPts.length < 2) return;
    const a = tPts[0]!, b = tPts[tPts.length - 1]!, now = performance.now();
    if (now - b.t > 80) return;                               // dito fermo prima di alzarlo: niente salto
    const v = (a.y - b.y) / Math.max(1, b.t - a.t), dist = Math.abs(tPts[0]!.y - b.y);
    if (Math.abs(v) > SWIPE_V && dist > SWIPE_PX) jumpFrom(tY, Math.sign(v));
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
    addEventListener('wheel', onWheel, { passive: false });
    addEventListener('touchstart', onTouchStart, { passive: true });
    addEventListener('touchmove', onTouchMove, { passive: false });
    addEventListener('touchend', onTouchEnd, { passive: true });
    ScrollTrigger.refresh();
}

function stop() {
    triggers.forEach(t => t.kill());
    triggers = [];
    jump?.kill(); jump = null;
    removeEventListener('wheel', onWheel);
    removeEventListener('touchstart', onTouchStart);
    removeEventListener('touchmove', onTouchMove);
    removeEventListener('touchend', onTouchEnd);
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
