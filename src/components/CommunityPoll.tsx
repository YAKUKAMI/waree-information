import { useState } from 'react'
import { Shuffle } from 'lucide-react'

// Trial poll: answers are not recorded yet, so no vote counts are shown. Real collection is on the community-votes branch.
const QUESTIONS = [
  {
    question: 'เรื่องน้ำเรื่องไหนที่อยากให้รัฐเร่งแก้ก่อน',
    options: ['ตรวจคุณภาพน้ำประปาและเปิดผลให้ประชาชนดู', 'จัดการโรงงานที่ปล่อยน้ำเสีย', 'ระบบเตือนน้ำท่วมล่วงหน้า', 'สำรองน้ำให้พอใช้หน้าแล้ง'],
  },
  {
    question: 'อยากให้รัฐเปิดเผยข้อมูลเรื่องน้ำแบบไหนมากที่สุด',
    options: ['ผลตรวจสารพิษในแม่น้ำ', 'ระดับน้ำในเขื่อนแบบเรียลไทม์', 'รายชื่อโรงงานที่ปล่อยน้ำเสีย', 'แผนระบายน้ำและพื้นที่รับน้ำ'],
  },
  {
    question: 'ถ้าน้ำท่วมบ้าน อยากให้รัฐช่วยเรื่องไหนก่อน',
    options: ['เตือนภัยล่วงหน้าผ่านมือถือ', 'จ่ายเงินเยียวยาให้เร็ว', 'จุดอพยพ อาหาร และน้ำดื่ม', 'ช่วยซ่อมบ้านหลังน้ำลด'],
  },
  {
    question: 'ปัญหาสารพิษในแม่น้ำ อยากให้รัฐทำอะไร',
    options: ['ตรวจน้ำและประกาศผลทุกเดือน', 'เจรจากับต้นเหตุมลพิษ ทั้งในและต่างประเทศ', 'ตรวจสุขภาพคนในพื้นที่ฟรี', 'หาแหล่งน้ำสะอาดสำรองให้ชุมชน'],
  },
  {
    question: 'อยากให้รัฐแจ้งเตือนเรื่องน้ำผ่านช่องทางไหน',
    options: ['LINE', 'SMS', 'แอปหรือเว็บไซต์ของรัฐ', 'หอกระจายข่าวในชุมชน'],
  },
]

const pickOther = (current: number) => {
  const next = Math.floor(Math.random() * (QUESTIONS.length - 1))
  return next >= current ? next + 1 : next
}

export default function CommunityPoll() {
  const [index, setIndex] = useState(() => Math.floor(Math.random() * QUESTIONS.length))
  const [choice, setChoice] = useState<string | null>(null)
  const { question, options } = QUESTIONS[index]

  return (
    <div className="events-callout community-poll" id="events">
      <div>
        <span className="section-overline">WATER / COMMUNITY · ช่วงทดลอง</span>
        <h2>{question}</h2>
        <div className="poll-options" role={choice ? undefined : 'group'} aria-label="ตัวเลือก">
          {options.map((option) => choice ? (
            <div className={`poll-result ${choice === option ? 'is-mine' : ''}`} key={option}>
              <span className="poll-label">{option}{choice === option ? ' ✓' : ''}</span>
            </div>
          ) : (
            <button type="button" className="poll-option" key={option} onClick={() => setChoice(option)}>{option}</button>
          ))}
        </div>
        <p aria-live="polite">{choice ? 'ขอบคุณที่ร่วมตอบ' : 'เลือก 1 ข้อ'} · เร็วๆ นี้ผลโหวตจะถูกรวบรวมและส่งต่อไปยังหน่วยงานที่เกี่ยวข้อง (ช่วงนี้ยังไม่บันทึกผล)</p>
      </div>
      <button type="button" onClick={() => { setIndex(pickOther(index)); setChoice(null) }}>
        สุ่มคำถามใหม่ <Shuffle size={15} />
      </button>
    </div>
  )
}
