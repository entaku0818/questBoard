'use client'

import { useState, useEffect } from 'react'
import { signInWithPopup, signOut, onAuthStateChanged, User } from 'firebase/auth'
import { auth, googleProvider } from '../lib/firebase'

export default function AuthButton() {
  const [user, setUser] = useState<User | null>(null)
  const [error, setError] = useState('')
  const [syncing, setSyncing] = useState(false)

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => setUser(u))
    return unsub
  }, [])

  async function handleLogin() {
    try {
      setError('')
      setSyncing(true)
      await signInWithPopup(auth, googleProvider)
    } catch (failure) {
      if (auth.currentUser) return
      const code = failure instanceof Object && 'code' in failure ? failure.code : undefined
      if (code === 'auth/popup-blocked') setError('ポップアップを許可してから再度お試しください。')
      else if (code === 'auth/network-request-failed') setError('通信状態を確認してから再度お試しください。')
      else setError('ログインできませんでした。')
    } finally {
      setSyncing(false)
    }
  }

  async function handleLogout() {
    setSyncing(true)
    setError('')
    try {
      await signOut(auth)
    } catch {
      setError('ログアウトできませんでした。もう一度お試しください。')
    } finally {
      setSyncing(false)
    }
  }

  if (user) {
    return (
      <div className="auth-user">
        <img src={user.photoURL || ''} alt="" className="auth-avatar" />
        <span className="auth-name">{user.displayName?.split(' ')[0]}</span>
        <button className="btn btn--ghost btn--sm" onClick={handleLogout} disabled={syncing}>
          {syncing ? 'ログアウト中…' : 'ログアウト'}
        </button>
        {error && <small role="alert">{error}</small>}
      </div>
    )
  }

  return (
    <>{error && <small className="login-help" role="alert">{error} <a href="/support#login" target="_blank" rel="noopener noreferrer">ログインのヘルプ（別タブ）</a></small>}<button className="btn btn--sync" onClick={handleLogin} disabled={syncing}>
      {syncing ? '同期中…' : 'Googleでログイン'}
    </button></>
  )
}
