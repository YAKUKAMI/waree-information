import { createContext, useContext, useEffect, useState } from 'react'
import {
  allStories,
  banners,
  editorStories,
  featuredStories,
  latestStories,
  leadStory,
  lifeStories,
  newsStories,
  opinionStories,
  popStories,
  wealthStories,
  type Story,
} from './homepage'

/** One story as written by scripts/fetch-news.mjs into public/news.json. */
export type NewsItem = {
  id: string
  title: string
  summary?: string
  url: string
  source: string
  category: string
  image: string | null
  /** The picture comes from another report of the same news, not this article. */
  imageRelated?: boolean
  /** No report of this news had a picture; this one is from a similar story in the same category. */
  imageFromCategory?: boolean
  publishedAt: string
  alsoReportedBy?: string[]
}

/** A water clip from a news channel on YouTube, written by scripts/fetch-news.mjs. */
export type NewsVideo = { id: string; title: string; url: string; channel: string; thumbnail: string; publishedAt: string }

/** A water episode from a news podcast, written by scripts/fetch-news.mjs. */
export type NewsPodcast = { id: string; title: string; show: string; url: string; audio: string; image: string | null; duration: string | null; publishedAt: string }

/** A water feature article (explainer, long read) from an outlet in `articleSources`, written by scripts/fetch-news.mjs. */
export type NewsArticle = { id: string; title: string; summary: string; url: string; source: string; image: string | null; publishedAt: string }

/** A journal or newsletter issue (วารสาร/จุลสาร) from `journalFeeds` / `journalLinks`, written by scripts/fetch-news.mjs. */
export type NewsJournal = { id: string; title: string; url: string; source: string; publishedAt: string }

export type NewsFeed = { updatedAt: string; sources: string[]; items: NewsItem[]; videos?: NewsVideo[]; podcasts?: NewsPodcast[]; articles?: NewsArticle[]; journals?: NewsJournal[] }

export type Banner = (typeof banners)[number] & { url?: string; image?: string }

export type Sections = {
  lead: Story
  featured: Story[]
  latest: Story[]
  news: Story[]
  pop: Story[]
  life: Story[]
  wealth: Story[]
  editors: Story[]
  opinion: Story[]
  /** The water article (or a text-only story) for the "featured topic" card; null keeps its placeholder. */
  topic: Story | null
  videos: Story[]
  journals: Story[]
  /** Newest water podcast episode for the special-report band; null keeps its placeholder. */
  podcast: NewsPodcast | null
  banners: Banner[]
  /** the second carousel, further down the page */
  bannersLower: Banner[]
  all: Story[]
  /** Section headings; the anchors (#news, #pop …) stay the same. */
  titles: { news: string; pop: string; life: string; wealth: string }
}

export type LiveNewsState = {
  status: 'loading' | 'live' | 'empty' | 'error'
  updatedAt?: string
  sources: string[]
  sections: Sections
}

export const placeholderSections: Sections = {
  lead: leadStory,
  featured: featuredStories,
  latest: latestStories,
  news: newsStories,
  pop: popStories,
  life: lifeStories,
  wealth: wealthStories,
  editors: editorStories,
  opinion: opinionStories,
  topic: null,
  videos: [],
  journals: [],
  podcast: null,
  banners,
  bannersLower: banners,
  all: allStories,
  titles: { news: 'NEWS', pop: 'POP', life: 'LIFE', wealth: 'WEALTH' },
}

// Which fetched category fills which homepage section.
const SECTION_CATEGORIES = {
  news: 'มลพิษทางน้ำ',
  pop: 'น้ำท่วม',
  life: 'ภัยแล้ง',
  wealth: 'แหล่งน้ำ',
} as const

export function timeAgo(iso: string, now = Date.now()) {
  const then = new Date(iso).getTime()
  if (Number.isNaN(then)) return ''
  const minutes = Math.max(0, Math.round((now - then) / 60_000))
  if (minutes < 1) return 'เมื่อสักครู่'
  if (minutes < 60) return `${minutes} นาทีที่แล้ว`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} ชม.ที่แล้ว`
  const days = Math.round(hours / 24)
  if (days < 7) return `${days} วันที่แล้ว`
  return new Date(iso).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' })
}

function toStory(item: NewsItem): Story {
  const others = item.alsoReportedBy?.length ? ` · +${item.alsoReportedBy.length} สำนัก` : ''
  return {
    id: item.id,
    title: item.title,
    category: item.category,
    image: item.image,
    imageRelated: item.imageRelated,
    imageFromCategory: item.imageFromCategory,
    time: timeAgo(item.publishedAt),
    views: undefined,
    description: item.summary,
    source: item.source + others,
    url: item.url,
  }
}

function videoToStory(video: NewsVideo): Story {
  return {
    id: `yt-${video.id}`,
    title: video.title,
    category: 'วิดีโอ',
    image: video.thumbnail,
    time: timeAgo(video.publishedAt),
    source: video.channel,
    url: video.url,
  }
}

function articleToStory(article: NewsArticle): Story {
  return {
    id: `article-${article.id}`,
    title: article.title,
    category: 'บทความ',
    image: article.image,
    time: timeAgo(article.publishedAt),
    description: article.summary,
    source: article.source,
    url: article.url,
  }
}

export const JOURNAL_TAB = 'วารสาร/จุลสาร'

function journalToStory(journal: NewsJournal): Story {
  return {
    id: `journal-${journal.id}`,
    title: journal.title,
    category: JOURNAL_TAB,
    image: null,
    time: timeAgo(journal.publishedAt),
    source: journal.source,
    url: journal.url,
  }
}

/** How many LATEST stories show before "ดูข่าวทั้งหมด" (LatestList in App.tsx). */
export const LATEST_UP_FRONT = 5

/** Spread fetched stories over the homepage, padding with placeholders so the layout never breaks. */
export function buildSections(items: NewsItem[], videos: NewsVideo[] = [], podcasts: NewsPodcast[] = [], articles: NewsArticle[] = [], journals: NewsJournal[] = []): Sections {
  const newest = [...items].sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
  const used = new Set<string>()
  const take = (pool: NewsItem[], count: number, fallback: Story[]) => {
    const picked: Story[] = []
    const pictures = new Set<string>()
    for (const item of pool) {
      if (picked.length >= count) break
      if (used.has(item.id)) continue
      used.add(item.id)
      const story = toStory(item)
      // a borrowed picture already shown in this section would repeat next to a different story: show it as text instead
      if (story.image && pictures.has(story.image)) picked.push({ ...story, image: null, imageRelated: false, imageFromCategory: false })
      else picked.push(story)
      if (story.image) pictures.add(story.image)
    }
    return [...picked, ...fallback.slice(picked.length, count)]
  }
  const withImageFirst = [...newest.filter((i) => i.image), ...newest.filter((i) => !i.image)]

  // Lead: of the last day's pictured stories, the one the most outlets reported (newest wins a tie)
  const dayAgo = Date.now() - 86_400_000
  const leadPool = withImageFirst
    .filter((i) => i.image && Date.parse(i.publishedAt) >= dayAgo)
    .sort((a, b) => (b.alsoReportedBy?.length ?? 0) - (a.alsoReportedBy?.length ?? 0))
  const [lead] = take([...leadPool, ...withImageFirst], 1, [leadStory])
  const featured = take(withImageFirst, featuredStories.length, featuredStories)
  // Banners show pictured stories that no other section shows, and the two carousels show different ones.
  const bannerItems = withImageFirst.filter((i) => i.image && !used.has(i.id))
  const bannerSet = (offset: number): Banner[] => banners.map((placeholder, index) => {
    const item = bannerItems[offset + index]
    if (!item) return placeholder
    return {
      ...placeholder,
      eyebrow: `${item.source} / ${item.category}`,
      title: item.title,
      detail: timeAgo(item.publishedAt),
      label: 'อ่านต่อที่ต้นทาง',
      url: item.url,
      image: item.image ?? undefined,
    }
  })
  const upperBanners = bannerSet(0)
  const lowerBanners = bannerSet(banners.length)
  for (const item of bannerItems.slice(0, banners.length * 2)) used.add(item.id)

  // LATEST lists the newest stories not shown above it; the five it shows up front are not repeated further down
  const latestItems = newest.filter((i) => !used.has(i.id)).slice(0, 12)
  for (const item of latestItems.slice(0, LATEST_UP_FRONT)) used.add(item.id)
  const latest = [...latestItems.map(toStory), ...latestStories].slice(0, Math.max(latestStories.length, latestItems.length))
  const bySection = (key: keyof typeof SECTION_CATEGORIES, fallback: Story[]) =>
    take(newest.filter((i) => i.category === SECTION_CATEGORIES[key]), fallback.length, fallback)
  const news = bySection('news', newsStories)
  const pop = bySection('pop', popStories)
  const life = bySection('life', lifeStories)
  const wealth = bySection('wealth', wealthStories)
  const multiOutlet = newest.filter((i) => i.alsoReportedBy?.length)
  const editors = take([...multiOutlet, ...newest], editorStories.length, editorStories)
  // water features and explainers; the newest one is already on the featured-topic card
  const opinion = articles.slice(1, 4).map(articleToStory)
  // the newest water article; without one, a news story that has no picture
  const topic = articles[0] ? articleToStory(articles[0]) : take(newest.filter((i) => !i.image), 1, [])[0] ?? null


  return {
    lead,
    featured,
    latest,
    news,
    pop,
    life,
    wealth,
    editors,
    opinion,
    topic,
    videos: videos.map(videoToStory),
    journals: journals.map(journalToStory),
    podcast: podcasts[0] ?? null,
    banners: upperBanners,
    bannersLower: lowerBanners,
    all: newest.map(toStory),
    titles: { news: SECTION_CATEGORIES.news, pop: SECTION_CATEGORIES.pop, life: SECTION_CATEGORIES.life, wealth: SECTION_CATEGORIES.wealth },
  }
}

const REFRESH_MS = 10 * 60_000

/** Loads public/news.json, and reloads it every 10 minutes while the page is open. */
export function useLiveNews(): LiveNewsState {
  const [state, setState] = useState<LiveNewsState>({ status: 'loading', sources: [], sections: placeholderSections })
  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        const res = await fetch(`${import.meta.env.BASE_URL}news.json?t=${Date.now()}`, { cache: 'no-store' })
        if (!res.ok) throw new Error(String(res.status))
        const feed = (await res.json()) as NewsFeed
        if (cancelled) return
        setState(feed.items?.length
          ? { status: 'live', updatedAt: feed.updatedAt, sources: feed.sources ?? [], sections: buildSections(feed.items, feed.videos, feed.podcasts, feed.articles, feed.journals) }
          : { status: 'empty', updatedAt: feed.updatedAt, sources: feed.sources ?? [], sections: placeholderSections })
      } catch {
        if (!cancelled) setState((prev) => (prev.status === 'live' ? prev : { status: 'error', sources: [], sections: placeholderSections }))
      }
    }
    void load()
    const timer = window.setInterval(load, REFRESH_MS)
    return () => { cancelled = true; window.clearInterval(timer) }
  }, [])
  return state
}

export const NewsContext = createContext<LiveNewsState>({ status: 'loading', sources: [], sections: placeholderSections })
export const useNews = () => useContext(NewsContext)
