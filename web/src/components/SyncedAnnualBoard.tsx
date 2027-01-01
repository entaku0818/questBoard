import BoardLoading from './BoardLoading'
import { useEffect, useState } from 'react'
import { collection, doc, onSnapshot, runTransaction, writeBatch, type DocumentReference } from 'firebase/firestore'
import { db } from '../lib/firebase'
import AnnualBoard, { type Goal, type LifeView, type UpdateLife } from './AnnualBoard'

const key = 'questboard-annual-v1'
const identity = (g: Goal) => g.year + '-' + g.id

export default function SyncedAnnualBoard({ uid, life }: { uid: string; life?: LifeView }) {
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
        const linkedIds = new Set(local.flatMap(g => g.bucketId ? [g.bucketId] : []))
        const linked = linkedIds.size ? JSON.parse(localStorage.getItem('questboard-bucket-list') ?? '[]')
          .filter((item: {id:string}) => linkedIds.has(item.id)) : []
        localStorage.setItem(key + '-owner', uid)
        if (linked.length) {
          const userRef = doc(db,'users',uid)
          await runTransaction(db, async tx => {
            const user = await tx.get(userRef)
            const items = user.data()?.bucketList ?? []
            const ids = new Set(items.map((item: {id:string}) => item.id))
            const missing = linked.filter((item: {id:string}) => !ids.has(item.id))
            if (missing.length) tx.set(userRef, { bucketList:[...items,...missing] }, { merge:true })
          })
        }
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

  function save(next: Goal[], updateLife?: UpdateLife, sorting = false) {
    if (!goals) return false
    const ref = collection(db, 'users', uid, 'annual')
    const before = new Map(goals.map(g => [identity(g),g]))
    const changes = next.filter(goal => before.get(identity(goal)) !== goal)
    next.forEach(goal => before.delete(identity(goal)))
    function writeGoals(writer: { set(ref: DocumentReference, goal: Goal): void; delete(ref: DocumentReference): void }) {
      for (const goal of changes) {
        // Optional fields removed during undo must disappear from Firestore as well.
        writer.set(doc(ref,identity(goal)), JSON.parse(JSON.stringify(goal)))
      }
      before.forEach((_, id) => writer.delete(doc(ref,id)))
    }
    setStatus('保存中…')
    if (updateLife) {
      const userRef = doc(db, 'users', uid)
      runTransaction(db, async tx => {
        const user = await tx.get(userRef)
        const items = user.data()?.bucketList
        if (Array.isArray(items)) tx.update(userRef, { bucketList:updateLife(items), updatedAt:Date.now() })
        writeGoals(tx)
      }).catch(() => setError('連携を保存できませんでした。接続を確認して再度お試しください。'))
    } else {
      const batch = writeBatch(db)
      if (sorting) {
        // Reordering must not rewrite photos or overwrite edits on another device.
        for (const goal of changes) batch.update(doc(ref,identity(goal)), { position:goal.position })
      } else writeGoals(batch)
      batch.commit().catch(() => setError('変更を保存できませんでした。再接続してからもう一度編集してください。'))
    }
    return true
  }

  if (error) return <main className="annual"><p role="alert">{error}</p>
    <button onClick={() => { setError(''); setGoals(null); retry(n => n+1) }}>再接続</button></main>
  if (!goals) return <BoardLoading message="年間ボードを同期中…"/>
  return <AnnualBoard owner={uid} life={life} cloud={{ goals, save, status }}/>
}
