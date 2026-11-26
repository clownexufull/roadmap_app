import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './', // относительные пути: приложение открывается из файла, а не с сервера
  plugins: [react()],
});
