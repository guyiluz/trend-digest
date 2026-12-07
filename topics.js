// Automatic topics for an item, from words in its text. Shared by the page and the scripts.
// Each test sees the item's title, lede, body and facts as plain text.

export const TOPICS = [
  ['Claude', /claude|anthropic|opus|sonnet|haiku/i],
  ['סוכנים', /agent|סוכנ/i],
  ['MCP', /\bmcp\b/i],
  ['מודלים מקומיים', /llama|gguf|ollama|qwen|vllm|lm studio|מודל(?:ים)? מקומי|local (?:model|llm)|vram|quantiz|קוונטיז/i],
  ['אבטחה', /security|vulnerab|אבטח|פריצ|זדוני|גניב|injection|הזרק|דליפ/i],
  ['כלי פיתוח', /\bcli\b|\bide\b|terminal|טרמינל|vs ?code|neovim|git\b|debug/i],
  ['ממשק ועיצוב', /\bui\b|design|עיצוב|ממשק|css|figma/i],
  ['חומרה', /gpu|nvidia|hardware|חומרה|רובוט|mac ?mini|raspberry|ssd/i],
  ['מחקר', /paper|arxiv|מאמר|מחקר|benchmark|בנצ'מרק/i],
  ['Rust', /\brust\b/i],
  ['Python', /\bpython\b/i],
  ['TypeScript', /typescript|\bjavascript\b|\bnode\b|next\.js|react/i],
  ['פרויקט צד', /side ?project|סטארטאפ|לקוחות|הכנסות|\$\d|דולר/i],
]

export const plainText = (html = '') => html.replace(/<[^>]*>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ')

export const itemText = (item) =>
  [item.title, plainText(item.lede), plainText(item.body), ...(item.facts ?? [])].join(' ')

export const topicsOf = (item) => {
  const text = itemText(item)
  return TOPICS.filter(([, test]) => test.test(text)).map(([name]) => name)
}

// A user topic matches when its words appear in the item, or it names an automatic topic.
export const matchesTopic = (item, name) => {
  const auto = topicsOf(item)
  if (auto.some((topic) => topic.toLowerCase() === name.toLowerCase())) return true
  return itemText(item).toLowerCase().includes(name.toLowerCase())
}

// Weight per topic from the reader's marks: likes and "to try" add, hides take away.
export const topicWeights = (marks, itemsByKey) => {
  const weights = new Map()
  const add = (topic, value) => weights.set(topic, (weights.get(topic) ?? 0) + value)
  for (const mark of marks) {
    const item = itemsByKey.get(mark.item) ?? { title: mark.title }
    const value = (mark.liked ? 2 : 0) + (mark.later ? 1 : 0) + (mark.tried ? 1 : 0) - (mark.hidden ? 2 : 0)
    if (value === 0) continue
    for (const topic of topicsOf(item)) add(topic, value)
  }
  return weights
}

// A score for "for you" order. Higher first.
export const scoreItem = (item, weights, follows) => {
  let score = 0
  for (const topic of topicsOf(item)) score += weights.get(topic) ?? 0
  for (const name of follows) if (matchesTopic(item, name)) score += 5
  if (item.verdict === 'good') score += 1
  if (item.verdict === 'warn') score -= 1
  return score
}
