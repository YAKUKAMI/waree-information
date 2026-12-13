import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { community, type User } from './community'

type LoginView = 'signin' | 'signup'

type AuthState = {
  user: User | null
  ready: boolean
  mode: 'supabase' | 'demo'
  loginOpen: boolean
  loginView: LoginView
  openLogin: (view?: LoginView) => void
  /** restore (default): go back to where the box was opened from (scroll position and the button that opened it) */
  closeLogin: (restore?: boolean) => void
  toggleLogin: (view?: LoginView) => void
  setLoginView: (view: LoginView) => void
  /** A Google/Facebook sign-in came back with an error (Supabase adds ?error=… to the URL). */
  oauthFailed: boolean
}

const AuthContext = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [ready, setReady] = useState(false)
  const [loginOpen, setLoginOpen] = useState(false)
  const [loginView, setLoginView] = useState<LoginView>('signin')
  const [oauthFailed] = useState(() => new URLSearchParams(window.location.search).has('error_description'))

  useEffect(() => {
    let alive = true
    community.currentUser().then((u) => { if (alive) { setUser(u); setReady(true) } }).catch(() => { if (alive) setReady(true) })
    const off = community.onAuthChange((u) => { setUser(u); setReady(true) })
    return () => { alive = false; off() }
  }, [])

  useEffect(() => {
    if (!oauthFailed) return
    window.history.replaceState(null, '', window.location.pathname + window.location.hash)
    setLoginOpen(true)
  }, [oauthFailed])

  // Where the box was opened from, so closing it takes the reader back there (scroll position and focus).
  const returnTo = useRef<{ el: HTMLElement | null; y: number | null } | null>(null)
  const smooth = () => (window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth')
  // The sign-in box hangs under the header buttons, which scroll away on tablets and desktops (only the menu bar sticks):
  // opened from further down the page (e.g. the poll), go to the top first so the whole box is on screen.
  const openLogin = useCallback((view: LoginView = 'signin') => {
    const jump = window.scrollY > 0 && !window.matchMedia('(max-width: 680px)').matches
    returnTo.current = { el: document.activeElement instanceof HTMLElement ? document.activeElement : null, y: jump ? window.scrollY : null }
    if (jump) window.scrollTo({ top: 0, behavior: smooth() })
    setLoginView(view)
    setLoginOpen(true)
  }, [])
  const closeLogin = useCallback((restore = true) => {
    setLoginOpen(false)
    const back = returnTo.current
    returnTo.current = null
    if (!restore || !back) return
    if (back.y !== null) window.scrollTo({ top: back.y, behavior: smooth() })
    if (back.el?.isConnected) back.el.focus({ preventScroll: true })
  }, [])
  const toggleLogin = useCallback((view: LoginView = 'signin') => {
    if (loginOpen && view === loginView) { closeLogin(false); return }
    if (!loginOpen) returnTo.current = { el: document.activeElement instanceof HTMLElement ? document.activeElement : null, y: null }
    setLoginView(view)
    setLoginOpen(true)
  }, [loginOpen, loginView, closeLogin])

  const value = useMemo(
    () => ({ user, ready, mode: community.mode, loginOpen, loginView, openLogin, closeLogin, toggleLogin, setLoginView, oauthFailed }),
    [user, ready, loginOpen, loginView, openLogin, closeLogin, toggleLogin, oauthFailed],
  )
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>')
  return ctx
}
