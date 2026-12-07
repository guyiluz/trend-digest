import { defineFunction } from '../app/repostack.js'

export default defineFunction({
  on: { change: 'notes' },
  run: ({ event }) => {
    console.log(`new notes: ${event.added.join(', ') || 'none'}`)
  },
})
