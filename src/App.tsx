import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { A11y, Autoplay } from 'swiper/modules'
import { Swiper, SwiperSlide } from 'swiper/react'
import type { Swiper as SwiperInstance } from 'swiper'
import 'swiper/css'
import wareeLogo from './assets/waree-information-logo.png'
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Clock3,
  Droplets,
  FlaskConical,
  Eye,
  Menu,
  Newspaper,
  Play,
  Search,
  Sun,
  UserRound,
  Waves,
  X,
} from 'lucide-react'
import { navItems, type Story, SOURCE_PLACEHOLDER } from './data/homepage'
import { SOURCE_TYPE_LABEL, sourceType } from './data/sourceTypes'
import { MemberPage, PollsPage } from './components/CommunityPages'
import { type Banner, JOURNAL_TAB, LATEST_UP_FRONT, type LiveNewsState, NewsContext, timeAgo, useLiveNews, useNews } from './data/liveNews'
import { useAuth } from './lib/auth'
import { community } from './lib/community'
import MemberPanel from './components/MemberPanel'
import PollPanel from './components/PollPanel'
import CommunityPoll from './components/CommunityPoll'
import { usePhone } from './lib/usePhone'
import AboutMenu from './components/AboutMenu'
import DailySummary from './components/DailySummary'
import SocialIcons from './components/SocialIcons'
import ShareButton from './components/ShareButton'
import { nextWaterDay } from './data/waterDays'
import './App.css'

const RiskMap = lazy(() => import('./components/RiskMap'))

function Brand() {
  return (
    <a className="brand" href="#home" aria-label="WAREE information หน้าหลัก">
      <img className="brand-logo" src={wareeLogo} alt="" />
    </a>
  )
}

/** Menu item for the current address: pages map to their menu item, homepage anchors to theirs, anything else to HOME. */
function currentNavHref() {
  const hash = window.location.hash
  if (hash === '#polls' || hash.startsWith('#member/')) return '#polls'
  if (hash.startsWith(ALL_NEWS)) {
    let category = ''
    try { category = decodeURIComponent(hash.slice(ALL_NEWS.length + 1)) } catch { /* malformed: treat as all news */ }
    return category === JOURNAL_TAB ? '#journal' : category === VIDEO_TAB ? '#video' : '#news'
  }
  return navItems.some((item) => item.href === hash) ? hash : '#home'
}

/** Caps a drop-down at the room left below its top edge, so its last item and its buttons stay reachable on short (landscape) screens. */
function useFitBelow<T extends HTMLElement>(open: boolean) {
  const ref = useRef<T | null>(null)
  useEffect(() => {
    const el = ref.current
    if (!open || !el) return
    const fit = () => { el.style.maxHeight = `${Math.max(120, window.innerHeight - el.getBoundingClientRect().top - 16)}px`; el.style.overflowY = 'auto' }
    fit()
    window.addEventListener('resize', fit)
    window.addEventListener('scroll', fit, { passive: true })
    return () => { window.removeEventListener('resize', fit); window.removeEventListener('scroll', fit) }
  }, [open])
  return ref
}

function SiteHeader() {
  const [query, setQuery] = useState('')
  const phone = usePhone()
  // desktop: the header sticks with only the menu bar showing, so it is pulled up by the height above the bar
  const headerRef = useRef<HTMLElement | null>(null)
  useEffect(() => {
    const header = headerRef.current
    const nav = header?.querySelector<HTMLElement>('.primary-nav')
    if (!header || !nav) return
    const measure = () => header.style.setProperty('--nav-offset', `${nav.offsetTop}px`)
    const observer = new ResizeObserver(measure)
    observer.observe(header)
    return () => observer.disconnect()
  }, [])
  const { user, loginOpen: memberOpen, toggleLogin, closeLogin } = useAuth()
  const { sections } = useNews()
  const [menuOpen, setMenuOpen] = useState(false)
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false)
  // results fold away when the reader goes elsewhere (outside click, menu, another section, Escape); the query stays
  const [resultsOpen, setResultsOpen] = useState(false)
  useEffect(() => {
    if (!resultsOpen) return
    const close = () => setResultsOpen(false)
    const onDown = (e: MouseEvent) => { if (!(e.target as Element).closest('.search-wrap')) close() }
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (document.activeElement?.closest('.search-results')) document.querySelector<HTMLInputElement>('.search-wrap input')?.focus()
      close()
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    window.addEventListener('hashchange', close)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); window.removeEventListener('hashchange', close) }
  }, [resultsOpen])
  // which menu item matches the page or homepage section in the address bar
  const [activeHref, setActiveHref] = useState(currentNavHref)
  useEffect(() => {
    const update = () => setActiveHref(currentNavHref())
    window.addEventListener('hashchange', update)
    return () => window.removeEventListener('hashchange', update)
  }, [])
  // the sign-in box takes focus when it opens, so keyboard users land in the form
  useEffect(() => {
    if (!memberOpen) return
    const frame = requestAnimationFrame(() => document.querySelector<HTMLElement>('.member-popover input, .member-popover button:not(.member-popover-close)')?.focus({ preventScroll: true }))
    return () => cancelAnimationFrame(frame)
  }, [memberOpen])
  const allStories = sections.all
  useEffect(() => {
    if (!menuOpen) return
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') { setMenuOpen(false); document.querySelector<HTMLElement>('.menu-toggle')?.focus() } }
    // turning the phone sideways swaps in the wide menu bar, which has no close button: drop the phone menu and its scroll lock
    const wide = window.matchMedia('(min-width: 681px)')
    const onWide = () => { if (wide.matches) setMenuOpen(false) }
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKey)
    wide.addEventListener('change', onWide)
    return () => { document.body.style.overflow = previous; window.removeEventListener('keydown', onKey); wide.removeEventListener('change', onWide) }
  }, [menuOpen])
  useEffect(() => {
    if (!mobileSearchOpen) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setMobileSearchOpen(false); document.querySelector<HTMLElement>('.mobile-search-toggle')?.focus() } }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [mobileSearchOpen])
  useEffect(() => {
    if (!memberOpen) return
    // the header toggles handle their own clicks; closing here too would reopen the popover
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent) { if (e.key === 'Escape') closeLogin() }
      else if (!(e.target as Element).closest('.member-popover, .login-link, .account-button, .signup-link')) closeLogin(false)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', close)
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', close) }
  }, [memberOpen, closeLogin])
  const results = useMemo(() => {
    if (query.trim().length < 2) return []
    const seen = new Set<string>()
    return allStories.filter((story) => {
      const term = query.trim().toLowerCase()
      const titleMatches = story.title.toLowerCase().includes(term)
      const categoryMatches = story.category.toLowerCase().split(/[\s/]+/).some((category) => category.startsWith(term))
      const sourceMatches = (story.source ?? '').toLowerCase().includes(term)
      const matches = titleMatches || categoryMatches || sourceMatches
      if (!matches || seen.has(story.id)) return false
      seen.add(story.id)
      return true
    }).slice(0, 5)
  }, [query, allStories])
  const noMatch = query.trim().length >= 2 && results.length === 0
  const resultsRef = useFitBelow<HTMLDivElement>(resultsOpen && (results.length > 0 || noMatch))
  const mobileSearchRef = useFitBelow<HTMLDivElement>(mobileSearchOpen)
  const memberBodyRef = useFitBelow<HTMLDivElement>(memberOpen)
  // only one header layer (menu, search, account box) is open at a time
  const openMember = (view: 'signin' | 'signup') => { setMenuOpen(false); setMobileSearchOpen(false); setResultsOpen(false); toggleLogin(view) }
  // keyboard: arrow keys move between the search box and its results
  const onSearchKeys = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    const items = [...e.currentTarget.querySelectorAll<HTMLElement>('input, .search-results a')]
    const next = items[items.indexOf(document.activeElement as HTMLElement) + (e.key === 'ArrowDown' ? 1 : -1)]
    if (next) { e.preventDefault(); next.focus() }
  }

  return (
    <header className="site-header" ref={headerRef}>
      <div className="utility-row">
        <button
          className="icon-button menu-toggle"
          type="button"
          aria-label={menuOpen ? 'ปิดเมนู' : 'เปิดเมนู'}
          aria-expanded={menuOpen}
          onClick={() => {
            setMenuOpen((open) => !open)
            setMobileSearchOpen(false)
            setResultsOpen(false)
            closeLogin(false)
          }}
        >
          {menuOpen ? <X size={21} /> : <Menu size={21} />}
        </button>
        <SocialIcons className="social-links" />
        <Brand />
        <div className="header-tools">
          <button
            className="icon-button mobile-search-toggle"
            type="button"
            aria-label={mobileSearchOpen ? 'ปิดการค้นหา' : 'ค้นหาข่าว'}
            aria-expanded={mobileSearchOpen}
            onClick={() => {
              setMobileSearchOpen((open) => !open)
              setMenuOpen(false)
              closeLogin(false)
            }}
          >
            <Search size={17} />
          </button>
          {/* focus leaving the search group folds the results; relatedTarget is null when a click doesn't move focus (Safari links) */}
          <div className="search-wrap" onKeyDown={onSearchKeys} onBlur={(e) => { if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setResultsOpen(false) }}>
            <label className="search-box">
              <span className="sr-only">ค้นหาข่าว</span>
              <input
                type="search"
                value={query}
                onChange={(event) => { setQuery(event.target.value); setResultsOpen(true) }}
                onFocus={() => { setResultsOpen(true); setMenuOpen(false); if (memberOpen) closeLogin(false) }}
                placeholder={phone ? 'ค้นหา' : 'Search stories'}
              />
              <Search size={17} aria-hidden="true" />
            </label>
            <AnimatePresence>
              {resultsOpen && (results.length > 0 || noMatch) && (
                <motion.div
                  ref={resultsRef}
                  className="search-results"
                  initial={{ opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.18 }}
                  role="listbox"
                  aria-label="ผลการค้นหาข่าว"
                >
                  <span className="search-results-label">{noMatch ? `ไม่พบข่าวที่ตรงกับ “${query.trim()}”` : 'ผลการค้นหาข่าว'}</span>
                  {results.map((story) => (
                    <a {...storyLinkProps(story)} key={story.id} onClick={() => { setQuery(''); setResultsOpen(false) }}>
                      <span>{story.title}<small className="search-source">{storySource(story)}</small></span>
                      <ArrowUpRight size={14} />
                    </a>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
          {!user && (
            <button className="text-button signup-link" type="button" onClick={() => openMember('signup')}>
              SIGN UP
            </button>
          )}
          <button className="login-link" type="button" aria-expanded={memberOpen} onClick={() => openMember('signin')}>
            <UserRound size={16} aria-hidden="true" />
            <span>{user ? user.name : 'LOG IN'}</span>
          </button>
          <button className="icon-button account-button" type="button" aria-label={user ? `บัญชี ${user.name}` : 'เข้าสู่ระบบ'} aria-expanded={memberOpen} onClick={() => openMember('signin')}>
            <UserRound size={20} />
          </button>
          <AnimatePresence>
            {memberOpen && (
              <motion.div className="member-popover" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>
                <button type="button" className="member-popover-close" aria-label="ปิด" onClick={() => closeLogin()}><X size={16} /></button>
                <div ref={memberBodyRef}><MemberPanel /></div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
      <nav className={`primary-nav ${menuOpen ? 'is-open' : ''}`} aria-label="เมนูหลัก">
        {navItems.map((item, index) => (
          <a className={item.href === activeHref ? 'is-active' : ''} aria-current={item.href === activeHref ? (index === 0 || item.href === '#polls' ? 'page' : 'location') : undefined} href={item.href} key={item.label} onClick={() => setMenuOpen(false)}>
            {item.label}
          </a>
        ))}
        <AboutMenu onNavigate={() => setMenuOpen(false)} />
      </nav>
      <AnimatePresence>
        {mobileSearchOpen && (
          <motion.div ref={mobileSearchRef} className="mobile-search-panel" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>
            <label className="search-box">
              <span className="sr-only">ค้นหาข่าว</span>
              <input autoFocus type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="ค้นหาข่าว" />
              <Search size={17} aria-hidden="true" />
            </label>
            {noMatch && <p className="search-results-label">ไม่พบข่าวที่ตรงกับ “{query.trim()}”</p>}
            {results.length > 0 && <div className="mobile-search-results">{results.map((story) => <a {...storyLinkProps(story)} key={`mobile-${story.id}`} onClick={() => setMobileSearchOpen(false)}>{story.title}<ArrowUpRight size={13} /></a>)}</div>}
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  )
}

function PromoCarousel({ banners }: { banners: Banner[] }) {
  const [active, setActive] = useState(0)
  const reduceMotion = useReducedMotion()
  const swiperRef = useRef<SwiperInstance | null>(null)

  // no real stories yet (loading, or the feed failed): grey blocks, not template "waiting for news" slides
  if (banners.every((b) => !b.image && !b.url)) {
    return (
      <section className="promo-carousel" aria-label="แนะนำเรื่องเด่น" aria-busy="true">
        <div className="promo-banner promo-skeleton"><span /><span /><span /></div>
      </section>
    )
  }

  return (
    <section className="promo-carousel" aria-label="แนะนำเรื่องเด่น">
      <Swiper
        className="promo-swiper"
        modules={[Autoplay, A11y]}
        loop
        speed={650}
        autoplay={reduceMotion ? false : { delay: 6500, disableOnInteraction: false, pauseOnMouseEnter: true }}
        onSwiper={(swiper) => { swiperRef.current = swiper }}
        onSlideChange={(swiper) => setActive(swiper.realIndex)}
        a11y={{ enabled: true }}
      >
        {banners.map((slide) => (
          <SwiperSlide key={`${slide.title}-${slide.eyebrow}`}>
            <div className={`promo-banner promo-${slide.background}`}>
              <motion.div
                className="promo-content"
                initial={reduceMotion ? false : { opacity: 0, y: 12 }}
                whileInView={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35 }}
              >
                <span className="promo-eyebrow">{slide.eyebrow}</span>
                <h2>{slide.title.split('\n').map((line) => <span key={line}>{line}</span>)}</h2>
                <p>{slide.detail}</p>
                <a {...(slide.url ? { href: slide.url, target: '_blank', rel: 'noopener noreferrer' } : { href: '#news' })}>{slide.label}<ArrowRight size={15} /></a>
              </motion.div>
              {slide.image ? <PromoPhoto src={slide.image} /> : (
                <div className="promo-art" aria-hidden="true">
                  <span className="art-orbit orbit-one" />
                  <span className="art-orbit orbit-two" />
                  <span className="art-disc" />
                  <span className="art-card card-one" />
                  <span className="art-card card-two" />
                </div>
              )}
            </div>
          </SwiperSlide>
        ))}
      </Swiper>
      <div className="promo-controls">
        <button type="button" aria-label="แบนเนอร์ก่อนหน้า" onClick={() => swiperRef.current?.slidePrev()}><ArrowLeft size={16} /></button>
        <span>{String(active + 1).padStart(2, '0')} <i>/</i> {String(banners.length).padStart(2, '0')}</span>
        <button type="button" aria-label="แบนเนอร์ถัดไป" onClick={() => swiperRef.current?.slideNext()}><ArrowRight size={16} /></button>
      </div>
    </section>
  )
}

/**
 * Some outlets send `Cross-Origin-Resource-Policy: same-origin`, which Safari enforces on hot-linked images.
 * On the first error, retry the same picture through the wsrv.nl image proxy; after that, give up.
 */
function useHotlinkedImage(src: string) {
  const [attempt, setAttempt] = useState(0)
  return {
    src: attempt === 0 ? src : `https://wsrv.nl/?url=${encodeURIComponent(src)}`,
    failed: attempt > 1,
    onError: () => setAttempt((n) => n + 1),
  }
}

/** The banner story's own picture, hot-linked from the outlet; if it fails, the gradient stays on its own. */
function PromoPhoto({ src }: { src: string }) {
  const image = useHotlinkedImage(src)
  if (image.failed) return null
  return <img className="promo-photo" src={image.src} alt="" loading="lazy" referrerPolicy="no-referrer" decoding="async" onError={image.onError} />
}

/** The featured article's picture behind the card text; if it fails, the gradient stays on its own. */
function SponsorPhoto({ src }: { src: string }) {
  const image = useHotlinkedImage(src)
  if (image.failed) return null
  return <img className="sponsor-photo" src={image.src} alt="" loading="lazy" referrerPolicy="no-referrer" decoding="async" onError={image.onError} />
}

function storySource(story: Story) {
  return story.source ?? SOURCE_PLACEHOLDER
}

/** Hub stories open the original article on the source's site in a new tab. */
function storyLinkProps(story: Story, fallback = '#news') {
  return story.url
    ? { href: story.url, target: '_blank', rel: 'noopener noreferrer' }
    : { href: fallback }
}

function SourceBadge({ story }: { story: Story }) {
  const type = sourceType(story.source)
  return (
    <>
      <span className={`source-badge ${story.source ? '' : 'is-pending'}`}><Newspaper size={12} aria-hidden="true" />{storySource(story)}</span>
      {story.source && <SourceTypeTag type={type} />}
    </>
  )
}

/** Who published it: shown on every card; in one-line lists only when it is not a news outlet. */
function SourceTypeTag({ type }: { type: ReturnType<typeof sourceType> }) {
  return <span className={`source-type is-${type}`}>{SOURCE_TYPE_LABEL[type]}</span>
}

/** Source line for compact lists: "ข่าวสด", or "กรมควบคุมมลพิษ · หน่วยงานรัฐ" when it is not a news outlet. */
function storySourceLine(story: Story) {
  const type = sourceType(story.source)
  return type === 'news' || !story.source ? storySource(story) : <>{storySource(story)} <SourceTypeTag type={type} /></>
}

function StoryMeta({ story }: { story: Story }) {
  return (
    <div className="story-meta">
      <SourceBadge story={story} />
      <span>{story.category}</span>
      {story.time && <span className="meta-time"><Clock3 size={12} />{story.time}</span>}
    </div>
  )
}

function StoryVisual({
  story,
  className = '',
  loading = 'lazy',
  fetchPriority,
  note = false,
}: {
  story: Story
  className?: string
  loading?: 'eager' | 'lazy'
  fetchPriority?: 'high' | 'low' | 'auto'
  /** label the picture on top of it; story and lead cards put it under the picture instead (ImageNote) */
  note?: boolean
}) {
  if (!story.image) return <CategoryArt story={story} className={className} />
  const image = <RemoteImage story={story} className={className} src={story.image} loading={loading} fetchPriority={fetchPriority} />
  const text = note && imageNoteText(story)
  return text ? <>{image}<span className="image-related-label">{text}</span></> : image
}

function imageNoteText(story: Story) {
  if (!story.image) return null
  return story.imageRelated ? 'ภาพจากข่าวที่เกี่ยวข้อง' : story.imageFromCategory ? `ภาพประกอบจากข่าว${story.category}` : null
}

/** Caption under a borrowed picture: on top of it, the label hid words printed in the source image. */
function ImageNote({ story }: { story: Story }) {
  const text = imageNoteText(story)
  return text ? <span className="image-caption">{text}</span> : null
}

// Stories without a usable photo get an illustration for their category, clearly labelled as one.
const CATEGORY_ART: Record<string, { icon: typeof Waves; tone: string }> = {
  'มลพิษทางน้ำ': { icon: FlaskConical, tone: 'pollution' },
  'น้ำท่วม': { icon: Waves, tone: 'flood' },
  'ภัยแล้ง': { icon: Sun, tone: 'drought' },
  'น้ำประปา-น้ำดื่ม': { icon: Droplets, tone: 'tap' },
}

function CategoryArt({ story, className }: { story: Story; className: string }) {
  const art = CATEGORY_ART[story.category] ?? { icon: Droplets, tone: 'source' }
  const Icon = art.icon
  return (
    <div className={`story-image-placeholder story-art tone-${art.tone} ${className}`} aria-hidden="true">
      <Icon className="story-art-icon" strokeWidth={1.4} />
      <span className="story-art-label">ภาพประกอบ · {story.category}</span>
    </div>
  )
}

/** News-site images are hot-linked; if one fails even through the proxy, show the placeholder instead. */
function RemoteImage({ story, src, className, loading, fetchPriority }: { story: Story; src: string; className: string; loading: 'eager' | 'lazy'; fetchPriority?: 'high' | 'low' | 'auto' }) {
  const image = useHotlinkedImage(src)
  if (image.failed) return <CategoryArt story={story} className={className} />
  return <img className={className} src={image.src} alt="" loading={loading} fetchPriority={fetchPriority} referrerPolicy="no-referrer" decoding="async" onError={image.onError} />
}

function StoryCard({ story, size = 'normal', rank }: { story: Story; size?: 'normal' | 'large' | 'compact'; rank?: number }) {
  const reduceMotion = useReducedMotion()
  return (
    <motion.article
      className={`story-card story-${size}`}
      initial={reduceMotion ? false : { opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.12 }}
      transition={{ duration: 0.35, delay: rank ? Math.min(rank * 0.04, 0.2) : 0 }}
      whileHover={reduceMotion ? undefined : { y: -4 }}
    >
      <a {...storyLinkProps(story)} className="story-link">
        <div className="story-figure">
          <div className="story-image-wrap">
            <StoryVisual story={story} loading="lazy" />
          </div>
          <ImageNote story={story} />
        </div>
        <div className="story-copy">
          <StoryMeta story={story} />
          <h3>{story.title}</h3>
          {story.description && story.description.trim() !== story.title.trim() && <p>{story.description}</p>}
          <div className="story-stats">
            {story.views !== undefined ? <span className="view-count"><Eye size={12} /> {story.views}</span> : <span />}
            <span className="read-more">อ่านต่อที่ต้นทาง <ArrowUpRight size={12} /></span>
          </div>
        </div>
      </a>
      {story.url && <ShareButton title={story.title} url={story.url} />}
    </motion.article>
  )
}

function LeadStory({ story }: { story: Story }) {
  const reduceMotion = useReducedMotion()
  return (
    <motion.article
      className="lead-story"
      initial={reduceMotion ? false : { opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.55, ease: 'easeOut' }}
    >
      <a {...storyLinkProps(story)} className="lead-link">
        <div className="lead-image-wrap">
          <StoryVisual story={story} loading="eager" fetchPriority="high" />
        </div>
        <ImageNote story={story} />
        <div className="lead-copy">
          <StoryMeta story={story} />
          <h1>{story.title}</h1>
          <p>{story.description}</p>
          <div className="story-stats">{story.views !== undefined ? <span className="view-count"><Eye size={13} /> {story.views}</span> : <span />}<span className="read-more">อ่านต่อที่ต้นทาง <ArrowUpRight size={13} /></span></div>
        </div>
      </a>
      {story.url && <ShareButton title={story.title} url={story.url} />}
    </motion.article>
  )
}

function LatestList() {
  const { status, updatedAt, sections } = useNews()
  const visibleStories = sections.latest.slice(0, LATEST_UP_FRONT)
  return (
    <section className="latest-panel" aria-labelledby="latest-heading">
      <div className="section-kicker"><span className="live-dot" /> {status === 'live' ? 'LIVE WATER NEWS' : status === 'loading' ? 'LOADING…' : 'WAITING FOR WATER NEWS'}</div>
      <div className="latest-heading-row"><h2 id="latest-heading">LATEST</h2><span>{status === 'live' && updatedAt ? `อัปเดต ${timeAgo(updatedAt)}` : 'รอเพิ่มข่าวเกี่ยวกับน้ำ'}</span></div>
      <div className="latest-list">
        {visibleStories.map((story, index) => (
          <a className="latest-item" {...storyLinkProps(story)} key={`${story.id}-latest`}>
            <span className="latest-number">{String(index + 1).padStart(2, '0')}</span>
            <StoryVisual story={story} loading="lazy" />
            <span className="latest-copy"><span>{storySourceLine(story)} · {story.category}</span><strong>{story.title}</strong><small>{story.time}</small></span>
          </a>
        ))}
      </div>
      {sections.latest.length > LATEST_UP_FRONT && <a className="more-link latest-more" href={allNewsHref()}>
        ดูข่าวทั้งหมด <ArrowRight size={14} />
      </a>}
    </section>
  )
}

/** Stories readers opened most, by the read-through counts; hidden until anything has been opened. */
function MostPopular() {
  const popular = useNews().sections.all.filter((s) => s.viewCount).sort((a, b) => b.viewCount! - a.viewCount!).slice(0, 5)
  if (!popular.length) return null
  return (
    <section className="latest-panel popular-panel" aria-labelledby="popular-heading">
      <div className="latest-heading-row"><h2 id="popular-heading">MOST POPULAR</h2></div>
      <div className="latest-list">
        {popular.map((story, index) => (
          <a className="latest-item is-text" {...storyLinkProps(story)} key={`${story.id}-popular`}>
            <span className="latest-number">{String(index + 1).padStart(2, '0')}</span>
            <span className="latest-copy"><span>{storySourceLine(story)} · {story.category}</span><strong>{story.title}</strong>{story.views && <small className="view-count"><Eye size={11} /> {story.views}</small>}</span>
          </a>
        ))}
      </div>
    </section>
  )
}

/** Today's water observance, or the next one with a countdown. */
function WaterDayNote() {
  const day = nextWaterDay()
  return (
    <div className="side-note water-day">
      <span className="section-overline">{day.daysAway === 0 ? 'วันนี้ในเรื่องน้ำ' : `วันสำคัญเรื่องน้ำ · อีก ${day.daysAway} วัน (${day.day} ${THAI_MONTHS[day.month - 1]})`}</span>
      <h3>{day.name}</h3>
      <p>{day.about}</p>
      <a href={allNewsHref()}>อ่านข่าวน้ำทั้งหมด <ArrowRight size={13} /></a>
    </div>
  )
}
/** Paid placement for Hamster Hub (hamsterhub.co). Until their free AI Kickoff session ends (18 Dec 2026, 21:00) the card
 *  is the event's poster (public/ads/ai-kickoff.webp, supplied by the site owner); after that it points to their homepage. Labelled as an ad and linked with rel="sponsored". */
const AI_KICKOFF_ENDS = Date.parse('2026-12-18T21:00:00+07:00')

/** 'poster' sits under the article card; 'banner', 'camp' and 'work' fill empty space lower down (desktop only). */
function HamsterHubAd({ kind = 'poster', className = '' }: { kind?: 'poster' | 'banner' | 'camp' | 'work'; className?: string }) {
  const kickoff = Date.now() < AI_KICKOFF_ENDS
  if (kind === 'banner' && kickoff) {
    return (
      <a href="https://www.hamsterhub.co/kickoff" target="_blank" rel="sponsored noopener noreferrer" className={`ad-poster ${className}`}>
        <img src="https://hamsterhub.co/kickoff-site/img/og.webp" alt="AI Kickoff ใช้ AI เป็นใน 2 ชั่วโมง · 18 ธันวาคม 2569 · 19:00–21:00 น. · Discord · ฟรี" width={1200} height={630} loading="lazy" decoding="async" referrerPolicy="no-referrer" />
        <span className="ad-poster-label">โฆษณา</span>
      </a>
    )
  }
  if (kind === 'work') {
    return (
      <a href="https://www.hamsterhub.co/" target="_blank" rel="sponsored noopener noreferrer" className={`sponsor-card has-story ${className}`}>
        <SponsorPhoto src="https://www.hamsterhub.co/hamtercocol/img/kk-web.webp" />
        <span className="sponsor-label">โฆษณา · Hamster Hub</span>
        <strong>ผลงานจริง<br />จากค่าย Hamster Hub</strong>
        <span className="sponsor-cta">ดูผลงาน <ArrowUpRight size={12} /></span>
      </a>
    )
  }
  if (kind === 'poster' && kickoff) {
    return (
      <a href="https://www.hamsterhub.co/kickoff" target="_blank" rel="sponsored noopener noreferrer" className="ad-poster">
        <img
          src={`${import.meta.env.BASE_URL}ads/ai-kickoff.webp`}
          alt="AI Kickoff ใช้ AI เป็นใน 2 ชั่วโมง ฟรี · 18 ธันวาคม 2569 เวลา 19:00–21:00 น. · เรียนออนไลน์ผ่าน Discord · hamsterhub.co/kickoff"
          width={701}
          height={878}
          loading="lazy"
          decoding="async"
        />
        <span className="ad-poster-label">โฆษณา</span>
      </a>
    )
  }
  return (
    <a href="https://www.hamsterhub.co/" target="_blank" rel="sponsored noopener noreferrer" className={`sponsor-card has-story ${className}`}>
      <SponsorPhoto src="https://www.hamsterhub.co/hamtercocol/img/kk-game.webp" />
      <span className="sponsor-label">โฆษณา · Hamster Hub</span>
      <strong>ค่ายทำเกมและเว็บ<br />ของ Hamster Hub</strong>
      <span className="sponsor-cta">ดูกิจกรรม <ArrowUpRight size={12} /></span>
    </a>
  )
}

const THAI_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.']

function SponsorCard() {
  const topic = useNews().sections.topic
  if (topic) {
    return (
      <a {...storyLinkProps(topic)} className="sponsor-card has-story">
        {topic.image && <SponsorPhoto src={topic.image} />}
        <span className="sponsor-label">{topic.category === 'บทความ' ? 'WATER / ARTICLE' : 'WATER / FEATURED TOPIC'} · {storySource(topic)}</span>
        {!topic.image && <div className="sponsor-art" aria-hidden="true"><span /><span /><span /></div>}
        <strong>{topic.title}</strong>
        <span className="sponsor-cta">อ่านต่อที่ต้นทาง <ArrowUpRight size={12} /></span>
      </a>
    )
  }
  return (
    <a href="#wealth" className="sponsor-card">
      <span className="sponsor-label">WATER / FEATURED TOPIC</span>
      <div className="sponsor-art" aria-hidden="true"><span /><span /><span /></div>
      <strong>รอเพิ่มบทความ<br />เกี่ยวกับน้ำ</strong>
      <span className="sponsor-cta">WAITING FOR CONTENT <ArrowUpRight size={12} /></span>
    </a>
  )
}

/** `#all-news` opens the all-stories page; `#all-news/<category>` opens one category tab. */
const ALL_NEWS = '#all-news'
const allNewsHref = (category?: string) => (category ? `${ALL_NEWS}/${encodeURIComponent(category)}` : ALL_NEWS)
const VIDEO_TAB = 'วิดีโอ'
const CATEGORY_ORDER = ['มลพิษทางน้ำ', 'น้ำท่วม', 'ภัยแล้ง', 'น้ำประปา-น้ำดื่ม', 'แหล่งน้ำ']

function SectionHeading({ title, viewAll = ALL_NEWS }: { title: string; viewAll?: string | null }) {
  return (
    <div className="section-heading">
      <div><h2>{title}</h2></div>
      {viewAll && <a href={viewAll} className="more-link">VIEW ALL <ArrowUpRight size={14} /></a>}
    </div>
  )
}

/** BBC-style row of headline-only links under the picture stories. */
function HeadlineRow({ stories }: { stories: Story[] }) {
  if (!stories.length) return null
  return (
    <div className="editorial-more">
      {stories.map((story) => (
        <a className="editorial-more-item" {...storyLinkProps(story)} key={story.id}>
          <small>{storySourceLine(story)} · {story.time}</small>
          <strong>{story.title}</strong>
        </a>
      ))}
    </div>
  )
}

function EditorialSection({ id, title, stories, featured = false }: { id: string; title: string; stories: Story[]; featured?: boolean }) {
  const [primary, ...rest] = stories
  const side = rest.slice(0, 2)
  const more = rest.slice(2)
  // a lone extra headline goes under the lead story, filling the gap left beside the taller side cards
  const single = more.length === 1
  return (
    <section className={`editorial-section ${featured ? 'featured-section' : ''}`} id={id}>
      <SectionHeading title={title} viewAll={allNewsHref(title)} />
      <div className={`editorial-grid${single ? ' has-single-more' : ''}`}>
        <StoryCard story={primary} size="large" />
        <div className="editorial-side-grid">
          {side.map((story, index) => <StoryCard story={story} rank={index} key={story.id} />)}
        </div>
        {single && <HeadlineRow stories={more} />}
      </div>
      {!single && <HeadlineRow stories={more} />}
    </section>
  )
}

function CompactStoryRow({ story }: { story: Story }) {
  return (
    <a className="compact-story-row" {...storyLinkProps(story)}>
      <StoryVisual story={story} loading="lazy" />
      <span><small>{storySourceLine(story)} · {story.category}</small><strong>{story.title}</strong><em>{story.views !== undefined ? <span className="view-count"><Eye size={11} /> {story.views}</span> : story.time}</em></span>
      <ArrowUpRight className="compact-arrow" size={15} />
    </a>
  )
}

function EditorsPanel() {
  return (
    <aside className="editors-panel">
      <SectionHeading title={useNews().status === 'live' ? 'หลายสำนักรายงาน' : "EDITOR'S PICKS"} />
      <div className="editor-pick-list">{useNews().sections.editors.map((story) => <CompactStoryRow story={story} key={story.id} />)}</div>
    </aside>
  )
}

function MediaSection() {
  const { news: newsStories, pop: popStories, life: lifeStories, videos } = useNews().sections
  // Real clips from news channels first; placeholder cards only while there are fewer than three.
  const placeholders = [
    { story: newsStories[0], label: 'WATER NEWS', duration: '--:--' },
    { story: popStories[0], label: 'WATER SAFETY', duration: '--:--' },
    { story: lifeStories[1], label: 'COMMUNITY', duration: '--:--' },
  ]
  const cards = placeholders.map((placeholder, index) => (videos[index] ? { story: videos[index], label: 'YOUTUBE', duration: null } : placeholder))
  // a YouTube clip plays in its card (privacy-enhanced embed); a modified click still opens YouTube
  const [playing, setPlaying] = useState<string | null>(null)
  return (
    <section className="media-section" id="video">
      <SectionHeading title="VIDEO" viewAll={allNewsHref(VIDEO_TAB)} />
      <div className="media-feature-grid">
        {cards.map(({ story, label, duration }, index) => playing === story.id ? (
          <div className={`media-card media-card-${index + 1}`} key={story.id}>
            <div className="media-image">
              <iframe src={`https://www.youtube-nocookie.com/embed/${story.id.slice('yt-'.length)}?autoplay=1&rel=0`} title={story.title} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen />
            </div>
            <span className="media-label">{storySource(story)} · {label}</span>
            <strong><a className="media-title-link" href={story.url} target="_blank" rel="noopener noreferrer">{story.title}</a></strong>
          </div>
        ) : (
          <motion.a
            className={`media-card media-card-${index + 1}`} {...storyLinkProps(story, '#video')} key={story.id} whileHover={{ y: -4 }}
            onClick={label === 'YOUTUBE' ? (e) => { if (e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) { e.preventDefault(); setPlaying(story.id) } } : undefined}
          >
            <div className="media-image"><StoryVisual story={story} loading="lazy" note /><span className="play-button"><Play size={17} fill="currentColor" /></span>{duration && <span className="media-duration">{duration}</span>}</div>
            <span className="media-label">{storySource(story)} · {label}</span>
            <strong>{story.title}</strong>
          </motion.a>
        ))}
      </div>
    </section>
  )
}

function FeatureBand() {
  const { podcast } = useNews().sections
  if (podcast) {
    return (
      <section className="feature-band feature-podcast" id="feature">
        <div className="feature-band-copy">
          <span className="section-overline">WATER / PODCAST · {podcast.show}</span>
          <h2>{podcast.title}</h2>
          <p>{timeAgo(podcast.publishedAt)}{podcast.duration ? ` · ${podcast.duration}` : ''}</p>
          <audio className="feature-audio" controls preload="none" src={podcast.audio} aria-label={`ฟัง ${podcast.title}`} />
          <a href={podcast.url} target="_blank" rel="noopener noreferrer" className="light-link">ฟังที่ต้นทาง <ArrowUpRight size={15} /></a>
        </div>
        <div className="feature-band-portrait" aria-hidden="true">
          <span className="portrait-ring" />
          {podcast.image ? <img className="portrait-cover" src={podcast.image} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <span className="portrait-monogram">W</span>}
        </div>
      </section>
    )
  }
  return (
    <section className="feature-band" id="feature">
      <div className="feature-band-copy">
        <span className="section-overline">WATER / SPECIAL REPORT</span>
        <h2>รอเพิ่มเรื่องราว<br />เกี่ยวกับน้ำ</h2>
        <p>รอเพิ่มข่าวที่ตรวจสอบแล้ว พร้อมแหล่งข้อมูลอ้างอิง</p>
        <a href="#opinion" className="light-link">รอเพิ่มเนื้อหา <ArrowRight size={15} /></a>
      </div>
      <div className="feature-band-portrait" aria-hidden="true"><span className="portrait-ring" /><span className="portrait-monogram">W</span></div>
    </section>
  )
}

function OpinionSection() {
  const articles = useNews().sections.opinion
  if (!articles.length) return null
  return (
    <section className="opinion-section" id="opinion">
      <SectionHeading title="ARTICLES" viewAll={null} />
      <div className="opinion-grid">{articles.map((story, index) => <StoryCard key={story.id} story={story} rank={index} />)}</div>
    </section>
  )
}

/** Newest journal and newsletter issues (วารสาร/จุลสาร); the full list is a tab on the all-news page. */
function JournalSection() {
  const journals = useNews().sections.journals
  if (!journals.length) return null
  return (
    <section className="editorial-section journal-section" id="journal">
      <SectionHeading title="JOURNAL" viewAll={allNewsHref(JOURNAL_TAB)} />
      <HeadlineRow stories={journals.slice(0, 4)} />
    </section>
  )
}

const PAGE_SIZE = 24

/** All fetched stories, one tab per category plus the YouTube clips. */
/** Per category: how many stories were loaded, restored when the reader comes back to it. */
const allNewsMemory = new Map<string, number>()

function AllNewsPage({ category }: { category: string | null }) {
  const { status, sections } = useNews()
  const memoryKey = category ?? ''
  const [shown, setShownState] = useState(() => allNewsMemory.get(memoryKey) ?? PAGE_SIZE)
  const setShown = (update: (n: number) => number) => setShownState((n) => {
    const next = update(n)
    allNewsMemory.set(memoryKey, next)
    return next
  })
  // the tab row scrolls sideways on phones: keep the selected tab on screen, also when arriving from a link
  const tabsRef = useRef<HTMLElement | null>(null)
  useEffect(() => {
    const row = tabsRef.current
    const current = row?.querySelector<HTMLElement>('[aria-current="page"]')
    if (row && current) row.scrollLeft = current.offsetLeft - row.offsetLeft - (row.clientWidth - current.offsetWidth) / 2
  }, [memoryKey, status])
  const counts = new Map<string, number>()
  for (const story of sections.all) counts.set(story.category, (counts.get(story.category) ?? 0) + 1)
  const tabs = [...CATEGORY_ORDER.filter((c) => counts.has(c)), ...[...counts.keys()].filter((c) => !CATEGORY_ORDER.includes(c))]
  const stories = category === VIDEO_TAB ? sections.videos : category === JOURNAL_TAB ? sections.journals : category ? sections.all.filter((s) => s.category === category) : sections.all
  const title = category ?? 'ข่าวทั้งหมด'
  const visible = stories.slice(0, shown)

  return (
    <section className="editorial-section all-news" aria-labelledby="all-news-title">
      <a href="#home" className="all-news-back"><ArrowLeft size={14} /> กลับหน้าแรก</a>
      <div className="section-heading">
        <div>
          <h2 id="all-news-title">{title}</h2>
        </div>
      </div>
      <nav className="all-news-tabs" aria-label="หมวดข่าว" ref={tabsRef}>
        <a href={allNewsHref()} aria-current={category === null ? 'page' : undefined}>ทั้งหมด <span>{sections.all.length}</span></a>
        {tabs.map((tab) => (
          <a href={allNewsHref(tab)} aria-current={category === tab ? 'page' : undefined} key={tab}>{tab} <span>{counts.get(tab)}</span></a>
        ))}
        {sections.videos.length > 0 && (
          <a href={allNewsHref(VIDEO_TAB)} aria-current={category === VIDEO_TAB ? 'page' : undefined}>{VIDEO_TAB} <span>{sections.videos.length}</span></a>
        )}
        {sections.journals.length > 0 && (
          <a href={allNewsHref(JOURNAL_TAB)} aria-current={category === JOURNAL_TAB ? 'page' : undefined}>{JOURNAL_TAB} <span>{sections.journals.length}</span></a>
        )}
      </nav>
      {status === 'live' && stories.length === 0 && <p className="all-news-empty">ยังไม่มีข่าวในหมวดนี้</p>}
      {/* pictures first, then text-only stories, so a short text card never sits beside a tall picture card */}
      {[visible.filter((s) => s.image), visible.filter((s) => !s.image)].map((group, g) => group.length > 0 && (
        <div className="all-news-grid" key={g}>
          {group.map((story, index) => <StoryCard story={story} key={story.id} rank={index % PAGE_SIZE} />)}
        </div>
      ))}
      {stories.length > shown && (
        <button type="button" className="all-news-more" onClick={() => setShown((n) => n + PAGE_SIZE)}>
          ดูเพิ่ม ({stories.length - shown} รายการ) <ArrowDown size={14} />
        </button>
      )}
    </section>
  )
}

type Route = { page: 'all-news'; category: string | null } | { page: 'polls' } | { page: 'member'; handle: string }

/** Page from the hash: `#all-news[/<category>]`, `#polls`, `#member/<handle>`; undefined for the homepage and its anchors. */
function readRoute(): Route | undefined {
  const hash = window.location.hash
  if (hash === ALL_NEWS) return { page: 'all-news', category: null }
  if (hash.startsWith(`${ALL_NEWS}/`)) {
    try { return { page: 'all-news', category: decodeURIComponent(hash.slice(ALL_NEWS.length + 1)) } } catch { return { page: 'all-news', category: null } }
  }
  if (hash === '#polls') return { page: 'polls' }
  const member = /^#member\/([a-z0-9-]{1,40})$/i.exec(hash)
  if (member) return { page: 'member', handle: member[1] }
  return undefined
}

const compactCount = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 })

/** Shows how many readers opened each story's original article, and counts clicks on any story link. */
const MIN_SHOWN_VIEWS = 10

function useStoryViews(live: LiveNewsState): LiveNewsState {
  const [views, setViews] = useState<Record<string, number>>({})
  const { sections } = live
  const urlKey = useMemo(() => [...new Set([...sections.all, ...sections.videos].flatMap((s) => (s.url ? [s.url] : [])))].join('\n'), [sections])
  useEffect(() => {
    if (!urlKey) return
    let cancelled = false
    community.storyViews(urlKey.split('\n')).then((v) => { if (!cancelled) setViews(v) }, () => { /* counts are optional */ })
    return () => { cancelled = true }
  }, [urlKey])
  useEffect(() => {
    const urls = new Set(urlKey.split('\n'))
    // story links open the source in a new tab, so this page stays and can count the click (left or middle button)
    const onClick = (e: MouseEvent) => {
      if (e.button > 1) return
      const href = (e.target as Element).closest('a[href]')?.getAttribute('href')
      if (!href || !urls.has(href)) return
      void community.recordStoryClick(href).then((added) => { if (added) setViews((v) => ({ ...v, [href]: (v[href] ?? 0) + 1 })) })
    }
    document.addEventListener('click', onClick)
    document.addEventListener('auxclick', onClick)
    return () => { document.removeEventListener('click', onClick); document.removeEventListener('auxclick', onClick) }
  }, [urlKey])
  return useMemo(() => {
    // a count of 1 or 2 reads as an empty site: rank by it, but show the number only once it means something
    const add = (s: Story) => (s.url && views[s.url] ? { ...s, views: views[s.url] >= MIN_SHOWN_VIEWS ? compactCount.format(views[s.url]) : undefined, viewCount: views[s.url] } : s)
    return {
      ...live,
      sections: {
        ...sections,
        lead: add(sections.lead), featured: sections.featured.map(add), latest: sections.latest.map(add), news: sections.news.map(add),
        pop: sections.pop.map(add), life: sections.life.map(add), wealth: sections.wealth.map(add), editors: sections.editors.map(add),
        opinion: sections.opinion.map(add), topic: sections.topic && add(sections.topic), videos: sections.videos.map(add), all: sections.all.map(add),
      },
    }
  }, [live, sections, views])
}

/** Back-to-top links scroll the page being read (all-news category, polls…) instead of switching to the homepage. */
function scrollToPageTop(event: React.MouseEvent) {
  event.preventDefault()
  window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  // the first header control actually shown (the phone menu button is hidden on wide screens)
  ;[...document.querySelectorAll<HTMLElement>('.site-header a, .site-header button')].find((el) => el.getClientRects().length > 0)?.focus({ preventScroll: true })
}

/** Floating back-to-top: hidden near the top of the page and whenever a banner's arrows, a share button or the risk map and its list sit under it. */
function BackToTop() {
  const ref = useRef<HTMLAnchorElement | null>(null)
  const [shown, setShown] = useState(false)
  useEffect(() => {
    let frame = 0
    const check = () => {
      frame = 0
      const me = ref.current?.getBoundingClientRect()
      if (!me) return
      const firstBanner = document.querySelector('.promo-carousel')
      const pastFirst = firstBanner ? firstBanner.getBoundingClientRect().bottom < 0 : window.scrollY > window.innerHeight
      const coversArrows = [...document.querySelectorAll('.promo-controls, .share-button, .risk-map-frame, .risk-list, .poll-option')].some((c) => {
        const r = c.getBoundingClientRect()
        return r.left < me.right + 8 && r.right > me.left - 8 && r.top < me.bottom + 8 && r.bottom > me.top - 8
      })
      setShown(pastFirst && !coversArrows)
    }
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(check) }
    check()
    const resized = new ResizeObserver(onScroll)
    resized.observe(document.body)
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    document.addEventListener('transitionend', onScroll)
    document.addEventListener('animationend', onScroll)
    return () => {
      resized.disconnect(); window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll)
      document.removeEventListener('transitionend', onScroll); document.removeEventListener('animationend', onScroll); cancelAnimationFrame(frame)
    }
  }, [])
  return <a ref={ref} className={`back-to-top${shown ? '' : ' is-hidden'}`} href="#home" onClick={scrollToPageTop} aria-label="กลับขึ้นด้านบน" tabIndex={shown ? undefined : -1} aria-hidden={!shown}><ArrowRight size={16} /></a>
}

function App() {
  const live = useStoryViews(useLiveNews())
  const { sections } = live
  useEffect(() => { void community.recordVisit() }, [])
  const [route, setRoute] = useState(readRoute)
  // A shared link like /#poll: the browser looked for the anchor before React rendered it, so jump there
  // once the news is in (earlier, the stories still loading above would push the section down again).
  const landedOn = useRef(readRoute() === undefined && window.location.hash.length > 1 ? window.location.hash.slice(1) : null)
  useEffect(() => {
    const id = landedOn.current
    if (!id || live.status === 'loading') return
    landedOn.current = null
    requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ behavior: 'instant' }))
  }, [live.status])
  useEffect(() => {
    let current = readRoute()
    // Reading position of each all-news history entry, kept in history.state so Back/Forward can return to it
    // (a clicked category link creates a fresh entry without one and starts at the top).
    let saveTimer = 0
    const onScroll = () => {
      if (readRoute()?.page !== 'all-news') return
      window.clearTimeout(saveTimer)
      saveTimer = window.setTimeout(() => window.history.replaceState({ ...window.history.state, scrollY: window.scrollY }, ''), 150)
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    const onHash = () => {
      const next = readRoute()
      const leftAllNews = current !== undefined && next === undefined
      current = next
      setRoute(next)
      // switching pages should jump, not run the page-wide smooth scroll (index.css) across the new page;
      // menu links within the homepage keep the browser's smooth scroll.
      // the homepage sections are not in the DOM while the all-news page is shown, so scroll after it renders
      if (leftAllNews) {
        const id = window.location.hash.slice(1) || 'home'
        requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ behavior: 'instant' }))
      }
      else if (next !== undefined) {
        const saved = next.page === 'all-news' ? (window.history.state as { scrollY?: number } | null)?.scrollY : undefined
        requestAnimationFrame(() => window.scrollTo({ top: saved ?? 0, behavior: 'instant' }))
      }
    }
    window.addEventListener('hashchange', onHash)
    return () => { window.removeEventListener('hashchange', onHash); window.removeEventListener('scroll', onScroll); window.clearTimeout(saveTimer) }
  }, [])
  const { user, openLogin } = useAuth()
  // The member popover lives in the header, which only sticks to the screen on phones: go to the top first.
  const openMembership = () => {
    window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
    openLogin(user ? 'signin' : 'signup')
  }
  return (
    <NewsContext.Provider value={live}>
    <div className="site-shell" id="home">
      <div className="site-container">
        <SiteHeader />
        {route?.page === 'all-news' ? <main><AllNewsPage category={route.category} key={route.category ?? ''} /></main>
          : route?.page === 'polls' ? <main><PollsPage /></main>
          : route?.page === 'member' ? <main><MemberPage handle={route.handle} key={route.handle} /></main> : <main>
          <div className="hero-promo-row"><PromoCarousel banners={sections.banners} /></div>
          <DailySummary />
          <section className="editorial-section risk-section" id="risk-map">
            <SectionHeading title="แผนที่จุดเสี่ยง" viewAll={null} />
            <Suspense fallback={<div className="risk-map-layout"><div className="risk-map-frame"><div className="risk-map-canvas" /></div></div>}>
              <RiskMap />
            </Suspense>
          </section>
          <section className="top-news-layout" aria-label="ข่าวเด่น">
            <div className="top-news-main">
              <div className="editorial-grid">
                <LeadStory story={sections.lead} />
                <div className="editorial-side-grid">
                  {sections.featured.slice(0, 2).map((story, index) => <StoryCard story={story} key={story.id} rank={index} />)}
                </div>
              </div>
              <HeadlineRow stories={sections.featured.slice(2)} />
            </div>
            <aside className="top-news-aside">
              <div className="aside-stack">
                <SponsorCard />
                <HamsterHubAd />
              </div>
              <LatestList />
              <div className="aside-stack">
                <MostPopular />
                <HamsterHubAd kind="camp" className="ad-extra" />
              </div>
            </aside>
          </section>

          <PromoCarousel banners={sections.bannersLower} />
          <div className="content-columns">
            <div className="primary-content">
              <EditorialSection id="news" title={sections.titles.news} stories={sections.news} />
              <EditorialSection id="pop" title={sections.titles.pop} stories={sections.pop} />
              <EditorialSection id="life" title={sections.titles.life} stories={sections.life} />
            </div>
            <aside className="content-aside">
              <EditorsPanel />
              <div className="aside-stack">
                <PollPanel />
                <HamsterHubAd kind="banner" className="ad-extra" />
              </div>
              <div className="aside-stack">
                <WaterDayNote />
                <HamsterHubAd kind="work" className="ad-extra" />
              </div>
            </aside>
          </div>

          <FeatureBand />
          <EditorialSection id="wealth" title={sections.titles.wealth} stories={sections.wealth} featured />
          <div className="bottom-columns">
            <MediaSection />
          </div>
          <OpinionSection />
          <JournalSection />
          <CommunityPoll />
        </main>}
        <footer className="site-footer" id="footer">
          <div className="footer-main"><Brand /><p>ศูนย์รวมข่าวสารและข้อมูลสถานการณ์น้ำ</p><div className="footer-links"><a href="#risk-map">Map</a><a href="#news">News</a><a href="#video">Video</a><a href="#polls">Poll</a></div></div>
          <div className="follow-strip">
            <span>FOLLOW US</span>
            <SocialIcons className="follow-icons" />
            <button type="button" className="membership-link" onClick={openMembership}>MEMBERSHIP <ArrowUpRight size={13} /></button>
          </div>
          <div className="footer-bottom"><span>© 2026 · WAREE information</span><span>WATER NEWS &amp; INFORMATION</span><span>แผนที่: เส้นจังหวัด © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>, geoBoundaries · แม่น้ำ Natural Earth, OpenStreetMap</span><a href={`${import.meta.env.BASE_URL}privacy.html`}>นโยบายความเป็นส่วนตัว</a><a href="#home" onClick={scrollToPageTop}>BACK TO TOP <ArrowRight size={13} /></a></div>
        </footer>
      </div>
      <BackToTop />
    </div>
    </NewsContext.Provider>
  )
}

export default App
