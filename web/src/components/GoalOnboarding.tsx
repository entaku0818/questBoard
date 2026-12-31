'use client'

import ReviewImage from './ReviewImage'
import ThemePicker from './ThemePicker'
import { useState } from 'react'
import { signInWithPopup } from 'firebase/auth'
import { auth, googleProvider } from '../lib/firebase'

const draftKey = 'questboard-welcome-draft'
const annualKey = 'questboard-annual-v1'
type Draft = { year: number; titles: string[]; review: boolean }

export default function GoalOnboarding({ onFinish, onDismiss }: { onFinish: (goals: {year:number; titles:string[]}) => void; onDismiss?: () => void }) {
  const [draft, setDraft] = useState<Draft>(() => {
    const raw = onDismiss ? null : localStorage.getItem(draftKey)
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
      if (!onDismiss) localStorage.setItem(draftKey, JSON.stringify(next))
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
      if (!onDismiss) localStorage.removeItem(draftKey)
      onFinish({year:draft.year, titles:goals})
    } catch {
      setBusy(false)
      setError('目標を登録できませんでした。空き容量をご確認のうえ、もう一度お試しください。')
    }
  }

  const content = <main className={draft.review ? 'annual welcome' : 'annual welcome welcome-intro'}>
    <section className="welcome-steps">
    <span>STEP {draft.review ? 2 : 1} / 2</span>
    <progress aria-label="初期設定" value={draft.review ? 2 : 1} max={2}/>
    {draft.review ? <>
      <h2>{draft.year}年の目標を確認</h2>
      <ul>{goals.map((title,i) => <li key={i}>{title}</li>)}</ul>
      <p>ログインすると、目標を年間ボードに追加します。目標・感想・写真と人生リストはGoogleアカウントに同期されます。</p>
      <button className="primary" disabled={busy} onClick={finish}>
        {busy ? '処理中…' : auth.currentUser ? '年間ボードに追加する' : 'Googleでログインして始める'}
      </button>
      <button disabled={busy} onClick={() => change({ ...draft, review:false })}>目標を編集</button>
    </> : <>
      <h2>{draft.year}年の目標を決めよう</h2>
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
        <strong>テーマカラー</strong>
        <ThemePicker />
        <button className="primary" disabled={!goals.length}>次へ</button>
      </form>
    </>}
    {error && <p role="alert">{error}</p>}
    </section>
    {!draft.review && <aside className="year-guide">
      <h3>1年の楽しみ方</h3>
      <ol>
        <li><b>計画する</b>やりたいことに予定の月をつける。</li>
        <li><b>記録する</b>達成した日に写真と感想を残す。</li>
        <li><b>月末に振り返る</b>今月できたことを画像にしてシェア。</li>
        <li><b>年末にまとめる</b>1年を振り返り、残った目標は翌年へ。</li>
      </ol>
      <div className="guide-images">
        <ReviewImage sample heading={draft.year+'年5月の振り返り'} count={2}
          titles={['屋久島で星空を見る','朝市で旬の果物を買う']}/>
        <ReviewImage sample heading={draft.year+'年の振り返り'} count={18} total={24}
          titles={['海辺の町を旅する','ハーフマラソンを走る','月に1冊、本を読む']}/>
      </div>
      <small>月別・年間のシェア画像例</small>
    </aside>}
  </main>

  if (!onDismiss) return content
  return <dialog className="welcome-dialog" aria-label="QuestBoardの使い方"
    ref={node => { if (node && !node.open) node.showModal() }}
    onCancel={event => { event.preventDefault(); if (!busy) onDismiss() }}>
    <header className="app-header">
      <h1>QuestBoard</h1>
      <button className="app-nav-btn" disabled={busy} onClick={onDismiss}>閉じる ×</button>
    </header>
    {content}
  </dialog>
}
