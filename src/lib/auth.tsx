import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { community, type User } from './community'

type LoginView = 'signin' | 'signup'

type AuthState = {
  user: User | null
  ready: boolean
  mode: 'supabase' | 'demo'
  loginOpen: boolean
  loginView: LoginView
  openLogin: (view?: LoginView) => void
  closeLogin: () => void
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

  const openLogin = useCallback((view: LoginView = 'signin') => { setLoginView(view); setLoginOpen(true) }, [])
  const closeLogin = useCallback(() => setLoginOpen(false), [])
  const toggleLogin = useCallback((view: LoginView = 'signin') => {
    setLoginOpen((open) => !(open && view === loginView))
    setLoginView(view)
  }, [loginView])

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
