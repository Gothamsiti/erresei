import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

export default defineNuxtPlugin(() => {
    gsap.registerPlugin(ScrollTrigger);
    if (import.meta.dev) Object.assign(window, { gsap, ScrollTrigger });
    // la scena gira sul ticker di GSAP: niente rallentamento automatico quando il main thread è carico
    gsap.ticker.lagSmoothing(0);
    document.fonts?.ready.then(() => ScrollTrigger.refresh());
});
