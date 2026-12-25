import tailwindcss from '@tailwindcss/vite'

export default defineNuxtConfig({
  compatibilityDate: '2024-11-01',
  future: {
    compatibilityVersion: 4,
  },
  devtools: { enabled: true },
  app: {
    head: {
      title: 'minimal list',
      meta: [
        { name: 'description', content: 'a minimalist space for your notes and recordings. built to keep you focused.' },
        { name: 'theme-color', content: '#1e2939' },
        { property: 'og:title', content: 'minimal list' },
        { property: 'og:description', content: 'a minimalist note-taking app with rich text editing, voice recording and reminders' },
        { property: 'og:type', content: 'website' },
        { property: 'og:url', content: 'https://minimal-list.evrouin.com' },
        { property: 'og:image', content: 'https://minimal-list.evrouin.com/og.png' },
        { property: 'og:image:width', content: '1200' },
        { property: 'og:image:height', content: '630' },
        { property: 'og:image:alt', content: 'minimal list' },
        { name: 'twitter:card', content: 'summary_large_image' },
        { name: 'twitter:image', content: 'https://minimal-list.evrouin.com/og.png' },
        { name: 'twitter:title', content: 'minimal list' },
        { name: 'twitter:description', content: 'a minimalist note-taking app with rich text editing, voice recording and reminders' },
      ],
      link: [
        { rel: 'canonical', href: 'https://minimal-list.evrouin.com' },
        { rel: 'icon', href: '/favicon.ico', sizes: '16x16 32x32 48x48' },
        { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' },
        { rel: 'icon', type: 'image/png', sizes: '32x32', href: '/favicon-32.png' },
        { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' },
      ],
      script: [
        {
          innerHTML:
            "(function(){var p=localStorage.getItem('theme'),t=p==='light'?'light':p==='system'&&window.matchMedia&&matchMedia('(prefers-color-scheme: light)').matches?'light':'dark';document.documentElement.setAttribute('data-theme',t);document.querySelector('meta[name=theme-color]')?.setAttribute('content',t==='light'?'#f1f3f4':'#1e2939')})()",
          tagPosition: 'head',
        },
        { src: 'https://www.googletagmanager.com/gtag/js?id=G-JHQMQRX3QT', async: true },
        {
          innerHTML:
            "window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config','G-JHQMQRX3QT')",
        },
      ],
    },
  },
  modules: ['@nuxt/icon', '@nuxt/eslint', '@pinia/nuxt', '@nuxt/fonts'],
  fonts: {
    defaults: {
      weights: [400, 500, 700],
      styles: ['normal', 'italic'],
    },
  },
  icon: {
    clientBundle: {
      scan: true,
    },
    serverBundle: {
      collections: ['uil', 'logos'],
    },
  },
  css: ['~/assets/css/main.css'],
  vite: {
    plugins: [tailwindcss()],
    optimizeDeps: {
      include: [
        'vue3-google-login',
        '@tiptap/vue-3',
        '@tiptap/starter-kit',
        '@tiptap/extension-placeholder',
        '@tiptap/extension-task-list',
        '@tiptap/extension-task-item',
        'cropperjs',
      ],
    },
  },
  ssr: false,
  spaLoadingTemplate: true,
  routeRules: {
    '/**': {
      headers: {
        'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
        'Cache-Control': 'no-cache, no-store, must-revalidate',
      },
    },
    '/_nuxt/**': {
      headers: {
        'Cache-Control': 'public, max-age=31536000, immutable',
      },
    },
    '/_fonts/**': {
      headers: {
        'Cache-Control': 'public, max-age=31536000, immutable',
      },
    },
    '/favicon.ico': {
      headers: {
        'Cache-Control': 'public, max-age=604800',
      },
    },
    '/favicon.svg': {
      headers: {
        'Cache-Control': 'public, max-age=604800',
      },
    },
    '/favicon-32.png': {
      headers: {
        'Cache-Control': 'public, max-age=604800',
      },
    },
    '/apple-touch-icon.png': {
      headers: {
        'Cache-Control': 'public, max-age=604800',
      },
    },
    '/icon-192.png': {
      headers: {
        'Cache-Control': 'public, max-age=604800',
      },
    },
    '/icon-512.png': {
      headers: {
        'Cache-Control': 'public, max-age=604800',
      },
    },
    '/icon-maskable-512.png': {
      headers: {
        'Cache-Control': 'public, max-age=604800',
      },
    },
    '/og.png': {
      headers: {
        'Cache-Control': 'public, max-age=604800',
      },
    },
  },
  runtimeConfig: {
    public: {
      authApiBase: process.env.AUTH_API_BASE || 'http://localhost:8000/api/auth',
      googleClientId: process.env.NUXT_PUBLIC_GOOGLE_CLIENT_ID || '',
      maintenanceMode: process.env.NUXT_PUBLIC_MAINTENANCE_MODE === 'true',
      cdnUrl: process.env.NUXT_PUBLIC_CDN_URL || '',
      cdnFallbackUrl: process.env.NUXT_PUBLIC_CDN_FALLBACK_URL || '',
      hmacKey: process.env.NUXT_PUBLIC_HMAC_KEY || '',
      encryptionKey: process.env.NUXT_PUBLIC_ENCRYPTION_KEY || '',
    },
  },
})
