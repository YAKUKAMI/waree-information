import { useCallback, useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight } from 'lucide-react'
import { community, VOTE_NEEDS_GOOGLE, type MemberProfile, type Poll } from '../lib/community'
import { useAuth } from '../lib/auth'
import PollOptions from './PollOptions'
import { CreatePollForm } from './PollPanel'

const thaiDate = (iso: string) => new Date(iso).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' })

/** Polls with a vote handler; reloads after each vote. `creator` limits the list to one member's polls. */
function usePolls(creator?: string) {
  const { user, ready, mode, openLogin } = useAuth()
  const [polls, setPolls] = useState<Poll[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<{ poll: string; text: string } | null>(null)

  const reload = useCallback(async () => {
    try {
      setPolls(await community.listPolls(creator))
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }, [creator])
  useEffect(() => { if (ready) void reload() }, [ready, user?.id, reload])

  const vote = async (pollId: string, optionId: string) => {
    if (mode === 'supabase' && !user?.canVote) { openLogin('signin'); return }
    setBusy(pollId)
    setError(null)
    try {
      await community.vote(pollId, optionId)
    } catch (e) {
      setError({ poll: pollId, text: e instanceof Error ? e.message : 'โหวตไม่สำเร็จ' })
    } finally {
      await reload()
      setBusy(null)
    }
  }
  return { polls, failed, busy, error, vote, reload }
}

function PollCard({ poll, busy, error, onVote, showResults = false, showCreator = true }: {
  poll: Poll
  busy: boolean
  error?: string
  onVote: (optionId: string) => void
  showResults?: boolean
  showCreator?: boolean
}) {
  return (
    <article className="side-note poll-card">
      <h3>{poll.question}</h3>
      <PollOptions choices={poll.options} myVote={poll.myVote} busy={busy} onVote={onVote} showResults={showResults} />
      {error && <p className="member-message is-error" role="alert">{error}</p>}
      <p className="poll-meta">
        {poll.totalVotes} เสียง · {thaiDate(poll.createdAt)}
        {showCreator && <> · ตั้งโดย {poll.createdByHandle ? <a href={`#member/${poll.createdByHandle}`}>{poll.createdByName}</a> : poll.createdByName}</>}
      </p>
    </article>
  )
}

/** `#polls`: every recent member poll, newest first, like a forum board. */
export function PollsPage() {
  const { user, mode, openLogin } = useAuth()
  const { polls, failed, busy, error, vote, reload } = usePolls()
  const [creating, setCreating] = useState(false)
  return (
    <section className="editorial-section all-news polls-page" aria-labelledby="polls-title">
      <a href="#home" className="all-news-back"><ArrowLeft size={14} /> กลับหน้าแรก</a>
      <div className="section-heading"><div><h2 id="polls-title">โพลจากสมาชิก</h2></div></div>
      <p className="polls-intro">คำถามเรื่องน้ำที่สมาชิกตั้งไว้ โหวตได้โพลละหนึ่งครั้ง ผลโหวตแสดงหลังโหวต (หน้าโปรไฟล์ของผู้ตั้งโพลแสดงผลรวมของโพลที่เขาตั้ง) · {mode === 'supabase' ? VOTE_NEEDS_GOOGLE : 'โหมดทดลอง: เก็บไว้ในเบราว์เซอร์นี้เท่านั้น'}</p>
      <div className="polls-actions">
        {creating ? null : user?.canVote ? (
          <button type="button" className="poll-create" onClick={() => setCreating(true)}>ตั้งโพลใหม่ <ArrowRight size={13} /></button>
        ) : !user ? (
          <button type="button" className="poll-create" onClick={() => openLogin('signin')}>เข้าสู่ระบบเพื่อตั้งโพล <ArrowRight size={13} /></button>
        ) : null}
      </div>
      {creating && (
        <div className="side-note poll-card">
          <CreatePollForm onCancel={() => setCreating(false)} onCreated={async () => { setCreating(false); await reload() }} />
        </div>
      )}
      {failed && <p className="all-news-empty">โหลดโพลไม่ได้ ลองใหม่อีกครั้งภายหลัง</p>}
      {!polls && !failed && <p className="all-news-empty">กำลังโหลดโพล…</p>}
      {polls?.length === 0 && <p className="all-news-empty">ยังไม่มีโพลจากสมาชิก</p>}
      <div className="polls-grid">
        {polls?.map((poll) => (
          <PollCard key={poll.id} poll={poll} busy={busy === poll.id} error={error?.poll === poll.id ? error.text : undefined} onVote={(o) => void vote(poll.id, o)} />
        ))}
      </div>
    </section>
  )
}

/** `#member/<handle>`: a member's public profile with the polls they created and their results. */
export function MemberPage({ handle }: { handle: string }) {
  const { user } = useAuth()
  const [profile, setProfile] = useState<MemberProfile | null | undefined>(undefined)
  const [myHandle, setMyHandle] = useState<string | null>(null)
  const created = usePolls(handle)
  const all = usePolls()
  const [tab, setTab] = useState<'created' | 'voted'>('created')

  useEffect(() => {
    let alive = true
    community.memberProfile(handle).then((p) => { if (alive) setProfile(p) }).catch(() => { if (alive) setProfile(null) })
    return () => { alive = false }
  }, [handle])
  useEffect(() => {
    let alive = true
    if (user) community.ensureProfile().then((h) => { if (alive) setMyHandle(h) }).catch(() => {})
    return () => { alive = false }
  }, [user])

  const own = Boolean(user) && myHandle === handle
  const shown = tab === 'voted' && own ? all : created
  const list = tab === 'voted' && own ? all.polls?.filter((p) => p.myVote) : created.polls
  const votesReceived = created.polls?.reduce((sum, p) => sum + p.totalVotes, 0) ?? 0

  return (
    <section className="editorial-section all-news member-page" aria-labelledby="member-title">
      <a href="#polls" className="all-news-back"><ArrowLeft size={14} /> โพลทั้งหมด</a>
      {profile === undefined && <p className="all-news-empty">กำลังโหลด…</p>}
      {profile === null && <p className="all-news-empty">ไม่พบสมาชิกนี้</p>}
      {profile && (
        <>
          <header className="member-head">
            {profile.avatarUrl
              ? <img className="member-avatar" src={profile.avatarUrl} alt="" referrerPolicy="no-referrer" width={72} height={72} />
              : <span className="member-avatar" aria-hidden="true">{profile.displayName.slice(0, 1)}</span>}
            <div>
              <span className="section-overline">WAREE MEMBER{own ? ' · โปรไฟล์ของคุณ' : ''}</span>
              <h2 id="member-title">{profile.displayName}</h2>
              <p className="member-stats">สมาชิกตั้งแต่ {thaiDate(profile.memberSince)} · ตั้งโพล {created.polls?.length ?? 0} · ได้รับโหวต {votesReceived}</p>
            </div>
          </header>
          <nav className="all-news-tabs" aria-label="โพลของสมาชิก">
            <a href={`#member/${handle}`} aria-current={tab === 'created' ? 'page' : undefined} onClick={(e) => { e.preventDefault(); setTab('created') }}>โพลที่ตั้ง <span>{created.polls?.length ?? 0}</span></a>
            {own && <a href={`#member/${handle}`} aria-current={tab === 'voted' ? 'page' : undefined} onClick={(e) => { e.preventDefault(); setTab('voted') }}>โพลที่โหวต <span>{all.polls?.filter((p) => p.myVote).length ?? 0}</span></a>}
          </nav>
          {own && tab === 'voted' && <p className="polls-intro">เห็นเฉพาะคุณ: คนอื่นไม่เห็นว่าคุณโหวตอะไร</p>}
          {list?.length === 0 && <p className="all-news-empty">{tab === 'voted' ? 'ยังไม่ได้โหวตโพลไหน' : 'ยังไม่ได้ตั้งโพล'}</p>}
          <div className="polls-grid">
            {list?.map((poll) => (
              <PollCard key={poll.id} poll={poll} showResults showCreator={tab === 'voted'} busy={shown.busy === poll.id} error={shown.error?.poll === poll.id ? shown.error.text : undefined} onVote={(o) => void shown.vote(poll.id, o)} />
            ))}
          </div>
        </>
      )}
    </section>
  )
}
