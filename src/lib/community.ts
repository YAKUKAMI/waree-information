// Login + polls.
// With VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY set (see README), everything is stored in Supabase
// and shared between all visitors. Without them the site runs in a demo mode that keeps users,
// polls and votes in this browser only.

import type { SupabaseClient } from '@supabase/supabase-js'

/** canVote: only Google accounts vote or create polls (email sign-up is unverified, so it could mint fake voters). */
export type User = { id: string; name: string; email?: string; canVote: boolean }
export const VOTE_NEEDS_GOOGLE = 'โหวตและตั้งโพลได้เฉพาะสมาชิกที่เข้าสู่ระบบด้วย Google'
export type OAuthProvider = 'google' | 'facebook'
export type PollOption = { id: string; label: string; votes: number }
export type Poll = {
  id: string
  question: string
  createdAt: string
  createdByName: string
  /** Public profile id of the creator (#member/<handle>); missing on demo seed polls. */
  createdByHandle?: string
  options: PollOption[]
  totalVotes: number
  myVote?: string
  example?: boolean
}

/** A member's public profile page. */
export type MemberProfile = { handle: string; displayName: string; avatarUrl: string | null; memberSince: string }

export type ContactTopic = 'ads' | 'general' | 'complaint'
export type ContactMessage = { topic: ContactTopic; name: string; contact: string; message: string }

export function validateContact({ name, contact, message }: ContactMessage) {
  if (!name.trim()) return 'กรุณาใส่ชื่อ'
  if (name.trim().length > 80) return 'ชื่อยาวเกิน 80 ตัวอักษร'
  if (contact.trim().length < 3) return 'กรุณาใส่อีเมลหรือเบอร์โทรสำหรับติดต่อกลับ'
  if (contact.trim().length > 120) return 'ช่องทางติดต่อยาวเกิน 120 ตัวอักษร'
  if (message.trim().length < 5) return 'ข้อความต้องยาวอย่างน้อย 5 ตัวอักษร'
  if (message.trim().length > 2000) return 'ข้อความยาวเกิน 2,000 ตัวอักษร'
  return null
}

/** Community poll totals: questionId → optionId → votes. */
export type CommunityTally = Record<string, Record<string, number>>

export interface CommunityBackend {
  mode: 'supabase' | 'demo'
  currentUser(): Promise<User | null>
  onAuthChange(callback: (user: User | null) => void): () => void
  signIn(email: string, password: string): Promise<void>
  /** Returns true when the user must confirm their email before signing in. */
  signUp(name: string, email: string, password: string): Promise<boolean>
  /** Leaves the page for the provider's sign-in and comes back signed in (Supabase only). */
  signInWithProvider(provider: OAuthProvider): Promise<void>
  signOut(): Promise<void>
  /** Recent polls, or every poll by one member when `creator` (a profile handle) is given. */
  listPolls(creator?: string): Promise<Poll[]>
  /** Creates or refreshes the signed-in member's profile; returns its handle. */
  ensureProfile(): Promise<string>
  memberProfile(handle: string): Promise<MemberProfile | null>
  createPoll(user: User, question: string, options: string[]): Promise<string>
  vote(pollId: string, optionId: string): Promise<void>
  /** Count this browser once per day for the owner's visitor totals; never throws. */
  recordVisit(): Promise<void>
  /** Count this browser once per story per day as having opened the original article.
   * Resolves true only when this click added to the count; never throws. */
  recordStoryClick(url: string): Promise<boolean>
  /** Read-through counts for these story links: url → count. Missing urls have no clicks. */
  storyViews(urls: string[]): Promise<Record<string, number>>
  /** Send a message to the site owner (stored for the owner only). */
  sendContact(message: ContactMessage): Promise<void>
  communityResults(): Promise<CommunityTally>
  /** The signed-in user's community votes: questionId → optionId. */
  myCommunityVotes(): Promise<Record<string, string>>
  communityVote(questionId: string, optionId: string): Promise<void>
}

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const MAX_OPTIONS = 6
export const MIN_OPTIONS = 2

/** Same rule as public.is_water_question() in supabase/schema.sql: words that merely contain "น้ำ" do not count. */
export function isWaterQuestion(question: string) {
  return /(น้ำ|ฝน|ท่วม|แล้ง|ประปา|คลอง|เขื่อน|ทะเล|บาดาล|ชลประทาน|อุทกภัย|มลพิษ|ฝาย|บึง|หนอง|ลำธาร|พายุ|สึนามิ|ชายฝั่ง)/
    .test(question.replace(/น้ำ(หนัก|ใจ|ตา|เสียง|หอม|พริก|ปลา|จิ้ม|ผึ้ง|มูก|ลาย|นม|ส้ม|หวาน|แข็งใส|ชา|เต้าหู้)/g, ''))
}
export const WATER_ONLY = 'โพลต้องเป็นคำถามเกี่ยวกับน้ำ เช่น น้ำประปา น้ำท่วม แม่น้ำ คลอง'

export function validatePoll(question: string, options: string[]) {
  const q = question.trim()
  const opts = options.map((o) => o.trim()).filter(Boolean)
  if (q.length < 5) return 'คำถามต้องยาวอย่างน้อย 5 ตัวอักษร'
  if (q.length > 200) return 'คำถามยาวเกิน 200 ตัวอักษร'
  if (!isWaterQuestion(q)) return WATER_ONLY
  if (opts.length < MIN_OPTIONS) return 'ต้องมีตัวเลือกอย่างน้อย 2 ข้อ'
  if (opts.length > MAX_OPTIONS) return 'ตัวเลือกได้สูงสุด 6 ข้อ'
  if (opts.some((o) => o.length > 80)) return 'ตัวเลือกแต่ละข้อยาวได้ไม่เกิน 80 ตัวอักษร'
  if (new Set(opts).size !== opts.length) return 'มีตัวเลือกซ้ำกัน'
  return null
}

const thaiAuthError = (message: string) => {
  if (/invalid login credentials/i.test(message)) return 'อีเมลหรือรหัสผ่านไม่ถูกต้อง'
  if (/email not confirmed/i.test(message)) return 'กรุณายืนยันอีเมลก่อนเข้าสู่ระบบ'
  if (/already registered/i.test(message)) return 'อีเมลนี้สมัครไว้แล้ว'
  if (/password/i.test(message) && /least/i.test(message)) return 'รหัสผ่านต้องยาวอย่างน้อย 6 ตัวอักษร'
  if (/duplicate key/i.test(message)) return 'คุณโหวตโพลนี้ไปแล้ว'
  return message
}

// ---------------- Supabase ----------------

class SupabaseBackend implements CommunityBackend {
  mode = 'supabase' as const
  private client: Promise<SupabaseClient>

  constructor(url: string, key: string) {
    // loaded on demand so the main page stays small
    this.client = import('@supabase/supabase-js').then(({ createClient }) => createClient(url, key, { auth: { flowType: 'pkce' } }))
  }

  private toUser(u: { id: string; email?: string; is_anonymous?: boolean; app_metadata?: Record<string, unknown>; user_metadata?: Record<string, unknown> } | null | undefined): User | null {
    // older guest votes came from anonymous sessions; the site treats those as signed out
    if (!u || u.is_anonymous) return null
    const name = String(u.user_metadata?.display_name ?? u.user_metadata?.full_name ?? u.user_metadata?.name ?? '').trim() || 'สมาชิก' // never the part of the email before @: the name is shown publicly
    const providers = u.app_metadata?.providers
    return { id: u.id, name, email: u.email, canVote: Array.isArray(providers) && providers.includes('google') }
  }

  async currentUser() {
    const { data } = await (await this.client).auth.getSession()
    return this.toUser(data.session?.user)
  }

  onAuthChange(callback: (user: User | null) => void) {
    let unsubscribe = () => {}
    void this.client.then((c) => {
      const { data } = c.auth.onAuthStateChange((_event, session) => callback(this.toUser(session?.user)))
      unsubscribe = () => data.subscription.unsubscribe()
    })
    return () => unsubscribe()
  }

  async signIn(email: string, password: string) {
    const { error } = await (await this.client).auth.signInWithPassword({ email, password })
    if (error) throw new Error(thaiAuthError(error.message))
  }

  async signUp(name: string, email: string, password: string) {
    const { data, error } = await (await this.client).auth.signUp({
      email,
      password,
      options: { data: { display_name: name.trim().slice(0, 40) }, emailRedirectTo: window.location.origin + window.location.pathname },
    })
    if (error) throw new Error(thaiAuthError(error.message))
    return !data.session
  }

  async signInWithProvider(provider: OAuthProvider) {
    // PKCE returns ?code=… rather than tokens in the #hash, which the all-news routes use
    const { error } = await (await this.client).auth.signInWithOAuth({ provider, options: { redirectTo: window.location.origin + window.location.pathname } })
    if (error) throw new Error('เชื่อมต่อบัญชีไม่สำเร็จ ลองใหม่อีกครั้ง')
  }

  async signOut() {
    await (await this.client).auth.signOut()
  }

  async listPolls(creator?: string) {
    const c = await this.client
    const since = new Date(Date.now() - 60 * 86_400_000).toISOString()
    const query = c.from('polls').select('id, question, created_at, created_by_name, created_by_handle, poll_options(id, label, position)')
    const [{ data: polls, error }, { data: results }, { data: session }] = await Promise.all([
      (creator ? query.eq('created_by_handle', creator) : query.gte('created_at', since)).order('created_at', { ascending: false }).limit(200),
      c.rpc('poll_results'),
      c.auth.getSession(),
    ])
    if (error) throw new Error(error.message)
    const counts = new Map<string, number>((results ?? []).map((r: { option_id: string; votes: number }) => [r.option_id, Number(r.votes)]))
    const mine = new Map<string, string>()
    if (session.session) {
      const { data: votes } = await c.from('poll_votes').select('poll_id, option_id')
      for (const v of votes ?? []) mine.set(v.poll_id, v.option_id)
    }
    return (polls ?? []).map((p): Poll => {
      const options = [...(p.poll_options ?? [])]
        .sort((a, b) => a.position - b.position)
        .map((o) => ({ id: o.id, label: o.label, votes: counts.get(o.id) ?? 0 }))
      return {
        id: p.id,
        question: p.question,
        createdAt: p.created_at,
        createdByName: p.created_by_name,
        createdByHandle: p.created_by_handle ?? undefined,
        options,
        totalVotes: options.reduce((s, o) => s + o.votes, 0),
        myVote: mine.get(p.id),
      }
    })
  }

  async ensureProfile() {
    const { data, error } = await (await this.client).rpc('ensure_profile')
    if (error) throw new Error(thaiAuthError(error.message))
    return String(data)
  }

  async memberProfile(handle: string) {
    const { data, error } = await (await this.client).from('profiles').select('handle, display_name, avatar_url, member_since').eq('handle', handle).maybeSingle()
    if (error) throw new Error(error.message)
    return data ? { handle: data.handle, displayName: data.display_name, avatarUrl: data.avatar_url, memberSince: data.member_since } : null
  }

  async createPoll(user: User, question: string, options: string[]) {
    const problem = validatePoll(question, options)
    if (problem) throw new Error(problem)
    const { data, error } = await (await this.client).rpc('create_poll', {
      question: question.trim(),
      options: options.map((o) => o.trim()).filter(Boolean),
      display_name: user.name,
    })
    if (error) throw new Error(thaiAuthError(error.message))
    return String(data)
  }

  /** The database refuses non-Google votes too (supabase/schema.sql, is_google_user); this only explains it early. */
  private async voter() {
    const c = await this.client
    const { data } = await c.auth.getSession()
    if (!this.toUser(data.session?.user)?.canVote) throw new Error(VOTE_NEEDS_GOOGLE)
    return c
  }

  async vote(pollId: string, optionId: string) {
    const { error } = await (await this.voter()).from('poll_votes').insert({ poll_id: pollId, option_id: optionId })
    if (error) throw new Error(thaiAuthError(error.message))
  }

  async recordVisit() {
    try {
      await (await this.client).rpc('record_visit', { visitor: visitorId() })
    } catch {
      /* counting visits must never break the page */
    }
  }

  async recordStoryClick(url: string) {
    try {
      const { data } = await (await this.client).rpc('record_story_click', { story: url, visitor: visitorId() })
      return data === true
    } catch {
      return false // counting clicks must never break the page
    }
  }

  async storyViews(urls: string[]) {
    const { data, error } = await (await this.client).rpc('story_views', { stories: urls })
    if (error) throw new Error(error.message)
    return Object.fromEntries(((data ?? []) as { story_url: string; views: number }[]).map((r) => [r.story_url, Number(r.views)]))
  }

  async sendContact(m: ContactMessage) {
    const problem = validateContact(m)
    if (problem) throw new Error(problem)
    const { error } = await (await this.client).from('contact_messages').insert({
      topic: m.topic, name: m.name.trim(), contact: m.contact.trim(), message: m.message.trim(),
    })
    if (error) throw new Error('ส่งข้อความไม่สำเร็จ ลองใหม่อีกครั้งภายหลัง')
  }

  async communityResults() {
    const { data, error } = await (await this.client).rpc('community_results')
    if (error) throw new Error(error.message)
    const tally: CommunityTally = {}
    for (const row of (data ?? []) as { question_id: string; option_id: string; votes: number }[]) {
      (tally[row.question_id] ??= {})[row.option_id] = Number(row.votes)
    }
    return tally
  }

  async myCommunityVotes() {
    const c = await this.client
    const { data: session } = await c.auth.getSession()
    if (!session.session) return {}
    const { data, error } = await c.from('community_votes').select('question_id, option_id')
    if (error) throw new Error(error.message)
    return Object.fromEntries((data ?? []).map((v) => [v.question_id, v.option_id]))
  }

  async communityVote(questionId: string, optionId: string) {
    const { error } = await (await this.voter()).from('community_votes').insert({ question_id: questionId, option_id: optionId })
    if (error) throw new Error(thaiAuthError(error.message))
  }
}

// ---------------- Demo (this browser only) ----------------

type DemoStore = {
  users: Record<string, { id: string; name: string; email: string }>
  polls: { id: string; question: string; createdAt: string; createdByName: string; createdByHandle?: string; options: { id: string; label: string }[]; example?: boolean }[]
  votes: Record<string, Record<string, string>> // pollId → userId → optionId
}

const DEMO_KEY = 'waree.demo.community'
const DEMO_SESSION = 'waree.demo.session'
const DEMO_COMMUNITY_KEY = 'waree.demo.community-votes'
const DEMO_CLICKS_KEY = 'waree.demo.story-clicks'

const storage = {
  get(key: string) { try { return window.localStorage.getItem(key) } catch { return null } },
  set(key: string, value: string) { try { window.localStorage.setItem(key, value) } catch { /* storage unavailable */ } },
  remove(key: string) { try { window.localStorage.removeItem(key) } catch { /* storage unavailable */ } },
}

const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`)

function demoSeed(): DemoStore {
  const now = Date.now()
  const poll = (question: string, labels: string[], hoursAgo: number) => ({
    id: uid(),
    question,
    createdAt: new Date(now - hoursAgo * 3_600_000).toISOString(),
    createdByName: 'โพลตัวอย่าง',
    options: labels.map((label) => ({ id: uid(), label })),
    example: true,
  })
  return {
    users: {},
    polls: [
      poll('คุณดื่มน้ำประปาโดยไม่ต้มหรือกรองหรือไม่', ['ดื่มเลย', 'ต้มหรือกรองก่อน', 'ซื้อน้ำดื่มอย่างเดียว'], 1),
      poll('แหล่งน้ำใกล้บ้านคุณมีปัญหาอะไรมากที่สุด', ['น้ำเสีย / กลิ่น', 'ขยะ', 'น้ำท่วมขัง', 'ยังไม่พบปัญหา'], 3),
      poll('คุณอยากให้หน่วยงานแจ้งเตือนคุณภาพน้ำผ่านช่องทางไหน', ['LINE', 'SMS', 'เว็บไซต์ / แอป', 'ประกาศในชุมชน'], 6),
    ],
    votes: {},
  }
}

class DemoBackend implements CommunityBackend {
  mode = 'demo' as const
  private listeners = new Set<(user: User | null) => void>()

  private load(): DemoStore {
    try {
      const raw = storage.get(DEMO_KEY)
      if (raw) return JSON.parse(raw) as DemoStore
    } catch { /* corrupted → reseed */ }
    const seeded = demoSeed()
    this.save(seeded)
    return seeded
  }
  private save(store: DemoStore) { storage.set(DEMO_KEY, JSON.stringify(store)) }
  private sessionUser(): User | null {
    const id = storage.get(DEMO_SESSION)
    const u = id ? this.load().users[id] : undefined
    return u ? { id: u.id, name: u.name, email: u.email, canVote: true } : null // demo data never leaves this browser
  }
  private emit() { const u = this.sessionUser(); for (const l of this.listeners) l(u) }
  /** Signed-in demo user, or this browser's visitor id for guests. */
  private voterId() { return this.sessionUser()?.id ?? visitorId() }

  async currentUser() { return this.sessionUser() }
  onAuthChange(callback: (user: User | null) => void) {
    this.listeners.add(callback)
    return () => { this.listeners.delete(callback) }
  }

  async signIn(email: string) {
    const store = this.load()
    const found = Object.values(store.users).find((u) => u.email === email.trim().toLowerCase())
    if (!found) throw new Error('ไม่พบบัญชีนี้ในเบราว์เซอร์นี้ ลองสมัครสมาชิกก่อน')
    storage.set(DEMO_SESSION, found.id)
    this.emit()
  }

  async signUp(name: string, email: string) {
    const store = this.load()
    const mail = email.trim().toLowerCase()
    if (Object.values(store.users).some((u) => u.email === mail)) throw new Error('อีเมลนี้สมัครไว้แล้ว')
    const user = { id: uid(), name: name.trim().slice(0, 40) || mail.split('@')[0], email: mail }
    store.users[user.id] = user
    this.save(store)
    storage.set(DEMO_SESSION, user.id)
    this.emit()
    return false
  }

  async signInWithProvider(): Promise<void> { throw new Error('โหมดทดลองเข้าสู่ระบบด้วย Google/Facebook ไม่ได้') }
  async signOut() { storage.remove(DEMO_SESSION); this.emit() }

  async listPolls(creator?: string) {
    const store = this.load()
    const me = this.voterId()
    return store.polls.filter((p) => !creator || p.createdByHandle === creator).map((p): Poll => {
      const votes = store.votes[p.id] ?? {}
      const options = p.options.map((o) => ({ ...o, votes: Object.values(votes).filter((v) => v === o.id).length }))
      return { ...p, options, totalVotes: Object.keys(votes).length, myVote: votes[me] }
    })
  }

  // demo profiles: the handle is the demo user id
  async ensureProfile() {
    const user = this.sessionUser()
    if (!user) throw new Error('ต้องเข้าสู่ระบบก่อน')
    return user.id
  }

  async memberProfile(handle: string) {
    const user = this.load().users[handle]
    return user ? { handle, displayName: user.name, avatarUrl: null, memberSince: new Date().toISOString() } : null
  }

  async createPoll(user: User, question: string, options: string[]) {
    const problem = validatePoll(question, options)
    if (problem) throw new Error(problem)
    const store = this.load()
    const today = store.polls.filter((p) => p.createdByName === user.name && !p.example && Date.now() - Date.parse(p.createdAt) < 86_400_000)
    if (today.length >= 5) throw new Error('ตั้งโพลได้สูงสุด 5 โพลต่อวัน')
    const poll = {
      id: uid(),
      question: question.trim(),
      createdAt: new Date().toISOString(),
      createdByName: user.name,
      createdByHandle: user.id,
      options: options.map((o) => o.trim()).filter(Boolean).map((label) => ({ id: uid(), label })),
    }
    store.polls.unshift(poll)
    this.save(store)
    return poll.id
  }

  async vote(pollId: string, optionId: string) {
    const me = this.voterId()
    const store = this.load()
    const poll = store.polls.find((p) => p.id === pollId)
    if (!poll?.options.some((o) => o.id === optionId)) throw new Error('ไม่พบตัวเลือกนี้')
    store.votes[pollId] ??= {}
    if (store.votes[pollId][me]) throw new Error('คุณโหวตโพลนี้ไปแล้ว')
    store.votes[pollId][me] = optionId
    this.save(store)
  }

  async recordVisit() { /* demo mode has no owner dashboard */ }

  // story clicks in this browser: url → days it was counted
  private clickStore(): Record<string, string[]> {
    try { return JSON.parse(storage.get(DEMO_CLICKS_KEY) ?? '{}') } catch { return {} }
  }

  async recordStoryClick(url: string) {
    const store = this.clickStore()
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' })
    if (store[url]?.includes(today)) return false
    ;(store[url] ??= []).push(today)
    storage.set(DEMO_CLICKS_KEY, JSON.stringify(store))
    return true
  }

  async storyViews(urls: string[]) {
    const store = this.clickStore()
    return Object.fromEntries(urls.filter((u) => store[u]?.length).map((u) => [u, store[u].length]))
  }

  async sendContact(m: ContactMessage) {
    const problem = validateContact(m)
    if (problem) throw new Error(problem)
    throw new Error('โหมดทดลองยังส่งข้อความไม่ได้')
  }

  // community poll votes in this browser: userId → questionId → optionId
  private communityStore(): Record<string, Record<string, string>> {
    try { return JSON.parse(storage.get(DEMO_COMMUNITY_KEY) ?? '{}') } catch { return {} }
  }

  async communityResults() {
    const tally: CommunityTally = {}
    for (const votes of Object.values(this.communityStore())) {
      for (const [question, option] of Object.entries(votes)) {
        const counts = (tally[question] ??= {})
        counts[option] = (counts[option] ?? 0) + 1
      }
    }
    return tally
  }

  async myCommunityVotes() {
    return this.communityStore()[this.voterId()] ?? {}
  }

  async communityVote(questionId: string, optionId: string) {
    const me = this.voterId()
    const store = this.communityStore()
    store[me] ??= {}
    if (store[me][questionId]) throw new Error('คุณโหวตคำถามนี้ไปแล้ว')
    store[me][questionId] = optionId
    storage.set(DEMO_COMMUNITY_KEY, JSON.stringify(store))
  }
}

export const community: CommunityBackend = SUPABASE_URL && SUPABASE_KEY
  ? new SupabaseBackend(SUPABASE_URL, SUPABASE_KEY)
  : new DemoBackend()

/** Stable id for visitors who are not logged in, so they also get their own poll order. */
export function visitorId() {
  const key = 'waree.visitor'
  let id = storage.get(key)
  if (!id) { id = uid(); storage.set(key, id) }
  return id
}

export const slotStorage = storage
