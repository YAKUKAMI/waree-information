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

function categorize(haystack) {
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
      let summary = shorten(stripHtml(text(item.description) || text(item['content:encoded']) || text(item.summary)))
      // An aggregator's description only repeats the headline and outlet name.
      if (outlet !== source.name && summary.startsWith(title)) summary = ''
      const haystack = `${title} ${summary}`
      if (!containsAny(haystack, config.keywords)) continue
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
  byUrl.set(key, old ? { ...old, ...story, image: story.image ?? old.image, imageRelated: story.image ? story.imageRelated : old.imageRelated, firstSeenAt: old.firstSeenAt } : { ...story, firstSeenAt: story.firstSeenAt ?? new Date().toISOString() })
}

// ---------- 3. drop near-duplicate headlines across outlets ----------

const cutoff = Date.now() - (config.maxAgeDays ?? 30) * 86_400_000
const sorted = [...byUrl.values()]
  .filter((s) => new Date(s.publishedAt).getTime() >= cutoff)
  .sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt))

const unique = []
const grams = []
for (const story of sorted) {
  const g = bigrams(story.title)
  const dupIndex = grams.findIndex((other) => similarity(g, other) >= 0.72)
  if (dupIndex >= 0) {
    const kept = unique[dupIndex]
    kept.alsoReportedBy = [...new Set([...(kept.alsoReportedBy ?? []), story.source])].filter((n) => n !== kept.source)
    if (!kept.image && story.image) { kept.image = story.image; kept.imageRelated = story.imageRelated }
    continue
  }
  unique.push(story)
  grams.push(g)
}
const items = unique.slice(0, config.maxItems ?? 150)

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
        story.image = imageFromHtml(page.body, page.finalUrl)
        if (story.image) found++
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

if (config.fetchArticleImages !== false) {
  const missing = items.filter((s) => !s.image && !s.relatedChecked).slice(0, config.maxArticlePagesPerRun ?? 40)
  let found = 0
  await mapLimit(missing, 2, async (story) => {
    try {
      const search = `https://www.bing.com/news/search?q=${encodeURIComponent(headline(story.title).slice(0, 100))}&format=rss`
      const { body } = await fetchText(search, 'application/rss+xml,application/xml')
      const results = asArray(parser.parse(body)?.rss?.channel?.item)
        .map((r) => ({ link: new URL(text(r.link)).searchParams.get('url'), similarity: titleSimilarity(text(r.title), story.title) }))
        .filter((r) => r.link && r.similarity >= 0.45)
        .sort((a, b) => b.similarity - a.similarity)
      for (const r of results.slice(0, 3)) {
        const page = await fetchText(r.link, 'text/html,application/xhtml+xml').catch(() => null)
        const image = page && imageFromHtml(page.body, page.finalUrl)
        if (image) { story.image = image; story.imageRelated = true; found++; break }
      }
    } catch {
      /* search unavailable: keep the category illustration */
    }
    story.relatedChecked = true
  })
  if (missing.length) report.push(`  pictures borrowed from related reports: ${missing.length} tried, found ${found}`)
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

// ---------- 7. write ----------

await mkdir(dirname(outPath), { recursive: true })
const output = { updatedAt: new Date().toISOString(), sources: (config.sources ?? []).filter((s) => s.enabled !== false).map((s) => s.name), items, videos, podcasts }
await writeFile(outPath, `${JSON.stringify(output, null, 2)}\n`)

console.log(report.join('\n'))
console.log(`→ ${items.length} water stories (${fresh.length} matched this run) , ${videos.length} clips and ${podcasts.length} podcast episodes written to ${outPath}`)
if (report.every((line) => line.startsWith('✗'))) process.exitCode = 1
