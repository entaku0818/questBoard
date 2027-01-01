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
  const [importCount,setImportCount] = useState(0)
  const [choice,setChoice] = useState<'import'|'skip'>()
  const [attempt, retry] = useState(0)

  useEffect(() => {
    const ref = collection(db, 'users', uid, 'annual')
    let cancelled = false
    let unsubscribe: (() => void) | undefined

    async function start() {
      // Keep the original until every document has been acknowledged. Replays never replace cloud edits.
      const raw = localStorage.getItem(key)
      const owner = localStorage.getItem(key + '-owner')
      const lifeKey = 'questboard-bucket-list'
      const lifeRaw = localStorage.getItem(lifeKey)
      const lifeOwner = localStorage.getItem(lifeKey+'-owner')
      const localItems: {id:string}[] = lifeRaw && (!lifeOwner || lifeOwner === uid) ? JSON.parse(lifeRaw) : []
      // Old versions also cached signed-in lists here. Never assume the current account owns them.
      if (localItems.length && !choice && !lifeOwner) {
        setImportCount(localItems.length)
        return
      }
      if (localItems.length && choice !== 'skip') {
        localStorage.setItem(lifeKey+'-owner',uid)
        const userRef = doc(db,'users',uid)
        await runTransaction(db, async tx => {
          const user = await tx.get(userRef)
          const items = user.data()?.bucketList ?? []
          const ids = new Set(items.map((item: {id:string}) => item.id))
          const missing = localItems.filter(item => !ids.has(item.id))
          if (missing.length) tx.set(userRef, {bucketList:[...items,...missing]}, {merge:true})
        })
        if (cancelled) return
        if (localStorage.getItem(lifeKey) !== lifeRaw) throw new Error('Local list changed')
        localStorage.removeItem(lifeKey)
        localStorage.removeItem(lifeKey+'-owner')
      }
      if (raw && (!owner || owner === uid) && choice !== 'skip') {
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
  }, [uid, attempt, choice])

  function save(next: Goal[], updateLife?: UpdateLife, sorting = false, onSaved?: () => void) {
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
      }).then(onSaved).catch(() => setError('連携を保存できませんでした。接続を確認して再度お試しください。'))
    } else {
      const batch = writeBatch(db)
      if (sorting) {
        // Reordering must not rewrite photos or overwrite edits on another device.
        for (const goal of changes) batch.update(doc(ref,identity(goal)), { position:goal.position })
      } else writeGoals(batch)
      batch.commit().then(onSaved).catch(() => setError('変更を保存できませんでした。再接続してからもう一度編集してください。'))
    }
    return true
  }

  if (error) return <main className="annual"><p role="alert">{error}</p>
    <button onClick={() => { setError(''); setGoals(null); retry(n => n+1) }}>再接続</button></main>
  if (importCount && !choice) return <main className="annual">
    <h2>このブラウザの目標を取り込みますか？</h2>
    <p>人生リスト{importCount}件と端末の年間目標をログイン中のアカウントに追加します。同じIDの目標はクラウドの内容を優先します。</p>
    <p>共用端末など、ご自身の記録か分からない場合は端末に残してください。</p>
    <button className="primary" onClick={() => setChoice('import')}>自分の目標を取り込む</button>
    <button onClick={() => setChoice('skip')}>端末に残す</button>
  </main>
  if (!goals) return <BoardLoading message="年間ボードを同期中…"/>
  return <AnnualBoard owner={uid} life={life} cloud={{ goals, save, status }}/>
}
