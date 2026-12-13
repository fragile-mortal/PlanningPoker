import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

const outputDirectory = fileURLToPath(new URL('../Planning Poker/wwwroot', import.meta.url));

export default defineConfig({
  plugins: [react()],
  build: {
    outDir: outputDirectory,
    emptyOutDir: false,
    rollupOptions: {
      output: {
        entryFileNames: 'assets/sprint-club.js',
        chunkFileNames: 'assets/[name].js',
        assetFileNames: 'assets/sprint-club.[ext]',
      },
    },
  },
});