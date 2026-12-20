import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // Ruta relativa: el mismo build funciona en local (localhost)
  // y publicado en GitHub Pages bajo /nexo-crm/ sin dar 404 en los assets.
  base: './',
  plugins: [react()],
});
