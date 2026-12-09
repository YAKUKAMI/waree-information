// Picks which poll a person sees.
// Time is split into 10-minute slots. Each person (account id, or a browser id for guests)
// gets their own shuffled order of all polls, and each slot moves one step along it.
// So the poll changes every 10 minutes, and people at the same moment usually see different polls.
// The pick is remembered for the whole slot, so voting or new polls never swap it mid-slot.

export const SLOT_MS = 10 * 60_000

export const currentSlot = (now = Date.now()) => Math.floor(now / SLOT_MS)
export const msUntilNextSlot = (now = Date.now()) => SLOT_MS - (now % SLOT_MS)

function hash(text: string) {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function mulberry32(seed: number) {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function personalOrder<T extends { id: string }>(polls: T[], personId: string) {
  const sorted = [...polls].sort((a, b) => (a.id < b.id ? -1 : 1))
  const rand = mulberry32(hash(`order:${personId}`))
  for (let i = 0; i < 8; i++) rand() // warm up: similar ids should not give similar orders
  for (let i = sorted.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[sorted[i], sorted[j]] = [sorted[j], sorted[i]]
  }
  return sorted
}

/** Prefer a poll the person has not answered yet, starting from this slot's position in their order. */
export function pickPoll<T extends { id: string; myVote?: string }>(polls: T[], personId: string, slot: number) {
  if (!polls.length) return null
  const order = personalOrder(polls, personId)
  const start = (hash(`offset:${personId}`) + slot) % order.length
  for (let k = 0; k < order.length; k++) {
    const candidate = order[(start + k) % order.length]
    if (!candidate.myVote) return candidate
  }
  return order[start]
}

type Remembered = { person: string; slot: number; pollId: string }
const KEY = 'waree.pollSlot'

export function rememberedPick(storage: { get(k: string): string | null }, person: string, slot: number) {
  try {
    const saved = JSON.parse(storage.get(KEY) ?? 'null') as Remembered | null
    return saved && saved.person === person && saved.slot === slot ? saved.pollId : null
  } catch {
    return null
  }
}

export function rememberPick(storage: { set(k: string, v: string): void }, person: string, slot: number, pollId: string) {
  storage.set(KEY, JSON.stringify({ person, slot, pollId } satisfies Remembered))
}
