import { useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'

// Shows the page only if the manager signed in during this run of the app.
// Otherwise sends them to the sign-in page. The main process keeps track of
// who is signed in, so this still works after a page reload.
export default function RequireSignIn({ children }) {
  const [state, setState] = useState('checking')

  useEffect(() => {
    let active = true
    ;(async () => {
      try {
        const result = await window.api?.getAuthStatus?.()
        if (active) setState(result?.ok && result.signedIn ? 'in' : 'out')
      } catch {
        if (active) setState('out')
      }
    })()
    return () => {
      active = false
    }
  }, [])

  if (state === 'checking') return null
  if (state === 'out') return <Navigate to="/" replace />
  return children
}
