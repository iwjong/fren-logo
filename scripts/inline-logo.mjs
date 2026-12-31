import { readFileSync } from 'node:fs';
import { config } from '../src/config.js';

// shortcut: inlines the supplied single fill class; update this conversion for a replacement SVG with different styles.
export function inlineLogo() {
  return readFileSync(new URL(`../public/${config.logoUrl}`, import.meta.url), 'utf8')
    .replace(/<\?xml[^>]*\?>/, '').replace(/<defs>[\s\S]*?<\/defs>/, '')
    .replaceAll('class="cls-1"', `fill="${config.fallbackColor}"`).replace(/\s(id|data-name)="[^"]*"/g, '')
    .replace(/[ \t]+$/gm, '').trim();
}
