'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { onAuthStateChanged } from 'firebase/auth'
import { auth } from '@/lib/firebase'
import { getStats } from './stats'

export default function AdminDashboard() {
  const [stats,setStats] = useState<Awaited<ReturnType<typeof getStats>>>()
  useEffect(() => {
    let generation = 0
    const unsubscribe = onAuthStateChanged(auth, async user => {
      const request = ++generation
      setStats(undefined)
      try {
        const result = user ? await getStats(await user.getIdToken()) : null
        if (request === generation) setStats(result)
      } catch {
        if (request === generation) setStats(null)
      }
    })
    return () => { generation++; unsubscribe() }
  }, [])
  if (stats === undefined) return <main className="admin-page" role="status">管理者権限を確認中…</main>
  if (!stats) return <main className="admin-page"><p>管理者権限を確認できませんでした。</p><Link href="/">QuestBoardに戻る</Link></main>
  const maxDau = Math.max(...stats.dauDays.map((d) => d.count), 1)

  return (
    <div className="admin-page">
      <h1 className="admin-page__title">📊 Admin Dashboard</h1>
      <p className="admin-page__updated">更新: {new Date().toLocaleString('ja-JP')}</p>

      <div className="admin-cards">
        <div className="admin-card">
          <span className="admin-card__label">総ユーザー数</span>
          <span className="admin-card__value">{stats.totalUsers.toLocaleString()}</span>
        </div>
        <div className="admin-card">
          <span className="admin-card__label">累計DAU記録</span>
          <span className="admin-card__value">{stats.dauTotal?.toLocaleString() ?? '未取得'}</span>
        </div>
        <div className="admin-card">
          <span className="admin-card__label">累計テキスト共有操作</span>
          <span className="admin-card__value">{stats.shareTotal?.toLocaleString() ?? '未取得'}</span>
        </div>
      </div>

      <section className="admin-section">
        <h2 className="admin-section__title">直近7日のログイン利用者（日本時間）</h2>
        <p>「—」は記録なし。計測できなかった日も含みます。</p>
        <div className="admin-dau-chart">
          {stats.dauDays.map(({ date, count }) => (
            <div key={date} className="admin-dau-col">
              <span className="admin-dau-count">{count > 0 ? count : '—'}</span>
              <div className="admin-dau-bar-wrap">
                <div
                  className="admin-dau-bar"
                  style={{ height: `${(count / maxDau) * 100}%` }}
                />
              </div>
              <span className="admin-dau-label">{date.slice(5)}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="admin-section">
        <h2 className="admin-section__title">外部リンク</h2>
        <div className="admin-links">
          <a className="admin-link" href="https://analytics.google.com" target="_blank" rel="noopener noreferrer">
            📈 Google Analytics
          </a>
          <a className="admin-link" href="https://console.firebase.google.com/project/questboard-entaku/firestore" target="_blank" rel="noopener noreferrer">
            🔥 Firestore Console
          </a>
          <a className="admin-link" href="https://vercel.com/entaku0818s-projects/quest-board" target="_blank" rel="noopener noreferrer">
            ▲ Vercel Dashboard
          </a>
        </div>
      </section>
    </div>
  )
}
