/** Fixed-date observances about water and the environment, for the "วันนี้ในเรื่องน้ำ" box. */
export type WaterDay = { month: number; day: number; name: string; about: string }

export const waterDays: WaterDay[] = [
  { month: 2, day: 2, name: 'วันพื้นที่ชุ่มน้ำโลก', about: 'วันรณรงค์อนุรักษ์พื้นที่ชุ่มน้ำ เช่น ป่าชายเลน บึง และหนองน้ำ' },
  { month: 3, day: 14, name: 'วันปฏิบัติการสากลเพื่อแม่น้ำ', about: 'วันรณรงค์ปกป้องแม่น้ำและชุมชนที่พึ่งพาแม่น้ำ' },
  { month: 3, day: 22, name: 'วันน้ำโลก', about: 'วันที่สหประชาชาติกำหนดเพื่อชวนทั่วโลกใส่ใจน้ำสะอาดและการใช้น้ำอย่างยั่งยืน' },
  { month: 4, day: 22, name: 'วันคุ้มครองโลก', about: 'วันรณรงค์ดูแลสิ่งแวดล้อมของโลก รวมถึงแหล่งน้ำ' },
  { month: 6, day: 5, name: 'วันสิ่งแวดล้อมโลก', about: 'วันที่สหประชาชาติกำหนดเพื่อรณรงค์ปกป้องสิ่งแวดล้อม' },
  { month: 6, day: 8, name: 'วันทะเลโลก', about: 'วันรณรงค์อนุรักษ์ทะเลและมหาสมุทร' },
  { month: 6, day: 17, name: 'วันต่อต้านการแปรสภาพเป็นทะเลทรายและความแห้งแล้งโลก', about: 'วันรณรงค์รับมือภัยแล้งและการเสื่อมโทรมของดิน' },
  { month: 7, day: 25, name: 'วันป้องกันการจมน้ำโลก', about: 'วันรณรงค์ป้องกันการจมน้ำ โดยเฉพาะในเด็ก' },
  { month: 9, day: 18, name: 'วันติดตามคุณภาพน้ำโลก', about: 'วันชวนให้ช่วยกันตรวจและติดตามคุณภาพแหล่งน้ำใกล้ตัว' },
  { month: 10, day: 13, name: 'วันสากลเพื่อการลดความเสี่ยงจากภัยพิบัติ', about: 'วันรณรงค์เตรียมรับมือภัยพิบัติ รวมถึงน้ำท่วม' },
  { month: 11, day: 19, name: 'วันส้วมโลก', about: 'วันรณรงค์เรื่องสุขาภิบาล ซึ่งเกี่ยวกับความสะอาดของแหล่งน้ำ' },
  { month: 12, day: 4, name: 'วันสิ่งแวดล้อมไทย', about: 'วันรณรงค์ให้คนไทยร่วมดูแลทรัพยากรธรรมชาติและสิ่งแวดล้อม' },
]

/** Today's observance in Bangkok, or the next one and how many days away it is. */
export function nextWaterDay(now = new Date()) {
  const [y, m, d] = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' }).split('-').map(Number)
  const today = Date.UTC(y, m - 1, d)
  const upcoming = waterDays
    .map((w) => {
      let at = Date.UTC(y, w.month - 1, w.day)
      if (at < today) at = Date.UTC(y + 1, w.month - 1, w.day)
      return { ...w, daysAway: Math.round((at - today) / 86_400_000) }
    })
    .sort((a, b) => a.daysAway - b.daysAway)
  return upcoming[0]
}
