'use client'

import GoalShare from './GoalShare'
import ReviewImage from './ReviewImage'
import ThemePicker from './ThemePicker'
import GoalInputs from './GoalInputs'
import { useRef, useState } from 'react'
import { signInWithPopup } from 'firebase/auth'
import { auth, googleProvider } from '../lib/firebase'

const draftKey = 'questboard-welcome-draft'
type Draft = { year: number; titles: string[]; review: boolean; sharedStepDone?: boolean }

function readDraft(value: string | null): Draft | null {
  if (!value) return null
  try {
    const data = JSON.parse(value)
    if (Number.isInteger(data?.year) && Array.isArray(data.titles) && data.titles.length &&
        data.titles.every((title: unknown) => typeof title === 'string')) return data
  } catch {
    // Keep invalid storage untouched until the user explicitly replaces it.
  }
  return null
}

export default function GoalOnboarding({ onFinish, onDismiss }: { onFinish: () => void; onDismiss?: () => void }) {
  const [raw] = useState(() => onDismiss ? null : localStorage.getItem(draftKey))
  const [initial] = useState(() => readDraft(raw))
  const saved = useRef(initial ? raw : null)
  const [conflict, setConflict] = useState<string | null | undefined>(undefined)
  const [draft, setDraft] = useState<Draft>(() => {
    return initial ?? { year: new Date().getFullYear(), titles: [''], review: false }
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const account = auth.currentUser
  const goals = draft.titles.map(title => title.trim()).filter(Boolean)

  function changedElsewhere() {
    if (onDismiss) return false
    const current = localStorage.getItem(draftKey)
    if (current === saved.current) return false
    setConflict(current)
    return true
  }

  function change(next: Draft) {
    setError('')
    setDraft(next)
    if (onDismiss) return
    try {
      if (changedElsewhere()) return
      const value = next.titles.some(t => t.trim()) ? JSON.stringify(next) : null
      if (value) localStorage.setItem(draftKey, value)
      else localStorage.removeItem(draftKey)
      saved.current = value
      setConflict(undefined)
    } catch {
      setError('下書きを保存できません。ブラウザの空き容量をご確認ください。')
    }
  }

  function review(sharedStepDone = false) {
    if (!goals.length || goals.some(t => t.length > 150)) return
    const next = { ...draft, titles: goals, review: true, sharedStepDone }
    change(next)
  }

  async function finish() {
    setBusy(true)
    setError('')
    let uid: string
    try {
      const selected = account ?? (await signInWithPopup(auth, googleProvider)).user
      if (!selected?.uid || selected.uid !== auth.currentUser?.uid) {
        setBusy(false)
        setError('ログイン状態が変わりました。保存先を確認してから、もう一度お試しください。')
        return
      }
      uid = selected.uid
    } catch (cause) {
      setBusy(false)
      const code = (cause as {code?:string} | null)?.code
      if (code === 'auth/popup-blocked') {
        setError('このサイトのポップアップを許可してから、もう一度ログインしてください。')
      } else if (code === 'auth/network-request-failed') {
        setError('通信できませんでした。接続が戻ったら、もう一度ログインしてください。')
      } else {
        setError('ログインが完了しませんでした。目標は残っています。もう一度お試しください。')
      }
      return
    }
    try {
      if (changedElsewhere()) {
        setBusy(false)
        return
      }
      const annualKey = 'questboard-annual-pending:' + JSON.stringify(uid)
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

  const otherDraft = readDraft(conflict ?? null)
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
      <p>{account ? <><b style={{overflowWrap:'anywhere'}}>{account.email || account.displayName || 'ログイン中のアカウント'}</b> の年間ボードに追加して、他の端末にも同期します。</> : 'Googleでログインして、年間ボードに目標を保存しましょう。目標・感想・写真と人生リストが他の端末にも同期されます。'}</p>
      <button className="primary" disabled={busy || conflict !== undefined} onClick={finish}>
        {busy ? '処理中…' : account ? '年間ボードに追加する' : 'Googleでログインして保存'}
      </button>
      <p><a href="/privacy" target="_blank" rel="noopener noreferrer">プライバシーポリシー</a>・<a href="/support" target="_blank" rel="noopener noreferrer">サポート</a></p>
      <button disabled={busy} onClick={() => review(false)}>シェア画面に戻る</button>
    </> : <>
      <h2>{draft.year}年の目標を決めよう</h2>
      <p>まずはひとつ。予定の月はあとから決められます。</p>
      <form onSubmit={event => { event.preventDefault(); review() }}>
        <GoalInputs rows={draft.titles} change={titles => change({ ...draft, titles })}/>
        {!onDismiss && goals.length > 0 && conflict === undefined && !error && <small>このブラウザに下書き保存済み</small>}
        <strong>テーマカラー</strong>
        <ThemePicker />
        <button className="primary" disabled={!goals.length || goals.some(t => t.length > 150)}>次へ</button>
      </form>
    </>}
    {conflict !== undefined && <div role="alert">
      <p>{conflict === null ? '別のタブで下書きが削除されたか、登録が完了しました。' : otherDraft ? '別のタブで下書きが更新されました。' : '保存済みの下書きを読み込めません。'}この画面の変更は保存されていません。</p>
      {otherDraft && <details key={conflict}>
        <summary>別のタブの目標を確認</summary>
        <ul>{otherDraft.titles.map((title,i) => <li key={i}>{title}</li>)}</ul>
      </details>}
      <button onClick={() => window.location.reload()}>この画面の変更を破棄して再読み込み</button>
      <button onClick={() => {
        saved.current = conflict
        change({ ...draft, review: false })
      }}>{conflict === null ? 'この内容を新しい下書きにする' : 'この内容で下書きを上書きする'}</button>
    </div>}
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
