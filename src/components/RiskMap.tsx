import { useEffect, useMemo, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { ArrowUpRight, MapPin } from 'lucide-react'
import { useNews } from '../data/liveNews'
import type { Story } from '../data/homepage'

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

const RED = '#d71920'
// same red for every level; opacity steps are wide apart so levels read differently at a glance
const LEVELS: Record<RiskLevel, { label: string; fillOpacity: number; weight: number; dotOpacity: number }> = {
  high: { label: 'เสี่ยงสูง', fillOpacity: 0.45, weight: 2.5, dotOpacity: 1 },
  medium: { label: 'เสี่ยงปานกลาง', fillOpacity: 0.2, weight: 1.5, dotOpacity: 0.5 },
  watch: { label: 'เฝ้าระวัง', fillOpacity: 0.06, weight: 1, dotOpacity: 0.18 },
}
const LEVEL_ORDER: RiskLevel[] = ['high', 'medium', 'watch']

function relatedStories(point: RiskPoint, stories: Story[]) {
  const words = [point.name, ...(point.keywords ?? [])].filter(Boolean)
  return stories.filter((s) => s.url && words.some((w) => s.title.includes(w))).slice(0, 3)
}

/** Popup content is built with DOM nodes (textContent), so data from the JSON file is never parsed as HTML. */
function popupContent(point: RiskPoint, related: Story[]) {
  const el = (tag: string, className?: string, text?: string) => {
    const node = document.createElement(tag)
    if (className) node.className = className
    if (text) node.textContent = text
    return node
  }
  const root = el('div', 'risk-popup')
  if (point.example) root.append(el('span', 'risk-example-tag', 'ข้อมูลตัวอย่าง'))
  root.append(el('span', 'section-overline', `${LEVELS[point.level].label} · รัศมี ${point.radiusKm} กม.`))
  root.append(el('strong', undefined, point.name + (point.province ? ` (${point.province})` : '')))
  root.append(el('p', 'risk-popup-issue', point.issue))
  if (point.detail) root.append(el('p', undefined, point.detail))
  const meta = el('small')
  meta.textContent = [point.source && `ที่มา: ${point.source}`, point.updatedAt && `อัปเดต ${point.updatedAt}`].filter(Boolean).join(' · ')
  if (meta.textContent) root.append(meta)
  if (point.sourceUrl && /^https?:\/\//.test(point.sourceUrl)) {
    const a = el('a', 'risk-popup-link', 'ดูข้อมูลต้นทาง ↗') as HTMLAnchorElement
    a.href = point.sourceUrl
    a.target = '_blank'
    a.rel = 'noopener noreferrer'
    root.append(a)
  }
  if (related.length) {
    root.append(el('span', 'section-overline risk-popup-news', 'ข่าวที่เกี่ยวข้อง'))
    for (const story of related) {
      const a = el('a', 'risk-popup-link', story.title) as HTMLAnchorElement
      a.href = story.url!
      a.target = '_blank'
      a.rel = 'noopener noreferrer'
      root.append(a)
    }
  }
  return root
}

export default function RiskMap() {
  const mapEl = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<L.Map | null>(null)
  const layersRef = useRef<Map<string, L.Circle>>(new Map())
  const dotsRef = useRef<L.CircleMarker[]>([])
  const [data, setData] = useState<RiskFile | null>(null)
  const [error, setError] = useState(false)
  const [selected, setSelected] = useState<string | null>(null)
  const { sections } = useNews()

  useEffect(() => {
    let cancelled = false
    fetch(`${import.meta.env.BASE_URL}risk-points.json?t=${Date.now()}`, { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then((json: RiskFile) => { if (!cancelled) setData(json) })
      .catch(() => { if (!cancelled) setError(true) })
    return () => { cancelled = true }
  }, [])

  const points = useMemo(
    () => [...(data?.points ?? [])]
      .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng) && p.radiusKm > 0 && p.level in LEVELS)
      .sort((a, b) => LEVEL_ORDER.indexOf(a.level) - LEVEL_ORDER.indexOf(b.level)),
    [data],
  )

  // create the map once
  useEffect(() => {
    if (!mapEl.current || mapRef.current) return
    const touch = window.matchMedia('(pointer: coarse)').matches
    const map = L.map(mapEl.current, {
      center: [13.2, 100.9],
      zoom: 5,
      minZoom: 4,
      maxZoom: 15,
      scrollWheelZoom: false, // don't trap page scrolling
      dragging: !touch, // on phones one finger scrolls the page; use the list or +/- to move
      attributionControl: true,
    })
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
    }).addTo(map)
    map.on('focus', () => map.scrollWheelZoom.enable())
    map.on('blur', () => map.scrollWheelZoom.disable())
    mapRef.current = map
    return () => { map.remove(); mapRef.current = null }
  }, [])

  // draw circles whenever data or related news change
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    for (const layer of layersRef.current.values()) layer.remove()
    layersRef.current.clear()
    for (const dot of dotsRef.current) dot.remove()
    dotsRef.current = []
    for (const point of points) {
      const style = LEVELS[point.level]
      const circle = L.circle([point.lat, point.lng], {
        radius: point.radiusKm * 1000,
        color: RED,
        weight: style.weight,
        fillColor: RED,
        fillOpacity: style.fillOpacity,
        dashArray: point.example ? '6 5' : undefined,
      })
        .bindPopup(() => popupContent(point, relatedStories(point, sections.all)), {
          maxWidth: 280, minWidth: 220,
          // keep the popup (and its source link) inside the map and above the legend
          maxHeight: 200, autoPanPaddingTopLeft: [10, 10], autoPanPaddingBottomRight: [10, 56],
        })
        .on('click', () => setSelected(point.id))
        .addTo(map)
      layersRef.current.set(point.id, circle)
      // fixed-size centre dot: keeps small areas visible and tappable when zoomed out
      const dot = L.circleMarker([point.lat, point.lng], { radius: 6, color: '#fff', weight: 2, fillColor: RED, fillOpacity: style.dotOpacity })
        .on('click', () => { setSelected(point.id); circle.openPopup() })
        .addTo(map)
      dotsRef.current.push(dot)
    }
    if (points.length) {
      const bounds = L.latLngBounds(points.map((p) => L.latLng(p.lat, p.lng).toBounds(p.radiusKm * 2000)).flatMap((b) => [b.getSouthWest(), b.getNorthEast()]))
      map.fitBounds(bounds, { padding: [24, 24], maxZoom: 8 })
    }
  }, [points, sections.all])

  const focusPoint = (point: RiskPoint) => {
    const map = mapRef.current
    const circle = layersRef.current.get(point.id)
    if (!map || !circle) return
    setSelected(point.id)
    map.flyToBounds(circle.getBounds(), { padding: [30, 30], maxZoom: 11, duration: 0.6 })
    window.setTimeout(() => circle.openPopup(), 650)
  }

  const hasExamples = points.some((p) => p.example)

  return (
    <div className="risk-map-layout">
      <div className="risk-map-frame">
        <div ref={mapEl} className="risk-map-canvas" role="region" aria-label="แผนที่จุดเสี่ยงคุณภาพน้ำ" />
        <div className="risk-legend" aria-label="คำอธิบายสัญลักษณ์">
          {LEVEL_ORDER.map((level) => (
            <span key={level}><i style={{ background: `rgb(215 25 32 / ${LEVELS[level].dotOpacity * 100}%)` }} />{LEVELS[level].label}</span>
          ))}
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
