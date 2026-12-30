export default defineNuxtConfig({
  ssr: false,
  ignore: [".local/**", ".snapshots/**", ".data/**"],
  modules: ['@vercel/analytics'],
  vite: {
    server: {
      fs: {
        deny: [
          ".env",
          ".env.*",
          "*.{crt,pem}",
          "**/.git/**",
          "**/.local/**",
          "**/.data/**",
          "**/.snapshots/**",
        ],
      },
    },
  },
  compatibilityDate: "2025-01-01",
  css: [
    "@fontsource/inter/latin-400.css",
    "@fontsource/inter/latin-600.css",
    "@fontsource/barlow-condensed/latin-700-italic.css",
    "./style.css",
  ],
  app: {
    head: { htmlAttrs: { lang: "es-MX" }, title: "CRITLA | Lagartronix 2027" },
  },
});