import { useState, type FormEvent } from 'react'
import { community, type OAuthProvider } from '../lib/community'
import { ICONS } from './SocialIcons'
import { useAuth } from '../lib/auth'

// Google "G" from Simple Icons (CC0); Facebook reuses the footer mark
// ready: switched on in Supabase → Authentication → Providers (Facebook is not set up yet)
const PROVIDERS: { id: OAuthProvider; label: string; path: string; ready: boolean }[] = [
  { id: 'google', label: 'Google', path: 'M12.48 10.92v3.28h7.84c-.24 1.84-.853 3.187-1.787 4.133-1.147 1.147-2.933 2.4-6.053 2.4-4.827 0-8.6-3.893-8.6-8.72s3.773-8.72 8.6-8.72c2.6 0 4.507 1.027 5.907 2.347l2.307-2.307C18.747 1.44 16.133 0 12.48 0 5.867 0 .307 5.387.307 12s5.56 12 12.173 12c3.573 0 6.267-1.173 8.373-3.36 2.16-2.16 2.84-5.213 2.84-7.667 0-.76-.053-1.467-.173-2.053H12.48z', ready: true },
  { id: 'facebook', label: 'Facebook', path: ICONS.find((icon) => icon.id === 'facebook')!.path, ready: false },
]

/** Content of the existing member popover: sign in, sign up, or the signed-in account. */
export default function MemberPanel() {
  const { user, mode, loginView, setLoginView, closeLogin, oauthFailed } = useAuth()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ kind: 'error' | 'info'; text: string } | null>(
    oauthFailed ? { kind: 'error', text: 'เข้าสู่ระบบไม่สำเร็จ ลองใหม่อีกครั้ง' } : null,
  )

  if (user) {
    return (
      <>
        <span className="eyebrow">WAREE information</span>
        <strong>สวัสดี {user.name}</strong>
        <p>{mode === 'demo' ? 'โหมดทดลอง: บัญชีและโพลเก็บไว้ในเบราว์เซอร์นี้เท่านั้น' : user.email}</p>
        <div className="member-actions">
          <a href="#polls" onClick={(e) => { e.preventDefault(); closeLogin(false); void community.ensureProfile().then((h) => { window.location.hash = `#member/${h}` }, () => { window.location.hash = '#polls' }) }}>โปรไฟล์ของฉัน</a>
          <a href="#polls" onClick={() => closeLogin(false)}>โพลทั้งหมด</a>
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

  const signInWith = async (provider: OAuthProvider) => {
    setMessage(null)
    setBusy(true)
    try {
      await community.signInWithProvider(provider)
    } catch (error) {
      setMessage({ kind: 'error', text: error instanceof Error ? error.message : 'เกิดข้อผิดพลาด' })
      setBusy(false)
    }
  }

  return (
    <form className="member-form" onSubmit={submit} noValidate>
      <span className="eyebrow">WAREE information</span>
      <strong>{loginView === 'signup' ? 'สมัครสมาชิก' : 'เข้าสู่ระบบ'}</strong>
      <p>{mode === 'supabase'
        ? (loginView === 'signup' ? 'สมัครด้วยอีเมลได้ แต่ตั้งโพลและโหวตได้เฉพาะบัญชีที่เข้าสู่ระบบด้วย Google' : 'ตั้งโพลและโหวตได้เมื่อเข้าสู่ระบบด้วย Google')
        : (loginView === 'signup' ? 'สมาชิกตั้งโพลและโหวตได้' : 'เข้าสู่ระบบเพื่อตั้งโพลและโหวต')}</p>
      {mode === 'supabase' && (
        <div className="member-oauth">
          {PROVIDERS.filter((provider) => provider.ready).map((provider) => (
            <button type="button" key={provider.id} disabled={busy} onClick={() => void signInWith(provider.id)}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d={provider.path} /></svg>
              ดำเนินการต่อด้วย {provider.label}
            </button>
          ))}
          <span className="member-or">หรือใช้อีเมล</span>
        </div>
      )}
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
