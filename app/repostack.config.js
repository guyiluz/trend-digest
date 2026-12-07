import { collection, defineConfig, z } from './repostack.js'

export default defineConfig({
  collections: {
    notes: collection(z.object({ text: z.string().min(1).max(500) })),
  },
})
