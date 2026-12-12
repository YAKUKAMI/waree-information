export type Story = {
  id: string
  title: string
  category: string
  image: string | null
  time?: string
  views?: string
  /** How many readers opened the original article (see useStoryViews in App.tsx). */
  viewCount?: number
  /** The picture comes from another report of the same news (labelled on the card). */
  imageRelated?: boolean
  /** The picture is from a similar story in the same category (labelled as an illustration). */
  imageFromCategory?: boolean
  description?: string
  /** Outlet or agency that published the original story. */
  source?: string
  /** Link to the original article on the source's website. */
  url?: string
}

// TODO: Replace these placeholders with approved water-related news before publishing.
// TODO: Add licensed water-related images; null keeps a labeled placeholder in every story card.
const WATER_NEWS_PLACEHOLDER = 'รอเพิ่มข่าวที่เกี่ยวกับน้ำ'
const WATER_NEWS_DESCRIPTION = 'เพิ่มเนื้อหาข่าวเกี่ยวกับน้ำ พร้อมแหล่งอ้างอิงที่ตรวจสอบได้'
// TODO: Set `source` (outlet name) and `url` (original article link) on every story.
// Cards fall back to SOURCE_PLACEHOLDER and an in-page link until both are filled in.
export const SOURCE_PLACEHOLDER = 'รอระบุแหล่งข่าว'

export const navItems = [
  { label: 'HOME', href: '#home' },
  { label: 'MAP', href: '#risk-map' },
  { label: 'NEWS', href: '#news' },
  { label: 'VIDEO', href: '#video' },
  { label: 'POLL', href: '#polls' },
  { label: 'JOURNAL', href: '#journal' },
]

export const leadStory: Story = {
  id: 'water-story-01',
  title: WATER_NEWS_PLACEHOLDER,
  category: 'WATER',
  image: null, // TODO: Add an approved water-related image.
  time: 'รออัปเดต',
  views: '—',
  description: WATER_NEWS_DESCRIPTION,
}

export const featuredStories: Story[] = [
  {
    id: 'water-story-02',
    title: WATER_NEWS_PLACEHOLDER,
    category: 'WATER',
    image: null, // TODO: Add an approved water-related image.
    time: 'รออัปเดต',
    views: '—',
  },
  {
    id: 'water-story-03',
    title: WATER_NEWS_PLACEHOLDER,
    category: 'WATER',
    image: null, // TODO: Add an approved water-related image.
    time: 'รออัปเดต',
    views: '—',
  },
  {
    id: 'water-story-04',
    title: WATER_NEWS_PLACEHOLDER,
    category: 'WATER',
    image: null, // TODO: Add an approved water-related image.
    time: 'รออัปเดต',
    views: '—',
  },
  {
    id: 'water-story-05',
    title: WATER_NEWS_PLACEHOLDER,
    category: 'WATER',
    image: null, // TODO: Add an approved water-related image.
    time: 'รออัปเดต',
    views: '—',
  },
  {
    id: 'water-story-06',
    title: WATER_NEWS_PLACEHOLDER,
    category: 'WATER',
    image: null, // TODO: Add an approved water-related image.
    time: 'รออัปเดต',
    views: '—',
  },
  {
    id: 'water-story-07',
    title: WATER_NEWS_PLACEHOLDER,
    category: 'WATER',
    image: null, // TODO: Add an approved water-related image.
    time: 'รออัปเดต',
    views: '—',
  },
]

export const latestStories: Story[] = [
  {
    id: 'water-story-08',
    title: WATER_NEWS_PLACEHOLDER,
    category: 'WATER',
    image: null, // TODO: Add an approved water-related image.
    time: 'รออัปเดต',
  },
  leadStory,
  {
    id: 'water-story-09',
    title: WATER_NEWS_PLACEHOLDER,
    category: 'WATER',
    image: null, // TODO: Add an approved water-related image.
    time: 'รออัปเดต',
  },
  {
    id: 'water-story-10',
    title: WATER_NEWS_PLACEHOLDER,
    category: 'WATER',
    image: null, // TODO: Add an approved water-related image.
    time: 'รออัปเดต',
  },
  {
    id: 'water-story-11',
    title: WATER_NEWS_PLACEHOLDER,
    category: 'WATER',
    image: null, // TODO: Add an approved water-related image.
    time: 'รออัปเดต',
  },
  {
    id: 'water-story-12',
    title: WATER_NEWS_PLACEHOLDER,
    category: 'WATER',
    image: null, // TODO: Add an approved water-related image.
    time: 'รออัปเดต',
  },
]

export const newsStories: Story[] = [
  {
    id: 'water-story-13',
    title: WATER_NEWS_PLACEHOLDER,
    category: 'WATER',
    image: null, // TODO: Add an approved water-related image.
    views: '—',
  },
  {
    id: 'water-story-14',
    title: WATER_NEWS_PLACEHOLDER,
    category: 'WATER',
    image: null, // TODO: Add an approved water-related image.
    views: '—',
  },
  {
    id: 'water-story-15',
    title: WATER_NEWS_PLACEHOLDER,
    category: 'WATER',
    image: null, // TODO: Add an approved water-related image.
    views: '—',
  },
  {
    id: 'water-story-16',
    title: WATER_NEWS_PLACEHOLDER,
    category: 'WATER',
    image: null, // TODO: Add an approved water-related image.
    views: '—',
  },
]

export const popStories: Story[] = [
  {
    id: 'water-story-17',
    title: WATER_NEWS_PLACEHOLDER,
    category: 'WATER',
    image: null, // TODO: Add an approved water-related image.
    views: '—',
  },
  {
    id: 'water-story-18',
    title: WATER_NEWS_PLACEHOLDER,
    category: 'WATER',
    image: null, // TODO: Add an approved water-related image.
    views: '—',
  },
  {
    id: 'water-story-19',
    title: WATER_NEWS_PLACEHOLDER,
    category: 'WATER',
    image: null, // TODO: Add an approved water-related image.
    views: '—',
  },
  {
    id: 'water-story-20',
    title: WATER_NEWS_PLACEHOLDER,
    category: 'WATER',
    image: null, // TODO: Add an approved water-related image.
    views: '—',
  },
]

export const lifeStories: Story[] = [
  {
    id: 'water-story-21',
    title: WATER_NEWS_PLACEHOLDER,
    category: 'WATER',
    image: null, // TODO: Add an approved water-related image.
    views: '—',
  },
  {
    id: 'water-story-22',
    title: WATER_NEWS_PLACEHOLDER,
    category: 'WATER',
    image: null, // TODO: Add an approved water-related image.
    views: '—',
  },
  {
    id: 'water-story-23',
    title: WATER_NEWS_PLACEHOLDER,
    category: 'WATER',
    image: null, // TODO: Add an approved water-related image.
    views: '—',
  },
  {
    id: 'water-story-24',
    title: WATER_NEWS_PLACEHOLDER,
    category: 'WATER',
    image: null, // TODO: Add an approved water-related image.
    views: '—',
  },
]

export const wealthStories: Story[] = [
  {
    id: 'water-story-25',
    title: WATER_NEWS_PLACEHOLDER,
    category: 'WATER',
    image: null, // TODO: Add an approved water-related image.
    views: '—',
  },
  {
    id: 'water-story-26',
    title: WATER_NEWS_PLACEHOLDER,
    category: 'WATER',
    image: null, // TODO: Add an approved water-related image.
    views: '—',
  },
  {
    id: 'water-story-27',
    title: WATER_NEWS_PLACEHOLDER,
    category: 'WATER',
    image: null, // TODO: Add an approved water-related image.
    views: '—',
  },
  {
    id: 'water-story-28',
    title: WATER_NEWS_PLACEHOLDER,
    category: 'WATER',
    image: null, // TODO: Add an approved water-related image.
    views: '—',
  },
]

export const editorStories: Story[] = [
  {
    id: 'water-story-29',
    title: WATER_NEWS_PLACEHOLDER,
    category: 'WATER',
    image: null, // TODO: Add an approved water-related image.
    views: '—',
  },
  {
    id: 'water-story-30',
    title: WATER_NEWS_PLACEHOLDER,
    category: 'WATER',
    image: null, // TODO: Add an approved water-related image.
    views: '—',
  },
  {
    id: 'water-story-31',
    title: WATER_NEWS_PLACEHOLDER,
    category: 'WATER',
    image: null, // TODO: Add an approved water-related image.
    views: '—',
  },
  {
    id: 'water-story-32',
    title: WATER_NEWS_PLACEHOLDER,
    category: 'WATER',
    image: null, // TODO: Add an approved water-related image.
    views: '—',
  },
]

export const opinionStories: Story[] = [
  {
    id: 'water-story-33',
    title: WATER_NEWS_PLACEHOLDER,
    category: 'WATER',
    image: null, // TODO: Add an approved water-related image.
    views: '—',
  },
  {
    id: 'water-story-34',
    title: WATER_NEWS_PLACEHOLDER,
    category: 'WATER',
    image: null, // TODO: Add an approved water-related image.
    views: '—',
  },
  {
    id: 'water-story-35',
    title: WATER_NEWS_PLACEHOLDER,
    category: 'WATER',
    image: null, // TODO: Add an approved water-related image.
    views: '—',
  },
]

export const banners = [
  {
    eyebrow: 'WATER / NEWS',
    title: 'รอเพิ่มข่าว\nเกี่ยวกับน้ำ',
    detail: 'เพิ่มข่าวและแหล่งอ้างอิงที่ตรวจสอบได้ที่นี่',
    label: 'WAITING FOR NEWS',
    background: 'rose',
  },
  {
    eyebrow: 'WATER / ENVIRONMENT',
    title: 'รอเพิ่มข่าว\nคุณภาพน้ำ',
    detail: 'รอข้อมูลข่าวและความคืบหน้าจากแหล่งที่เชื่อถือได้',
    label: 'WAITING FOR NEWS',
    background: 'sand',
  },
  {
    eyebrow: 'WATER / COMMUNITY',
    title: 'รอเพิ่มข่าว\nจากชุมชน',
    detail: 'เพิ่มเรื่องราวจากชุมชนพร้อมข้อมูลประกอบที่ตรวจสอบได้',
    label: 'WAITING FOR NEWS',
    background: 'blue',
  },
]

export const allStories = [
  leadStory,
  ...featuredStories,
  ...latestStories,
  ...newsStories,
  ...popStories,
  ...lifeStories,
  ...wealthStories,
  ...editorStories,
  ...opinionStories,
]
