import { useState, type FormEvent } from 'react'
import { community } from '../lib/community'
import { useAuth } from '../lib/auth'

/** Content of the existing member popover: sign in, sign up, or the signed-in account. */
export default function MemberPanel() {
  const { user, mode, loginView, setLoginView, closeLogin } = useAuth()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ kind: 'error' | 'info'; text: string } | null>(null)

  if (user) {
    return (
      <>
        <span className="eyebrow">WAREE information</span>
        <strong>สวัสดี {user.name}</strong>
        <p>{mode === 'demo' ? 'โหมดทดลอง: บัญชีและโพลเก็บไว้ในเบราว์เซอร์นี้เท่านั้น' : user.email}</p>
        <div className="member-actions">
          <a href="#poll" onClick={closeLogin}>ไปที่โพล</a>
          <button type="button" onClick={() => { void community.signOut(); closeLogin() }}>ออกจากระบบ</button>
        </div>
      </>
    )
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setMessage(null)
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setMessage({ kind: 'error', text: 'กรอกอีเมลให้ถูกต้อง' })
    if (mode === 'supabase' && password.length < 6) return setMessage({ kind: 'error', text: 'รหัสผ่านต้องยาวอย่างน้อย 6 ตัวอักษร' })
    if (loginView === 'signup' && !name.trim()) return setMessage({ kind: 'error', text: 'กรอกชื่อที่จะแสดงในโพล' })
    setBusy(true)
    try {
      if (loginView === 'signup') {
        const needsConfirm = await community.signUp(name, email.trim(), password)
        if (needsConfirm) setMessage({ kind: 'info', text: 'ส่งลิงก์ยืนยันไปที่อีเมลแล้ว กดยืนยันแล้วกลับมาเข้าสู่ระบบ' })
        else closeLogin()
      } else {
        await community.signIn(email.trim(), password)
        closeLogin()
      }
    } catch (error) {
      setMessage({ kind: 'error', text: error instanceof Error ? error.message : 'เกิดข้อผิดพลาด' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="member-form" onSubmit={submit} noValidate>
      <span className="eyebrow">WAREE information</span>
      <strong>{loginView === 'signup' ? 'สมัครสมาชิก' : 'เข้าสู่ระบบ'}</strong>
      <p>{loginView === 'signup' ? 'สมาชิกตั้งโพลและโหวตได้' : 'เข้าสู่ระบบเพื่อตั้งโพลและโหวต'}</p>
      {loginView === 'signup' && (
        <label><span>ชื่อที่แสดง</span><input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoComplete="nickname" /></label>
      )}
      <label><span>อีเมล</span><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" inputMode="email" /></label>
      <label>
        <span>รหัสผ่าน{mode === 'demo' ? ' (โหมดทดลองไม่ตรวจรหัส)' : ''}</span>
        <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={loginView === 'signup' ? 'new-password' : 'current-password'} />
      </label>
      {message && <p className={`member-message is-${message.kind}`} role={message.kind === 'error' ? 'alert' : 'status'}>{message.text}</p>}
      <button type="submit" disabled={busy}>{busy ? 'กำลังดำเนินการ…' : loginView === 'signup' ? 'สมัครสมาชิก' : 'เข้าสู่ระบบ'}</button>
      <button type="button" className="member-switch" onClick={() => { setMessage(null); setLoginView(loginView === 'signup' ? 'signin' : 'signup') }}>
        {loginView === 'signup' ? 'มีบัญชีแล้ว? เข้าสู่ระบบ' : 'ยังไม่มีบัญชี? สมัครสมาชิก'}
      </button>
    </form>
  )
}
