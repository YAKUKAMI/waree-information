import { useEffect, useRef, useState, type FormEvent, type PointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, X } from 'lucide-react'
import { community, type ContactTopic } from '../lib/community'

const TOPICS: Record<ContactTopic, string> = {
  ads: 'ติดต่อโฆษณา',
  general: 'ติดต่อทั่วไป',
  complaint: 'ร้องเรียน',
}

type View = { kind: 'about' } | { kind: 'contact'; topic: ContactTopic }

/** ABOUT item of the primary nav: a dropdown that opens the about text or the contact form in a dialog. */
export default function AboutMenu({ onNavigate }: { onNavigate: () => void }) {
  const [open, setOpen] = useState(false)
  const [view, setView] = useState<View | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const dialogRef = useRef<HTMLDialogElement>(null)
  // a mouse opens the menu on hover (like apple.com); touch keeps tap-to-toggle
  const hovering = useRef(false)
  const leaveTimer = useRef<number | undefined>(undefined)
  const onEnter = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return
    window.clearTimeout(leaveTimer.current)
    hovering.current = true
    setOpen(true)
  }
  const onLeave = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return
    hovering.current = false
    leaveTimer.current = window.setTimeout(() => setOpen(false), 150)
  }

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', close)
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', close) }
  }, [open])

  useEffect(() => {
    if (view && !dialogRef.current?.open) dialogRef.current?.showModal()
  }, [view])

  const show = (next: View) => { setOpen(false); onNavigate(); setView(next) }

  return (
    <div className={`about-menu ${open ? 'is-open' : ''}`} ref={rootRef} onPointerEnter={onEnter} onPointerLeave={onLeave}>
      <button type="button" className="about-toggle" aria-expanded={open} aria-haspopup="true" onClick={() => setOpen((o) => hovering.current || !o)}>
        ABOUT <ChevronDown size={12} aria-hidden="true" />
      </button>
      {/* always rendered so it can fade out as well as in; hidden (and unfocusable) by CSS while closed */}
      <ul className="about-dropdown" aria-hidden={!open}>
        <li><button type="button" onClick={() => show({ kind: 'about' })}>เกี่ยวกับเว็บ</button></li>
        {(Object.keys(TOPICS) as ContactTopic[]).map((topic) => (
          <li key={topic}><button type="button" onClick={() => show({ kind: 'contact', topic })}>{TOPICS[topic]}</button></li>
        ))}
      </ul>
      {/* in <body>: the mobile nav is hidden once an item is picked, which would hide the dialog too */}
      {createPortal(
        <dialog className="about-dialog" ref={dialogRef} onClose={() => setView(null)} aria-labelledby="about-dialog-title">
          <button type="button" className="about-dialog-close" aria-label="ปิด" onClick={() => dialogRef.current?.close()}><X size={18} /></button>
          {view?.kind === 'about' && <AboutText />}
          {view?.kind === 'contact' && <ContactForm key={view.topic} initialTopic={view.topic} />}
        </dialog>,
        document.body,
      )}
    </div>
  )
}

function AboutText() {
  return (
    <div>
      <span className="section-overline">WAREE information / ABOUT</span>
      <h2 id="about-dialog-title">เกี่ยวกับเว็บ</h2>
      <p>WAREE information รวบรวมข่าวและข้อมูลสถานการณ์น้ำในประเทศไทยไว้ในที่เดียว ทั้งน้ำท่วม ภัยแล้ง มลพิษทางน้ำ น้ำประปา และแหล่งน้ำ</p>
      <ul>
        <li>ดึงข่าวจากสำนักข่าวหลายแห่งและคลิปจากช่องข่าวบน YouTube อัตโนมัติทุกชั่วโมง ทุกข่าวแสดงชื่อสำนักและลิงก์ไปอ่านต่อที่ต้นทาง เนื้อหาเป็นของสำนักข่าวต้นทาง</li>
        <li>แผนที่จุดเสี่ยงแสดงเฉพาะพื้นที่ที่มีข่าวหรือรายงานอ้างอิง พร้อมลิงก์ที่มา</li>
        <li>สมาชิกตั้งโพลและโหวตได้ ผลโพลชุมชนจะถูกรวบรวมและอาจส่งต่อไปยังหน่วยงานที่เกี่ยวข้อง</li>
      </ul>
      <p className="about-note">พบข้อมูลผิดพลาดหรือต้องการแจ้งเรื่อง เลือก "ร้องเรียน" หรือ "ติดต่อทั่วไป" ในเมนู ABOUT</p>
    </div>
  )
}

function ContactForm({ initialTopic }: { initialTopic: ContactTopic }) {
  const [topic, setTopic] = useState<ContactTopic>(initialTopic)
  const [name, setName] = useState('')
  const [contact, setContact] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<{ kind: 'error' | 'info'; text: string } | null>(null)
  const [sent, setSent] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setStatus(null)
    try {
      await community.sendContact({ topic, name, contact, message })
      setSent(true)
    } catch (error) {
      setStatus({ kind: 'error', text: error instanceof Error ? error.message : 'ส่งข้อความไม่สำเร็จ' })
    } finally {
      setBusy(false)
    }
  }

  if (sent) {
    return (
      <div>
        <span className="section-overline">WAREE information / {TOPICS[topic]}</span>
        <h2 id="about-dialog-title">ส่งข้อความแล้ว</h2>
        <p>ขอบคุณที่ติดต่อมา ทีมงานจะติดต่อกลับทาง {contact.trim()}</p>
      </div>
    )
  }

  return (
    <form className="contact-form member-form" onSubmit={submit} noValidate>
      <span className="section-overline">WAREE information / CONTACT</span>
      <h2 id="about-dialog-title">{TOPICS[topic]}</h2>
      <label><span>หัวข้อ</span>
        <select value={topic} onChange={(e) => setTopic(e.target.value as ContactTopic)}>
          {(Object.keys(TOPICS) as ContactTopic[]).map((t) => <option value={t} key={t}>{TOPICS[t]}</option>)}
        </select>
      </label>
      <label><span>ชื่อ</span><input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="name" /></label>
      <label><span>อีเมลหรือเบอร์โทรสำหรับติดต่อกลับ</span><input value={contact} onChange={(e) => setContact(e.target.value)} maxLength={120} autoComplete="email" /></label>
      <label><span>ข้อความ</span><textarea value={message} onChange={(e) => setMessage(e.target.value)} maxLength={2000} rows={5} /></label>
      {status && <p className={`member-message is-${status.kind}`} role="alert">{status.text}</p>}
      <button type="submit" disabled={busy}>{busy ? 'กำลังส่ง…' : 'ส่งข้อความ'}</button>
      <p className="about-note">ข้อมูลนี้ใช้เพื่อติดต่อกลับเท่านั้น และไม่แสดงบนเว็บ</p>
    </form>
  )
}
