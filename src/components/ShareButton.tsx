import { useEffect, useRef, useState } from 'react'
import { Link2, Share2 } from 'lucide-react'

/** Share a story's original article: the phone's share sheet when there is one, else a small menu. */
export default function ShareButton({ title, url }: { title: string; url: string }) {
  const [open, setOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const root = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !root.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', close)
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', close) }
  }, [open])

  const share = async () => {
    if (navigator.share) {
      try { await navigator.share({ title, url }) } catch { /* the reader closed the share sheet */ }
      return
    }
    setOpen((v) => !v)
  }

  const copy = async () => {
    try { await navigator.clipboard.writeText(url); setCopied(true); window.setTimeout(() => setCopied(false), 1600) } catch { /* clipboard blocked */ }
  }

  const u = encodeURIComponent(url), t = encodeURIComponent(title)
  return (
    <div className="share-wrap" ref={root}>
      <button type="button" className="share-button" aria-label="แชร์ข่าวนี้" aria-expanded={open} onClick={share}><Share2 size={14} /></button>
      {open && (
        <div className="share-menu" role="menu">
          <a role="menuitem" href={`https://www.facebook.com/sharer/sharer.php?u=${u}`} target="_blank" rel="noopener noreferrer">Facebook</a>
          <a role="menuitem" href={`https://twitter.com/intent/tweet?url=${u}&text=${t}`} target="_blank" rel="noopener noreferrer">X</a>
          <a role="menuitem" href={`https://social-plugins.line.me/lineit/share?url=${u}`} target="_blank" rel="noopener noreferrer">LINE</a>
          <button type="button" role="menuitem" onClick={copy}><Link2 size={13} /> {copied ? 'คัดลอกแล้ว' : 'คัดลอกลิงก์'}</button>
        </div>
      )}
    </div>
  )
}
