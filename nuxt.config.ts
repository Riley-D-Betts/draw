export default defineNuxtConfig({
  compatibilityDate: '2026-07-01',
  // Canvas-heavy LAN app — plain SPA keeps the drawing engine simple.
  ssr: false,
  devtools: { enabled: false },
  app: {
    head: {
      title: 'Little Artists',
      htmlAttrs: { lang: 'en' },
      meta: [
        {
          name: 'viewport',
          content:
            'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover',
        },
        { name: 'apple-mobile-web-app-capable', content: 'yes' },
        { name: 'mobile-web-app-capable', content: 'yes' },
        { name: 'theme-color', content: '#6c5ce7' },
        { name: 'description', content: 'A free, self-hosted drawing studio for kids' },
      ],
      link: [{ rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' }],
    },
  },
  css: ['~/assets/css/main.css'],
})
