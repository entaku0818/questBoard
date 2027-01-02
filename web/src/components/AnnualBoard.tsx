import GoalInputs from './GoalInputs'
import ReorderList from './ReorderList'
import GoalShare from './GoalShare'
import ReviewImage from './ReviewImage'
import { useLayoutEffect, useRef, useState } from 'react'

export type Goal = {
  id: string
  year: number
  month: number
  title: string
  date?: string
  note?: string
  photo?: string
  bucketId?: string
  position?: number
}

const key = 'questboard-annual-v1'
function guestImportInProgress() {
  try {
    return ['questboard-bucket-list',key].some(source =>
      localStorage.getItem(source+'-owner') && localStorage.getItem(source) !== null)
  } catch { return false }
}

const months = Array.from({ length: 13 }, (_, i) => i ? i + '月' : '未定')

type LifeEntry = { id: string; status: string; beforeAnnual?: string }
export type UpdateLife = (items: LifeEntry[]) => LifeEntry[]
export type LifeView = (props: {
  edit: (goal:Goal) => void
  toggle: (goal:Goal) => void
  annual: Goal[]
  planned: Set<string>
  plan: (item: {id:string; title:string}) => boolean
}) => React.ReactNode

export default function AnnualBoard({ cloud, login, life, owner }: {
  owner?: string
  login?: React.ReactNode
  life?: LifeView
  cloud?: { goals: Goal[]; save: (next: Goal[], updateLife?: UpdateLife, sorting?: boolean, onSaved?: () => void, onFailure?: (reason:string) => void) => boolean; status: string }
}) {
  const [importing, setImporting] = useState(() => !cloud && guestImportInProgress())
  const signedIn = !!cloud
  useLayoutEffect(() => {
    if (signedIn) return
    function lockGuest(event: StorageEvent) {
      // Keep stale in-memory records hidden after another tab removes the source.
      const ownerChanged = event.key === key+'-owner' || event.key === 'questboard-bucket-list-owner'
      if (ownerChanged || guestImportInProgress()) setImporting(true)
    }
    window.addEventListener('storage', lockGuest)
    return () => window.removeEventListener('storage', lockGuest)
  }, [signedIn])
  const now = new Date()
  const current = now.getFullYear()
  const [year, setYear] = useState(current)
  const [local, setData] = useState<{ goals: Goal[], raw: string | null }>(() => {
    try {
      const raw = cloud || importing || typeof window === 'undefined' ? null : localStorage.getItem(key)
      return { goals: JSON.parse(raw ?? '[]'), raw }
    } catch {
      return { goals: [], raw: null }
    }
  })
  const data = cloud ?? local
  const prefix = 'questboard-annual-draft:' + JSON.stringify(owner ?? null) + ':'
  const [draftError, setDraftError] = useState('')
  function readEntry(y:number): {rows:string[]; month:number} {
    try {
      const value = JSON.parse(localStorage.getItem(prefix+y) ?? 'null')
      if (Array.isArray(value?.rows) && value.rows.length && value.rows.every((t:unknown) => typeof t === 'string')) return value
    } catch { /* No readable draft */ }
    return {rows:[''], month:0}
  }
  const [input, setInput] = useState(() => readEntry(current))
  const {rows:entry, month:plannedMonth} = input
  function changeYear(y:number) {
    if (y !== year) {
      setInput(readEntry(y))
      setDraftError('')
    }
    setYear(y)
  }
  function changeEntry(rows:string[], month = plannedMonth) {
    setInput({rows,month})
    try {
      if (rows.some(t => t.trim())) localStorage.setItem(prefix+year, JSON.stringify({rows,month}))
      else localStorage.removeItem(prefix+year)
      setDraftError('')
    } catch { setDraftError('下書きを保存できません。ブラウザの空き容量をご確認ください。') }
  }
  const titles = entry.map(line => line.trim()).filter(Boolean)
  const tooLong = titles.some(title => title.length > 150)
  const [filter, setFilter] = useState(-1)
  const [showLogin, setShowLogin] = useState(false)
  const [sharing, setSharing] = useState<string[]>()
  const [review, setReview] = useState(false)
  const [draft, setDraft] = useState<Goal>()
  const activeRecord = useRef<Goal | undefined>(undefined)
  useLayoutEffect(() => {
    activeRecord.current = draft
    return () => { activeRecord.current = undefined }
  }, [draft])
  const [editError, setEditError] = useState('')
  const [recordFailure,setRecordFailure] = useState('')
  const [unsaved,setUnsaved] = useState(false)
  function closeRecord() {
    if (unsaved && !confirm('下書きを保存できていません。閉じると今回の変更が失われます。閉じますか？')) return
    setUnsaved(false)
    setDraft(undefined)
  }
  const editKey = (g:Goal) => prefix + g.year + ':edit:' + g.id
  const [pendingRecord,setPendingRecord] = useState<Goal>()
  const [conflicting,setConflicting] = useState<string[]>([])
  const [opened, setOpened] = useState<Goal>()
  function openRecord(goal:Goal) {
    if (waiting) return
    const original = data.goals.find(g => g.id === goal.id && g.year === goal.year)
    setOpened(original)
    setRecordFailure('')
    setUnsaved(false)
    setConflicting([])
    setBackground(false)
    setPendingRecord(undefined)
    setEditError('')
    try {
      const saved = JSON.parse(localStorage.getItem(editKey(goal)) ?? 'null')
      if (saved?.id === goal.id && saved.year === goal.year) {
        const restored = {...goal}
        const conflicts: string[] = []
        const labels = {title:'目標名',month:'予定月',date:'達成日',note:'感想',photo:'写真'}
        for (const field of ['title','month','date','note','photo'] as const) {
          if (saved.edits && !Object.hasOwn(saved.edits,field)) continue
          if (!saved.edits && !Object.hasOwn(saved, field)) continue
          const value = saved[field] ?? undefined
          if (value === original?.[field]) continue
          const previous = saved.edits?.[field] ?? undefined
          if (original?.[field] !== previous) {
            conflicts.push(labels[field])
          }
          Object.assign(restored,{[field]:value})
        }
        if (saved.recordDate && !original?.date && saved.edits &&
            !Object.hasOwn(saved.edits,'date') && ('note' in saved || 'photo' in saved)) {
          restored.date = saved.recordDate
          if (!conflicts.includes('達成日')) conflicts.push('達成日')
        }
        setConflicting(conflicts)
        if (!goal.date && restored.date) {
          // Editing a plan must never mark it complete.
          setPendingRecord(restored)
          setDraft({...goal, title:restored.title, month:restored.month})
        } else setDraft(restored)
        return
      }
    } catch { /* Fall back to the original record. */ }
    setDraft(goal)
  }
  function editRecord(goal:Goal) {
    setDraft(goal)
    try {
      const {id,year,title,month} = goal
      const {date,note,photo} = pendingRecord ?? goal
      // Save only edited fields. A restored title must not roll back a newer reflection.
      const edits: Record<string, string | number | null> = {}
      const values = {title,month,date,note,photo}
      const changes: Record<string, string | number | null> = {}
      for (const field of ['title','month','date','note','photo'] as const) {
        if (values[field] === opened?.[field]) continue
        // Avoid storing a second copy of the original photo. Ask before replacing an existing one.
        edits[field] = field === 'photo' && opened?.photo ? 'existing-photo' : opened?.[field] ?? null
        changes[field] = values[field] ?? null
      }
      localStorage.setItem(editKey(goal), JSON.stringify({id,year,edits,recordDate:date,...changes}))
      setUnsaved(false)
      setEditError('')
    } catch { setUnsaved(true); setEditError('下書きを保存できません。ブラウザの空き容量をご確認ください。') }
  }
  function discardRecord(goal:Goal) {
    try { localStorage.removeItem(editKey(goal)) } catch { setMessage('下書きを削除できませんでした。') }
    setUnsaved(false)
    setDraft(undefined)
  }
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const goals = data.goals.filter(g => g.year === year)
    .sort((a,b) => (a.position ?? Infinity) - (b.position ?? Infinity))
  const done = goals.filter(g => g.date).sort((a,b) => b.date!.localeCompare(a.date!))
  const percent = goals.length ? Math.round(done.length * 100 / goals.length) : 0
  const start = Date.UTC(year, 0, 1)
  const today = Date.UTC(current, now.getMonth(), now.getDate())
  const days = Math.max(0, (Date.UTC(year+1, 0, 1) - Math.max(start, today)) / 86400000)
  const [month, setMonth] = useState(0)
  const period = year + '-' + String(month).padStart(2,'0')
  const records = month ? data.goals.filter(g => g.date?.startsWith(period + '-'))
    .sort((a,b) => b.date!.localeCompare(a.date!)) : done
  function recent(offset:number) {
    const date = new Date(current,now.getMonth()+offset,1)
    changeYear(date.getFullYear())
    setMonth(date.getMonth()+1)
  }
  const visible = review ? records : goals.filter(g => filter < 0 || g.month === filter)
  const pending = goals.filter(g => !g.date && !data.goals.some(n => n.id === g.id && n.year === year+1))

  const [waiting,setWaiting] = useState(false)
  const [background,setBackground] = useState(false)
  function save(next: Goal[], sorting = false, onSaved?: () => void, onEntryFailure?: (reason:string) => void) {
    try {
      // A carried goal can have several annual records. Only the last undo reopens it.
      const completed = (list: Goal[]) => new Set(list.flatMap(g => g.bucketId && g.date ? [g.bucketId] : []))
      const before = completed(data.goals)
      const after = completed(next)
      const changed = [...before, ...after].some(id => before.has(id) !== after.has(id))
      const updateLife: UpdateLife | undefined = changed ? items => items.map(item => {
        if (before.has(item.id) === after.has(item.id)) return item
        if (after.has(item.id)) {
          return item.status === '完了' ? item : { ...item, beforeAnnual:item.status, status:'完了' }
        }
        if (!item.beforeAnnual) return item
        const { beforeAnnual, ...rest } = item
        return { ...rest, status:item.status === '完了' ? beforeAnnual : item.status }
      }) : undefined
      if (cloud) {
        if (!onSaved) return cloud.save(next,updateLife,sorting)
        setWaiting(true)
        setBackground(false)
        setRecordFailure('')
        const accepted = cloud.save(next,updateLife,sorting,() => {
          setWaiting(false)
          onSaved()
        }, draft || onEntryFailure ? reason => {
          setWaiting(false)
          setBackground(false)
          if (onEntryFailure) onEntryFailure(reason)
          else setRecordFailure(reason)
        } : undefined)
        if (!accepted) setWaiting(false)
        return accepted
      }
      if (guestImportInProgress() || localStorage.getItem(key) !== local.raw) {
        setMessage('保存データを確認できません。ページを再読み込みしてください。')
        return false
      }
      const raw = JSON.stringify(next)
      const lifeKey = 'questboard-bucket-list'
      const previous = updateLife && localStorage.getItem(lifeKey)
      const updated = updateLife && previous ? JSON.stringify(updateLife(JSON.parse(previous))) : null
      localStorage.setItem(key, raw)
      try {
        if (updated && updated !== previous) localStorage.setItem(lifeKey, updated)
      } catch (error) {
        if (local.raw === null) localStorage.removeItem(key)
        else localStorage.setItem(key, local.raw)
        throw error
      }
      setData({ goals: next, raw })
      onSaved?.()
      setMessage('')
      return true
    } catch {
      setWaiting(false)
      setMessage('保存できませんでした。ブラウザの空き容量や保存設定を確認してください。')
      return false
    }
  }

  function update(goal: Goal, onSaved?: () => void) {
    return save(data.goals.map(g => g.year === goal.year && g.id === goal.id ? goal : g), false, onSaved)
  }

  async function attach(file: File) {
    setBusy(true)
    setMessage('')
    try {
      const bitmap = await createImageBitmap(file)
      const canvas = document.createElement('canvas')
      const scale = Math.min(1, 640 / Math.max(bitmap.width, bitmap.height))
      canvas.width = Math.max(1, Math.round(bitmap.width * scale))
      canvas.height = Math.max(1, Math.round(bitmap.height * scale))
      try {
        canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      } finally { bitmap.close() }
      const photo = canvas.toDataURL('image/jpeg', 0.72)
      if (!photo.startsWith('data:image/jpeg;base64,')) throw new Error('Image encoding failed')
      const latest = activeRecord.current
      if (latest && draft && editKey(latest) === editKey(draft)) editRecord({ ...latest, photo })
    } catch {
      setMessage('写真を読み込めませんでした。別の画像を選んでください。')
    } finally {
      setBusy(false)
    }
  }

  function currentRecord(goal: Goal) {
    const latest = data.goals.find(g => g.year === goal.year && g.id === goal.id)
    const base = opened
    if (!base || !latest || (['title','month','date','note','photo','bucketId'] as const)
      .some(field => latest[field] !== base[field])) {
      setEditError('別の端末で目標が変更されました。閉じて最新の内容を確認してください。')
      return
    }
    return latest
  }

  function toggle(g:Goal) {
    if (waiting) return
    if (g.date) {
      if (confirm('達成日・写真・感想を削除して未達成に戻しますか？')) {
        update({ ...g, date: undefined, note: undefined, photo: undefined }, () => discardRecord(g))
      }
    } else {
      const date = new Date(now.getTime()-now.getTimezoneOffset()*60000).toISOString().slice(0,10)
      openRecord({ ...g, date })
    }
  }

  const editor = draft && !background && <dialog ref={el => { if (el && !el.open) el.showModal() }} onCancel={e => { e.preventDefault(); if (!waiting && !busy) closeRecord() }}>
      {waiting && <>
        <p role="status">{unsaved ? '保存中… このページを離れないでください。' : '保存中… 完了するまで下書きを保持します。'}</p>
        {!unsaved && <button type="button" onClick={() => setBackground(true)}>閉じて待つ</button>}
      </>}
      {conflicting.length > 0 && <section>
        <p role="alert">保存済みの内容と下書きが異なります（{conflicting.join('・')}）。どちらを使いますか？</p>
        <p>保存済みの目標名　{opened?.title}</p>
        <p>予定月　{months[opened?.month ?? 0]}</p>
        {opened?.date && <p>達成日　{opened.date}</p>}
        {opened?.note && <p>感想　{opened.note}</p>}
        {opened?.photo && <img src={opened.photo} alt="保存済みの写真"/>}
        {pendingRecord?.note && <p>下書きの感想　{pendingRecord.note}</p>}
        {pendingRecord?.photo && <img src={pendingRecord.photo} alt="下書きの写真"/>}
        <button type="button" onClick={() => setConflicting([])}>下書きを使って編集</button>
        <button type="button" onClick={() => discardRecord(draft)}>下書きを破棄して閉じる</button>
        <button type="button" onClick={() => setDraft(undefined)}>あとで確認</button>
      </section>}
      <form inert={waiting || conflicting.length > 0} onSubmit={e => {
        e.preventDefault()
        const title = draft.title.trim()
        if (!title || waiting || busy || conflicting.length) return
        const latest = currentRecord(draft)
        if (!latest) return
        if (cloud) editRecord(draft)
        update({ ...draft, title, position: latest.position }, () => {
          if (pendingRecord) {
            editRecord({...draft,title})
            setDraft(undefined)
          } else discardRecord(draft)
        })
      }}>
        <h3>{draft.date !== undefined ? '達成の記録' : '予定を編集'}</h3>
        {pendingRecord && <small>達成記録の下書きがあります。予定を保存しても未達成のままです。チェックボタンから記録を再開できます。</small>}
        <label>やりたいこと<input required maxLength={150} value={draft.title} onChange={e => editRecord({...draft,title:e.target.value})}/></label>
        {life && <label>予定月<select value={draft.month} onChange={e => editRecord({...draft,month:Number(e.target.value)})}>
          {months.map((m,i) => <option key={m} value={i}>{m}</option>)}
        </select></label>}
        {draft.date !== undefined && <>
          <label>達成日<input required type="date" value={draft.date} onChange={e => editRecord({...draft,date:e.target.value})}/></label>
          <label>感想<textarea value={draft.note ?? ''} onChange={e => editRecord({...draft,note:e.target.value})}/></label>
          <label>写真<input type="file" accept="image/*" disabled={busy} onChange={e => { const file=e.target.files?.[0]; e.target.value=''; if(file) void attach(file) }}/></label>
          {draft.photo && <><img src={draft.photo} alt="写真のプレビュー"/><button type="button" onClick={() => editRecord({...draft,photo:undefined})}>写真を外す</button></>}
        </>}
        {recordFailure && <p role="alert">{recordFailure}</p>}
        {editError ? <p role="alert">{editError}</p> : <small>閉じても下書きはこのブラウザに残ります。</small>}
        {message && <p role="alert">{message}</p>}
        <button type="button" disabled={busy} onClick={() => {
          if (!pendingRecord || confirm('達成記録の下書きも破棄しますか？')) discardRecord(draft)
        }}>下書きを破棄</button>
        <div>
          <button type="button" onClick={() => { if (currentRecord(draft) && confirm('この項目を削除しますか？')) {
            save(data.goals.filter(g => g.year !== draft.year || g.id !== draft.id), false, () => discardRecord(draft))
          } }}>削除</button>
          <button type="button" disabled={busy} onClick={closeRecord}>閉じる</button>
          <button className="primary" disabled={busy}>保存</button>
        </div>
      </form>
    </dialog>

  if (!cloud && importing) return <main className="annual">
    <p role="status">取り込み途中の目標があります。取り込みを始めたアカウントでログインしてください。</p>
    {login}
    <button onClick={() => window.location.reload()}>取り込み完了後に再読み込み</button>
  </main>
  if (life) {
    const planned = new Set(data.goals.flatMap(g => g.year === current && g.bucketId ? [g.bucketId] : []))
    return <>
      {message && <p role="alert">{message}</p>}
      {waiting && !editor && <p role="status">保存中…</p>}
      {editor && <div className="annual">{editor}</div>}
      {life({ edit:openRecord, toggle, annual:data.goals, planned, plan: item => {
        if (planned.has(item.id)) return false
        const saved = save([...data.goals, {
          id:'life-' + item.id, bucketId:item.id, year:current, month:0, title:item.title,
        }])
        if (saved) {
          changeYear(current)
          setReview(false)
          setFilter(-1)
          setSharing(undefined)
        }
        return saved
      } })}
    </>
  }

  return <main className="annual">
    <div inert={waiting} className="year-switch">
      {[-1,1].map(step => <button key={step} aria-label={step < 0 ? '前年' : '翌年'}
        disabled={year + step < 1000 || year + step > 9999}
        onClick={() => { changeYear(year+step); setFilter(-1); setMessage('') }}>
        {step < 0 ? '‹' : '›'}</button>)}
      <h2>{year}年のやりたいこと</h2>
    </div>
    <section className="annual-summary">
      <div><strong>{percent}%</strong>　{done.length} / {goals.length} 件達成</div>
      <span>{year < current ? '終了' : year === current ? '残り ' + days + ' 日' : '全 ' + days + ' 日'}</span>
      <progress value={percent} max="100" aria-label="年間達成率"/>
    </section>
    <nav inert={waiting}>
      <button aria-pressed={!review} onClick={() => setReview(false)}>リスト</button>
      <button aria-pressed={review} onClick={() => setReview(true)}>振り返り</button>
      {goals.length > 0 && <button onClick={() => setSharing(goals.map(g => g.title))}>目標をシェア</button>}
    </nav>
    {sharing && <GoalShare year={year} titles={sharing} onClose={() => { setSharing(undefined); setShowLogin(true) }} />}
    {login && showLogin && !sharing && <section className="annual-summary">
      <p>Googleでログイン後、取り込むと目標や写真を他の端末でも確認できます。</p>
      {login}
      <button onClick={() => setShowLogin(false)}>あとで</button>
    </section>}
    {review && <section className="review-period">
      <div>
        <button aria-pressed={!month} onClick={() => setMonth(0)}>年間</button>
        <button onClick={() => recent(0)}>今月</button>
        <button onClick={() => recent(-1)}>先月</button>
        <select aria-label="振り返る月" value={month} onChange={e => setMonth(Number(e.target.value))}>
          {months.map((m,i) => <option key={i} value={i}>{i ? year+'年'+m : year+'年全体'}</option>)}
        </select>
      </div>
      <ReviewImage heading={year+'年'+(month ? months[month] : '')+'の振り返り'}
        count={records.length} total={month ? undefined : goals.length}
        titles={records.map(g => g.title)}/>
      <h3>{month ? months[month]+'に達成したこと' : '年間の達成記録'} · {records.length}件</h3>
    </section>}
    {!review && <>
      {waiting && !editor && <p role="status">{unsaved ? '保存中… このページを離れないでください。' : '保存中… 完了するまで下書きを保持します。'}</p>}
      <form className="annual-add" inert={waiting} onSubmit={e => {
        e.preventDefault()
        if (!titles.length || tooLong || waiting) return
        setMessage('')
        const month = plannedMonth
        const additions = titles.map(title => ({ title, month, year, id: crypto.randomUUID() }))
        const field = e.currentTarget.querySelector('input')
        save([...data.goals, ...additions], false, () => {
          if (!goals.length) setSharing(titles)
          try {
            const latest = localStorage.getItem(prefix+year)
            if (latest && latest !== JSON.stringify({rows:entry,month})) {
              setInput(readEntry(year))
              setDraftError('')
              setMessage('追加しました。別の下書きが残っているため、入力欄に表示しました。')
            } else {
              changeEntry([''])
            }
          } catch {
            setInput({rows:[''],month})
            setDraftError('追加しましたが、下書きを確認できませんでした。')
          }
          if (goals.length) field?.focus()
          if (filter !== month) setFilter(-1)
        }, setMessage)
      }}>
        <GoalInputs rows={entry} change={changeEntry}/>
        {draftError ? <small role="alert">{draftError}</small> : titles.length > 0 && <small>このブラウザに下書き保存済み</small>}
        <select name="month" aria-label="予定月" value={plannedMonth} onChange={e => changeEntry(entry,Number(e.target.value))}>
          {months.map((m,i) => <option key={m} value={i}>{m}</option>)}
        </select>
        <button className="primary" disabled={!titles.length || tooLong}>{titles.length > 1 ? titles.length+'件追加' : '追加'}</button>
      </form>
      <div inert={waiting} className="months">{['すべて', ...months].map((m,i) =>
        <button key={m} aria-pressed={filter === i-1} onClick={() => { setFilter(i-1); changeEntry(entry,Math.max(i-1,0)) }}>{m}</button>)}</div>
    </>}
    {message && <p role="alert">{message}</p>}
    {!visible.length && <p className="annual-empty">{review ? '達成したことがここに並びます。' : filter < 0 ? 'まずは、今年やりたいことをひとつ。' : 'この月の予定はまだありません。'}</p>}
    {!review && <ReorderList items={visible} save={ordered => {
      const slots = new Set(visible)
      let index = 0
      const positions = new Map(goals.map((goal,i) => [slots.has(goal) ? ordered[index++] : goal,i]))
      return save(data.goals.map(goal => {
        const position = positions.get(goal)
        return position === undefined || position === goal.position ? goal : { ...goal, position }
      }), true)
    }}/>}
    {visible.map(g => <article key={g.year + g.id}>
      <button className="check" aria-label={g.title + (g.date ? 'の達成を取り消す' : 'を達成')} onClick={() => toggle(g)}>{g.date ? '✓' : ''}</button>
      <button className="entry" onClick={() => openRecord(g)}>
        <b>{g.title}</b>
        {g.bucketId && <small>人生リストから</small>}
        {g.date && <small>{g.date} 達成</small>}
        {review && g.note && <p>{g.note}</p>}
      </button>
      {g.photo && <button className="thumb" onClick={() => openRecord(g)}><img src={g.photo} alt="達成写真"/></button>}
      <select aria-label={g.title + 'の予定月'} value={g.month} onChange={e => update({ ...g, month: Number(e.target.value) })}>
        {months.map((m,i) => <option key={m} value={i}>{m}</option>)}
      </select>
    </article>)}
    <footer>
      {pending.length > 0 && year < 9999 && <button onClick={() => {
        if (confirm('未達成の' + pending.length + '件を翌年にコピーしますか？ 元の予定は残ります。')) {
          save([...data.goals, ...pending.map(({position, ...g}) => ({ ...g, year: year+1 }))], false,
            () => setMessage((year+1) + '年に引き継ぎました。'))
        }
      }}>未達成の{pending.length}件を翌年に引き継ぐ</button>}
      <p>{cloud?.status ?? 'このブラウザに保存中。ログイン後に取り込むと、目標・感想・写真をGoogleアカウントに紐づけて同期します。'}</p>
    </footer>
    {editor}
  </main>
}
