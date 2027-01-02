'use client'
import { useState, useEffect, useLayoutEffect } from 'react'
import BoardLoading from './components/BoardLoading'
import dynamic from 'next/dynamic'
import ThemePicker, { Theme, themes } from './components/ThemePicker'
import GoalOnboarding from './components/GoalOnboarding'
import GoalOverview from './components/GoalOverview'
import type { LifeView } from './components/AnnualBoard'
import BucketList from './bucket-list'
import AuthButton from './components/AuthButton'
import { auth } from './lib/firebase'
import { onAuthStateChanged } from 'firebase/auth'
import { recordUsage } from '../app/admin/stats'

const AnnualBoard = dynamic(() => import('./components/AnnualBoard'), {
  ssr: false,
  loading: () => <BoardLoading message="年間ボードを準備中…"/>,
})

const SyncedAnnualBoard = dynamic(() => import('./components/SyncedAnnualBoard'), {
  ssr: false,
  loading: () => <BoardLoading message="年間ボードを準備中…"/>,
})

const STATS_KEY = 'questboard-stats'

function todayStr() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const PAGES = [
  { key: 'annual', label: '年間ボード' },
  { key: 'bucket', label: '人生リスト' },
  { key: 'overview', label: '一覧' },
]

// Apply the palette before the browser paints the board or waits for Firebase.
const colors = themes.map(theme => theme.color)
const init = `(() => {
  const colors = ${JSON.stringify(colors)}
  let color = colors[0]
  try {
    const stored = localStorage.getItem('questboard-theme')
    if (colors.includes(stored)) color = stored
  } catch {}
  document.documentElement.style.setProperty('--board-edge', color)
  const meta = document.createElement('meta')
  meta.name = 'theme-color'
  meta.content = color
  document.head.append(meta)
})()`

export default function App() {
  const [replay, setReplay] = useState(false)
  const [revision, setRevision] = useState(0)
  const [page, setPage] = useState('annual')

  const [color, setColor] = useState(() => {
    try {
      const stored = localStorage.getItem('questboard-theme')
      return themes.find(theme => theme.color === stored)?.color ?? themes[0].color
    } catch {
      return themes[0].color
    }
  })

  useLayoutEffect(() => {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]') ?? document.createElement('meta')
    meta.name = 'theme-color'
    meta.content = color
    if (!meta.isConnected) document.head.append(meta)
    document.documentElement.style.setProperty('--board-edge', color)
  }, [color])

  useLayoutEffect(() => {
    const viewport = window.visualViewport
    function updateKeyboard() {
      // Safari moves fixed bottom elements above its keyboard. Exclude pinch zoom.
      const open = viewport && viewport.scale === 1 && window.innerHeight - viewport.height > 120
      document.documentElement.toggleAttribute('data-board-keyboard', !!open)
    }
    viewport?.addEventListener('resize', updateKeyboard)
    updateKeyboard()
    return () => {
      viewport?.removeEventListener('resize', updateKeyboard)
      document.documentElement.removeAttribute('data-board-keyboard')
      document.querySelector('meta[name="theme-color"]')?.remove()
      document.documentElement.style.removeProperty('--board-edge')
    }
  }, [])

  function select(next: string) {
    setColor(next)
    try { localStorage.setItem('questboard-theme', next) } catch { /* session only */ }
  }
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
      try {
        await recordUsage(await user.getIdToken(), 'visit')
      } catch {
        // Analytics may be unavailable offline or denied by rules. Goal sync is independent.
        console.warn('利用統計を記録できませんでした。')
      }
    })
    return unsub
  }, [])

  const life: LifeView | undefined = page === 'bucket' ? props => (
    <div className="page-content page-content--bucket">
      <BucketList {...props} />
    </div>
  ) : page === 'overview' ? ({annual,edit,toggle}) => <GoalOverview annual={annual} uid={uid} edit={edit} toggle={toggle}/> : undefined

  return (
    <Theme.Provider value={{ color, select }}>
    <script dangerouslySetInnerHTML={{ __html: init }} />
    <div className="app board-app">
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
      {stage === 'loading' && <BoardLoading message="QuestBoardを準備中…"/>}
      {stage === 'welcome' && <GoalOnboarding onFinish={() => setStage('ready')} />}
      {stage === 'ready' && <>

      {replay && <GoalOnboarding onDismiss={() => setReplay(false)} onFinish={() => {
        setReplay(false)
        setRevision(n => n + 1)
        setPage('annual')
      }} />}
      {uid ? <SyncedAnnualBoard key={uid + ':' + revision} uid={uid} life={life}/>
        : <AnnualBoard key={revision} login={<AuthButton />} life={life}/>}
      </>}
    </div>
    </Theme.Provider>
  )
}
