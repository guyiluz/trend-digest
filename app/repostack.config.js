import { collection, defineConfig, z } from './repostack.js'

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'must be a date like 2026-12-07')
const key = z.string().min(1).max(200)
const time = z.string().regex(/^\d{2}:\d{2}$/, 'must be a time like 10:00')
const section = z.enum(['brief', 'card', 'mention', 'news', 'reddit', 'hn', 'alert'])

const item = z.object({
  key,
  section,
  title: z.string().max(300),
  url: z.string().max(1000).optional(),
  image: z.string().max(1000).optional(),
  imageAlt: z.string().max(300).optional(),
  meta: z.string().max(200).optional(),
  verdict: z.enum(['good', 'watch', 'warn']).optional(),
  verdictText: z.string().max(100).optional(),
  lede: z.string().max(4000).optional(),
  body: z.string().max(20000).optional(),
  facts: z.array(z.string().max(120)).max(12).optional(),
})

export default defineConfig({
  collections: {
    // One row per digest run. The row id is the date, or date-HHMM when a day has several editions.
    days: collection(
      z.object({
        date,
        time: time.optional(),
        title: z.string().max(200),
        sections: z.array(z.object({ section, heading: z.string().max(200), intro: z.string().max(2000) })).max(12),
        items: z.array(item).max(150),
      }),
    ),
    // A small row per day, so the archive loads without every day's items.
    editions: collection(z.object({ date, time: time.optional(), headline: z.string().max(300), count: z.number().int().min(0) })),
    // The reader's marks on one item: liked, to try, tried with a note, hidden.
    marks: collection(
      z.object({
        item: key,
        day: date,
        section,
        title: z.string().max(300),
        url: z.string().max(1000).optional(),
        liked: z.boolean(),
        later: z.boolean(),
        tried: z.boolean(),
        hidden: z.boolean(),
        note: z.string().max(1000),
      }),
    ),
    // Topics to follow (shown first) or mute (hidden).
    topics: collection(z.object({ name: z.string().min(1).max(60), mode: z.enum(['follow', 'mute']) })),
    // "Research this in depth" requests; the morning digest picks up open ones.
    requests: collection(
      z.object({
        item: key,
        day: date,
        title: z.string().max(300),
        url: z.string().max(1000).optional(),
        status: z.enum(['open', 'done']),
      }),
    ),
  },
})
