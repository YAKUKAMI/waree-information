import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { ArrowRight, Plus, X } from 'lucide-react'
import { community, MAX_OPTIONS, MIN_OPTIONS, slotStorage, validatePoll, visitorId, type Poll } from '../lib/community'
import { useAuth } from '../lib/auth'
import { currentSlot, msUntilNextSlot, pickPoll, rememberPick, rememberedPick } from '../lib/pollRotation'

const formatCountdown = (ms: number) => {
  const total = Math.max(0, Math.ceil(ms / 1000))
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}

export default function PollPanel() {
  const { user, ready, mode, openLogin } = useAuth()
  const [polls, setPolls] = useState<Poll[] | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [slot, setSlot] = useState(currentSlot)
  const [remaining, setRemaining] = useState(msUntilNextSlot)
  const [creating, setCreating] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const person = user?.id ?? visitorId()

  const reload = useCallback(async () => {
    try {
      setPolls(await community.listPolls())
      setLoadError(false)
    } catch {
      setLoadError(true)
    }
  }, [])

  // load on start, when the account changes, and at every new 10-minute slot
  useEffect(() => { if (ready) void reload() }, [ready, user?.id, slot, reload])

  // countdown + slot switch
  useEffect(() => {
    const tick = window.setInterval(() => {
      setRemaining(msUntilNextSlot())
      setSlot((prev) => (currentSlot() !== prev ? currentSlot() : prev))
    }, 1000)
    return () => window.clearInterval(tick)
  }, [])

  const poll = useMemo(() => {
    if (!polls?.length) return null
    const kept = rememberedPick(slotStorage, person, slot)
    const remembered = kept ? polls.find((p) => p.id === kept) : undefined
    if (remembered) return remembered
    const picked = pickPoll(polls, person, slot)
    if (picked) rememberPick(slotStorage, person, slot, picked.id)
    return picked
  }, [polls, person, slot])

  const vote = async (optionId: string) => {
    if (!poll) return
    if (!user) return openLogin('signin')
    setBusy(true)
    setError(null)
    try {
      await community.vote(poll.id, optionId)
      await reload()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'โหวตไม่สำเร็จ')
      await reload()
    } finally {
      setBusy(false)
    }
  }

  const showResults = Boolean(poll?.myVote)

  return (
    <section className="side-note poll-panel" id="poll" aria-labelledby="poll-heading">
      <div className="poll-head">
        <span className="section-overline">WATER / POLL{mode === 'demo' ? ' · โหมดทดลอง' : ''}</span>
        <span className="poll-timer" aria-live="off" title="โพลจะเปลี่ยนทุก 10 นาที">โพลใหม่ใน {formatCountdown(remaining)}</span>
      </div>

      {creating ? (
        <CreatePollForm
          onCancel={() => setCreating(false)}
          onCreated={async () => { setCreating(false); await reload() }}
        />
      ) : (
        <>
          {!polls && !loadError && <p>กำลังโหลดโพล…</p>}
          {loadError && <p>โหลดโพลไม่ได้ ลองใหม่อีกครั้งภายหลัง</p>}
          {polls && !poll && <><h3 id="poll-heading">ยังไม่มีโพล</h3><p>สมาชิกตั้งโพลแรกเกี่ยวกับเรื่องน้ำได้เลย</p></>}
          {poll && (
            <>
              <h3 id="poll-heading">{poll.question}</h3>
              <div className="poll-options" role={showResults ? undefined : 'group'} aria-label="ตัวเลือก">
                {poll.options.map((option) => {
                  const pct = poll.totalVotes ? Math.round((option.votes / poll.totalVotes) * 100) : 0
                  return showResults ? (
                    <div className={`poll-result ${poll.myVote === option.id ? 'is-mine' : ''}`} key={option.id}>
                      <span className="poll-bar" style={{ width: `${pct}%` }} aria-hidden="true" />
                      <span className="poll-label">{option.label}{poll.myVote === option.id ? ' ✓' : ''}</span>
                      <span className="poll-pct">{pct}%</span>
                    </div>
                  ) : (
                    <button type="button" className="poll-option" key={option.id} disabled={busy} onClick={() => void vote(option.id)}>
                      {option.label}
                    </button>
                  )
                })}
              </div>
              {error && <p className="member-message is-error" role="alert">{error}</p>}
              <p className="poll-meta">
                {poll.totalVotes} เสียง · ตั้งโดย {poll.createdByName}{poll.example ? ' (ตัวอย่าง)' : ''}
                {!user && ' · เข้าสู่ระบบเพื่อโหวต'}
              </p>
            </>
          )}
          {user ? (
            <a href="#poll" onClick={(e) => { e.preventDefault(); setCreating(true) }}>ตั้งโพลใหม่ <ArrowRight size={13} /></a>
          ) : (
            <a href="#poll" onClick={(e) => { e.preventDefault(); openLogin('signin') }}>เข้าสู่ระบบเพื่อตั้งโพล <ArrowRight size={13} /></a>
          )}
        </>
      )}
    </section>
  )
}

function CreatePollForm({ onCancel, onCreated }: { onCancel: () => void; onCreated: () => Promise<void> }) {
  const { user } = useAuth()
  const [question, setQuestion] = useState('')
  const [options, setOptions] = useState(['', ''])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!user) return
    const problem = validatePoll(question, options)
    if (problem) return setError(problem)
    setBusy(true)
    setError(null)
    try {
      await community.createPoll(user, question, options)
      await onCreated()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'ตั้งโพลไม่สำเร็จ')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="poll-form" onSubmit={submit} noValidate>
      <h3 id="poll-heading">ตั้งโพลใหม่</h3>
      <label><span>คำถาม</span><textarea value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={200} rows={2} placeholder="เช่น บ้านคุณใช้น้ำจากแหล่งไหน" /></label>
      {options.map((value, index) => (
        <div className="poll-form-option" key={index}>
          <input
            value={value}
            maxLength={80}
            aria-label={`ตัวเลือกที่ ${index + 1}`}
            placeholder={`ตัวเลือกที่ ${index + 1}`}
            onChange={(e) => setOptions((prev) => prev.map((o, i) => (i === index ? e.target.value : o)))}
          />
          {options.length > MIN_OPTIONS && (
            <button type="button" aria-label={`ลบตัวเลือกที่ ${index + 1}`} onClick={() => setOptions((prev) => prev.filter((_, i) => i !== index))}><X size={14} /></button>
          )}
        </div>
      ))}
      {options.length < MAX_OPTIONS && (
        <button type="button" className="member-switch" onClick={() => setOptions((prev) => [...prev, ''])}><Plus size={13} /> เพิ่มตัวเลือก</button>
      )}
      {error && <p className="member-message is-error" role="alert">{error}</p>}
      <div className="member-actions">
        <button type="submit" disabled={busy}>{busy ? 'กำลังบันทึก…' : 'เผยแพร่โพล'}</button>
        <button type="button" className="member-switch" onClick={onCancel}>ยกเลิก</button>
      </div>
      <p className="poll-meta">โพลจะสุ่มขึ้นให้ผู้อ่านคนอื่นในรอบ 10 นาทีถัดไป</p>
    </form>
  )
}
