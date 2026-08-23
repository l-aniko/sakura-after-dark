import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// GitHub Pages project-site base path — the deployed app lives at
// https://l-aniko.github.io/sakura-after-dark/, not the domain root, so every asset
// (JS/CSS chunks, and anything referencing import.meta.env.BASE_URL, e.g. the /data/*.json
// fetches) needs this prefix. `npm run dev` is unaffected: Vite serves the dev server under
// the same base path locally too, and BASE_URL resolves to '/' only when `base` is unset —
// setting it explicitly keeps dev and the deployed build using the identical path shape.
export default defineConfig({
  base: '/sakura-after-dark/',
  plugins: [react()],
});
