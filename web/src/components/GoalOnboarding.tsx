'use client'

import ThemePicker from './ThemePicker'
import { useState } from 'react'
import { signInWithPopup } from 'firebase/auth'
import { auth, googleProvider } from '../lib/firebase'

const draftKey = 'questboard-welcome-draft'
const annualKey = 'questboard-annual-v1'
type Draft = { year: number; titles: string[]; review: boolean }

export default function GoalOnboarding({ onFinish }: { onFinish: () => void }) {
  const [draft, setDraft] = useState<Draft>(() => {
    const raw = localStorage.getItem(draftKey)
    return raw ? JSON.parse(raw) : { year: new Date().getFullYear(), titles: [''], review: false }
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const goals = draft.titles.map(title => title.trim()).filter(Boolean)

  function change(next: Draft) {
    setError('')
    setDraft(next)
  }

  function review() {
    if (!goals.length) return
    const next = { ...draft, titles: goals, review: true }
    try {
      localStorage.setItem(draftKey, JSON.stringify(next))
      change(next)
    } catch {
      setError('目標を保存できません。ブラウザの保存設定や空き容量をご確認ください。')
    }
  }

  async function finish() {
    setBusy(true)
    setError('')
    try {
      if (!auth.currentUser) await signInWithPopup(auth, googleProvider)
    } catch {
      setBusy(false)
      setError('ログインが完了しませんでした。目標は残っています。もう一度お試しください。')
      return
    }
    try {
      const existing = JSON.parse(localStorage.getItem(annualKey) ?? '[]')
      const additions = goals.map(title => ({
        title, year: draft.year, month: 0, id: crypto.randomUUID(),
      }))
      localStorage.setItem('questboard-onboarding-done', 'true')
      localStorage.setItem(annualKey, JSON.stringify([...existing, ...additions]))
      localStorage.removeItem(draftKey)
      onFinish()
    } catch {
      setBusy(false)
      setError('目標を登録できませんでした。空き容量をご確認のうえ、もう一度お試しください。')
    }
  }

  return <main className="annual welcome">
    <span>STEP {draft.review ? 2 : 1} / 2</span>
    <progress aria-label="初期設定" value={draft.review ? 2 : 1} max={2}/>
    {draft.review ? <>
      <h2>{draft.year}年の目標を確認</h2>
      <ul>{goals.map((title,i) => <li key={i}>{title}</li>)}</ul>
      <p>ログインすると、目標を年間ボードに追加します。目標・感想・写真と人生リストはGoogleアカウントに同期されます。</p>
      <button className="primary" disabled={busy} onClick={finish}>
        {busy ? '処理中…' : auth.currentUser ? '年間ボードを開く' : 'Googleでログインして始める'}
      </button>
      <button disabled={busy} onClick={() => change({ ...draft, review:false })}>目標を編集</button>
    </> : <>
      <h2>{draft.year}年、何をしたいですか？</h2>
      <p>まずはひとつ。予定の月はあとから決められます。</p>
      <form onSubmit={event => { event.preventDefault(); review() }}>
        {draft.titles.map((title,i) => <div key={i}>
          <input aria-label={'目標 ' + (i+1)} maxLength={150} value={title}
            placeholder={i === 0 ? '例）屋久島で星空を見る' : 'やりたいことを入力'}
            onChange={event => change({ ...draft, titles: draft.titles.map((t,j) => i === j ? event.target.value : t) })}/>
          {draft.titles.length > 1 && <button type="button" aria-label={'目標 ' + (i+1) + ' を削除'}
            onClick={() => change({ ...draft, titles:draft.titles.filter((_,j) => i !== j) })}>×</button>}
        </div>)}
        <button type="button" onClick={() => change({ ...draft, titles:[...draft.titles, ''] })}>＋ 目標を追加</button>
        <label>テーマカラー</label>
        <ThemePicker />
        <button className="primary" disabled={!goals.length}>次へ</button>
      </form>
    </>}
    {error && <p role="alert">{error}</p>}
  </main>
}
