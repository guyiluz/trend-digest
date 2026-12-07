// Small DOM helpers. Row text is drawn with textContent; the few rich fields
// (lede, body) go through `safeHtml`, which keeps only plain formatting tags.

const ALLOWED = new Set(['P', 'B', 'STRONG', 'I', 'EM', 'CODE', 'PRE', 'A', 'BR', 'H4', 'DIV', 'SPAN', 'UL', 'OL', 'LI'])

export const isHttp = (url) => typeof url === 'string' && /^https?:\/\//i.test(url)

export const el = (doc, tag, props = {}, ...children) => {
  const node = doc.createElement(tag)
  for (const [name, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue
    if (name === 'text') node.textContent = value
    else if (name === 'className') node.className = value
    else if (name.startsWith('on')) node.addEventListener(name.slice(2).toLowerCase(), value)
    else node.setAttribute(name, value === true ? '' : value)
  }
  for (const child of children.flat()) if (child !== null && child !== undefined && child !== false) node.append(child)
  return node
}

export const safeHtml = (doc, html = '') => {
  const template = doc.createElement('template')
  template.innerHTML = html
  const copy = (source) => {
    const out = doc.createDocumentFragment()
    for (const child of source.childNodes) {
      if (child.nodeType === 3) {
        out.append(doc.createTextNode(child.textContent))
        continue
      }
      if (child.nodeType !== 1) continue
      if (!ALLOWED.has(child.tagName)) {
        out.append(copy(child))
        continue
      }
      const node = doc.createElement(child.tagName.toLowerCase())
      if (child.tagName === 'A') {
        const href = child.getAttribute('href')
        if (isHttp(href)) {
          node.setAttribute('href', href)
          node.setAttribute('target', '_blank')
          node.setAttribute('rel', 'noreferrer')
        }
      }
      if (child.tagName === 'P' && child.getAttribute('class') === 'links') node.className = 'links'
      node.append(copy(child))
      out.append(node)
    }
    return out
  }
  return copy(template.content)
}

const DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת']
const MONTHS = ['בינואר', 'בפברואר', 'במרץ', 'באפריל', 'במאי', 'ביוני', 'ביולי', 'באוגוסט', 'בספטמבר', 'באוקטובר', 'בנובמבר', 'בדצמבר']

export const hebrewDate = (date) => {
  const [year, month, day] = date.split('-').map(Number)
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay()
  return `יום ${DAYS[weekday]}, ${day} ${MONTHS[month - 1]} ${year}`
}
