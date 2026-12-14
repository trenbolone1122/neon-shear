import { defineConfig } from 'vite';
import { kiln } from 'kiln-engine/vite';

export default defineConfig({
  plugins: [kiln()],
});
