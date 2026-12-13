import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowUpRight, Maximize2, MapPin, Rotate3d, RotateCcw, X } from 'lucide-react'
import { useNews } from '../data/liveNews'
import { usePhone } from '../lib/usePhone'
import type { Story } from '../data/homepage'
import { RiskMapScene, tint, touchFirst, webglAvailable, type ScreenPin } from './riskMapScene'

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
  /** Full text as reported; the card shows the split fields below instead when a point has them. */
  detail?: string
  reportedBy?: string
  /** When the sample was taken or the problem was seen, as the source states it. */
  checked?: string
  findings?: string
  impact?: string
  status?: string
  source?: string
  sourceUrl?: string
  updatedAt?: string
  keywords?: string[]
  example?: boolean
}

type RiskFile = { updatedAt?: string; points: RiskPoint[] }

// one colour per level (red, orange, yellow); App.css uses the same hexes for pins, dots and labels
const LEVELS: Record<RiskLevel, { label: string; color: string; tint: number }> = {
  high: { label: 'เสี่ยงสูง', color: '#d71920', tint: 0.8 },
  medium: { label: 'เสี่ยงปานกลาง', color: '#f07c00', tint: 0.6 },
  watch: { label: 'เฝ้าระวัง', color: '#f2c200', tint: 0.55 },
}
const LEVEL_ORDER: RiskLevel[] = ['high', 'medium', 'watch']

const tints = new Map(LEVEL_ORDER.map((level) => [level, tint(LEVELS[level].tint, LEVELS[level].color)]))

function relatedStories(point: RiskPoint, stories: Story[]) {
  const words = [point.name, ...(point.keywords ?? [])].filter(Boolean)
  return stories.filter((s) => s.url && words.some((w) => s.title.includes(w))).slice(0, 3)
}

// On phones the card is a bottom sheet: over the map it would hide nearly the whole small map.

function PointCard({ point, related, onClose, sheet }: { point: RiskPoint; related: Story[]; onClose: () => void; sheet: boolean }) {
  return (
    <div className={`risk-card risk-popup${sheet ? ' is-sheet' : ''}`} role="dialog" aria-label={point.name}>
      <button type="button" className="risk-card-close" onClick={onClose} aria-label="ปิด"><X size={16} /></button>
      {point.example && <span className="risk-example-tag">ข้อมูลตัวอย่าง</span>}
      <span className="section-overline"><span className={`risk-level level-${point.level}`}>{LEVELS[point.level].label}</span> · รัศมี {point.radiusKm} กม.</span>
      <strong>{point.name}{point.province ? ` (${point.province})` : ''}</strong>
      <p className="risk-popup-issue">{point.issue}</p>
      {point.findings ? (
        <dl className="risk-facts">
          {([['ผลตรวจ', point.findings], ['ผลกระทบ', point.impact], ['สถานะ', point.status], ['วันที่', point.checked], ['ผู้รายงาน', point.reportedBy]] as const)
            .filter(([, value]) => value)
            .map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
          <div><dt>ตำแหน่ง</dt><dd>พิกัดโดยประมาณ</dd></div>
        </dl>
      ) : point.detail && <p>{point.detail}</p>}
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
  const [pins, setPins] = useState<ScreenPin<RiskPoint>[]>([])
  const [rotated, setRotated] = useState(false)
  const [zoomed, setZoomed] = useState(false)
  const host = useRef<HTMLDivElement | null>(null)
  const map = useRef<RiskMapScene<RiskPoint> | null>(null)
  const { sections } = useNews()
  const phone = usePhone()

  useEffect(() => {
    let cancelled = false
    fetch(`${import.meta.env.BASE_URL}risk-points.json?t=${Date.now()}`, { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then((json: RiskFile) => { if (!cancelled) setData(json) })
      .catch(() => { if (!cancelled) setError(true) })
    return () => { cancelled = true }
  }, [])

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

  useEffect(() => {
    if (!host.current || !webglAvailable) return
    const scene = new RiskMapScene<RiskPoint>(host.current, {
      frame: (next, turned, inZoom) => { setPins(next); setRotated(turned); setZoomed(inZoom) },
      dragStart: () => setSelected(null),
      backgroundClick: () => { setSelected(null); scene.showCountry() },
    })
    map.current = scene
    return () => { scene.dispose(); map.current = null }
  }, [])

  const points = useMemo(
    () => [...(data?.points ?? [])]
      .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng) && p.radiusKm > 0 && p.level in LEVELS)
      .sort((a, b) => LEVEL_ORDER.indexOf(a.level) - LEVEL_ORDER.indexOf(b.level)),
    [data],
  )

  // the riskiest level in each province colours that province
  useEffect(() => {
    const scene = map.current
    if (!scene) return
    scene.setPoints(points)
    const colors = new Map<number, ReturnType<typeof tint>>()
    for (const point of points) {
      const index = scene.provinceOf(point)
      if (index >= 0 && !colors.has(index)) colors.set(index, tints.get(point.level)!)
    }
    scene.setColors(colors)
  }, [points])

  const selectedPoint = points.find((p) => p.id === selected)
  useEffect(() => { map.current?.select(selectedPoint ? map.current.provinceOf(selectedPoint) : -1) }, [selectedPoint])
  // The card closes on Escape or its X (focus returns to the point that opened it), when the reader uses the header
  // (menu, search, account) or moves to another section, and when the map scrolls out of view, so a bottom sheet
  // never sits over other content.
  const selectedId = selectedPoint?.id
  const opener = useRef<HTMLElement | null>(null)
  const closeCard = () => { setSelected(null); if (opener.current?.isConnected) opener.current.focus({ preventScroll: true }) }
  useEffect(() => {
    if (!selectedId) return
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const close = (refocus: boolean) => { setSelected(null); if (refocus && opener.current?.isConnected) opener.current.focus() }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(true) }
    const onClick = (e: Event) => { if ((e.target as Element).closest('.site-header')) close(false) }
    const onHash = () => close(false)
    // the first report is the starting state (on phones the map may still be scrolling into view)
    let wasVisible: boolean | null = null
    const frame = host.current?.closest('.risk-map-frame')
    const observer = new IntersectionObserver(([entry]) => {
      if (wasVisible && !entry.isIntersecting) close(false)
      wasVisible = entry.isIntersecting
    })
    if (frame) observer.observe(frame)
    document.addEventListener('keydown', onKey)
    document.addEventListener('click', onClick, true)
    document.addEventListener('focusin', onClick)
    window.addEventListener('hashchange', onHash)
    return () => {
      observer.disconnect(); document.removeEventListener('keydown', onKey); document.removeEventListener('click', onClick, true)
      document.removeEventListener('focusin', onClick); window.removeEventListener('hashchange', onHash)
    }
  }, [selectedId])

  const focusPoint = (point: RiskPoint) => {
    setSelected(point.id)
    map.current?.zoomTo(point)
    // the list sits below the map on phones and tablets: bring the zoomed map (and the card in it) back on screen
    const frame = host.current?.closest('.risk-map-frame')
    if (frame && (phone || frame.getBoundingClientRect().top < 60)) frame.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }
  const openPin = (pin: ScreenPin<RiskPoint>) => {
    if (pin.points.length === 1) focusPoint(pin.points[0])
    else { setSelected(null); map.current?.zoomToPin(pin) }
  }
  const showCountry = () => { setSelected(null); map.current?.showCountry() }
  const hasExamples = points.some((p) => p.example)

  return (
    <div className="risk-map-layout">
      <div className={`risk-map-frame${shown ? ' is-shown' : ''}`} ref={mapFrame}>
        {/* CSS plays the intro on this wrapper; the scene puts its canvas inside */}
        <div className="risk-slab risk-map-canvas" ref={host} role="img" aria-label="แผนที่ 3 มิติของจุดเสี่ยงคุณภาพน้ำ" />
        {!webglAvailable && <p className="risk-empty risk-no-3d">เบราว์เซอร์นี้แสดงแผนที่ 3 มิติไม่ได้ ดูรายการจุดเสี่ยงด้านข้างแทน</p>}
        <div className="risk-pins">
          {pins.map((pin, index) => {
            const top = pin.points[0]
            const label = pin.points.length > 1 ? `${pin.points.length} จุดเสี่ยง` : `${top.name}: ${top.issue}`
            const active = pin.points.some((p) => p.id === selected)
            return (
              <svg className="risk-pin-svg" viewBox="-30 -40 60 50" key={pin.points.map((p) => p.id).join()} style={{ left: pin.x, top: pin.y }}>
                <g
                  className={`risk-pin level-${top.level}${active ? ' is-active' : ''}${top.example ? ' is-example' : ''}`}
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
              </svg>
            )
          })}
        </div>
        {zoomed
          ? <button type="button" className="risk-reset" onClick={showCountry}><Maximize2 size={13} /> ดูทั้งประเทศ</button>
          : rotated
            ? <button type="button" className="risk-reset" onClick={() => map.current?.resetAngle()}><RotateCcw size={13} /> กลับมุมเดิม</button>
            : webglAvailable && <span className="risk-hint" aria-hidden="true"><Rotate3d size={13} /> {touchFirst ? 'ใช้สองนิ้วหมุนแผนที่' : 'ลากเพื่อหมุนแผนที่'}</span>}
        {selectedPoint && (phone
          ? createPortal(<PointCard sheet point={selectedPoint} related={relatedStories(selectedPoint, sections.all)} onClose={closeCard} />, document.body)
          : <PointCard sheet={false} point={selectedPoint} related={relatedStories(selectedPoint, sections.all)} onClose={closeCard} />)}
        <div className="risk-legend" aria-label="คำอธิบายสัญลักษณ์">
          {LEVEL_ORDER.map((level) => (
            <span key={level}><i style={{ background: LEVELS[level].color, borderColor: LEVELS[level].color }} />{LEVELS[level].label}</span>
          ))}
          <span><b className="risk-legend-river" />แม่น้ำ</span>
        </div>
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
              <small><span className={`risk-level level-${point.level}`}>{LEVELS[point.level].label}</span> <span className="risk-item-place">{point.province ?? ''}</span></small>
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
