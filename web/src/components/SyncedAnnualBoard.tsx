import BoardLoading from './BoardLoading'
import { useEffect, useState } from 'react'
import { collection, doc, onSnapshot, runTransaction, writeBatch } from 'firebase/firestore'
import { db } from '../lib/firebase'
import AnnualBoard, { type Goal } from './AnnualBoard'

const key = 'questboard-annual-v1'
const identity = (g: Goal) => g.year + '-' + g.id

export default function SyncedAnnualBoard({ uid }: { uid: string }) {
  const [goals, setGoals] = useState<Goal[] | null>(null)
  const [status, setStatus] = useState('同期中…')
  const [error, setError] = useState('')
  const [attempt, retry] = useState(0)

  useEffect(() => {
    const ref = collection(db, 'users', uid, 'annual')
    let cancelled = false
    let unsubscribe: (() => void) | undefined

    async function start() {
      // Keep the original until every document has been acknowledged. Replays never replace cloud edits.
      const raw = localStorage.getItem(key)
      const owner = localStorage.getItem(key + '-owner')
      if (raw && (!owner || owner === uid)) {
        const local: Goal[] = JSON.parse(raw)
        localStorage.setItem(key + '-owner', uid)
        for (let i = 0; i < local.length; i += 10) {
          if (cancelled) return
          const group = local.slice(i,i+10)
          await runTransaction(db, async tx => {
            const refs = group.map(g => doc(ref, identity(g)))
            const snaps = await Promise.all(refs.map(r => tx.get(r)))
            snaps.forEach((snap,j) => {
              if (!snap.exists()) tx.set(refs[j], group[j])
            })
          })
        }
        if (cancelled) return
        if (localStorage.getItem(key) !== raw) throw new Error('Local goals changed')
        localStorage.removeItem(key)
        localStorage.removeItem(key + '-owner')
      }
      if (cancelled) return
      unsubscribe = onSnapshot(ref, { includeMetadataChanges:true }, snapshot => {
        setGoals(snapshot.docs.map(d => d.data() as Goal))
        setStatus(snapshot.metadata.hasPendingWrites ? '保存中…' :
          snapshot.metadata.fromCache ? '接続を確認中…' : 'Googleアカウントに同期済み')
      }, () => setError('同期に失敗しました。接続を確認してください。'))
    }
    start().catch(() => {
      if (!cancelled) setError('取り込みに失敗しました。このブラウザの目標は残っています。')
    })
    return () => { cancelled = true; unsubscribe?.() }
  }, [uid, attempt])

  function save(next: Goal[]) {
    if (!goals) return false
    const ref = collection(db, 'users', uid, 'annual')
    const before = new Map(goals.map(g => [identity(g),g]))
    const batch = writeBatch(db)
    for (const goal of next) {
      const id = identity(goal)
      if (before.get(id) !== goal) {
        // Optional fields removed during undo must disappear from Firestore as well.
        batch.set(doc(ref,id), JSON.parse(JSON.stringify(goal)))
      }
      before.delete(id)
    }
    before.forEach((_, id) => batch.delete(doc(ref,id)))
    setStatus('保存中…')
    batch.commit().catch(() => setError('変更を保存できませんでした。再接続してからもう一度編集してください。'))
    return true
  }

  if (error) return <main className="annual"><p role="alert">{error}</p>
    <button onClick={() => { setError(''); setGoals(null); retry(n => n+1) }}>再接続</button></main>
  if (!goals) return <BoardLoading message="年間ボードを同期中…"/>
  return <AnnualBoard cloud={{ goals, save, status }}/>
}
