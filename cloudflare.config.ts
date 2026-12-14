import { defineConfig } from 'cf/config';

export default defineConfig({
  worker: {
    name: 'flame-xiangqi-3d',
    compatibilityDate: '2026-12-14',
    assets: {
      notFoundHandling: 'single-page-application',
    },
    domains: ['xiangqi.chatwithai.icu'],
  },
});
