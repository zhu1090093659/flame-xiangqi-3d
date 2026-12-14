import { bindings, defineConfig } from 'cf/config';

export default defineConfig({
  worker: {
    name: 'flame-xiangqi-3d',
    compatibilityDate: '2026-12-14',
    compatibilityFlags: ['nodejs_compat'],
    entrypoint: 'worker/index.ts',
    observability: {
      enabled: true,
      headSamplingRate: 1,
    },
    assets: {
      notFoundHandling: 'single-page-application',
      runWorkerFirst: ['/api/*'],
    },
    domains: ['xiangqi.chatwithai.icu'],
    env: {
      DB: bindings.d1({
        id: '01e908a2-db46-454b-87d6-ba7262bc0dfb',
        name: 'flame-xiangqi-db',
      }),
      ASSETS: bindings.assets(),
      ADMIN_TOKEN: bindings.secret(),
    },
  },
});
