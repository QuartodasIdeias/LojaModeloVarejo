import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5174,
    proxy: {
      '/api': 'http://localhost:3090',
      '/media': 'http://localhost:3090',
      '/feed': 'http://localhost:3090',
      '/sitemap.xml': 'http://localhost:3090'
    }
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true
  }
});
