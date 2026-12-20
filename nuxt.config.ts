// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: false },
  modules: ['@nuxt/ui'],
  css: ['~/assets/css/main.css'],

  app: {
    head: {
      meta: [
        { name: 'color-scheme', content: 'light dark' },
        {
          name: 'description',
          content:
            'Real-time KristaTech (KRISTA) v2.6.0.0 (Proto 71013) blockchain explorer: KTIP-0016 Model D (10-seat 5 Coin-Lock + 5 Free Entry • 45/35/20 @ #200 with M < 25 LLMQ ramp-in), KTIP-0015 rewarddb accrued ledger, KTIP-0013 Shared MN P2P marketplace, OP_RETURN KTBRN zero-UTXO burns, ADAM_MN_COORD_V6, KTDIP3 & 2/3 BFT dynamic LLMQ (4/5–11/15), BIP324 P2P v2, BIP330 Erlay, BIP352 Silent Payments, SegWit/Taproot & MESCAL v2 smart contracts.'
        }
      ],
      link: [{ rel: 'icon', type: 'image/x-icon', href: '/favicon.ico?v=2' }]
    }
  },

  server: {
    allowedHosts: ['explorer.kristalteknoloji.com']
  },

  devServer: {
    port: 27799,
    host: '127.0.0.1'
  },

  runtimeConfig: {
    rpcHost: process.env.NUXT_RPC_HOST || '127.0.0.1',
    rpcPort: process.env.NUXT_RPC_PORT || '27979',
    rpcCookiePath: process.env.NUXT_RPC_COOKIE_PATH || '',
    rpcUser: process.env.NUXT_RPC_USER || '',
    rpcPassword: process.env.NUXT_RPC_PASSWORD || '',
    enableTxBroadcast: process.env.NUXT_ENABLE_TX_BROADCAST || 'false',
    apiCorsOrigin: process.env.NUXT_API_CORS_ORIGIN || '*'
  }
})
