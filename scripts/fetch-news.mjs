#!/usr/bin/env node
// Water news hub fetcher.
// Reads RSS feeds listed in scripts/news-config.json, keeps water-related stories,
// removes duplicates, finds a preview image for each story, and writes public/news.json.
//
//   npm run fetch-news                       # normal run
//   NEWS_OUT=/tmp/x.json npm run fetch-news  # write somewhere else
//   NEWS_CONFIG=path/to/config.json ...      # use another config
//
// Stories already in news.json are kept (up to maxAgeDays / maxItems), so the hub
// keeps growing even though each feed only lists its newest articles.

import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { XMLParser } from 'fast-xml-parser'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const configPath = process.env.NEWS_CONFIG ?? resolve(root, 'scripts/news-config.json')
const outPath = process.env.NEWS_OUT ?? resolve(root, 'public/news.json')
const config = JSON.parse(await readFile(configPath, 'utf8'))

const USER_AGENT = 'Mozilla/5.0 (compatible; WaterNewsHub/0.1; +https://github.com/)'
const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@', textNodeName: '#text', cdataPropName: false })

// ---------- helpers ----------

const asArray = (value) => (value == null ? [] : Array.isArray(value) ? value : [value])
const text = (value) => {
  if (value == null) return ''
  if (typeof value === 'string' || typeof value === 'number') return String(value)
  if (typeof value === 'object' && '#text' in value) return String(value['#text'])
  return ''
}

const decodeEntities = (s) => s
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&#039;|&apos;/g, "'")
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')

const stripHtml = (html) => decodeEntities(String(html).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim()

const shorten = (s, max = 220) => (s.length <= max ? s : `${s.slice(0, max).replace(/\s+\S*$/, '')}…`)
/** WordPress feeds end the excerpt with "[…] The post X appeared first on Outlet." — feed furniture, not the story. */
const cleanSummary = (s) => String(s ?? '')
  .replace(/\s*The post .*? appeared first on .*$/is, '')
  .replace(/\s*\[(?:…|\.\.\.|&hellip;)\]/g, '…')
  .replace(/\s+/g, ' ')
  .trim()

function normalizeUrl(raw) {
  try {
    const u = new URL(raw)
    u.hash = ''
    for (const key of [...u.searchParams.keys()]) {
      if (/^(utm_|fbclid|gclid|ref$|share)/i.test(key)) u.searchParams.delete(key)
    }
    u.hostname = u.hostname.replace(/^www\./, '')
    return u.toString().replace(/\/$/, '')
  } catch {
    return raw
  }
}

// Thai has no spaces between words, so compare headlines by character bigrams.
function bigrams(s) {
  const clean = s.toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '')
  const set = new Set()
  for (let i = 0; i < clean.length - 1; i++) set.add(clean.slice(i, i + 2))
  return set
}
function similarity(a, b) {
  if (!a.size || !b.size) return 0
  let shared = 0
  for (const g of a) if (b.has(g)) shared++
  return (2 * shared) / (a.size + b.size)
}

const containsAny = (haystack, words) => words.some((w) => haystack.includes(w))

/** A water word in the headline is enough. In the summary alone, a place word (คลอง, อ่างเก็บน้ำ...) is not: such
 *  stories (a car crash "opposite the reservoir") only use the water body to say where something happened. */
const placeOnly = new Set(config.placeOnlyKeywords ?? [])
const summaryWords = config.keywords.filter((k) => !placeOnly.has(k))
const isAboutWater = (title, summary = '') => containsAny(title, config.keywords) || containsAny(summary, summaryWords)

function categorize(text) {
  // phrases that contain a category word but mean something else ("genetic contamination" is not pollution)
  const haystack = (config.categoryIgnorePhrases ?? []).reduce((t, p) => t.replaceAll(p, ' '), text)
  let best = { name: 'ข่าวน้ำ', hits: 0 }
  for (const cat of config.categories ?? []) {
    const hits = cat.keywords.filter((k) => haystack.includes(k)).length
    if (hits > best.hits) best = { name: cat.name, hits }
  }
  return best.name
}

async function fetchText(url, accept) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), config.requestTimeoutMs ?? 12000)
  try {
    const res = await fetch(url, { headers: { 'user-agent': USER_AGENT, accept }, redirect: 'follow', signal: controller.signal })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return { body: await res.text(), finalUrl: res.url || url }
  } finally {
    clearTimeout(timer)
  }
}

function absolutize(src, base) {
  if (!src) return null
  try {
    const u = new URL(decodeEntities(src.trim()), base)
    return /^https?:$/.test(u.protocol) ? u.toString() : null
  } catch {
    return null
  }
}

function imageFromItem(item, base) {
  const candidates = [
    ...asArray(item['media:content']).map((m) => (m?.['@medium'] === 'video' ? null : m?.['@url'])),
    ...asArray(item['media:thumbnail']).map((m) => m?.['@url']),
    ...asArray(item['media:group']?.['media:content']).map((m) => m?.['@url']),
    ...asArray(item.enclosure).filter((e) => String(e?.['@type'] ?? 'image').startsWith('image')).map((e) => e?.['@url']),
  ]
  for (const html of [text(item['content:encoded']), text(item.description)]) {
    const m = html.match(/<img[^>]+src=["']([^"']+)["']/i)
    if (m) candidates.push(m[1])
  }
  for (const c of candidates) {
    const abs = absolutize(c, base)
    if (abs && !/xxxxxx|placeholder|blank\.(gif|png)|spacer/i.test(abs)) return abs
  }
  return null
}

function imageFromHtml(html, base) {
  const metas = [
    /<meta[^>]+property=["']og:image(?::secure_url)?["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image(?::secure_url)?["']/i,
    /<meta[^>]+name=["']twitter:image(?::src)?["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+name=["']twitter:image(?::src)?["']/i,
    /<link[^>]+rel=["']image_src["'][^>]+href=["']([^"']+)["']/i,
  ]
  for (const re of metas) {
    const m = html.match(re)
    const abs = m && absolutize(m[1], base)
    if (abs) return abs
  }
  return null
}

async function mapLimit(items, limit, fn) {
  const results = new Array(items.length)
  let next = 0
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++
      results[i] = await fn(items[i], i)
    }
  })
  await Promise.all(workers)
  return results
}

// ---------- 1. read feeds ----------

const report = []
const fresh = []

await mapLimit((config.sources ?? []).filter((s) => s.enabled !== false), 4, async (source) => {
  try {
    const { body } = await fetchText(source.url, 'application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.5')
    const xml = parser.parse(body)
    const items = asArray(xml?.rss?.channel?.item ?? xml?.feed?.entry)
    let kept = 0
    for (const item of items) {
      // Aggregator feeds (e.g. Google News search) name the real outlet in the RSS <source> element
      // and append " - Outlet" to the headline.
      const outlet = stripHtml(text(item.source)) || source.name
      if ((config.excludeSources ?? []).some((name) => outlet.toLowerCase().includes(name.toLowerCase()))) continue
      let title = stripHtml(text(item.title))
      if (outlet !== source.name && title.endsWith(` - ${outlet}`)) title = title.slice(0, -outlet.length - 3).trim()
      const link = text(item.link) || item.link?.['@href'] || text(item.guid)
      if (!title || !link) continue
      let summary = shorten(cleanSummary(stripHtml(text(item.description) || text(item['content:encoded']) || text(item.summary))))
      // An aggregator's description only repeats the headline and outlet name.
      if (outlet !== source.name && summary.startsWith(title)) summary = ''
      const haystack = `${title} ${summary}`
      if (!isAboutWater(title, summary)) continue
      if (containsAny(title, config.excludeKeywords ?? [])) continue
      const published = new Date(text(item.pubDate) || text(item.published) || text(item.updated) || Date.now())
      fresh.push({
        title,
        summary,
        url: link.trim(),
        source: outlet,
        sourceUrl: absolutize(item.source?.['@url'], source.url) ?? new URL(source.url).origin,
        category: categorize(haystack),
        image: imageFromItem(item, link),
        publishedAt: Number.isNaN(published.getTime()) ? new Date().toISOString() : published.toISOString(),
      })
      kept++
    }
    report.push(`✓ ${source.name}: ${items.length} items, ${kept} about water`)
  } catch (error) {
    report.push(`✗ ${source.name}: ${error.message}`)
  }
})

// ---------- 2. merge with previous run ----------

let previous = []
try {
  previous = JSON.parse(await readFile(outPath, 'utf8')).items ?? []
} catch {
  /* first run */
}

const byUrl = new Map()
for (const story of [...previous, ...fresh]) {
  const key = normalizeUrl(story.url)
  const old = byUrl.get(key)
  // keep the first-seen time, but take newer text and any image we did not have before
  byUrl.set(key, old ? { ...old, ...story, image: story.image ?? old.image, imageRelated: story.image ? story.imageRelated : old.imageRelated, imageFromCategory: story.image ? story.imageFromCategory : old.imageFromCategory, firstSeenAt: old.firstSeenAt } : { ...story, firstSeenAt: story.firstSeenAt ?? new Date().toISOString() })
}

// ---------- 3. drop near-duplicate headlines across outlets ----------

const cutoff = Date.now() - (config.maxAgeDays ?? 30) * 86_400_000
const sorted = [...byUrl.values()]
  .filter((s) => new Date(s.publishedAt).getTime() >= cutoff)
  // stories kept from earlier runs follow today's rules too: newly excluded words, cleaned summaries
  .filter((s) => !containsAny(s.title, config.excludeKeywords ?? []) && isAboutWater(s.title, cleanSummary(s.summary)))
  .map((s) => {
    const summary = cleanSummary(s.summary)
    // stories kept from earlier runs were filed before a phrase was added to categoryIgnorePhrases
    if (containsAny(`${s.title} ${summary}`, config.categoryIgnorePhrases ?? [])) s = { ...s, category: categorize(`${s.title} ${summary}`) }
    // many feeds' excerpt is only the headline cut short: showing it twice is noise
    const repeatsTitle = summary && s.title.replace(/\s+/g, ' ').startsWith(summary.replace(/…$/, '').trim())
    return { ...s, summary: repeatsTitle ? '' : summary }
  })
  .sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt))

// Same event, different outlets: headlines share the event's rare words (place, person, substance) even when
// worded differently, so weight each bigram by how rare it is across today's headlines.
const titleGrams = new Map(sorted.map((s) => [s, bigrams(s.title.replace(/\d+/g, ''))]))
const docFreq = new Map()
for (const g of titleGrams.values()) for (const x of g) docFreq.set(x, (docFreq.get(x) ?? 0) + 1)
const rarity = (x) => Math.log(sorted.length / docFreq.get(x))
function eventSimilarity(a, b) {
  let shared = 0, total = 0
  for (const x of a) { total += rarity(x); if (b.has(x)) shared += rarity(x) }
  for (const x of b) total += rarity(x)
  return total ? (2 * shared) / total : 0
}
const EVENT_DAYS = 3

const unique = []
const grams = []
const events = [] // per kept story: the stories folded into it, for the event comparison
for (const story of sorted) {
  const g = bigrams(story.title)
  const eg = titleGrams.get(story)
  const at = new Date(story.publishedAt).getTime()
  let dupIndex = grams.findIndex((other) => similarity(g, other) >= 0.72)
  if (dupIndex < 0) {
    dupIndex = unique.findIndex((kept, i) => Math.abs(new Date(kept.publishedAt).getTime() - at) <= EVENT_DAYS * 86_400_000
      && events[i].some((member) => eventSimilarity(eg, titleGrams.get(member)) >= 0.35))
  }
  if (dupIndex >= 0) {
    events[dupIndex].push(story)
    const kept = unique[dupIndex]
    kept.alsoReportedBy = [...new Set([...(kept.alsoReportedBy ?? []), story.source])].filter((n) => n !== kept.source)
    if (!kept.image && story.image) { kept.image = story.image; kept.imageRelated = story.imageRelated; kept.imageFromCategory = story.imageFromCategory }
    continue
  }
  unique.push(story)
  grams.push(g)
  events.push([story])
}
// When a party, ministry or press-release site and a news outlet report the same news, show the outlet's report.
const notNewsroom = (story) => containsAny(story.source ?? '', config.preferOtherSources ?? [])
for (const [i, kept] of unique.entries()) {
  if (!notNewsroom(kept)) continue
  const outlet = events[i].find((member) => !notNewsroom(member)) // members are newest first
  if (!outlet) continue
  unique[i] = {
    ...outlet,
    alsoReportedBy: [...new Set(events[i].map((m) => m.source))].filter((n) => n !== outlet.source),
    ...(outlet.image ? {} : { image: kept.image, imageRelated: Boolean(kept.image), imageFromCategory: kept.imageFromCategory }),
  }
}
const items = unique.slice(0, config.maxItems ?? 150)

/** Can another site show this picture? Asked the way a browser asks for an image on our page, because some news
 *  sites answer browsers (not scripts) with 403 or Cross-Origin-Resource-Policy: same-origin. */
const BROWSER_IMAGE_HEADERS = {
  'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36',
  accept: 'image/avif,image/webp,image/*,*/*;q=0.8',
  'sec-fetch-dest': 'image', 'sec-fetch-mode': 'no-cors', 'sec-fetch-site': 'cross-site',
}
async function showable(url) {
  if (!url) return false
  try {
    const res = await fetch(url, { headers: BROWSER_IMAGE_HEADERS, redirect: 'follow', signal: AbortSignal.timeout(config.requestTimeoutMs ?? 12000) })
    res.body?.cancel()
    const corp = res.headers.get('cross-origin-resource-policy') ?? ''
    return res.ok && /^image\//.test(res.headers.get('content-type') ?? '') && !/same-(origin|site)/i.test(corp)
  } catch {
    return false
  }
}

// The site is served over HTTPS, where browsers upgrade (or block) http:// pictures anyway. Store https://
// so the feed never lists an insecure image (Bing News thumbnails come back as http://www.bing.com/th?...).
// Done before the check below, so a picture with no HTTPS version is dropped there.
function httpsImages(list) {
  for (const story of list) if (typeof story.image === 'string' && story.image.startsWith('http://')) story.image = `https://${story.image.slice(7)}`
}
httpsImages(items)

// ---------- 3b. drop pictures browsers will not show on another site (checked once per picture) ----------

if (config.fetchArticleImages !== false) {
  const unchecked = items.filter((s) => s.image && s.imageVerified !== s.image)
  let dropped = 0
  await mapLimit(unchecked, 6, async (story) => {
    if (await showable(story.image)) { story.imageVerified = story.image; return }
    story.image = null; story.imageRelated = false; story.imageFromCategory = false; story.relatedTried = false
    dropped++
  })
  if (unchecked.length) report.push(`  pictures checked: ${unchecked.length}, dropped ${dropped} that other sites may not show`)
}

// ---------- 4. find images on article pages for stories that still have none ----------

if (config.fetchArticleImages !== false) {
  // Google News links land on a Google page whose og:image is Google's logo, not the story's picture.
  const missing = items.filter((s) => !s.image && !s.imageChecked && !s.url.includes('news.google.com/')).slice(0, config.maxArticlePagesPerRun ?? 40)
  let found = 0
  await mapLimit(missing, 4, async (story) => {
    try {
      const { body, finalUrl } = await fetchText(story.url, 'text/html,application/xhtml+xml')
      story.image = imageFromHtml(body, finalUrl)
      if (story.image) found++
    } catch {
      /* page unavailable: keep the placeholder */
    }
    story.imageChecked = true
  })
  if (missing.length) report.push(`  article pages checked for images: ${missing.length}, found ${found}`)
}

// ---------- 4b. Google News stories: find the same article through Bing News, then its picture ----------
// Google News links do not reveal the publisher's article, so search Bing News RSS for the exact headline.
// Only a near-identical headline counts (same article), so a different story's photo is never used.

const headline = (t) => t.replace(/\s+-\s+[^-]+$/, '')
function titleSimilarity(a, b) {
  const pairs = (t) => {
    const s = headline(t).replace(/[^\p{L}\p{N}]/gu, ''), set = new Set()
    for (let i = 0; i < s.length - 1; i++) set.add(s.slice(i, i + 2))
    return set
  }
  const A = pairs(a), B = pairs(b)
  let shared = 0
  for (const x of A) if (B.has(x)) shared++
  return shared / Math.max(1, Math.min(A.size, B.size))
}

if (config.fetchArticleImages !== false) {
  const missing = items.filter((s) => !s.image && !s.imageChecked && s.url.includes('news.google.com/')).slice(0, config.maxArticlePagesPerRun ?? 40)
  let found = 0
  await mapLimit(missing, 2, async (story) => {
    try {
      const search = `https://www.bing.com/news/search?q=${encodeURIComponent(headline(story.title).slice(0, 100))}&format=rss`
      const { body } = await fetchText(search, 'application/rss+xml,application/xml')
      const results = asArray(parser.parse(body)?.rss?.channel?.item)
      const same = results.find((r) => titleSimilarity(text(r.title), story.title) >= 0.9)
      const article = same && new URL(text(same.link)).searchParams.get('url')
      if (article) {
        const page = await fetchText(article, 'text/html,application/xhtml+xml')
        const image = imageFromHtml(page.body, page.finalUrl)
        if (await showable(image)) { story.image = image; found++ }
      }
    } catch {
      /* search or article unavailable: keep the category illustration */
    }
    story.imageChecked = true
  })
  if (missing.length) report.push(`  Google News stories matched through Bing News for images: ${missing.length}, found ${found}`)
}

// ---------- 4c. still no picture: borrow one from another report of the same news ----------
// Bing News results for the headline are reports of the same event; the closest one's picture is
// used and the story is marked imageRelated, so the site labels it as a picture from a related report.
// Tried in order: the related article's own og:image, then Bing's thumbnail for it (some news sites
// refuse GitHub's servers), then a shorter search. Last resort: the picture of the most similar story
// in the same category that has one, marked imageFromCategory (labelled as an illustration from that category).

async function bingResults(query) {
  const { body } = await fetchText(`https://www.bing.com/news/search?q=${encodeURIComponent(query)}&format=rss`, 'application/rss+xml,application/xml')
  return asArray(parser.parse(body)?.rss?.channel?.item).map((r) => ({
    title: text(r.title),
    link: (() => { try { return new URL(text(r.link)).searchParams.get('url') } catch { return null } })(),
    thumbnail: text(r['News:Image']) || null,
  }))
}

async function relatedPicture(story) {
  const title = headline(story.title)
  for (const [query, minimum] of [[title.slice(0, 100), 0.45], [title.split(/\s+/).slice(0, 5).join(' '), 0.3]]) {
    const results = (await bingResults(query))
      .map((r) => ({ ...r, similarity: titleSimilarity(r.title, story.title) }))
      .filter((r) => r.similarity >= minimum && (r.link || r.thumbnail))
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, 3)
    for (const r of results) {
      const page = r.link ? await fetchText(r.link, 'text/html,application/xhtml+xml').catch(() => null) : null
      for (const image of [page && imageFromHtml(page.body, page.finalUrl), absolutize(r.thumbnail, 'https://www.bing.com/')]) {
        if (await showable(image)) return image
      }
    }
  }
  return null
}

if (config.fetchArticleImages !== false) {
  const missing = items.filter((s) => !s.image && !s.relatedTried)
  let found = 0, fromFeed = 0
  await mapLimit(missing, 3, async (story) => {
    try {
      const image = await relatedPicture(story)
      if (image) { story.image = image; story.imageRelated = true; found++ }
    } catch {
      /* search unavailable: try the last resort below */
    }
    story.relatedTried = true
  })
  // last resort: the closest story in the same category that has its own picture
  for (const story of items.filter((s) => !s.image)) {
    const best = items
      .filter((o) => o !== story && o.image && !o.imageRelated && o.category === story.category)
      .map((o) => ({ o, similarity: titleSimilarity(o.title, story.title) }))
      .sort((a, b) => b.similarity - a.similarity)[0]
    if (best) { story.image = best.o.image; story.imageFromCategory = true; fromFeed++ }
  }
  report.push(`  pictures borrowed from related reports: ${missing.length} searched, found ${found}; ${fromFeed} from similar stories in the feed`)
}

for (const story of items) {
  story.id = createHash('sha1').update(normalizeUrl(story.url)).digest('hex').slice(0, 12)
}

// ---------- 5. water clips from news channels on YouTube ----------
// Each channel's public feed lists its newest ~15 uploads; clips are kept across runs like stories.

const freshVideos = []
await mapLimit(config.videoSources ?? [], 4, async (channel) => {
  try {
    const { body } = await fetchText(`https://www.youtube.com/feeds/videos.xml?channel_id=${channel.channelId}`, 'application/atom+xml, application/xml')
    const entries = asArray(parser.parse(body)?.feed?.entry)
    let kept = 0
    for (const entry of entries) {
      const title = stripHtml(text(entry.title))
      const videoId = text(entry['yt:videoId'])
      // titles only: video descriptions list every story of a whole bulletin
      if (!videoId || !containsAny(title, config.keywords) || containsAny(title, config.excludeKeywords ?? [])) continue
      freshVideos.push({
        id: videoId,
        title,
        url: `https://www.youtube.com/watch?v=${videoId}`,
        channel: channel.name,
        thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        publishedAt: new Date(text(entry.published)).toISOString(),
      })
      kept++
    }
    report.push(`✓ YouTube ${channel.name}: ${entries.length} clips, ${kept} about water`)
  } catch (error) {
    report.push(`✗ YouTube ${channel.name}: ${error.message}`)
  }
})

let previousVideos = []
try {
  previousVideos = JSON.parse(await readFile(outPath, 'utf8')).videos ?? []
} catch {
  /* first run */
}
const videos = [...new Map([...previousVideos, ...freshVideos].map((v) => [v.id, v])).values()]
  .filter((v) => new Date(v.publishedAt).getTime() >= cutoff)
  .sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt))
  .slice(0, config.maxVideos ?? 12)

// ---------- 6. water episodes from news podcasts ----------
// Episodes are kept across runs; podcasts publish less often than news, so they have their own age limit.

const freshPodcasts = []
await mapLimit(config.podcastSources ?? [], 3, async (show) => {
  try {
    const { body } = await fetchText(show.url, 'application/rss+xml, application/xml')
    const channel = parser.parse(body)?.rss?.channel
    const episodes = asArray(channel?.item)
    let kept = 0
    for (const item of episodes) {
      const title = stripHtml(text(item.title))
      const audio = item.enclosure?.['@url']
      if (!audio || !containsAny(title, config.keywords) || containsAny(title, config.excludeKeywords ?? [])) continue
      const published = new Date(text(item.pubDate))
      if (Number.isNaN(published.getTime())) continue
      freshPodcasts.push({
        id: createHash('sha1').update(text(item.guid) || audio).digest('hex').slice(0, 12),
        title,
        show: show.name,
        url: text(item.link) || text(channel?.link) || audio,
        audio,
        image: item['itunes:image']?.['@href'] ?? channel?.['itunes:image']?.['@href'] ?? null,
        duration: text(item['itunes:duration']) || null,
        publishedAt: published.toISOString(),
      })
      kept++
    }
    report.push(`✓ Podcast ${show.name}: ${episodes.length} episodes, ${kept} about water`)
  } catch (error) {
    report.push(`✗ Podcast ${show.name}: ${error.message}`)
  }
})

let previousPodcasts = []
try {
  previousPodcasts = JSON.parse(await readFile(outPath, 'utf8')).podcasts ?? []
} catch {
  /* first run */
}
const podcastCutoff = Date.now() - (config.podcastMaxAgeDays ?? 180) * 86_400_000
const podcasts = [...new Map([...previousPodcasts, ...freshPodcasts].map((e) => [e.id, e])).values()]
  .filter((e) => new Date(e.publishedAt).getTime() >= podcastCutoff)
  .sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt))
  .slice(0, config.maxPodcasts ?? 6)

// ---------- 6b. water articles (features, explainers) for the "featured topic" card ----------
// Kept across runs like podcasts: these outlets publish a water piece only now and then.

const freshArticles = []
// its own word list: place names such as "คลองวังเจ้า" would match the news list's "คลอง"
const articleWords = config.articleKeywords ?? config.keywords
await mapLimit(config.articleSources ?? [], 3, async (site) => {
  try {
    const { body } = await fetchText(site.url, 'application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.5')
    const entries = asArray(parser.parse(body)?.rss?.channel?.item)
    let kept = 0
    for (const item of entries) {
      const title = stripHtml(text(item.title))
      const link = text(item.link)
      // the headline itself must be about water; a passing mention in the body is not enough
      if (!title || !link || !containsAny(title, articleWords) || containsAny(title, config.excludeKeywords ?? [])) continue
      const published = new Date(text(item.pubDate))
      if (Number.isNaN(published.getTime())) continue
      freshArticles.push({
        id: createHash('sha1').update(normalizeUrl(link)).digest('hex').slice(0, 12),
        title,
        summary: shorten(cleanSummary(stripHtml(text(item.description) || text(item['content:encoded'])))),
        url: link.trim(),
        source: site.name,
        image: imageFromItem(item, link),
        publishedAt: published.toISOString(),
      })
      kept++
    }
    report.push(`✓ Articles ${site.name}: ${entries.length} posts, ${kept} about water`)
  } catch (error) {
    report.push(`✗ Articles ${site.name}: ${error.message}`)
  }
})

let previousArticles = []
try {
  previousArticles = JSON.parse(await readFile(outPath, 'utf8')).articles ?? []
} catch {
  /* first run */
}
const articleCutoff = Date.now() - (config.articleMaxAgeDays ?? 120) * 86_400_000
// an article seen before keeps its checked picture
const articles = [...new Map([...freshArticles, ...previousArticles].map((a) => [a.id, a])).values()]
  .filter((a) => new Date(a.publishedAt).getTime() >= articleCutoff)
  .sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt))
  .slice(0, config.maxArticles ?? 6)
if (config.fetchArticleImages !== false) {
  await mapLimit(articles.filter((a) => !a.imageChecked), 3, async (article) => {
    try {
      if (!article.image) {
        const { body, finalUrl } = await fetchText(article.url, 'text/html,application/xhtml+xml')
        article.image = imageFromHtml(body, finalUrl)
      }
      if (article.image && !(await showable(article.image))) article.image = null
    } catch {
      /* page unavailable: the card shows the headline only */
    }
    article.imageChecked = true
  })
}

// ---------- 6c. journals and newsletters (วารสาร/จุลสาร) ----------
// Agencies issue these rarely and many only as PDFs, so there is no age limit: hand-picked links from `journalLinks`
// plus whatever the agency feeds in `journalFeeds` list (their search feeds for "วารสาร", "จดหมายข่าว"...).
// pcd.go.th refuses GitHub Actions, so its issues are also copied into `journalLinks`; the feed adds new ones when reachable.

const freshJournals = []
await mapLimit(config.journalFeeds ?? [], 2, async (site) => {
  try {
    const { body } = await fetchText(site.url, 'application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.5')
    const entries = asArray(parser.parse(body)?.rss?.channel?.item)
    let kept = 0
    for (const item of entries) {
      const title = stripHtml(text(item.title))
      const link = text(item.link)
      const published = new Date(text(item.pubDate))
      if (!title || !link || !containsAny(title, config.journalKeywords ?? []) || Number.isNaN(published.getTime())) continue
      freshJournals.push({ title, url: link.trim(), source: site.name, publishedAt: published.toISOString() })
      kept++
    }
    report.push(`✓ Journals ${site.name}: ${entries.length} posts, ${kept} issues`)
  } catch (error) {
    report.push(`✗ Journals ${site.name}: ${error.message}`)
  }
})

let previousJournals = []
try {
  previousJournals = JSON.parse(await readFile(outPath, 'utf8')).journals ?? []
} catch {
  /* first run */
}
const journals = [...new Map([...(config.journalLinks ?? []), ...freshJournals, ...previousJournals]
  .map((j) => ({ id: createHash('sha1').update(normalizeUrl(j.url)).digest('hex').slice(0, 12), ...j }))
  .map((j) => [j.id, j])).values()]
  .sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt))
  .slice(0, config.maxJournals ?? 12)

// ---------- 7. write ----------

for (const list of [items, videos, podcasts, articles]) httpsImages(list)

await mkdir(dirname(outPath), { recursive: true })
const output = { updatedAt: new Date().toISOString(), sources: (config.sources ?? []).filter((s) => s.enabled !== false).map((s) => s.name), items, videos, podcasts, articles, journals }
await writeFile(outPath, `${JSON.stringify(output, null, 2)}\n`)

console.log(report.join('\n'))
console.log(`→ ${items.length} water stories (${fresh.length} matched this run) , ${videos.length} clips, ${podcasts.length} podcast episodes, ${articles.length} articles and ${journals.length} journal issues written to ${outPath}`)
if (report.every((line) => line.startsWith('✗'))) process.exitCode = 1
