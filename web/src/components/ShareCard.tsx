'use client'
import ReviewImage from './ReviewImage'
import { trackEvent } from '../lib/gtag'
import { auth, db } from '../lib/firebase'
import { doc, setDoc, increment } from 'firebase/firestore'

const STATS_KEY = 'questboard-stats'

function recordShare() {
  // localStorage
  try {
    const prev = JSON.parse(localStorage.getItem(STATS_KEY) || '{}')
    prev.shareCount = (prev.shareCount ?? 0) + 1
    localStorage.setItem(STATS_KEY, JSON.stringify(prev))
  } catch { /* silent */ }
  // Firestore（ログイン時）
  const user = auth.currentUser
  if (user) {
    void setDoc(doc(db, 'appStats', 'summary'), { shareTotal: increment(1) }, { merge: true })
      .catch(() => { /* A denied analytics write must not interrupt sharing. */ })
  }
}

type Status = '未着手' | '進行中' | '完了'
type ShareItem = {
  id: string
  title: string
  category: string
  status: Status
}
interface ShareCardProps {
  userName?: string
  items?: ShareItem[]
  completedCount?: number
}


const STATUS_ICON = {
  '完了':  { icon: '✅', color: '#10b981' },
  '進行中': { icon: '🔄', color: '#f59e0b' },
  '未着手': { icon: '⬜', color: '#6b7280' },
}

import { useState } from 'react'

// ── メインコンポーネント ─────────────────────────────────────────────
export default function ShareCard({ userName = 'あなた', items = [], completedCount }: ShareCardProps) {
  const [hideNames, setHideNames] = useState(false)
  const [copied, setCopied] = useState('')
  const [manual, setManual] = useState('')
  const totalCount    = items.length
  const achievedCount = items.filter((i) => i.status === '完了').length
  const pct = totalCount ? Math.round(achievedCount * 100 / totalCount) : 0


  // 表示優先順: 完了 → 進行中 → 未着手 の順に上位5件
  const topItems = [
    ...items.filter((i) => i.status === '完了'),
    ...items.filter((i) => i.status === '進行中'),
    ...items.filter((i) => i.status === '未着手'),
  ].slice(0, 5)

  // テキストシェア用
  function buildShareText() {
    const lines = (hideNames ? [] : topItems).map((i) => {
      const s = STATUS_ICON[i.status]?.icon ?? '⬜'
      return `${s} ${i.title}`
    })
    return [
      `🪣 ${userName}のやりたいことリスト`,
      `達成: ${achievedCount}/${totalCount}件 (${pct}%)`,
      '',
      ...lines,
      '',
      '#QuestBoard #やりたいことリスト',
    ].join('\n')
  }

  async function handleCopy() {
    setManual('')
    try {
      await navigator.clipboard.writeText(shareText)
    } catch {
      setManual(shareText)
      return
    }
    setCopied(shareText)
    setTimeout(() => setCopied(''), 2000)
    trackEvent('share', { method: 'copy' })
    recordShare()
  }

  const count = completedCount ?? achievedCount
  const ogUrl = `https://myquestboard.entaku.app/api/og?count=${count}&total=${totalCount}`
  const shareText = buildShareText()
  const tweetUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(ogUrl)}`
  const lineUrl = `https://social-plugins.line.me/lineit/share?url=${encodeURIComponent(ogUrl)}&text=${encodeURIComponent(shareText)}`

  function handleTweet() {
    trackEvent('share', { method: 'x_post' })
    recordShare()
  }

  function handleLine() {
    trackEvent('share', { method: 'line' })
    recordShare()
  }

  // ── カード本体はすべてインラインスタイル（スクリーンショット時に確実に反映） ──
  return (
    <div className="share-card-wrapper">

      <ReviewImage externalPrivacy heading={userName + 'の人生リスト'} count={achievedCount} total={totalCount}
        titles={hideNames ? [] : items.filter(item => item.status === '完了').map(item => item.title)} />
      {items.length > 0 && <label className="share-privacy">
        <input type="checkbox" checked={hideNames} onChange={e => {
          setHideNames(e.target.checked)
          setManual('')
          setCopied('')
        }}/> 画像とテキストで目標名を隠す
      </label>}
      <small>{hideNames ? '表示名と達成件数・総件数は共有されます。' : 'テキストには未達成を含む最大5件の目標名が入ります。'}</small>
      {manual === shareText && <label>コピーできませんでした。以下の文面を選択してください。
        <textarea rows={5} readOnly value={shareText} onFocus={e => e.target.select()} />
      </label>}
      <div className="share-card-actions">
        <button className="share-action-btn share-action-btn--primary" onClick={handleCopy}>
          {copied === shareText ? '✅ コピーしました！' : '📋 テキストをコピー'}
        </button>
        <a
          className="share-action-btn share-action-btn--x"
          href={tweetUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={handleTweet}
        >
          𝕏 ポストする
        </a>
        <a
          className="share-action-btn share-action-btn--line"
          href={lineUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={handleLine}
        >
          LINE でシェア
        </a>
      </div>

    </div>
  )
}
