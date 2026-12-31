'use client'
import { useState, useEffect } from 'react'
import dynamic from 'next/dynamic'
import ThemePicker, { Theme, themes } from './components/ThemePicker'
import type { CSSProperties } from 'react'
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
  const [replay, setReplay] = useState(false)
  const [revision, setRevision] = useState(0)
  const [page, setPage] = useState('annual')

  const [color, setColor] = useState(themes[0].color)
  useEffect(() => {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
    const original = meta?.content
    if (meta) meta.content = color
    document.documentElement.style.setProperty('--board-edge', color)
    return () => {
      if (meta && original) meta.content = original
      document.documentElement.style.removeProperty('--board-edge')
    }
  }, [color])

  function select(next: string) {
    setColor(next)
    try { localStorage.setItem('questboard-theme', next) } catch { /* session only */ }
  }
  const [uid, setUid] = useState<string>()
  const [stage, setStage] = useState<'loading' | 'welcome' | 'ready'>('loading')

  useEffect(() => {
    return onAuthStateChanged(auth, user => {
      try {
        const stored = localStorage.getItem('questboard-theme')
        if (themes.some(t => t.color === stored)) setColor(stored)
      } catch { /* default palette */ }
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

  return (
    <Theme.Provider value={{ color, select }}>
    <div className="app board-app" style={{ '--accent':color } as CSSProperties}>
      <header className="app-header">
        <h1>QuestBoard</h1>
        {stage === 'ready' && <>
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
          <button className="app-nav-btn" aria-haspopup="dialog" onClick={() => setReplay(true)}>使い方</button>
        </nav>
        <div className="app-header-top"><ThemePicker /><AuthButton /></div>
        </>}
      </header>
      {stage === 'loading' && <p className="annual-empty" role="status">読み込み中…</p>}
      {stage === 'welcome' && <GoalOnboarding onFinish={() => setStage('ready')} />}
      {stage === 'ready' && <>

      {replay && <GoalOnboarding onDismiss={() => setReplay(false)} onFinish={() => {
        setReplay(false)
        setRevision(n => n + 1)
        setPage('annual')
      }} />}
      {page === 'annual' && (uid ? <SyncedAnnualBoard key={uid + ':' + revision} uid={uid}/> : <AnnualBoard key={revision} login={<AuthButton />} />)}
      {page === 'bucket' && (
        <div className="page-content page-content--bucket">
          <BucketList />
        </div>
      )}
      </>}
    </div>
    </Theme.Provider>
  )
}
