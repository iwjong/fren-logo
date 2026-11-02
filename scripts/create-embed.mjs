import { readFile, writeFile } from 'node:fs/promises';
import { config } from '../src/config.js';
import { inlineLogo } from './inline-logo.mjs';

const svg = inlineLogo();
const template = await readFile('integration/squarespace-embed.template.html', 'utf8');
await writeFile('squarespace-embed.html', template.replaceAll('__FREN_BACKGROUND__', config.background)
  .replace('__FREN_SVG__', svg).replace('__FREN_TIMEOUT__', String(config.readyTimeoutMs)));
console.log('Created squarespace-embed.html. Deployment and poster URLs still require replacement.');
