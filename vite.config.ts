import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig(({ mode }) => ({
  plugins: [react()],
  optimizeDeps: { include: ['imagetracerjs', 'three/addons/loaders/GLTFLoader.js'] },
  base: mode === 'gallery' ? '/assets/gallery/neon-sign-studio/' : './',
  server: { port: 5173, watch: { ignored: ['**/portfolio/**', '**/qa/**', '**/engine-dist/**'] } },
  build: {
    rollupOptions: { output: { manualChunks: { three: ['three'], fonts: ['opentype.js'] } } },
  },
}));
