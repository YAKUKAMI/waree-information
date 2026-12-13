// Daily AI summary of the water news: once a day (from 07:00 Bangkok time) it sends the last 24 hours of
// headlines and short summaries from public/news.json to the Gemini API and writes public/daily-summary.json.
// Only headline, summary, source and link are sent (never article text). Each point must cite stories from
// the list it was given; points citing nothing valid are dropped, so every point links to its sources.
//
// Env: GEMINI_API_KEY (GitHub secret; without it the script skips), GEMINI_MODEL (optional),
//      FORCE=1 (run even if today's summary exists or it is before 07:00),
//      GEMINI_MOCK_RESPONSE=<file> (local testing: read the model's JSON reply from a file instead of calling the API).

import { readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const newsPath = process.env.NEWS_OUT ?? resolve(root, 'public/news.json')
const outPath = process.env.SUMMARY_OUT ?? resolve(root, 'public/daily-summary.json')
const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite'
const force = process.env.FORCE === '1'
const MAX_STORIES = 40

const bangkok = (d) => new Date(d.getTime() + 7 * 3600_000) // UTC+7, no daylight saving
const now = new Date()
const today = bangkok(now).toISOString().slice(0, 10)

const previous = await readFile(outPath, 'utf8').then(JSON.parse).catch(() => null)
if (!force && previous?.date === today) { console.log(`summary for ${today} already written`); process.exit(0) }
if (!force && bangkok(now).getUTCHours() < 7) { console.log('before 07:00 Bangkok time, not yet'); process.exit(0) }
if (!process.env.GEMINI_API_KEY && !process.env.GEMINI_MOCK_RESPONSE) { console.log('GEMINI_API_KEY not set, skipping'); process.exit(0) }

const news = JSON.parse(await readFile(newsPath, 'utf8'))
const since = now.getTime() - 24 * 3600_000
const stories = (news.items ?? [])
  .filter((s) => s.url && s.title && new Date(s.publishedAt ?? s.firstSeenAt).getTime() >= since)
  .sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt))
  .slice(0, MAX_STORIES)
if (stories.length < 3) { console.log(`only ${stories.length} stories in the last 24 hours, skipping`); process.exit(0) }

const list = stories.map((s, i) => `[${i + 1}] ${s.title}${s.summary ? ` — ${s.summary.slice(0, 300)}` : ''} (${s.source ?? ''}, หมวด ${s.category ?? ''})`).join('\n')
const prompt = `คุณเป็นบรรณาธิการเว็บข่าวด้านน้ำของไทย สรุปสถานการณ์น้ำของวันนี้จากรายการข่าวด้านล่างเท่านั้น
- เลือก 3–5 ประเด็นที่สำคัญที่สุด (น้ำท่วม ภัยแล้ง มลพิษทางน้ำ น้ำประปา แหล่งน้ำ) รวมข่าวที่พูดเรื่องเดียวกันเป็นประเด็นเดียว
- แต่ละประเด็น: หัวข้อสั้นไม่เกิน 60 ตัวอักษร และเนื้อความ 1–2 ประโยค ภาษาไทยเรียบง่าย
- ใช้เฉพาะข้อเท็จจริงที่อยู่ในรายการ ห้ามเดา ห้ามเติมตัวเลข สถานที่ หรือคำแนะนำที่ไม่มีในข่าว
- ระบุเลขข่าวที่ใช้อ้างอิงใน sources ทุกประเด็น (อย่างน้อย 1 ข่าว)

รายการข่าว:
${list}`

const schema = {
  type: 'OBJECT',
  properties: {
    points: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: { title: { type: 'STRING' }, text: { type: 'STRING' }, sources: { type: 'ARRAY', items: { type: 'INTEGER' } } },
        required: ['title', 'text', 'sources'],
      },
    },
  },
  required: ['points'],
}

async function ask() {
  if (process.env.GEMINI_MOCK_RESPONSE) return readFile(process.env.GEMINI_MOCK_RESPONSE, 'utf8')
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: 'application/json', responseSchema: schema, temperature: 0.2 },
    }),
    signal: AbortSignal.timeout(90_000),
  })
  if (!res.ok) throw new Error(`Gemini API HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`)
  const data = await res.json()
  const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('')
  if (!text) throw new Error(`Gemini API returned no text (finishReason ${data.candidates?.[0]?.finishReason ?? 'none'})`)
  return text
}

const reply = JSON.parse(await ask())
const clean = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
const points = (Array.isArray(reply.points) ? reply.points : [])
  .map((p) => {
    const cited = [...new Set((Array.isArray(p.sources) ? p.sources : []).map(Number))]
      .filter((n) => Number.isInteger(n) && n >= 1 && n <= stories.length)
      .map((n) => stories[n - 1])
    return { title: clean(p.title, 80), text: clean(p.text, 400), sources: cited.slice(0, 4).map((s) => ({ title: s.title, source: s.source ?? '', url: s.url })) }
  })
  .filter((p) => p.title && p.text && p.sources.length)
  .slice(0, 5)
if (!points.length) throw new Error('no usable points in the reply (every point must cite a listed story)')

await writeFile(outPath, `${JSON.stringify({ date: today, generatedAt: now.toISOString(), model, storyCount: stories.length, points }, null, 2)}\n`)
console.log(`daily summary ${today}: ${points.length} points from ${stories.length} stories (${model})`)
