import { useSyncExternalStore } from 'react'

// Same breakpoint as the max-width: 680px blocks in App.css.
const PHONE = '(max-width: 680px)'
const onPhoneChange = (cb: () => void) => { const mq = window.matchMedia(PHONE); mq.addEventListener('change', cb); return () => mq.removeEventListener('change', cb) }

export const usePhone = () => useSyncExternalStore(onPhoneChange, () => window.matchMedia(PHONE).matches)
