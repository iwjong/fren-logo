import { defineConfig } from 'vite';
import { config } from './src/config.js';
import { inlineLogo } from './scripts/inline-logo.mjs';

export default defineConfig({
  base: './',
  plugins: [{
    name: 'fren-static-fallback',
    transformIndexHtml(html) {
      return html.replaceAll('__FREN_BACKGROUND__', config.background)
        .replace('__FREN_SVG__', inlineLogo());
    },
  }],
});
