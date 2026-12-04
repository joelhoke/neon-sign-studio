import { defineConfig } from 'vite';
export default defineConfig({
  publicDir: false,
  build: {
    outDir: 'engine-dist',
    lib: { entry: 'src/gallery.ts', formats: ['es'], fileName: () => 'neon-engine.js' },
    minify: true,
    chunkSizeWarningLimit: 1300,
  },
});
