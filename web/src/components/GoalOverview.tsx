import { useEffect, useState } from 'react'
import { doc, onSnapshot } from 'firebase/firestore'
import { db } from '../lib/firebase'
import type { Goal } from './AnnualBoard'

type Item = { id:string; title:string; category:string; status:string; deadline?:string }

export default function GoalOverview({ annual, uid }: { annual:Goal[]; uid?:string | null }) {
  const [items,setItems] = useState<Item[]>()
  const [failed,setFailed] = useState(false)
  const [year,setYear] = useState(new Date().getFullYear())
  const [query,setQuery] = useState('')
  const [filter,setFilter] = useState('すべて')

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
  },[uid])

  const life = new Map((items ?? []).map(item => [item.id,item]))
  const goals = annual.filter(g => g.year === year)
    .sort((a,b) => (a.position ?? Infinity) - (b.position ?? Infinity))
  const rows: { goal?:Goal; item?:Item }[] = goals.map(goal => {
    const item = goal.bucketId ? life.get(goal.bucketId) : undefined
    if (item) life.delete(item.id)
    return { goal, item }
  })
  life.forEach(item => rows.push({item}))

  const keyword = query.trim().toLowerCase()
  const visible = rows.filter(({goal,item}) => {
    const done = goal ? !!goal.date : item?.status === '完了'
    if (filter === '達成済み' && !done || filter === '未達成' && done) return false
    if (filter === '年間ボード' && !goal || filter === '人生リスト' && !item) return false
    return [goal?.title,item?.title,item?.category].some(t => t?.toLowerCase().includes(keyword))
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
    <div className="months">{['すべて','未達成','達成済み','年間ボード','人生リスト'].map(label =>
      <button key={label} aria-pressed={filter === label} onClick={() => setFilter(label)}>{label}</button>)}</div>
    {failed ? <p role="alert">人生リストを読み込めませんでした。年間ボードのみ表示しています。</p>
      : !items && <p role="status">人生リストを読み込み中…</p>}
    <p aria-live="polite">{visible.length} / {rows.length} 件</p>
    {visible.map(({goal,item}) => {
      const status = goal ? (goal.date ? '達成済み' : '未達成') : item?.status
      const details = [
        goal && (goal.month ? goal.month+'月' : '予定月未定'),
        goal && item ? '人生リスト（'+item.status+'）' : item && '人生リスト', item?.category, item?.deadline && '期限 '+item.deadline,
        goal?.date && goal.date+' 達成',
      ].filter(Boolean)
      return <article key={goal ? 'annual-'+goal.id : 'life-'+item?.id}>
        <div><b>{goal?.title ?? item?.title}</b>
          {goal && item && item.title !== goal.title && <small>人生リスト名　{item.title}</small>}
          <small>{details.join(' · ')}</small>
        </div>
        <span data-done={status === '完了' || status === '達成済み'}>{status}</span>
      </article>
    })}
    {items && !visible.length && <p className="annual-empty">{rows.length ? '条件に合う目標がありません。' : 'まだ目標がありません。'}</p>}
  </main>
}
