import { useEffect, useState } from 'react'
import { doc, onSnapshot, runTransaction } from 'firebase/firestore'
import { db } from '../lib/firebase'
import type { Goal } from './AnnualBoard'

type Item = { id:string; title:string; category:string; status:string; deadline?:string; notes?:string; beforeAnnual?:string; beforeCheck?:string }

export default function GoalOverview({ annual, uid, edit, toggle }: {
  annual:Goal[]
  uid?:string | null
  edit?: (goal:Goal) => void
  toggle?: (goal:Goal) => void
}) {
  const [items,setItems] = useState<Item[]>()
  const [failed,setFailed] = useState(false)
  const [year,setYear] = useState(new Date().getFullYear())
  const [query,setQuery] = useState('')
  const [source,setSource] = useState('両ボード')
  const [filter,setFilter] = useState('すべて')

  const [original,setOriginal] = useState<Item>()
  const [draft,setDraft] = useState<Item>()
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  const draftKey = (id:string) => 'questboard-life-draft:' + JSON.stringify(uid ?? null) + ':edit:' + id
  function open(item:Item) {
    setOriginal(item)
    setError('')
    try {
      const fields = JSON.parse(localStorage.getItem(draftKey(item.id)) ?? 'null')
      setDraft({...item,...fields,id:item.id})
    } catch { setDraft(item) }
  }
  function change(fields:Partial<Item>) {
    if (!draft) return
    const next = {...draft,...fields}
    setDraft(next)
    const {title,category,status,deadline,notes} = next
    try { localStorage.setItem(draftKey(next.id),JSON.stringify({title,category,status,deadline,notes})) }
    catch { setError('下書きを保存できませんでした。') }
  }

  async function saveLife(item:Item, editing = false) {
    if (busy) return
    const conflict = new Error('別の端末で更新されました。最新の内容を確認してください。')
    const update = (list:Item[]) => {
      if (!list.some(row => row.id === item.id)) throw conflict
      return list.map(row => {
        if (row.id !== item.id) return row
        const next = {...row}
        if (!editing && row.status !== item.status) throw conflict
        if (editing) {
          if (!original || original.id !== item.id) throw conflict
          for (const field of ['title','category','deadline','notes','status'] as const) {
            const value = field === 'title' ? item.title.trim() : item[field] ?? ''
            const before = original[field] ?? ''
            const latest = row[field] ?? ''
            if (value === before) continue
            if (latest !== before && latest !== value) throw conflict
            next[field] = value
          }
          if (next.status !== row.status) delete next.beforeCheck
        } else if (row.status === '完了') {
          next.status = row.beforeCheck ?? row.beforeAnnual ?? '未着手'
          delete next.beforeCheck
        } else {
          next.beforeCheck = row.status
          next.status = '完了'
        }
        if (next.status !== '完了') delete next.beforeAnnual
        return next
      })
    }
    setBusy(true)
    setError('')
    try {
      if (uid) {
        const ref = doc(db,'users',uid)
        await runTransaction(db,async tx => {
          const snap = await tx.get(ref)
          tx.update(ref,{bucketList:update(snap.data()?.bucketList ?? []),updatedAt:Date.now()})
        })
      } else {
        const key = 'questboard-bucket-list'
        const next = update(JSON.parse(localStorage.getItem(key) ?? '[]'))
        localStorage.setItem(key,JSON.stringify(next))
        setItems(next)
      }
      if (editing) {
        localStorage.removeItem(draftKey(item.id))
        setDraft(undefined)
      }
    } catch (reason) { setError(reason === conflict ? conflict.message : '保存できませんでした。接続と保存先を確認してください。') }
    finally { setBusy(false) }
  }

  useEffect(() => {
    if (uid) {
      return onSnapshot(doc(db,'users',uid), snap => {
        setItems(snap.data()?.bucketList ?? [])
      }, () => setFailed(true))
    }
    try {
      const local = JSON.parse(localStorage.getItem('questboard-bucket-list') ?? '[]')
      if (Array.isArray(local)) setItems(local)
      else setFailed(true)
    } catch { setFailed(true) }
  },[uid,annual])

  const life = new Map((items ?? []).map(item => [item.id,item]))
  const goals = annual.filter(g => g.year === year)
    .sort((a,b) => (a.position ?? Infinity) - (b.position ?? Infinity))
  const rows: { goal?:Goal; item?:Item }[] = goals.map(goal => {
    const item = goal.bucketId ? life.get(goal.bucketId) : undefined
    if (item) life.delete(item.id)
    return { goal, item }
  })
  life.forEach(item => rows.push({item}))

  const normalize = (text:string) => text.normalize('NFKC').toLowerCase()
  const keywords = normalize(query).trim().split(/\s+/)
  const narrowed = query.trim() || source !== '両ボード' || filter !== 'すべて'
  const visible = rows.filter(({goal,item}) => {
    const done = goal ? !!goal.date : item?.status === '完了'
    if (filter === '達成済み' && !done || filter === '未達成' && done) return false
    if (source === '年間ボード' && !goal || source === '人生リスト' && !item) return false
    const text = normalize([goal?.title,item?.title,item?.category].join(' '))
    return keywords.every(word => text.includes(word))
  })

  return <main className="annual overview">
    <div className="year-switch">
      <h2>目標一覧</h2>
      <select aria-label="年間ボードの年" value={year} onChange={e => setYear(Number(e.target.value))}>
        {[...new Set([new Date().getFullYear(),year,...annual.map(g => g.year)])].sort((a,b) => b-a)
          .map(y => <option key={y} value={y}>{y}年</option>)}
      </select>
    </div>
    <p>{year}年の年間ボードと、人生リストの全項目</p>
    <input type="search" aria-label="目標を検索" placeholder="目標名・カテゴリで検索"
      value={query} onChange={e => setQuery(e.target.value)}/>
    <div className="overview-filters">
      <div role="group" aria-label="ボード">{['両ボード','年間ボード','人生リスト'].map(label =>
        <button key={label} aria-pressed={source === label} onClick={() => setSource(label)}>{label}</button>)}</div>
      <div role="group" aria-label="達成状況">{['すべて','未達成','達成済み'].map(label =>
        <button key={label} aria-pressed={filter === label} onClick={() => setFilter(label)}>{label}</button>)}</div>
    </div>
    {failed ? <p role="alert">人生リストを読み込めませんでした。年間ボードのみ表示しています。</p>
      : !items && <p role="status">人生リストを読み込み中…</p>}
    {error && !draft && <p role="alert">{error}</p>}
    <div className="overview-count">
      <small aria-live="polite">{rows.length}件中 {visible.length}件を表示</small>
      {narrowed && <button onClick={() => { setQuery(''); setSource('両ボード'); setFilter('すべて') }}>条件をクリア</button>}
    </div>
    {visible.map(({goal,item}) => {
      const status = goal ? (goal.date ? '達成済み' : '未達成') : item?.status
      const details = [
        goal && (goal.month ? goal.month+'月' : '予定月未定'),
        goal && item ? '人生リスト（'+item.status+'）' : item && '人生リスト', item?.category, item?.deadline && '期限 '+item.deadline,
        goal?.date && goal.date+' 達成',
      ].filter(Boolean)
      const title = goal?.title ?? item!.title
      const done = goal ? !!goal.date : item?.status === '完了'
      return <article key={goal ? 'annual-'+goal.id : 'life-'+item?.id}>
        <button className="check" disabled={busy} aria-pressed={done}
          aria-label={title + (done ? 'の達成を取り消す' : 'を達成')}
          onClick={() => goal ? toggle?.(goal) : void saveLife(item!)}>{done ? '✓' : ''}</button>
        <button className="entry" aria-label={title+'を編集'} disabled={busy}
          onClick={() => goal ? edit?.(goal) : open(item!)}>
          <b>{title}</b>
          {goal && item && item.title !== goal.title && <small>人生リスト名　{item.title}</small>}
          <small>{details.join(' · ')}</small>
        </button>
        <div className="overview-actions">
        <span data-done={status === '完了' || status === '達成済み'}>{status}</span>
        <button disabled={busy} onClick={() => goal ? edit?.(goal) : open(item!)}>{goal && item ? '年間を編集' : '編集'}</button>
        {goal && item && <button disabled={busy} onClick={() => open(item)}>人生リストを編集</button>}
        </div>
      </article>
    })}
    {items && !visible.length && <p className="annual-empty">{rows.length ? '条件に合う目標がありません。' : 'まだ目標がありません。'}</p>}
    {draft && <dialog ref={node => { if (node && !node.open) node.showModal() }}
      onCancel={e => { if (busy) e.preventDefault(); else setDraft(undefined) }}>
      <form inert={busy} aria-busy={busy} onSubmit={e => { e.preventDefault(); void saveLife(draft,true) }}>
        <h3>人生リストを編集</h3>
        <label>目標名<input required maxLength={100} value={draft.title} onChange={e => change({title:e.target.value})}/></label>
        <label>カテゴリ<select value={draft.category} onChange={e => change({category:e.target.value})}>
          {['旅行','学習','体験','創作','健康','その他'].map(c => <option key={c}>{c}</option>)}
        </select></label>
        <label>期限<input type="date" value={draft.deadline ?? ''} onChange={e => change({deadline:e.target.value})}/></label>
        <label>状態<select value={draft.status} onChange={e => change({status:e.target.value})}>
          {['未着手','進行中','完了'].map(s => <option key={s}>{s}</option>)}
        </select></label>
        <label>メモ<textarea maxLength={500} value={draft.notes ?? ''} onChange={e => change({notes:e.target.value})}/></label>
        {error && <p role="alert">{error}</p>}
        <div>
          <button type="button" disabled={busy} onClick={() => { localStorage.removeItem(draftKey(draft.id)); setDraft(undefined) }}>下書きを破棄</button>
          <button type="button" disabled={busy} onClick={() => setDraft(undefined)}>閉じる</button>
          <button className="primary" disabled={busy || !draft.title.trim()}>保存</button>
        </div>
      </form>
    </dialog>}
  </main>
}
