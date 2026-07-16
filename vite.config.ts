import { defineConfig } from 'vite';

// Dev server + build config. Port mirrors the titanfall-fps convention and the
// name registered in .claude/launch.json so the Browser-pane preview tool can
// start it by name.
export default defineConfig({
  // GitHub Pages serves this project from /tabletop-tower-defense/, not the domain root, so every
  // asset URL needs that prefix. Vite only applies `base` to the production build; the dev server
  // still runs at /, unaffected.
  base: '/tabletop-tower-defense/',
  server: {
    port: process.env.PORT ? parseInt(process.env.PORT) : 3000,
    open: false,
    // Bind to all interfaces (not just localhost) so the dev server is reachable from other
    // devices on the LAN — e.g. a phone for mobile testing.
    host: true,
  },
  build: {
    target: 'es2020',
    sourcemap: true,
  },
});
