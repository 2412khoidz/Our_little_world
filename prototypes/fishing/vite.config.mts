import { defineConfig } from 'vite';

// The prototype uses its own server, without the world's LAN relay or save file.
export default defineConfig({
  server: { host: '127.0.0.1' },
  appType: 'mpa',
  optimizeDeps: { noDiscovery: true },
});
