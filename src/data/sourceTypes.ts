// What kind of organisation published a story, so readers can tell an official notice from a news report.
// Matched on the source name; anything not listed is a news outlet.

export type SourceType = 'government' | 'public-media' | 'organisation' | 'news'

export const SOURCE_TYPE_LABEL: Record<SourceType, string> = {
  government: 'หน่วยงานรัฐ',
  'public-media': 'สื่อสาธารณะ',
  organisation: 'องค์กร/วิชาการ',
  news: 'สำนักข่าว',
}

const PATTERNS: [SourceType, RegExp][] = [
  // public broadcasters and state media (checked first: "สำนักข่าวไทย" is MCOT, not a private outlet)
  ['public-media', /thai ?pbs|the active|policy watch|ททบ\.? ?5|nbt|mcot|สำนักข่าวไทย|สวพ\.? ?fm ?91|กรมประชาสัมพันธ์/i],
  ['government', /^(กรม|กระทรวง|สำนักงาน|สำนักนายก|การประปา|การไฟฟ้า|องค์การ|จังหวัด|ศาลากลาง|เทศบาล|อบจ|อบต|สทนช|สสน|สถาบันสารสนเทศทรัพยากรน้ำ)/i],
  ['organisation', /มหาวิทยาลัย|จุฬาลงกรณ์|\(kku\)|มูลนิธิ|สมาคม|greenpeace|sdg move|tdri|ทีดีอาร์ไอ|wwf|unicef|undp/i],
]

/** "ข่าวสด · +2 สำนัก" → the first outlet's type. */
export function sourceType(source: string | undefined): SourceType {
  const name = (source ?? '').split(' · ')[0].trim()
  return PATTERNS.find(([, pattern]) => pattern.test(name))?.[0] ?? 'news'
}
