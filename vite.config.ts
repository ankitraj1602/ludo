import { readFileSync } from 'node:fs';
import { defineConfig } from 'vitest/config';

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

export default defineConfig({
  // The app knows its own version, to say it when it reports an error.
  define: { __APP_VERSION__: JSON.stringify(version) },
  // Relative base so the static build works from any path (GitHub Pages, Cloudflare Pages, a zip).
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
  test: { include: ['src/**/*.test.ts', 'server/**/*.test.ts'] },
});
