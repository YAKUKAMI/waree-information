import { useEffect, useState } from 'react'
import { ArrowUpRight, Sparkles } from 'lucide-react'

/** public/daily-summary.json, written once a day by scripts/daily-summary.mjs */
type DailySummaryData = {
  date: string
  points: { title: string; text: string; sources: { title: string; source: string; url: string }[] }[]
}

const STALE_DAYS = 3

/** "Today's water news" box under the banner: AI-written points, each linking to the reports it came from. */
export default function DailySummary() {
  const [data, setData] = useState<DailySummaryData | null>(null)
  useEffect(() => {
    let alive = true
    fetch(`${import.meta.env.BASE_URL}daily-summary.json?t=${Date.now()}`, { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      // an old summary (the daily job stopped) would read as today's news
      .then((json: DailySummaryData | null) => {
        const fresh = json?.points?.length && Date.now() - new Date(`${json.date}T00:00:00+07:00`).getTime() <= STALE_DAYS * 86_400_000
        if (alive && fresh) setData(json)
      })
      .catch(() => { /* no summary yet: show nothing */ })
    return () => { alive = false }
  }, [])
  if (!data) return null
  const day = new Date(`${data.date}T12:00:00+07:00`).toLocaleDateString('th-TH', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Bangkok' })
  return (
    <section className="daily-summary side-note" aria-labelledby="daily-summary-title">
      <div className="daily-summary-head">
        <span className="section-overline">{day}</span>
        <h2 id="daily-summary-title">สรุปข่าวน้ำวันนี้</h2>
        <span className="daily-summary-ai"><Sparkles size={12} aria-hidden="true" /> สรุปโดย AI จากพาดหัวและคำโปรยข่าว อาจคลาดเคลื่อน โปรดอ่านข่าวต้นทาง</span>
      </div>
      <ol className="daily-summary-points">
        {data.points.map((point) => (
          <li key={point.title}>
            <strong>{point.title}</strong>
            <p>{point.text}</p>
            <span className="daily-summary-sources">
              {point.sources.map((s) => (
                <a key={s.url} href={s.url} target="_blank" rel="noopener noreferrer" title={s.title}>{s.source || 'ข่าวต้นทาง'} <ArrowUpRight size={11} aria-hidden="true" /></a>
              ))}
            </span>
          </li>
        ))}
      </ol>
    </section>
  )
}
