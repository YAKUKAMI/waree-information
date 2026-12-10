import { useCallback, useEffect, useState } from 'react'
import { Shuffle } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { community, type CommunityTally } from '../lib/community'

// Question and option ids are stored with each vote (supabase/schema.sql, community_votes):
// keep them stable, and add a new question with a new id instead of rewording an old one.
const QUESTIONS = [
  {
    id: 'priority',
    question: 'เรื่องน้ำเรื่องไหนที่อยากให้รัฐเร่งแก้ก่อน',
    options: { a: 'ตรวจคุณภาพน้ำประปาและเปิดผลให้ประชาชนดู', b: 'จัดการโรงงานที่ปล่อยน้ำเสีย', c: 'ระบบเตือนน้ำท่วมล่วงหน้า', d: 'สำรองน้ำให้พอใช้หน้าแล้ง' },
  },
  {
    id: 'open-data',
    question: 'อยากให้รัฐเปิดเผยข้อมูลเรื่องน้ำแบบไหนมากที่สุด',
    options: { a: 'ผลตรวจสารพิษในแม่น้ำ', b: 'ระดับน้ำในเขื่อนแบบเรียลไทม์', c: 'รายชื่อโรงงานที่ปล่อยน้ำเสีย', d: 'แผนระบายน้ำและพื้นที่รับน้ำ' },
  },
  {
    id: 'flood-help',
    question: 'ถ้าน้ำท่วมบ้าน อยากให้รัฐช่วยเรื่องไหนก่อน',
    options: { a: 'เตือนภัยล่วงหน้าผ่านมือถือ', b: 'จ่ายเงินเยียวยาให้เร็ว', c: 'จุดอพยพ อาหาร และน้ำดื่ม', d: 'ช่วยซ่อมบ้านหลังน้ำลด' },
  },
  {
    id: 'toxic-river',
    question: 'ปัญหาสารพิษในแม่น้ำ อยากให้รัฐทำอะไร',
    options: { a: 'ตรวจน้ำและประกาศผลทุกเดือน', b: 'เจรจากับต้นเหตุมลพิษ ทั้งในและต่างประเทศ', c: 'ตรวจสุขภาพคนในพื้นที่ฟรี', d: 'หาแหล่งน้ำสะอาดสำรองให้ชุมชน' },
  },
  {
    id: 'alerts',
    question: 'อยากให้รัฐแจ้งเตือนเรื่องน้ำผ่านช่องทางไหน',
    options: { a: 'LINE', b: 'SMS', c: 'แอปหรือเว็บไซต์ของรัฐ', d: 'หอกระจายข่าวในชุมชน' },
  },
]

const pickOther = (current: number) => {
  const next = Math.floor(Math.random() * (QUESTIONS.length - 1))
  return next >= current ? next + 1 : next
}

export default function CommunityPoll() {
  const { user, mode, openLogin } = useAuth()
  const [index, setIndex] = useState(() => Math.floor(Math.random() * QUESTIONS.length))
  const [tally, setTally] = useState<CommunityTally>({})
  const [mine, setMine] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { id, question, options } = QUESTIONS[index]

  const reload = useCallback(async () => {
    const [results, votes] = await Promise.all([community.communityResults(), community.myCommunityVotes()])
    setTally(results)
    setMine(votes)
  }, [])

  useEffect(() => {
    reload().catch(() => setError('โหลดผลโหวตไม่ได้ ลองใหม่อีกครั้งภายหลัง'))
  }, [reload, user])

  const vote = async (optionId: string) => {
    if (!user) { openLogin('signin'); return }
    setBusy(true)
    setError(null)
    try {
      await community.communityVote(id, optionId)
      await reload()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'โหวตไม่สำเร็จ')
    } finally {
      setBusy(false)
    }
  }

  const myVote = mine[id]
  const counts = tally[id] ?? {}
  const total = Object.values(counts).reduce((sum, n) => sum + n, 0)

  return (
    <div className="events-callout community-poll" id="events">
      <div>
        <span className="section-overline">WATER / COMMUNITY{mode === 'demo' ? ' · โหมดทดลอง' : ''}</span>
        <h2>{question}</h2>
        <div className="poll-options" role={myVote ? undefined : 'group'} aria-label="ตัวเลือก">
          {Object.entries(options).map(([optionId, label]) => {
            const pct = total ? Math.round(((counts[optionId] ?? 0) / total) * 100) : 0
            return myVote ? (
              <div className={`poll-result ${myVote === optionId ? 'is-mine' : ''}`} key={optionId}>
                <span className="poll-bar" style={{ width: `${pct}%` }} aria-hidden="true" />
                <span className="poll-label">{label}{myVote === optionId ? ' ✓' : ''}</span>
                <span className="poll-pct">{pct}%</span>
              </div>
            ) : (
              <button type="button" className="poll-option" key={optionId} disabled={busy} onClick={() => void vote(optionId)}>{label}</button>
            )
          })}
        </div>
        {error && <p className="member-message is-error" role="alert">{error}</p>}
        <p aria-live="polite">
          {total} เสียง{!user && ' · เข้าสู่ระบบเพื่อโหวต'} · {mode === 'demo'
            ? 'โหมดทดลอง: ผลโหวตเก็บในเบราว์เซอร์นี้เท่านั้น'
            : 'ผลโหวตจะถูกรวบรวมและอาจส่งต่อไปยังหน่วยงานที่เกี่ยวข้อง'}
        </p>
      </div>
      <button type="button" onClick={() => { setIndex(pickOther(index)); setError(null) }}>
        สุ่มคำถามใหม่ <Shuffle size={15} />
      </button>
    </div>
  )
}
