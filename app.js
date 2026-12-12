import { ConflictError, ForgeError, PermissionError, ValidationError, tokenSetupUrl } from './repostack.js'
import { el, hebrewDate, isHttp, safeHtml } from './html.js'
import { TOPICS, matchesTopic, scoreItem, topicWeights, topicsOf } from './topics.js'

const SECTION_NAMES = { card: 'פרויקטים', mention: 'מדברים עליהם', news: 'חדשות מהקוד', reddit: 'Reddit', hn: 'Hacker News', alert: 'אזהרה', brief: 'בקצרה' }
const SAVED_KINDS = [
  ['liked', 'אהבתי'],
  ['later', 'לנסות'],
  ['tried', 'ניסיתי'],
  ['hidden', 'לא מעניין'],
]
const FIT_SCORE = 3
const READ_KEY = 'trend-digest:read'
const editionLabel = (row) => (row.time ? `${hebrewDate(row.date)} · מהדורת ${row.time}` : hebrewDate(row.date))

const describe = (error) => {
  if (error instanceof PermissionError) return `אין הרשאה: ${error.message}`
  if (error instanceof ValidationError) return error.issues.map((issue) => issue.message).join(', ')
  if (error instanceof ConflictError) return 'הסימון השתנה ממכשיר אחר. רעננתי, אפשר לנסות שוב.'
  return error.message
}

export function start(page, client) {
  const $ = (selector) => page.querySelector(selector)
  const h = (tag, props, ...children) => el(page, tag, props, ...children)
  const status = $('#status')
  let statusTimer = null
  const show = (message, sticky = false) => {
    status.textContent = message
    clearTimeout(statusTimer)
    if (message && !sticky) statusTimer = setTimeout(() => (status.textContent = ''), 4000)
  }

  if (client.github !== null) {
    $('#create-token').href = tokenSetupUrl(client.github)
    $('#create-classic-token').href = `https://github.com/settings/tokens/new?scopes=public_repo&description=${encodeURIComponent(client.github.repo)}`
  }

  // State
  let db = null
  let editions = []
  const days = new Map()
  const marks = new Map()
  const pending = new Map()
  let topics = []
  let requests = []
  let current = null
  let focusKey = null
  const filters = { section: '', verdict: '', order: 'fit', search: '', hideRead: false, showHidden: false }
  let savedKind = 'liked'
  const openDetails = new Set()
  const editingNote = new Set()
  const read = new Set(JSON.parse(localStorage.getItem(READ_KEY) ?? '[]'))
  const saveRead = () => localStorage.setItem(READ_KEY, JSON.stringify([...read].slice(-5000)))

  const markRead = (key) => {
    if (read.has(key)) return
    read.add(key)
    saveRead()
    for (const node of page.querySelectorAll(`[data-key="${CSS.escape(key)}"]`)) node.classList.add('is-read')
  }

  const follows = () => topics.filter((topic) => topic.mode === 'follow').map((topic) => topic.name)
  const mutes = () => topics.filter((topic) => topic.mode === 'mute').map((topic) => topic.name)
  const itemsByKey = () => new Map([...days.values()].flatMap((day) => day.items.map((item) => [item.key, item])))
  const weights = () => topicWeights([...marks.values()], itemsByKey())
  const markOf = (key) => marks.get(key) ?? { liked: false, later: false, tried: false, hidden: false, note: '' }
  const isMuted = (item) => !markOf(item.key).liked && mutes().some((name) => matchesTopic(item, name))
  const isHidden = (item) => markOf(item.key).hidden || isMuted(item)

  // Writes
  const setMark = (item, patch) => {
    const before = marks.get(item.key)
    const optimistic = { ...markOf(item.key), ...before, ...patch }
    marks.set(item.key, optimistic)
    refreshItem(item.key)
    const run = (pending.get(item.key) ?? Promise.resolve()).then(async () => {
      const stored = marks.get(item.key)
      const id = stored?.id ?? before?.id
      try {
        const row = id
          ? await db.marks.update(id, patch)
          : await db.marks.create({
              item: item.key,
              day: item.day,
              section: item.section,
              title: item.title || SECTION_NAMES[item.section],
              ...(isHttp(item.url) ? { url: item.url } : {}),
              liked: optimistic.liked,
              later: optimistic.later,
              tried: optimistic.tried,
              hidden: optimistic.hidden,
              note: optimistic.note ?? '',
            })
        marks.set(item.key, { ...row, ...pickFlags(marks.get(item.key)) , id: row.id })
      } catch (error) {
        if (before) marks.set(item.key, before)
        else marks.delete(item.key)
        if (error instanceof ConflictError) await loadMarks()
        show(describe(error))
        refreshItem(item.key)
      }
    })
    pending.set(item.key, run)
    return run
  }
  // Keep the newest local flags while a queued write is still on its way.
  const pickFlags = (row) => (row ? { liked: row.liked, later: row.later, tried: row.tried, hidden: row.hidden, note: row.note } : {})

  const requestFor = (key) => requests.find((request) => request.item === key)
  const askResearch = async (item, button) => {
    button.disabled = true
    button.textContent = 'שולח…'
    try {
      const row = await db.requests.create({
        item: item.key,
        day: item.day,
        title: item.title || SECTION_NAMES[item.section],
        ...(isHttp(item.url) ? { url: item.url } : {}),
        status: 'open',
      })
      requests.push(row)
      show('נכנס לתור. בסיכום הבא יהיה עליו כרטיס מלא.')
    } catch (error) {
      show(describe(error))
    }
    refreshItem(item.key)
  }

  // Item parts
  // Links at the end of an item: the digest's own link line, else the item's main link.
  const plain = (html) => html.replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/[‎‏]/g, '').trim()
  const linksOf = (item) => {
    const body = item.body ?? ''
    const block = body.match(/<p class="links">([\s\S]*?)<\/p>/)
    if (block) return [...block[1].matchAll(/<a [^>]*href="(https?:[^"]+)"[^>]*>([\s\S]*?)<\/a>/g)].map((m) => [m[1].replace(/&amp;/g, '&'), plain(m[2])])
    const out = []
    const url = isHttp(item.url) ? item.url : null
    const post = body.match(/href="(https:\/\/(?:www\.|old\.)?reddit\.com\/r\/[^"]+)"/)?.[1] ?? (url && /reddit\.com\/r\//.test(url) ? url : null)
    if (item.section === 'hn') {
      if (url) out.push([url, 'לכתבה'])
      const id = item.key?.match(/^hn:(\d+)$/)?.[1]
      if (id) out.push([`https://news.ycombinator.com/item?id=${id}`, 'לדיון'])
    } else if (post) out.push([post, 'לפוסט'])
    else if (url) out.push([url, /^https:\/\/github\.com\//.test(url) ? 'GitHub' : 'לקישור'])
    return out
  }
  const stripLinks = (html = '') => html.replace(/<p class="links">[\s\S]*?<\/p>/g, '')
  const UPDATE = /^[\s‎‏]*עדכון:\s*/
  const isUpdate = (item) => UPDATE.test(item.title ?? '')
  const cleanTitle = (item) => (item.title ?? '').replace(UPDATE, '')
  const readFlag = () => h('span', { className: 'read-flag', text: '✓ נקרא' })

  // A paragraph that opens with a bold "Label:" gives up the label.
  const takeLabel = (node) => {
    if (node.nodeType !== 1 || node.tagName !== 'P') return null
    let first = node.firstChild
    while (first && first.nodeType === 3 && !first.textContent.replace(/[\s‎‏]/g, '')) first = first.nextSibling
    if (!first || first.nodeType !== 1 || !['B', 'STRONG'].includes(first.tagName)) return null
    const text = first.textContent.trim()
    if (!text.endsWith(':')) return null
    first.remove()
    return text.slice(0, -1).trim()
  }
  const blocksOf = (html) => [...safeHtml(page, html).childNodes].filter((node) => node.nodeType === 1 || node.textContent.trim())

  const actions = (item) => {
    const mark = markOf(item.key)
    const toggle = (field, label, extra = '') =>
      h('button', {
        type: 'button',
        className: `btn ${extra}`,
        'aria-pressed': String(Boolean(mark[field])),
        text: label,
        onclick: () => {
          const value = !mark[field]
          if (field === 'tried' && value) editingNote.add(item.key)
          setMark(item, { [field]: value })
        },
      })
    const request = requestFor(item.key)
    const research =
      item.section === 'brief' || item.section === 'alert'
        ? null
        : request
          ? h('button', { type: 'button', className: 'btn', disabled: true, text: request.status === 'done' ? 'נחקר לעומק' : 'בתור למחקר' })
          : h('button', { type: 'button', className: 'btn', text: 'לחקור לעומק', onclick: (event) => askResearch(item, event.currentTarget) })
    const copy = h('button', {
      type: 'button',
      className: 'text-btn',
      text: 'העתקת קישור',
      onclick: async () => {
        const url = `${location.origin}${location.pathname}#/day/${item.edition ?? item.day}/${encodeURIComponent(item.key)}`
        try {
          await navigator.clipboard.writeText(url)
          show('הקישור הועתק')
        } catch {
          show(url, true)
        }
      },
    })
    const ends = h('span', { className: 'ends' }, linksOf(item).map(([href, label]) => h('a', { href, target: '_blank', rel: 'noreferrer', text: `${label} ↗` })), copy)
    const bar = h('div', { className: 'actions' }, toggle('liked', 'אהבתי', 'like'), toggle('later', 'לנסות'), toggle('tried', 'ניסיתי'), research, toggle('hidden', 'לא מעניין'), ends)
    return h('div', { className: 'mark-area' }, bar, noteArea(item, mark))
  }

  const noteArea = (item, mark) => {
    if (editingNote.has(item.key)) {
      const text = h('textarea', { className: 'field', maxlength: '1000', 'aria-label': 'הערה', placeholder: 'איך היה? עבד, לא עבד, למה' })
      text.value = mark.note ?? ''
      const save = h('button', {
        type: 'button',
        className: 'btn primary',
        text: 'שמירה',
        onclick: () => {
          editingNote.delete(item.key)
          setMark(item, { note: text.value.trim().slice(0, 1000) })
        },
      })
      const cancel = h('button', { type: 'button', className: 'btn', text: 'ביטול', onclick: () => (editingNote.delete(item.key), refreshItem(item.key)) })
      queueMicrotask(() => text.focus())
      return h('div', { className: 'note' }, text, h('div', { className: 'actions' }, save, cancel))
    }
    if (mark.note) {
      return h('p', { className: 'note-text' }, h('span', { text: mark.note }), ' ', h('button', { type: 'button', className: 'btn', text: 'עריכה', onclick: () => (editingNote.add(item.key), refreshItem(item.key)) }))
    }
    if (mark.tried) return h('div', { className: 'actions' }, h('button', { type: 'button', className: 'btn', text: 'להוסיף הערה', onclick: () => (editingNote.add(item.key), refreshItem(item.key)) }))
    return null
  }

  let fitKeys = new Set()
  const fitBadge = (item) => (fitKeys.has(item.key) ? h('span', { className: 'fit', text: 'מתאים לך' }) : null)
  const titleNode = (item, text = item.title) => (isHttp(item.url) ? h('a', { href: item.url, target: '_blank', rel: 'noreferrer', text }) : text)

  const wire = (node, item) => {
    node.dataset.key = item.key
    if (read.has(item.key)) node.classList.add('is-read')
    node.classList.toggle('is-hidden', isHidden(item))
    node.addEventListener('click', (event) => {
      if (event.target.closest('a[href^="http"]')) markRead(item.key)
    })
    for (const details of node.querySelectorAll('details')) {
      if (openDetails.has(item.key)) details.open = true
      details.addEventListener('toggle', () => {
        if (details.open) {
          openDetails.add(item.key)
          markRead(item.key)
        } else openDetails.delete(item.key)
      })
    }
    return node
  }

  const card = (item, w) => {
    const shot = isHttp(item.image) ? h('div', { className: 'shot' }, h('img', { src: item.image, alt: item.imageAlt ?? '', loading: 'lazy', referrerpolicy: 'no-referrer' })) : null
    const facts = item.facts?.length ? h('p', { className: 'facts' }, item.facts.map((fact) => h('span', { text: fact }))) : null
    let deep = null
    if (item.body) {
      const box = h('div', { className: 'deep' }, safeHtml(page, stripLinks(item.body)), facts)
      for (const label of box.querySelectorAll('h4')) if (label.textContent.includes('להיזהר')) label.className = 'warn'
      deep = h('details', {}, h('summary', { text: 'לעומק' }), box)
    }
    return wire(
      h(
        'article',
        { className: 'card' },
        shot,
        h('div', { className: 'top' }, h('h3', { dir: 'ltr' }, titleNode(item)), item.meta ? h('span', { className: 'stars', text: item.meta }) : null),
        h('div', { className: 'badges' }, item.verdict ? h('span', { className: `verdict v-${item.verdict}`, text: item.verdictText ?? '' }) : null, fitBadge(item, w), readFlag()),
        item.lede ? h('p', { className: 'lede' }, safeHtml(page, item.lede)) : null,
        deep,
        actions(item),
      ),
      item,
    )
  }

  const mentionItem = (item, w, number) => {
    const desc = []
    const notes = []
    for (const node of blocksOf(stripLinks(item.body ?? ''))) {
      const label = takeLabel(node)
      if (label) notes.push(h('div', {}, h('span', { className: 'label', text: label }), ...node.childNodes))
      else desc.push(node)
    }
    return wire(
      h(
        'li',
        { className: 'mention' },
        h('div', { className: 'num', text: String(number).padStart(2, '0') }),
        h(
          'div',
          { className: 'main' },
          h('div', { className: 'top' }, h('h3', { dir: 'ltr' }, titleNode(item)), item.meta ? h('span', { className: 'stars', text: item.meta }) : null, fitBadge(item, w), readFlag()),
          desc.length ? h('div', { className: 'desc' }, desc) : null,
          notes.length ? h('div', { className: 'notes' }, notes) : null,
          actions(item),
        ),
      ),
      item,
    )
  }

  const COMMENT_LABELS = ['מהתגובות', 'מהדיון', 'התובנות מהתגובות', 'מה הדיון מוסיף']
  const storyItem = (item, w) => {
    const text = []
    for (const node of blocksOf(stripLinks(item.body ?? ''))) {
      const label = takeLabel(node)
      if (label && COMMENT_LABELS.includes(label)) text.push(h('div', { className: 'comments' }, h('span', { className: 'label', text: label }), ...node.childNodes))
      else if (label) text.push(h('p', {}, h('b', { text: `${label}: ` }), ...node.childNodes))
      else text.push(node)
    }
    return wire(
      h(
        'article',
        { className: 'story' },
        isHttp(item.image) ? h('div', { className: 'thumb' }, h('img', { src: item.image, alt: item.imageAlt ?? '', loading: 'lazy', referrerpolicy: 'no-referrer' })) : null,
        h(
          'div',
          { className: 'main' },
          h('div', { className: 'meta-line' }, isUpdate(item) ? h('span', { className: 'badge-update', text: 'עדכון' }) : null, ...(item.meta ? item.meta.split(' · ').map((part) => h('bdi', { text: part })) : []), fitBadge(item, w), readFlag()),
          h('h3', {}, titleNode(item, cleanTitle(item))),
          h('div', { className: 'text' }, text),
          actions(item),
        ),
      ),
      item,
    )
  }

  // The alert body is one paragraph; its "r/x, N votes and M comments." opening becomes the meta line,
  // and the known lead-ins start paragraphs of their own.
  const alertBox = (item) => {
    let html = stripLinks(item.body ?? '')
    let source = item.url?.match(/reddit\.com\/(r\/[^/]+)/)?.[1] ?? ''
    let meta = ''
    html = html.replace(/^(\s*<p>)[\s‎‏]*(r\/[A-Za-z0-9_]+),[\s‎‏]*([^.<]*?תגובות)\.\s*/, (all, open, sub, counts) => {
      source = sub
      meta = counts.replace(/[‎‏]/g, '').replace(/ ו־/, ' · ')
      return open
    })
    html = html.replace(/(?<!<b>|<strong>)(התובנות מהתגובות:|ההמלצות:|מהתגובות:|מהדיון:)/g, '</p><p><b>$1</b>').replace(/<p>\s*<\/p>/g, '')
    return wire(
      h(
        'div',
        { className: 'alert' },
        h('div', { className: 'lead' }, h('div', { className: 'kicker', text: source ? `שימו לב · ${source}` : 'שימו לב' }), h('h2', {}, titleNode(item, cleanTitle(item))), meta ? h('div', { className: 'meta' }, meta, ' ', readFlag()) : h('div', { className: 'meta' }, readFlag())),
        h('div', { className: 'text' }, safeHtml(page, html), actions(item)),
      ),
      item,
    )
  }

  const refreshItem = (key) => {
    for (const node of page.querySelectorAll(`[data-key="${CSS.escape(key)}"]`)) {
      const area = node.querySelector('.mark-area')
      const item = node._item
      if (area && item) area.replaceWith(actions(item))
      if (item && node.closest('#view-day')) {
        node.hidden = !filters.showHidden && isHidden(item)
        node.classList.toggle('is-hidden', isHidden(item))
      }
    }
    if (!$('#view-saved').hidden) renderSaved()
    if (!$('#view-topics').hidden) renderTopics()
    updateHiddenLine()
  }

  // Day view
  const visible = (item, w, anySection = false) => {
    if (!anySection && filters.section && item.section !== filters.section && item.section !== 'alert') return false
    if (filters.verdict && item.verdict !== filters.verdict) return false
    if (filters.hideRead && read.has(item.key)) return false
    if (!filters.showHidden && isHidden(item)) return false
    if (filters.search) {
      const text = `${item.title} ${item.lede ?? ''} ${item.body ?? ''}`.toLowerCase()
      if (!text.includes(filters.search.toLowerCase())) return false
    }
    return true
  }

  const hiddenCount = () => (current ? current.items.filter((item) => item.section !== 'brief' && isHidden(item)).length : 0)
  const updateHiddenLine = () => {
    const line = $('#hidden-line')
    const count = hiddenCount()
    line.hidden = count === 0
    line.replaceChildren(
      h('span', { text: filters.showHidden ? `${count} פריטים מוסתרים מוצגים עכשיו.` : `${count} פריטים מוסתרים (לא מעניין או נושא מושתק).` }),
      h('button', { type: 'button', className: 'pill', text: filters.showHidden ? 'להסתיר' : 'להציג', onclick: () => ((filters.showHidden = !filters.showHidden), renderDay()) }),
    )
  }

  const COUNT_WORDS = ['', 'דבר אחד שחשוב לדעת', 'שני דברים שחשוב לדעת', 'שלושה דברים שחשוב לדעת', 'ארבעה דברים שחשוב לדעת', 'חמישה דברים שחשוב לדעת']
  const renderDay = () => {
    const day = current
    if (!day) return
    const w = weights()
    $('#day-date').textContent = editionLabel(day)
    $('#day-date').setAttribute('datetime', day.date)
    $('#day-title').textContent = day.title
    const items = day.items.map((item, index) => {
      const full = { ...item, day: day.date, edition: day.id, index }
      return full
    })
    const briefs = items.filter((item) => item.section === 'brief')
    $('#day-kicker').textContent = [day.time ? `מהדורת ${day.time}` : null, COUNT_WORDS[briefs.length] ?? null].filter(Boolean).join(' · ')
    $('#brief').replaceChildren(
      ...briefs.map((item, index) =>
        h(
          'li',
          {},
          h('div', { className: 'kicker', text: `${String(index + 1).padStart(2, '0')}${isUpdate(item) ? ' · עדכון' : ''}` }),
          h('h2', { text: cleanTitle(item) }),
          h('p', {}, safeHtml(page, item.body ?? '')),
        ),
      ),
    )

    const at = editions.findIndex((edition) => edition.id === day.id)
    $('#prev-day').disabled = at <= 0
    $('#next-day').disabled = at === -1 || at >= editions.length - 1

    const present = day.sections.map((section) => section.section).filter((section, index, list) => list.indexOf(section) === index)
    const countOf = (value) => items.filter((item) => item.section !== 'brief' && (!value || item.section === value) && visible(item, w, true)).length
    $('#section-chips').replaceChildren(
      ...[['', 'הכול'], ...present.map((section) => [section, SECTION_NAMES[section]])].map(([value, label]) =>
        h('button', { type: 'button', 'aria-pressed': String(filters.section === value), onclick: () => ((filters.section = value), renderDay()) }, label, h('span', { className: 'count', text: String(countOf(value)) })),
      ),
    )

    const order = (list) =>
      filters.order === 'fit'
        ? [...list].sort((a, b) => scoreItem(b, w, follows()) - scoreItem(a, w, follows()) || a.index - b.index)
        : list

    // "Fits you": the five best-scoring items of the day, and only above a floor.
    const ranked = items
      .filter((item) => !['brief', 'alert'].includes(item.section) && !isHidden(item))
      .map((item) => [item, scoreItem(item, w, follows())])
      .filter(([, score]) => score >= FIT_SCORE)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
    fitKeys = new Set(ranked.map(([item]) => item.key))
    const fits = ranked.filter(([item]) => !read.has(item.key) && !marks.get(item.key)?.liked).slice(0, 3)
    $('#foryou-wrap').hidden = fits.length === 0
    $('#foryou').replaceChildren(
      ...fits.map(([item]) =>
        h('a', { href: `#/day/${day.id}/${encodeURIComponent(item.key)}` }, h('b', { text: cleanTitle(item) }), h('small', { text: `${SECTION_NAMES[item.section]}. ${topicsOf(item).slice(0, 3).join(', ')}` })),
      ),
    )

    const blocks = []
    const alerts = items.filter((item) => item.section === 'alert' && visible(item, w))
    if (alerts.length) blocks.push(h('section', { className: 'section alerts' }, h('div', { className: 'container' }, alerts.map((item) => keep(alertBox(item), item)))))
    let number = 0
    for (const section of day.sections) {
      if (blocks.some((block) => block.dataset.section === section.section)) continue
      const list = order(items.filter((item) => item.section === section.section && visible(item, w)))
      if (list.length === 0) continue
      number += 1
      // Two page sections of the same kind share one block, so show both headings and intros.
      const same = day.sections.filter((other) => other.section === section.section)
      const heading = same.map((other) => other.heading).join(' · ')
      const intro = same.map((other) => other.intro).join(' ')
      const body =
        section.section === 'card'
          ? h('div', { className: 'content grid' }, list.map((item) => keep(card(item, w), item)))
          : section.section === 'mention'
            ? h('ol', { className: 'content mentions' }, list.map((item, index) => keep(mentionItem(item, w, index + 1), item)))
            : h('div', { className: 'content list' }, list.map((item) => keep(storyItem(item, w), item)))
      const rail = h('div', { className: 'rail' }, h('div', { className: 'kicker', text: `${String(number).padStart(2, '0')} / ${SECTION_NAMES[section.section] ?? section.heading}` }), h('h2', { text: heading }), h('p', {}, safeHtml(page, intro)))
      const block = h('section', { className: 'section' }, h('div', { className: 'container' }, h('div', { className: 'shell' }, rail, body)))
      block.dataset.section = section.section
      blocks.push(block)
    }
    if (blocks.length === 0) blocks.push(h('div', { className: 'container' }, h('p', { className: 'empty', text: 'אין תוצאות. נסו חיפוש אחר או כבו את "בלי מה שקראתי".' })))
    $('#day-sections').replaceChildren(...blocks)
    updateHiddenLine()

    if (focusKey) {
      const target = page.querySelector(`[data-key="${CSS.escape(focusKey)}"]`)
      if (target) {
        target.classList.add('focus-item')
        target.scrollIntoView({ block: 'center' })
        const details = target.querySelector('details')
        if (details) details.open = true
      }
      focusKey = null
    }
  }
  const keep = (node, item) => {
    node._item = item
    return node
  }

  // A plain date opens that day's latest edition.
  const resolveEdition = (ref) => editions.find((edition) => edition.id === ref)?.id ?? editions.filter((edition) => edition.date === ref).at(-1)?.id ?? ref
  const openDay = async (ref) => {
    const date = resolveEdition(ref)
    if (!days.has(date)) {
      show('טוען…', true)
      const row = await db.days.get(date)
      show('')
      if (!row) {
        $('#day-title').textContent = 'אין סיכום ליום הזה'
        $('#day-date').textContent = hebrewDate(date.slice(0, 10))
        $('#brief').replaceChildren()
        $('#day-sections').replaceChildren()
        $('#foryou-wrap').hidden = true
        current = null
        return
      }
      days.set(date, row)
    }
    current = days.get(date)
    renderDay()
  }

  // Saved view
  const renderSaved = () => {
    $('#saved-chips').replaceChildren(
      ...SAVED_KINDS.map(([kind, label]) => {
        const count = [...marks.values()].filter((mark) => mark[kind]).length
        return h('button', { type: 'button', 'aria-pressed': String(savedKind === kind), onclick: () => ((savedKind = kind), renderSaved()) }, label, h('span', { className: 'count', text: String(count) }))
      }),
    )
    const rows = [...marks.values()].filter((mark) => mark[savedKind]).sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''))
    if (rows.length === 0) {
      $('#saved-list').replaceChildren(h('li', { className: 'empty', text: 'עוד אין כאן כלום.' }))
      return
    }
    $('#saved-list').replaceChildren(
      ...rows.map((mark) => {
        const item = { key: mark.item, day: mark.day, section: mark.section, title: mark.title, url: mark.url }
        const node = h(
          'li',
          {},
          h('div', { className: 'line' }, h('h3', {}, titleNode(item)), h('a', { className: 'meta', href: `#/day/${mark.day}/${encodeURIComponent(mark.item)}`, text: `${SECTION_NAMES[mark.section]}, ${hebrewDate(mark.day)}` })),
          actions(item),
        )
        node.dataset.key = item.key
        node._item = item
        return node
      }),
    )
  }

  // Archive view
  const renderArchive = () => {
    const query = $('#archive-search').value.trim().toLowerCase()
    const list = [...editions].reverse().filter((edition) => !query || edition.headline.toLowerCase().includes(query))
    $('#archive-list').replaceChildren(
      ...(list.length
        ? list.map((edition) => h('li', {}, h('div', { className: 'line' }, h('h3', {}, h('a', { href: `#/day/${edition.id}`, text: editionLabel(edition) })), h('span', { className: 'meta', text: `${edition.count} פריטים` })), h('p', { className: 'meta', text: edition.headline })))
        : [h('li', { className: 'empty', text: 'לא נמצא.' })]),
    )
  }

  // Topics view
  const renderTopics = () => {
    $('#topic-list').replaceChildren(
      ...(topics.length
        ? topics.map((topic) =>
            h(
              'li',
              {},
              h(
                'div',
                { className: 'line' },
                h('h3', { text: topic.name }),
                h(
                  'div',
                  { className: 'actions' },
                  h('span', { className: 'meta', text: topic.mode === 'follow' ? 'במעקב' : 'מושתק' }),
                  h('button', { type: 'button', className: 'btn', text: topic.mode === 'follow' ? 'להשתיק' : 'לעקוב', onclick: () => changeTopic(topic, { mode: topic.mode === 'follow' ? 'mute' : 'follow' }) }),
                  h('button', { type: 'button', className: 'btn', text: 'הסרה', onclick: () => removeTopic(topic) }),
                ),
              ),
            ),
          )
        : [h('li', { className: 'empty', text: 'אין עדיין נושאים. אפשר להתחיל ב־MCP או במודלים מקומיים.' })]),
    )
    const w = weights()
    const max = Math.max(1, ...[...w.values()].map(Math.abs))
    const rows = TOPICS.map(([name]) => [name, w.get(name) ?? 0]).filter(([, value]) => value !== 0).sort((a, b) => b[1] - a[1])
    $('#weights').replaceChildren(
      ...(rows.length
        ? rows.flatMap(([name, value]) => [h('span', { text: name }), h('div', { className: `bar${value < 0 ? ' neg' : ''}`, style: `width: ${Math.round((Math.abs(value) / max) * 100)}%` }), h('span', { className: 'mono', text: String(value) })])
        : [h('p', { className: 'empty', text: 'סמנו כמה פריטים, והמשקלות יופיעו כאן.' })]),
    )
  }
  const changeTopic = async (topic, patch) => {
    try {
      const row = await db.topics.update(topic.id, patch)
      topics = topics.map((other) => (other.id === row.id ? row : other))
    } catch (error) {
      show(describe(error))
      topics = await safeList(db.topics)
    }
    renderTopics()
  }
  const removeTopic = async (topic) => {
    try {
      await db.topics.delete(topic.id)
      topics = topics.filter((other) => other.id !== topic.id)
    } catch (error) {
      show(describe(error))
      topics = await safeList(db.topics)
    }
    renderTopics()
  }
  $('#add-topic').addEventListener('submit', async (event) => {
    event.preventDefault()
    const form = event.currentTarget
    const name = form.elements.name.value.trim()
    const mode = event.submitter?.value === 'mute' ? 'mute' : 'follow'
    if (!name) return
    const existing = topics.find((topic) => topic.name.toLowerCase() === name.toLowerCase())
    if (existing) return changeTopic(existing, { mode })
    show('שומר…', true)
    try {
      topics.push(await db.topics.create({ name, mode }))
      form.reset()
      show('')
    } catch (error) {
      show(describe(error))
    }
    renderTopics()
  })

  // Routing
  const views = ['day', 'saved', 'archive', 'topics']
  const route = async () => {
    if (!db) return
    const [, view = 'day', date, key] = location.hash.split('/')
    const name = views.includes(view) ? view : 'day'
    for (const other of views) $(`#view-${other}`).hidden = other !== name
    for (const tab of page.querySelectorAll('#tabs a')) tab.toggleAttribute('aria-current', tab.dataset.tab === name)
    for (const tab of page.querySelectorAll('#tabs a')) if (tab.dataset.tab === name) tab.setAttribute('aria-current', 'page')
    try {
      if (name === 'day') {
        const target = /^\d{4}-\d{2}-\d{2}(-\d{4})?$/.test(date ?? '') ? date : editions.at(-1)?.id
        focusKey = key ? decodeURIComponent(key) : null
        if (target) await openDay(target)
        else {
          $('#day-title').textContent = 'עוד אין סיכומים'
          $('#day-sections').replaceChildren()
        }
        if (!focusKey) window.scrollTo(0, 0)
      }
      if (name === 'saved') renderSaved()
      if (name === 'archive') renderArchive()
      if (name === 'topics') {
        if (editions.length && days.size === 0) await openDay(editions.at(-1).id)
        renderTopics()
      }
    } catch (error) {
      show(describe(error))
    }
  }
  window.addEventListener('hashchange', route)

  // Day tools
  const step = (by) => {
    const at = editions.findIndex((edition) => edition.id === current?.id)
    const next = editions[at + by]
    if (next) location.hash = `#/day/${next.id}`
  }
  $('#prev-day').addEventListener('click', () => step(-1))
  $('#next-day').addEventListener('click', () => step(1))
  $('#verdict').addEventListener('change', (event) => ((filters.verdict = event.target.value), renderDay()))
  $('#order').addEventListener('change', (event) => ((filters.order = event.target.value), renderDay()))
  $('#search').addEventListener('input', (event) => ((filters.search = event.target.value.trim()), renderDay()))
  $('#hide-read').addEventListener('change', (event) => ((filters.hideRead = event.target.checked), renderDay()))
  $('#mark-all-read').addEventListener('click', () => {
    for (const item of current?.items ?? []) read.add(item.key)
    saveRead()
    renderDay()
  })
  $('#archive-search').addEventListener('input', renderArchive)
  window.addEventListener('visibilitychange', async () => {
    if (document.visibilityState !== 'visible' || !db) return
    try {
      const fresh = await safeList(db.editions)
      if (fresh.length !== editions.length) {
        editions = fresh.sort((a, b) => a.id.localeCompare(b.id))
        show('יש סיכום חדש')
        if (!$('#view-archive').hidden) renderArchive()
      }
    } catch {}
  })

  // Sign-in
  // A collection with no rows yet has no folder on GitHub, and list() answers "not found".
  const safeList = async (collection) => {
    try {
      return await collection.list()
    } catch (error) {
      if (error instanceof ForgeError && /not found/i.test(error.message)) return []
      throw error
    }
  }
  const loadMarks = async () => {
    marks.clear()
    for (const row of await safeList(db.marks)) marks.set(row.item, row)
  }
  const signIn = $('#sign-in')
  if (client.github !== null) signIn.elements.username.value = `${client.github.owner}/${client.github.repo}`
  const offerToPasswordManager = async (token) => {
    if (!('PasswordCredential' in window)) return
    try {
      await navigator.credentials.store(new PasswordCredential({ id: signIn.elements.username.value, password: token }))
    } catch {}
  }
  const signedIn = async (session) => {
    signIn.hidden = true
    $('#app').hidden = false
    $('#tabs').hidden = false
    $('#who').hidden = false
    $('#user').textContent = session.identity.login
    db = client.db()
    show('טוען…', true)
    try {
      const [editionRows, , topicRows, requestRows] = await Promise.all([safeList(db.editions), loadMarks(), safeList(db.topics), safeList(db.requests)])
      editions = editionRows.sort((a, b) => a.id.localeCompare(b.id))
      topics = topicRows
      requests = requestRows
      show('')
      await route()
    } catch (error) {
      show(describe(error), true)
    }
  }
  const signedOut = () => {
    db = null
    $('#app').hidden = true
    $('#tabs').hidden = true
    $('#who').hidden = true
    signIn.hidden = false
  }
  client.auth.subscribe((session) => (session ? signedIn(session) : signedOut()))
  signIn.addEventListener('submit', async (event) => {
    event.preventDefault()
    show('נכנס…', true)
    try {
      const token = signIn.elements.token.value.trim()
      await client.auth.signIn(token, { remember: signIn.elements.remember.checked })
      await offerToPasswordManager(token)
      signIn.reset()
      if (client.github !== null) signIn.elements.username.value = `${client.github.owner}/${client.github.repo}`
      show('')
    } catch (error) {
      show(describe(error), true)
    }
  })
  $('#sign-out').addEventListener('click', () => client.auth.signOut())
  // Theme: light or dark, kept in localStorage.
  const themeButton = $('#theme-toggle')
  const paintTheme = () => (themeButton.textContent = page.documentElement.dataset.theme === 'dark' ? 'מצב בהיר' : 'מצב כהה')
  themeButton.addEventListener('click', () => {
    const next = page.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'
    page.documentElement.dataset.theme = next
    try {
      localStorage.setItem('digest-theme', next)
    } catch {}
    paintTheme()
  })
  paintTheme()
  // The section rails stick just below the toolbar, whose height changes as it wraps.
  const tools = $('.tools')
  if (tools && 'ResizeObserver' in window) new ResizeObserver(() => page.documentElement.style.setProperty('--tools-h', `${tools.offsetHeight}px`)).observe(tools)
  client.auth.restore().then(
    (identity) => identity ?? signedOut(),
    (error) => {
      show(describe(error))
      signedOut()
    },
  )
}

