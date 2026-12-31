# FREN logo

Standalone FREN sculpture for a Squarespace iframe. Four letters float in a black field. Drag a letter to rotate it.

## Run

Node.js 24.

```sh
npm ci
npm run dev
```

Dev server: `http://127.0.0.1:5173/`.

```sh
npm run build
npm run preview
```

Production files are in `dist/`. Preview: `http://127.0.0.1:4173/`.

## Deploy

Pushing to `main` builds and publishes `dist/` to GitHub Pages: `https://iwjong.github.io/fren-logo/`.

## Embed

`npm run build` writes `squarespace-embed.html` from `integration/squarespace-embed.template.html`.

1. Put the scene URL in `__SCENE_URL__`.
2. Put the desktop and mobile poster URLs in `__POSTER_URL__` and `__POSTER_MOBILE_URL__`.
3. Paste the snippet into a Squarespace HTML code block.
4. Add that page's exact origin to `allowedParentOrigins` in `src/config.js`, then rebuild.

The parent shows the poster until the scene sends `fren:ready`.

## Stack

Vite, Three.js, Rapier, and three-mesh-bvh. Licenses are in `public/licenses/`.
