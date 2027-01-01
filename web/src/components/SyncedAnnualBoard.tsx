import BoardLoading from './BoardLoading'
import { useEffect, useState } from 'react'
import { collection, doc, onSnapshot, runTransaction, writeBatch } from 'firebase/firestore'
import { db } from '../lib/firebase'
import AnnualBoard, { type Goal, type LifeView, type UpdateLife } from './AnnualBoard'

const key = 'questboard-annual-v1'
const identity = (g: Goal) => g.year + '-' + g.id

export default function SyncedAnnualBoard({ uid, life }: { uid: string; life?: LifeView }) {
  const [goals, setGoals] = useState<Goal[] | null>(null)
  const [status, setStatus] = useState('同期中…')
  const [error, setError] = useState('')
  const [pending,setPending] = useState<{annual:number; life:number; raw:string|null; lifeRaw:string|null}>()
  const [choice,setChoice] = useState<'skip'|{raw:string|null; lifeRaw:string|null; uid:string}>()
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
      const local: Goal[] = raw && (!owner || owner === uid) ? JSON.parse(raw) : []
      if (!Array.isArray(local) || !Array.isArray(localItems)) throw new Error('Invalid local data')

      async function importAnnual(source: string, original: string, records: Goal[]) {
        if (!Array.isArray(records)) throw new Error('Invalid annual data')
        for (let i = 0; i < records.length; i += 10) {
          if (cancelled) return
          const group = records.slice(i,i+10)
          await runTransaction(db, async tx => {
            const refs = group.map(g => doc(ref, identity(g)))
            const snaps = await Promise.all(refs.map(r => tx.get(r)))
            snaps.forEach((snap,j) => {
              if (!snap.exists()) tx.set(refs[j], group[j])
            })
          })
        }
        if (cancelled) return
        if (localStorage.getItem(source) !== original) throw new Error('Local goals changed')
        localStorage.removeItem(source)
        localStorage.removeItem(source + '-owner')
      }

      // New goals explicitly saved during sign-in belong only to this account.
      const queue = 'questboard-annual-pending:' + JSON.stringify(uid)
      const queued = localStorage.getItem(queue)
      if (queued) await importAnnual(queue, queued, JSON.parse(queued))
      if (cancelled) return

      // A guest board may contain another person's photos and notes.
      const annual = owner ? 0 : local.length
      const life = lifeOwner ? 0 : localItems.length
      if ((annual || life) && choice !== 'skip' &&
          (!choice || choice.uid !== uid || choice.raw !== raw || choice.lifeRaw !== lifeRaw)) {
        setPending({annual,life,raw,lifeRaw})
        if (choice) setChoice(undefined)
        return
      }
      if (localItems.length && (lifeOwner === uid || choice && choice !== 'skip' && choice.uid === uid)) {
        if (localStorage.getItem(lifeKey) !== lifeRaw || localStorage.getItem(lifeKey+'-owner') !== lifeOwner) {
          throw new Error('Local list changed')
        }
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
      if (raw && local.length && (owner === uid || choice && choice !== 'skip' && choice.uid === uid)) {
        if (localStorage.getItem(key) !== raw || localStorage.getItem(key+'-owner') !== owner) {
          throw new Error('Local goals changed')
        }
        localStorage.setItem(key + '-owner', uid)
        await importAnnual(key, raw, local)
      }
      if (cancelled) return
      setPending(undefined)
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

  function save(next: Goal[], updateLife?: UpdateLife, sorting = false, onSaved?: () => void, onFailure?: (reason:string) => void) {
    if (!goals) return false
    const ref = collection(db, 'users', uid, 'annual')
    const before = new Map(goals.map(g => [identity(g),g]))
    const changes = next.filter(goal => before.get(identity(goal)) !== goal)
    const retained = new Set(next.map(identity))
    const removed = goals.filter(goal => !retained.has(identity(goal)))
    const conflict = new Error('別の端末で目標が更新されました。再接続して最新の内容を確認してください。')
    setStatus('保存中…')
    if (sorting) {
      const batch = writeBatch(db)
      for (const goal of changes) batch.update(doc(ref,identity(goal)), { position:goal.position })
      batch.commit().then(onSaved).catch(() => setError('並べ替えを保存できませんでした。再接続してください。'))
      return true
    }

    runTransaction(db, async tx => {
      const userRef = doc(db, 'users', uid)
      const items = updateLife ? (await tx.get(userRef)).data()?.bucketList : undefined
      const records = [...changes, ...removed]
      const refs = records.map(goal => doc(ref, identity(goal)))
      const snapshots = await Promise.all(refs.map(target => tx.get(target)))
      // A second device can finish or delete a goal after the carry-over dialog opens.
      const sources = changes.flatMap(goal => {
        if (before.has(identity(goal))) return []
        const source = before.get(identity({...goal, year:goal.year - 1}))
        return source ? [source] : []
      })
      await Promise.all(sources.map(async source => {
        const current = (await tx.get(doc(ref,identity(source)))).data() as Goal | undefined
        if (!current || current.date || current.id !== source.id || current.year !== source.year ||
            current.title !== source.title || current.month !== source.month || current.bucketId !== source.bucketId ||
            current.note !== source.note || current.photo !== source.photo) throw conflict
      }))
      // Read all touched documents before writing the linked life list or annual records.
      records.forEach((goal, i) => {
        const original = before.get(identity(goal))
        const latest = snapshots[i].data() as Goal | undefined
        const target = refs[i]
        if (!original) {
          if (latest) throw conflict
          tx.set(target, JSON.parse(JSON.stringify(goal)))
          return
        }
        if (!latest || latest.bucketId !== original.bucketId || identity(latest) !== identity(original)) throw conflict
        const fields = ['title','month','date','note','photo','position'] as const
        if (i >= changes.length) {
          if (fields.some(field => latest[field] !== original[field])) throw conflict
          tx.delete(target)
          return
        }
        // Undo clears the entire reflection, including fields absent on this device.
        if (original.date && !goal.date && (['date','note','photo'] as const).some(
          field => latest[field] !== original[field])) throw conflict
        if (latest.date !== original.date && (goal.note !== original.note || goal.photo !== original.photo)) throw conflict
        const merged = {...latest}
        for (const field of fields) {
          if (original[field] === goal[field]) continue
          if (latest[field] !== original[field] && latest[field] !== goal[field]) throw conflict
          if (goal[field] === undefined) delete merged[field]
          else Object.assign(merged, {[field]: goal[field]})
        }
        tx.set(target, merged)
      })
      if (updateLife && Array.isArray(items)) {
        tx.update(userRef, { bucketList:updateLife(items), updatedAt:Date.now() })
      }
    }).then(onSaved).catch(reason => {
      if (onFailure) {
        setStatus('変更は未保存です')
        onFailure(reason === conflict ? '別の端末で目標が更新されました。閉じて最新の内容を確認してください。' :
          '変更を保存できませんでした。接続を確認して、もう一度お試しください。')
        return
      }
      setError(reason === conflict ? conflict.message :
        '変更を保存できませんでした。再接続してからもう一度編集してください。')
    })
    return true
  }

  if (error) return <main className="annual"><p role="alert">{error}</p>
    <button onClick={() => { setError(''); setGoals(null); retry(n => n+1) }}>再接続</button></main>
  if (pending && !choice) return <main className="annual">
    <h2>このブラウザの目標を取り込みますか？</h2>
    <p>年間ボード{pending.annual}件・人生リスト{pending.life}件をログイン中のアカウントに追加します。同じIDの目標はクラウドの内容を優先します。</p>
    {pending.annual > 0 && <p>年間目標に付けた写真と感想も取り込まれます。</p>}
    <p>共用端末など、ご自身の記録か分からない場合は端末に残してください。</p>
    <button className="primary" onClick={() => setChoice({raw:pending.raw, lifeRaw:pending.lifeRaw, uid})}>自分の目標を取り込む</button>
    <button onClick={() => setChoice('skip')}>端末に残す</button>
  </main>
  if (!goals) return <BoardLoading message="年間ボードを同期中…"/>
  return <AnnualBoard owner={uid} life={life} cloud={{ goals, save, status }}/>
}
