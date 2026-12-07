// Turns one digest page (the HTML the morning routine writes) into a `days` row.
// The pages follow one fixed template, so plain string matching is enough.

const decode = (text) =>
  text
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')

export const stripTags = (html) => decode(html.replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim()

const first = (html, pattern) => html.match(pattern)?.[1]
const attr = (tag, name) => (tag ? first(tag, new RegExp(`${name}="([^"]*)"`)) : undefined)
const tidy = (html) => html.replace(/\n\s+/g, '\n').trim()
const clip = (text, max) => (text.length > max ? `${text.slice(0, max - 1)}…` : text)

export const keyFor = (url, fallback) => {
  if (url) {
    const gh = url.match(/^https:\/\/github\.com\/([^/?#]+)\/([^/?#]+)\/?$/)
    if (gh) return `gh:${gh[1]}/${gh[2]}`.toLowerCase()
    const reddit = url.match(/reddit\.com\/r\/[^/]+\/comments\/([a-z0-9]+)/i)
    if (reddit) return `rd:${reddit[1]}`
    const hn = url.match(/news\.ycombinator\.com\/item\?id=(\d+)/)
    if (hn) return `hn:${hn[1]}`
    return `u:${url.replace(/^https?:\/\//, '').replace(/[?#].*$/, '').replace(/\/$/, '')}`.slice(0, 200)
  }
  return fallback
}

const kindOf = (heading) => {
  if (heading.includes('לעומק')) return 'card'
  if (heading.includes('מדברים')) return 'mention'
  if (heading.includes('Reddit') || heading.includes('r/')) return 'reddit'
  if (heading.includes('Hacker News')) return 'hn'
  return 'news'
}

const parseCard = (html, date, index) => {
  const img = first(html, /(<img [^>]*>)/)
  const h3 = first(html, /<h3>([\s\S]*?)<\/h3>/) ?? ''
  const url = attr(first(h3, /(<a [^>]*>)/), 'href')
  const verdictTag = html.match(/<span class="verdict v-(good|watch|warn)">([\s\S]*?)<\/span>/)
  const deep = first(html, /<div class="deep">([\s\S]*?)<\/div><\/details>/) ?? ''
  const facts = [...(first(deep, /<p class="facts">([\s\S]*?)<\/p>/) ?? '').matchAll(/<span>([\s\S]*?)<\/span>/g)].map((m) => clip(stripTags(m[1]), 120))
  const body = deep.replace(/<p class="facts">[\s\S]*?<\/p>/, '')
  const row = {
    key: keyFor(url, `card:${date}:${index}`),
    section: 'card',
    title: clip(stripTags(h3), 300),
  }
  if (url) row.url = url
  if (attr(img, 'src')) row.image = attr(img, 'src')
  if (attr(img, 'alt')) row.imageAlt = clip(decode(attr(img, 'alt')), 300)
  const stars = first(html, /<span class="stars">([\s\S]*?)<\/span>/)
  if (stars) row.meta = clip(stripTags(stars), 200)
  if (verdictTag) {
    row.verdict = verdictTag[1]
    row.verdictText = clip(stripTags(verdictTag[2]), 100)
  }
  const lede = first(html, /<p class="lede">([\s\S]*?)<\/p>/)
  if (lede) row.lede = tidy(lede)
  if (body.trim()) row.body = tidy(body)
  if (facts.length) row.facts = facts.slice(0, 12)
  return row
}

const parseItem = (html, kind, date, index) => {
  const img = first(html, /(<img [^>]*>)/)
  const h3 = first(html, /<h3>([\s\S]*?)<\/h3>/) ?? ''
  let text = html.split('<div class="text">')[1] ?? ''
  while (/\s*<\/div>\s*$/.test(text)) text = text.replace(/\s*<\/div>\s*$/, '')
  const ownUrl = attr(first(h3, /(<a [^>]*>)/), 'href')
  const url = ownUrl ?? attr(first(text, /(<a [^>]*href="https?:[^"]*"[^>]*>)/), 'href')
  const discussion = first(text, /href="(https:\/\/news\.ycombinator\.com\/item\?id=\d+)"/)
  const row = { key: keyFor(discussion ?? url, `${kind}:${date}:${index}`), section: kind, title: clip(stripTags(h3), 300) }
  if (url) row.url = url
  if (attr(img, 'src')) row.image = attr(img, 'src')
  if (attr(img, 'alt')) row.imageAlt = clip(decode(attr(img, 'alt')), 300)
  const meta = first(html, /<p class="meta">([\s\S]*?)<\/p>/)
  if (meta) row.meta = clip(stripTags(meta), 200)
  if (text.trim()) row.body = tidy(text)
  return row
}

const parseAlert = (html, date, index) => {
  const h3 = first(html, /<h3>([\s\S]*?)<\/h3>/) ?? ''
  const body = html.replace(/<h3>[\s\S]*?<\/h3>/, '')
  const url = attr(first(body, /(<a [^>]*href="https?:[^"]*"[^>]*>)/), 'href')
  return { key: keyFor(url, `alert:${date}:${index}`), section: 'alert', title: clip(stripTags(h3), 300), ...(url ? { url } : {}), body: tidy(body) }
}

export const htmlToDay = (html) => {
  const date = first(html, /<time datetime="(\d{4}-\d{2}-\d{2})"/)
  if (!date) throw new Error('no <time datetime> in the page')
  const items = []
  const sections = []
  const hero = first(html, /<section class="hero">([\s\S]*?)<\/section>/) ?? ''
  const title = clip(stripTags(first(hero, /<h1>([\s\S]*?)<\/h1>/) ?? 'מה שווה לדעת היום'), 200)
  ;[...hero.matchAll(/<li>([\s\S]*?)<\/li>/g)].forEach((match, index) => {
    const bold = first(match[1], /<b>([\s\S]*?)<\/b>/) ?? ''
    items.push({ key: `brief:${date}:${index}`, section: 'brief', title: clip(stripTags(bold), 300), body: tidy(match[1].replace(/<b>[\s\S]*?<\/b>/, '')) })
  })
  let alerts = 0
  for (const part of html.split('<section class="section"').slice(1)) {
    const section = part.split('</section>')[0]
    const heading = stripTags(first(section, /<h2>([\s\S]*?)<\/h2>/) ?? '')
    const kind = kindOf(heading)
    const intro = first(section, /<div class="section-head">[\s\S]*?<p>([\s\S]*?)<\/p>/) ?? ''
    sections.push({ section: kind, heading: clip(heading, 200), intro: clip(tidy(intro), 2000) })
    for (const alert of section.matchAll(/<div class="alert">([\s\S]*?)<\/div>\s*(?=<div class="list">|<div class="grid">|<div class="alert">|$)/g)) {
      items.push(parseAlert(alert[1], date, alerts++))
    }
    if (kind === 'card') {
      section
        .split('<article class="card">')
        .slice(1)
        .forEach((chunk, index) => items.push(parseCard(chunk.split('</article>')[0], date, index)))
    } else {
      const list = section.split('<div class="list">')[1] ?? ''
      list
        .split('<div class="item">')
        .slice(1)
        .forEach((chunk, index) => items.push(parseItem(chunk, kind, date, index)))
    }
  }
  // Keys must be unique inside a day: the same link can appear twice.
  const seen = new Map()
  for (const row of items) {
    const count = seen.get(row.key) ?? 0
    seen.set(row.key, count + 1)
    if (count > 0) row.key = `${row.key}#${count}`.slice(0, 200)
  }
  return { date, title, sections, items }
}
