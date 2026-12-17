import { homedir } from 'os'
import { join } from 'path'
import { readdirSync } from 'fs'

const iconsDir = './app/assets/icons'
const iconAliases = Object.fromEntries(
  readdirSync(iconsDir).filter(f => f.endsWith('.svg')).map(f => [f.slice(0, -4), `gotham:${f.slice(0, -4)}`])
)

export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  css: [
    "~/assets/scss/main.scss",
  ],
  // componenti in app/components/System e app/components/Body senza prefisso di cartella,
  // con gli stessi nomi che avrebbero in app/storyblok negli altri progetti (MainHeader, BodyCols…)
  components: [
    { path: '~/components', pathPrefix: false },
  ],
  vite: {
    css: {
      preprocessorOptions: {
        scss: {
          additionalData: '@use "~/assets/scss/vars.scss" as *;',
        },
      },
    },
    optimizeDeps: {
      include: [
        'gsap',
        'three',
        'postprocessing',
        'n8ao',
      ]
    },
  },
  modules: [
    "@nuxt/icon",
    "@nuxt/fonts",
  ],
  fonts: {
    defaults: { subsets: ['latin'] },
    families: [
      { name: 'Reddit Sans', provider: 'google', weights: [300, 400, 700], preload: true },
      { name: 'IBM Plex Mono', provider: 'google', weights: [400], preload: true },
    ],
  },
  icon: {
    customCollections: [
      {
        prefix: 'gotham',
        dir: iconsDir
      }
    ],
    aliases: iconAliases,
  },
  app: {
    head: {
      htmlAttrs: { lang: 'it' },
      charset: 'utf-8',
      viewport: 'width=device-width, initial-scale=1',
      title: 'Erresei — Strutturati per essere flessibili',
    }
  },
  devtools: { enabled: false },
  devServer: {
    https: {
      key: join(homedir(), '.certs/localhost-key.pem'),
      cert: join(homedir(), '.certs/localhost.pem'),
    },
  },
})
