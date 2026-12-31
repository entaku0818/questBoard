'use client'

import GoalShare from './GoalShare'
import ReviewImage from './ReviewImage'
import ThemePicker from './ThemePicker'
import { flushSync } from 'react-dom'
import { useState } from 'react'
import { signInWithPopup } from 'firebase/auth'
import { auth, googleProvider } from '../lib/firebase'

const draftKey = 'questboard-welcome-draft'
const annualKey = 'questboard-annual-v1'
type Draft = { year: number; titles: string[]; review: boolean; sharedStepDone?: boolean }

export default function GoalOnboarding({ onFinish, onDismiss }: { onFinish: () => void; onDismiss?: () => void }) {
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

  function focusGoal(form: HTMLFormElement, index: number, titles: string[]) {
    // Keep focus within the user gesture so the mobile keyboard stays open.
    flushSync(() => change({ ...draft, titles }))
    form.querySelectorAll<HTMLInputElement>('input[data-goal]')[index]?.focus()
  }

  function review(sharedStepDone = false) {
    if (!goals.length) return
    const next = { ...draft, titles: goals, review: true, sharedStepDone }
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
      onFinish()
    } catch {
      setBusy(false)
      setError('目標を登録できませんでした。空き容量をご確認のうえ、もう一度お試しください。')
    }
  }

  const step = !draft.review ? 1 : draft.sharedStepDone ? 3 : 2
  const content = <main className={draft.review ? 'annual welcome' : 'annual welcome welcome-intro'}>
    <section className="welcome-steps">
    <span>STEP {step} / 3</span>
    <progress aria-label="初期設定" value={step} max={3}/>
    {step === 2 ? <>
      <h2>目標カードができました</h2>
      <p>画像やリンクでシェアできます。シェアせずに次へ進むこともできます。</p>
      <GoalShare year={draft.year} titles={goals}/>
      <button className="primary" onClick={() => review(true)}>次へ進む</button>
      <button onClick={() => change({ ...draft, review:false })}>目標を編集</button>
    </> : step === 3 ? <>
      <h2>{draft.year}年の目標を保存</h2>
      <ul>{goals.map((title,i) => <li key={i}>{title}</li>)}</ul>
      <p>{auth.currentUser ? '年間ボードに追加して、他の端末にも同期します。' : 'Googleでログインして、年間ボードに目標を保存しましょう。目標・感想・写真と人生リストが他の端末にも同期されます。'}</p>
      <button className="primary" disabled={busy} onClick={finish}>
        {busy ? '処理中…' : auth.currentUser ? '年間ボードに追加する' : 'Googleでログインして保存'}
      </button>
      <button disabled={busy} onClick={() => review(false)}>シェア画面に戻る</button>
    </> : <>
      <h2>{draft.year}年の目標を決めよう</h2>
      <p>まずはひとつ。予定の月はあとから決められます。<br/>改行で次の目標へ。複数行の貼り付けもできます。</p>
      <form onSubmit={event => { event.preventDefault(); review() }}>
        {draft.titles.map((title,i) => <div key={i}>
          <input data-goal="" enterKeyHint="next"
            onKeyDown={e => {
              if (e.key !== 'Enter' || e.nativeEvent.isComposing || e.keyCode === 229) return
              e.preventDefault()
              if (e.repeat) return
              const last = i === draft.titles.length - 1
              if (last && !title.trim()) return
              focusGoal(e.currentTarget.form!, i+1, last ? [...draft.titles, ''] : draft.titles)
            }}
            onPaste={e => {
              const rows = e.clipboardData.getData('text/plain').split(/\r\n?|\n/).map(t => t.trim()).filter(Boolean)
              if (rows.length < 2) return
              e.preventDefault()
              const input = e.currentTarget
              rows[0] = title.slice(0, input.selectionStart ?? 0) + rows[0]
              rows[rows.length-1] += title.slice(input.selectionEnd ?? title.length)
              if (rows.some(t => t.length > 150)) {
                setError('1件150文字以内にして、もう一度貼り付けてください。')
                return
              }
              const titles = [...draft.titles]
              titles.splice(i, 1, ...rows)
              focusGoal(input.form!, i + rows.length - 1, titles)
            }}
            aria-label={'目標 ' + (i+1)} maxLength={150} value={title}
            placeholder={i === 0 ? '例）屋久島で星空を見る' : 'やりたいことを入力'}
            onChange={event => change({ ...draft, titles: draft.titles.map((t,j) => i === j ? event.target.value : t) })}/>
          {draft.titles.length > 1 && <button type="button" aria-label={'目標 ' + (i+1) + ' を削除'}
            onClick={() => change({ ...draft, titles:draft.titles.filter((_,j) => i !== j) })}>×</button>}
        </div>)}
        <button type="button" onClick={e => focusGoal(e.currentTarget.form!, draft.titles.length, [...draft.titles, ''])}>＋ 目標を追加</button>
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
