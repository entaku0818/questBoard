'use client'
import { useState, useEffect } from 'react'
import dynamic from 'next/dynamic'
import GoalOnboarding from './components/GoalOnboarding'
import BucketList from './bucket-list'
import AuthButton from './components/AuthButton'
import { auth, db } from './lib/firebase'
import { onAuthStateChanged } from 'firebase/auth'
import { doc, setDoc, getDoc, increment } from 'firebase/firestore'

const AnnualBoard = dynamic(() => import('./components/AnnualBoard'), { ssr: false })

const SyncedAnnualBoard = dynamic(() => import('./components/SyncedAnnualBoard'), { ssr: false })

const STATS_KEY = 'questboard-stats'

function todayStr() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const PAGES = [
  { key: 'annual', label: '年間ボード' },
  { key: 'bucket', label: '人生リスト' },
]

export default function App() {
  const [page, setPage] = useState('annual')

  const [uid, setUid] = useState<string>()
  const [stage, setStage] = useState<'loading' | 'welcome' | 'ready'>('loading')

  useEffect(() => {
    return onAuthStateChanged(auth, user => {
      setUid(user?.uid)
      setStage(previous => {
        if (previous !== 'loading') return previous
        try {
          if (localStorage.getItem('questboard-welcome-draft')) return 'welcome'
          if (user || localStorage.getItem('questboard-onboarding-done') === 'true' ||
              ['questboard-annual-v1', 'questboard-bucket-list'].some(key =>
                JSON.parse(localStorage.getItem(key) ?? '[]').length > 0)) return 'ready'
          return 'welcome'
        } catch {
          return 'ready'
        }
      })
    })
  }, [])

  // DAU記録: localStorage + Firestore（ログイン時）
  useEffect(() => {
    const today = todayStr()
    try {
      const prev = JSON.parse(localStorage.getItem(STATS_KEY) || '{}')
      const shareCount = prev.shareCount ?? 0
      const activeDays = prev.date === today ? (prev.activeDays ?? 1) : (prev.activeDays ?? 0) + 1
      localStorage.setItem(STATS_KEY, JSON.stringify({ date: today, shareCount, activeDays }))
    } catch { /* silent */ }

    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user) return
      const ref = doc(db, 'appStats', 'daily', today, user.uid)
      const snap = await getDoc(ref)
      if (!snap.exists()) {
        await setDoc(ref, { uid: user.uid, visitedAt: Date.now() })
        // 累計DAUカウンター
        await setDoc(doc(db, 'appStats', 'summary'), { dauTotal: increment(1) }, { merge: true })
      }
    })
    return unsub
  }, [])

  if (stage !== 'ready') {
    return <div className="app board-app">
      <header className="app-header"><h1>QuestBoard</h1></header>
      {stage === 'welcome' ? <GoalOnboarding onFinish={() => setStage('ready')} /> :
        <p className="annual-empty" role="status">読み込み中…</p>}
    </div>
  }

  return (
    <div className="app board-app">
      <header className="app-header">
        <div className="app-header-top">
          <div>
            <h1>QuestBoard</h1>
          </div>
          <AuthButton />
        </div>
        <nav className="app-nav">
          {PAGES.map((p) => (
            <button
              key={p.key}
              className={`app-nav-btn ${page === p.key ? 'active' : ''}`}
              data-page={p.key}
              onClick={() => setPage(p.key)}
            >
              {p.label}
            </button>
          ))}
        </nav>
      </header>

      {page === 'annual' && (uid ? <SyncedAnnualBoard key={uid} uid={uid}/> : <AnnualBoard />)}
      {page === 'bucket' && (
        <div className="page-content page-content--bucket">
          <BucketList />
        </div>
      )}
    </div>
  )
}
