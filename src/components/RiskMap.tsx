import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowUpRight, Maximize2, MapPin, X } from 'lucide-react'
import { useNews } from '../data/liveNews'
import type { Story } from '../data/homepage'
import provinceMap from '../data/thai-provinces.json'

export type RiskLevel = 'high' | 'medium' | 'watch'

export type RiskPoint = {
  id: string
  name: string
  province?: string
  lat: number
  lng: number
  radiusKm: number
  level: RiskLevel
  issue: string
  detail?: string
  source?: string
  sourceUrl?: string
  updatedAt?: string
  keywords?: string[]
  example?: boolean
}

type RiskFile = { updatedAt?: string; points: RiskPoint[] }

// same red for every level; steps are wide apart so levels read differently at a glance
const LEVELS: Record<RiskLevel, { label: string; dotOpacity: number; tint: number }> = {
  high: { label: 'เสี่ยงสูง', dotOpacity: 1, tint: 0.8 },
  medium: { label: 'เสี่ยงปานกลาง', dotOpacity: 0.5, tint: 0.42 },
  watch: { label: 'เฝ้าระวัง', dotOpacity: 0.18, tint: 0.16 },
}
const LEVEL_ORDER: RiskLevel[] = ['high', 'medium', 'watch']

// Same projection as scripts/build-province-map.mjs, then the land is tilted back (squashed
// vertically) and given a thick edge so it reads as a raised slab. Pins stay upright.
const WEST = 97.3, NORTH = 20.5, SCALE = 60, COS = Math.cos((13 * Math.PI) / 180)
const TILT = 0.52
const DEPTH = 10
const EDGE_STEP = 0.5 // edge layers this far apart (screen units) so the slab's side looks solid
const project = (lng: number, lat: number) => ({ x: (lng - WEST) * SCALE * COS, y: (NORTH - lat) * SCALE * TILT })
const FULL = { x: -14, y: -34, w: provinceMap.width + 28, h: provinceMap.height * TILT + DEPTH + 48 }
const ZOOM = 3.4
const PIN_GAP = 26 // pins closer than this on screen (in full-view units) merge into one numbered pin

type View = typeof FULL

/** Provinces as polygons in projected (untilted) units, for finding which province a point is in. */
const provinceRings = provinceMap.provinces.map((p) =>
  p.d.split('M').filter(Boolean).map((ring) => ring.replace('Z', '').split('L').map((xy) => xy.split(' ').map(Number) as [number, number])),
)

function inRing(x: number, y: number, ring: [number, number][]) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

function provinceOf(point: RiskPoint) {
  const { x, y } = project(point.lng, point.lat)
  return provinceRings.findIndex((rings) => rings.some((ring) => inRing(x, y / TILT, ring)))
}

/** Solid mix of the land colour and red, so the slab's edge never shows through a tinted province. */
const tinted = (amount: number) => {
  const land = [244, 243, 239], red = [215, 25, 32]
  return `rgb(${land.map((c, i) => Math.round(c + (red[i] - c) * amount)).join(' ')})`
}

function relatedStories(point: RiskPoint, stories: Story[]) {
  const words = [point.name, ...(point.keywords ?? [])].filter(Boolean)
  return stories.filter((s) => s.url && words.some((w) => s.title.includes(w))).slice(0, 3)
}

function PointCard({ point, related, onClose }: { point: RiskPoint; related: Story[]; onClose: () => void }) {
  return (
    <div className="risk-card risk-popup" role="dialog" aria-label={point.name}>
      <button type="button" className="risk-card-close" onClick={onClose} aria-label="ปิด"><X size={16} /></button>
      {point.example && <span className="risk-example-tag">ข้อมูลตัวอย่าง</span>}
      <span className="section-overline">{LEVELS[point.level].label} · รัศมี {point.radiusKm} กม.</span>
      <strong>{point.name}{point.province ? ` (${point.province})` : ''}</strong>
      <p className="risk-popup-issue">{point.issue}</p>
      {point.detail && <p>{point.detail}</p>}
      {(point.source || point.updatedAt) && <small>{[point.source && `ที่มา: ${point.source}`, point.updatedAt && `อัปเดต ${point.updatedAt}`].filter(Boolean).join(' · ')}</small>}
      {point.sourceUrl && /^https?:\/\//.test(point.sourceUrl) && <a className="risk-popup-link" href={point.sourceUrl} target="_blank" rel="noopener noreferrer">ดูข้อมูลต้นทาง ↗</a>}
      {related.length > 0 && <span className="section-overline risk-popup-news">ข่าวที่เกี่ยวข้อง</span>}
      {related.map((story) => <a className="risk-popup-link" href={story.url} target="_blank" rel="noopener noreferrer" key={story.id}>{story.title}</a>)}
    </div>
  )
}

export default function RiskMap() {
  const [data, setData] = useState<RiskFile | null>(null)
  const [error, setError] = useState(false)
  const [selected, setSelected] = useState<string | null>(null)
  const [view, setView] = useState<View>(FULL)
  const viewRef = useRef(view)
  const frameRef = useRef(0)
  const { sections } = useNews()

  useEffect(() => {
    let cancelled = false
    fetch(`${import.meta.env.BASE_URL}risk-points.json?t=${Date.now()}`, { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then((json: RiskFile) => { if (!cancelled) setData(json) })
      .catch(() => { if (!cancelled) setError(true) })
    return () => { cancelled = true }
  }, [])
  useEffect(() => () => cancelAnimationFrame(frameRef.current), [])

  // play the intro (slab rises, pins drop in) the first time the map scrolls into view
  const mapFrame = useRef<HTMLDivElement | null>(null)
  const [shown, setShown] = useState(false)
  useEffect(() => {
    const el = mapFrame.current
    if (!el) return
    const io = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) { setShown(true); io.disconnect() } }, { threshold: 0.25 })
    io.observe(el)
    return () => io.disconnect()
  }, [])

  const points = useMemo(
    () => [...(data?.points ?? [])]
      .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng) && p.radiusKm > 0 && p.level in LEVELS)
      .sort((a, b) => LEVEL_ORDER.indexOf(a.level) - LEVEL_ORDER.indexOf(b.level)),
    [data],
  )

  // the riskiest level in each province colours that province
  const provinceLevel = useMemo(() => {
    const levels = new Map<number, RiskLevel>()
    for (const point of points) {
      const index = provinceOf(point)
      if (index >= 0 && !levels.has(index)) levels.set(index, point.level)
    }
    return levels
  }, [points])

  const zoom = view.w / FULL.w // 1 = whole country, smaller = zoomed in
  const pins = useMemo(() => {
    const groups: { x: number; y: number; points: RiskPoint[] }[] = []
    for (const point of points) {
      const { x, y } = project(point.lng, point.lat)
      const near = groups.find((g) => Math.hypot(g.x - x, g.y - y) < PIN_GAP * zoom)
      if (near) near.points.push(point)
      else groups.push({ x, y, points: [point] })
    }
    return groups
  }, [points, zoom])

  const animateTo = (target: View) => {
    cancelAnimationFrame(frameRef.current)
    const from = viewRef.current
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const start = performance.now()
    const step = (now: number) => {
      const t = reduce ? 1 : Math.min(1, (now - start) / 550)
      const e = 1 - (1 - t) ** 3
      const next = { x: from.x + (target.x - from.x) * e, y: from.y + (target.y - from.y) * e, w: from.w + (target.w - from.w) * e, h: from.h + (target.h - from.h) * e }
      viewRef.current = next
      setView(next)
      if (t < 1) frameRef.current = requestAnimationFrame(step)
    }
    frameRef.current = requestAnimationFrame(step)
  }

  const zoomAround = (x: number, y: number, factor = ZOOM) => {
    const w = FULL.w / factor, h = FULL.h / factor
    animateTo({ x: x - w / 2, y: y - h / 2, w, h })
  }

  const focusPoint = (point: RiskPoint) => {
    setSelected(point.id)
    const { x, y } = project(point.lng, point.lat)
    zoomAround(x, y)
  }

  const openPin = (pin: (typeof pins)[number]) => {
    if (pin.points.length === 1) focusPoint(pin.points[0])
    else { setSelected(null); zoomAround(pin.x, pin.y, Math.min(ZOOM * 3, (1 / zoom) * ZOOM)) } // spread the merged pins
  }

  const showCountry = () => { setSelected(null); animateTo(FULL) }
  const selectedPoint = points.find((p) => p.id === selected)
  const selectedProvince = selectedPoint ? provinceOf(selectedPoint) : -1
  const pinScale = zoom

  const hasExamples = points.some((p) => p.example)

  return (
    <div className="risk-map-layout">
      <div className={`risk-map-frame${shown ? ' is-shown' : ''}`} ref={mapFrame}>
        <svg className="risk-map-svg" viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`} role="group" aria-label="แผนที่จุดเสี่ยงคุณภาพน้ำ">
          <defs>
            <g id="risk-land">{provinceMap.provinces.map((p) => <path d={p.d} key={p.name} />)}</g>
          </defs>
          {/* CSS animates the outer group; the inner one keeps its tilt attribute */}
          <g className="risk-slab"><g transform={`scale(1 ${TILT})`}>
            {Array.from({ length: DEPTH / EDGE_STEP }, (_, i) => <use href="#risk-land" className="risk-land-edge" transform={`translate(0 ${(DEPTH - i * EDGE_STEP) / TILT})`} key={i} />)}
            {/* the picked province is drawn last so it can lift above its neighbours */}
            {provinceMap.provinces.map((p, i) => [p, i] as const).sort(([, a], [, b]) => Number(a === selectedProvince) - Number(b === selectedProvince)).map(([p, i]) => {
              const level = provinceLevel.get(i)
              return <path d={p.d} key={p.name} className={`risk-province${i === selectedProvince ? ' is-active' : ''}`} style={level ? { fill: tinted(LEVELS[level].tint) } : undefined}><title>{p.name}</title></path>
            })}
          </g></g>
          {pins.map((pin, index) => {
            const top = pin.points[0]
            const label = pin.points.length > 1 ? `${pin.points.length} จุดเสี่ยง` : `${top.name}: ${top.issue}`
            const active = pin.points.some((p) => p.id === selected)
            return (
              <g
                key={pin.points.map((p) => p.id).join()}
                className={`risk-pin level-${top.level}${active ? ' is-active' : ''}${top.example ? ' is-example' : ''}`}
                transform={`translate(${pin.x} ${pin.y}) scale(${pinScale})`}
                role="button" tabIndex={0} aria-label={label}
                onClick={() => openPin(pin)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openPin(pin) } }}
              >
                {top.level === 'high' && <ellipse className="risk-pin-pulse" cx="0" cy="0" rx="9" ry="3.4" />}
                <g className="risk-pin-drop" style={{ animationDelay: `${0.45 + index * 0.12}s` }}>
                  <ellipse className="risk-pin-shadow" cx="0" cy="0" rx="7" ry="2.6" style={{ animationDelay: `${index * -0.4}s` }} />
                  <g className="risk-pin-float" style={{ animationDelay: `${index * -0.4}s` }}>
                    <g className="risk-pin-lift">
                      <path className="risk-pin-body" d="M0 0C-2.5-5-10-10.5-10-18.5a10 10 0 1 1 20 0C10-10.5 2.5-5 0 0Z" />
                      <text className="risk-pin-count" x="0" y="-14.6">{String(pin.points.length).padStart(2, '0')}</text>
                    </g>
                  </g>
                </g>
              </g>
            )
          })}
        </svg>
        {zoom < 0.99 && <button type="button" className="risk-reset" onClick={showCountry}><Maximize2 size={13} /> ดูทั้งประเทศ</button>}
        {selectedPoint && <PointCard point={selectedPoint} related={relatedStories(selectedPoint, sections.all)} onClose={() => setSelected(null)} />}
        <div className="risk-legend" aria-label="คำอธิบายสัญลักษณ์">
          {LEVEL_ORDER.map((level) => (
            <span key={level}><i style={{ background: `rgb(215 25 32 / ${LEVELS[level].dotOpacity * 100}%)` }} />{LEVELS[level].label}</span>
          ))}
        </div>
        <small className="risk-credit">เส้นจังหวัด © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>, geoBoundaries</small>
      </div>
      <aside className="risk-list">
        <div className="risk-list-head">
          <span className="section-overline">{points.length} จุด{data?.updatedAt ? ` · อัปเดต ${new Date(data.updatedAt).toLocaleDateString('th-TH', { day: 'numeric', month: 'short' })}` : ''}</span>
          {hasExamples && <span className="risk-example-tag">ข้อมูลตัวอย่าง ยังไม่ใช่ผลตรวจจริง</span>}
        </div>
        {error && <p className="risk-empty">โหลดข้อมูลจุดเสี่ยงไม่ได้</p>}
        {!error && data && !points.length && <p className="risk-empty">ยังไม่มีจุดเสี่ยงในระบบ</p>}
        {points.map((point) => (
          <button type="button" key={point.id} className={`risk-item ${selected === point.id ? 'is-active' : ''}`} onClick={() => focusPoint(point)}>
            <span className={`risk-dot level-${point.level}`} aria-hidden="true" />
            <span className="risk-item-copy">
              <small>{LEVELS[point.level].label} · {point.province ?? ''}</small>
              <strong>{point.name}</strong>
              <em>{point.issue}</em>
            </span>
            <MapPin size={15} aria-hidden="true" />
          </button>
        ))}
        <a className="more-link" href={`#all-news/${encodeURIComponent('มลพิษทางน้ำ')}`}>ข่าวมลพิษทางน้ำทั้งหมด <ArrowUpRight size={12} /></a>
      </aside>
    </div>
  )
}
