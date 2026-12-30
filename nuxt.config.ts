export default defineNuxtConfig({
  ssr:false,
  compatibilityDate:'2025-01-01',
  css:['@fontsource/inter/latin-400.css','@fontsource/inter/latin-600.css','@fontsource/barlow-condensed/latin-700-italic.css','./style.css'],
  app:{head:{htmlAttrs:{lang:'es-MX'},title:'CRITLA | Lagartronix 2027'}}
})
