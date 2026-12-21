import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';

const PRODUCTION_SITE_URL = 'https://varxopdf.netlify.app';
const isPreviewBuild =
  process.env.SITE_ENV === 'preview' ||
  (Boolean(process.env.CONTEXT) && process.env.CONTEXT !== 'production');

/**
 * Ensures deploy previews and branch deploys emit strict noindex safeguards
 * without affecting the production canonical build.
 */
function previewNoIndexIntegration() {
  return {
    name: 'varxo-preview-noindex',
    hooks: {
      'astro:build:done': async ({ dir }) => {
        if (!isPreviewBuild) return;
        const outDir = fileURLToPath(dir);
        await writeFile(
          join(outDir, 'robots.txt'),
          '# Non-production preview build\nUser-agent: *\nDisallow: /\n',
          'utf8',
        );
        await writeFile(
          join(outDir, '_headers'),
          '/*\n  X-Robots-Tag: noindex, nofollow\n',
          'utf8',
        );
      },
    },
  };
}

export default defineConfig({
  site: PRODUCTION_SITE_URL,
  output: 'static',
  trailingSlash: 'always',
  compressHTML: true,
  build: {
    inlineStylesheets: 'auto',
  },
  integrations: [
    react(),
    sitemap({
      filter: (page) => !page.includes('/404'),
      changefreq: 'weekly',
      priority: 0.7,
    }),
    previewNoIndexIntegration(),
  ],
  vite: {
    plugins: [tailwindcss()],
  },
});
