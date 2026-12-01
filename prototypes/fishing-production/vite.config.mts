import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig(({ command }) => ({
  plugins: [react(), {
    name: 'm3g-production-graph',
    apply: 'build',
    generateBundle() {
      for (const id of this.getModuleIds()) {
        if (/[\\/](?:prototypes[\\/]fishing(?:-production)?|src[\\/]server[\\/]fishing)[\\/]/.test(id)) {
          this.error(`Fishing production bundle includes a private module: ${id}`);
        }
      }
    },
  }],
  appType: 'mpa',
  optimizeDeps: { entries: ['prototypes/fishing-production/index.html'] },
  publicDir: command === 'build' ? false : 'public',
  define: { 'import.meta.env.VITE_OLW_PRIVATE_ART': JSON.stringify(command === 'serve') },
  server: { host: '127.0.0.1', strictPort: true, port: 4401 },
  build: {
    outDir: 'dist-fishing-module',
    lib: { entry: 'src/features/fishing/FishingProductionView.tsx', formats: ['es'], fileName: 'fishing-production' },
    rollupOptions: { external: ['react', 'react/jsx-runtime', 'react-dom'] },
  },
}));
