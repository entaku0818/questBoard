'use client'
import { useState, useEffect, useRef } from 'react'
import GoalInputs from './components/GoalInputs'
import ReorderList from './components/ReorderList'
import BoardLoading from './components/BoardLoading'
import LifeShare from './components/LifeShare'
import ShareCard from './components/ShareCard'
import StatsCard from './components/StatsCard'
import { auth, db } from './lib/firebase'
import { onAuthStateChanged, User } from 'firebase/auth'
import { doc, onSnapshot, runTransaction } from 'firebase/firestore'

type Status = '未着手' | '進行中' | '完了'
type Action = { id: string; text: string; done: boolean }
type BucketItem = {
  id: string
  title: string
  category: string
  deadline: string
  notes: string
  status: Status
  createdAt: string
  actions?: Action[]
  beforeAnnual?: Status
  beforeCheck?: Status
}
type CompletionBanner = { questName: string; count: number }

const STORAGE_KEY = 'questboard-bucket-list'

const CATEGORIES = ['旅行', '学習', '体験', '創作', '健康', 'その他']
const STATUSES = ['未着手', '進行中', '完了']

const GACHA_ITEMS: { title: string; category: string }[] = [
  { title: '富士山に登る', category: '体験' },
  { title: '海外一人旅をする', category: '旅行' },
  { title: 'フルマラソンを完走する', category: '健康' },
  { title: '自分のWebサービスをリリースする', category: '学習' },
  { title: '料理教室に通う', category: '体験' },
  { title: '外国語で日常会話をする', category: '学習' },
  { title: 'バンジージャンプをする', category: '体験' },
  { title: 'ダイビングのライセンスを取る', category: '体験' },
  { title: '小説を1冊書き上げる', category: '創作' },
  { title: 'オーロラを見る', category: '旅行' },
  { title: '自分でイラストを描いて展示する', category: '創作' },
  { title: '楽器を1曲弾けるようになる', category: '創作' },
  { title: '温泉地を10カ所以上めぐる', category: '旅行' },
  { title: '100冊本を読む', category: '学習' },
  { title: '肉体改造して6パックを作る', category: '健康' },
  { title: 'スカイダイビングをする', category: '体験' },
  { title: '自家製ワインを作る', category: '体験' },
  { title: '世界遺産を10カ所訪れる', category: '旅行' },
  { title: '人前でスピーチをする', category: '体験' },
  { title: '畑で野菜を育てる', category: '体験' },
  { title: 'ヨガインストラクターの資格を取る', category: '健康' },
  { title: '1ヶ月間SNSをやめる', category: '健康' },
  { title: 'キャンプで満天の星空を見る', category: '旅行' },
  { title: '手料理でコース料理を作る', category: '創作' },
  { title: '起業する', category: '学習' },
  { title: '映画を100本見る', category: '体験' },
  { title: '自転車で遠出する', category: '健康' },
  { title: '陶芸を体験する', category: '創作' },
  { title: '子どもの頃の夢をひとつ叶える', category: 'その他' },
  { title: '家族に手紙を書く', category: 'その他' },
  { title: 'ボランティア活動に参加する', category: 'その他' },
  { title: '写真集を作る', category: '創作' },
  { title: '友人と海外旅行に行く', category: '旅行' },
  { title: '朝5時に起きる生活を1ヶ月続ける', category: '健康' },
  { title: '自転車日本縦断に挑戦する', category: '体験' },
]

export default function BucketList({ planned, plan }: {
  planned?: Set<string>
  plan?: (item: BucketItem) => boolean
}) {
  const [items, setItems] = useState<BucketItem[]>([])
  const [user, setUser] = useState<User | null>(null)
  const [shareToken,setShareToken] = useState<string>()
  const [syncError,setSyncError] = useState('')
  const [loadedUid, setLoadedUid] = useState<string>()
  const [showStats, setShowStats] = useState(false)
  const [filterStatus, setFilterStatus] = useState('すべて')
  const [filterCategory, setFilterCategory] = useState('すべて')
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [form, setForm] = useState({
    title: '',
    category: 'その他',
    deadline: '',
    notes: '',
    status: '未着手',
  })
  const [showShareModal, setShowShareModal] = useState(false)
  const [userName, setUserName] = useState('あなた')
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [actionInputs, setActionInputs] = useState<Record<string, string>>({})
  const [onboarding, setOnboarding] = useState(false)
  const [tutorialStep, setTutorialStep] = useState<number | null>(null)
  const rapidField = useRef<HTMLInputElement>(null)
  const draftPrefix = 'questboard-life-draft:' + JSON.stringify(auth.currentUser?.uid ?? null) + ':'
  const [draftError,setDraftError] = useState('')
  const [rapidInput, setRapidInput] = useState(() => {
    try { return localStorage.getItem(draftPrefix+'rapid') ?? '' } catch { return '' }
  })
  function writeDraft(key:string, value:string, expected?:string) {
    try {
      if (expected !== undefined && localStorage.getItem(draftPrefix+key) !== expected) return
      if (value) localStorage.setItem(draftPrefix+key,value)
      else localStorage.removeItem(draftPrefix+key)
      setDraftError('')
    } catch { setDraftError('下書きを保存できません。ブラウザの保存設定や空き容量をご確認ください。') }
  }
  function changeRapid(text:string) {
    setRapidInput(text)
    writeDraft('rapid',text.trim() ? text : '')
  }
  const formKey = (id:string | null) => id === null ? 'new' : 'edit:'+id
  function openForm(id:string | null, initial:typeof form) {
    if (pendingDraft) return
    setEditingId(id)
    setShowForm(true)
    setDraftError('')
    try {
      const saved = JSON.parse(localStorage.getItem(draftPrefix+formKey(id)) ?? 'null')
      if (id === null && initial.title && saved?.title) {
        changeForm({...saved, title:saved.title+'\n'+initial.title})
      } else setForm(typeof saved?.title === 'string' ? saved : initial)
    } catch { setForm(initial) }
  }
  function changeForm(next:typeof form) {
    setForm(next)
    writeDraft(formKey(editingId), JSON.stringify(next))
  }
  const [completionBanner, setCompletionBanner] = useState<CompletionBanner | null>(null)
  const [gachaSuggestion, setGachaSuggestion] = useState<{ title: string; category: string } | null>(null)
  const bannerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // マウント後にlocalStorageから読み込み（hydration mismatch回避）
  useEffect(() => {
    try {
      const raw = auth.currentUser ? null : localStorage.getItem(STORAGE_KEY)
      if (raw) setItems(JSON.parse(raw))
    } catch { /* silent */ }
    const onboardingDone = localStorage.getItem('questboard-onboarding-done') === 'true'
    setOnboarding(!onboardingDone && !auth.currentUser && !localStorage.getItem(STORAGE_KEY))
    if (onboardingDone && localStorage.getItem('questboard-tutorial-done') !== 'true') {
      setTutorialStep(0)
    }
  }, [])

  // 認証状態を監視
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => setUser(u))
    return unsub
  }, [])

  // ログイン中はFirestoreをリアルタイム同期
  useEffect(() => {
    if (!user) return
    const ref = doc(db, 'users', user.uid)
    const unsub = onSnapshot(ref, {includeMetadataChanges:true}, (snap) => {
      if (snap.metadata.fromCache && !snap.exists()) return
      const data = snap.data()
      setItems(data?.bucketList ?? [])
      setLoadedUid(user.uid)
      setShareToken(snap.metadata.hasPendingWrites ? undefined : data?.lifeShare?.token)
    }, () => setSyncError('人生リストを読み込めません。再読み込みしてください。'))
    return unsub
  }, [user])

  const [pendingDraft, setPendingDraft] = useState<string | null>(null)
  const editingBase = useRef<BucketItem | undefined>(undefined)
  function saveItems(newItems: BucketItem[], draftKey?: string, onSaved?: () => void) {
    const base = new Map(items.map(item => [item.id, item]))
    const next = new Map(newItems.map(item => [item.id, item]))
    const conflict = new Error('別の端末で更新されました。最新の内容と下書きを確認してください。')
    const original = editingBase.current
    const editing = original && draftKey === formKey(original.id)
    const reordered = items.length === newItems.length && items.some((row,i) => row.id !== newItems[i].id)

    // Field order may differ between the local cache and the server.
    function fingerprint(row: BucketItem) {
      return JSON.stringify(row, (_, value) => value && typeof value === 'object' && !Array.isArray(value)
        ? Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]]))
        : value)
    }
    function merge(current: BucketItem[]) {
      const remote = new Map(current.map(item => [item.id, item]))
      if (editing && !base.has(original.id)) throw conflict
      // Only replace rows touched by this operation. Firestore may retry with a newer list.
      for (const [id, previous] of base) {
        const changed = next.get(id)
        if (changed === previous) continue
        const expected = editing && id === original.id ? original : previous
        const latest = remote.get(id)
        if (!latest || fingerprint(latest) !== fingerprint(expected)) throw conflict
        if (!changed) {
          remote.delete(id)
          continue
        }
        const updated = {...changed}
        if (updated.status !== '完了' || previous.status !== updated.status) {
          delete updated.beforeAnnual
          delete updated.beforeCheck
        }
        remote.set(id, updated)
      }
      for (const item of newItems) {
        if (base.has(item.id)) continue
        if (remote.has(item.id)) throw conflict
        remote.set(item.id, item)
      }
      if (!reordered) return [...remote.values()]
      if (current.length !== items.length || current.some((row,i) => row.id !== items[i].id)) throw conflict
      return newItems.map(item => remote.get(item.id)!)
    }

    const failed = (error: unknown) => {
      const message = error === conflict ? conflict.message : '保存できませんでした。通信状態や空き容量を確認して再試行してください。'
      if (draftKey) setPendingDraft(null)
      setDraftError(message)
      return false
    }
    const saved = () => {
      if (draftKey) {
        setPendingDraft(null)
        const submitted = draftKey.startsWith('action:') ? actionInputs[draftPrefix+draftKey]
          : draftKey === 'rapid' ? rapidInput : JSON.stringify(form)
        if (submitted !== undefined) writeDraft(draftKey, '', submitted)
      }
      onSaved?.()
      return true
    }
    try {
      if (!user) {
        const latest = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]')
        const result = merge(latest)
        localStorage.setItem(STORAGE_KEY, JSON.stringify(result))
        setItems(result)
        return saved()
      } else {
        if (draftKey) setPendingDraft(draftKey)
        const ref = doc(db, 'users', user.uid)
        return runTransaction(db, async tx => {
          const snapshot = await tx.get(ref)
          const bucketList = merge(snapshot.data()?.bucketList ?? [])
          tx.set(ref, {bucketList, updatedAt: Date.now()}, {merge:true})
        }).then(saved, failed)
      }
    } catch (error) { return failed(error) }
  }

  // Escキーでシェアカードモーダルを閉じる
  useEffect(() => {
    if (!showShareModal) return
    const handler = (e) => { if (e.key === 'Escape') setShowShareModal(false) }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [showShareModal])

  const resetForm = () => {
    setForm({ title: '', category: 'その他', deadline: '', notes: '', status: '未着手' })
    setEditingId(null)
  }

  const closeForm = () => { resetForm(); setShowForm(false) }

  // Escキーでフォームモーダルを閉じる
  useEffect(() => {
    if (!showForm) return
    const handler = (e) => { if (e.key === 'Escape') closeForm() }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [showForm])

  const splitTitles = (text: string) => text.split('\n').map(line => line.trim()).filter(Boolean)
  const titles = splitTitles(form.title)
  const rapidTitles = splitTitles(rapidInput)
  const tooLong = titles.some(title => title.length > 100)
  const rapidTooLong = rapidTitles.some(title => title.length > 100)

  const handleSubmit = (e) => {
    e.preventDefault()
    const trimmed = form.title.trim()
    if (!trimmed || tooLong || pendingDraft) return

    const element = e.currentTarget
    const keepAdding = e.nativeEvent.submitter?.value === 'continue'
    if (editingId !== null) {
      saveItems(items.map((item) =>
        item.id === editingId ? { ...item, ...form, title: trimmed, status: form.status as Status } : item
      ), formKey(editingId), closeForm)
      return
    }
    const additions = titles.map((title): BucketItem => ({
      ...form, title, id: crypto.randomUUID(),
      status: form.status as Status,
      createdAt: new Date().toISOString(),
    }))
    saveItems([...items, ...additions], 'new', () => {
      if (!keepAdding) return closeForm()
      const blank = { ...form, title: '', deadline: '', notes: '', status: '未着手' }
      setForm(blank)
      try {
        const other = localStorage.getItem(draftPrefix+'new')
        if (other && other !== JSON.stringify(form)) {
          const saved = JSON.parse(other)
          if (typeof saved?.title === 'string') {
            setForm({ ...blank, ...saved })
            setDraftError('追加しました。入力欄に別の下書きを復元しました。')
          }
        }
      } catch { setDraftError('追加しましたが、別の下書きを確認できませんでした。') }
      const focus = () => element.querySelector('input')?.focus()
      if (user) requestAnimationFrame(focus)
      else focus()
    })
  }

  const handleEdit = (item) => {
    editingBase.current = item
    openForm(item.id, {
      title: item.title,
      category: item.category,
      deadline: item.deadline || '',
      notes: item.notes || '',
      status: item.status,
    })
  }

  const handleDelete = (id) => {
    setDeletingId(id)
  }

  const confirmDelete = (id) => {
    saveItems(items.filter((item) => item.id !== id), undefined, () => {
      writeDraft(formKey(id),'')
      writeDraft('action:'+id,'')
    })
    setDeletingId(null)
  }

  const showToast = (msg) => {
    setToast(msg)
    setTimeout(() => setToast(null), 2500)
  }

  const showCompletionBanner = (questName, count) => {
    if (bannerTimerRef.current) clearTimeout(bannerTimerRef.current)
    setCompletionBanner({ questName, count })
    bannerTimerRef.current = setTimeout(() => setCompletionBanner(null), 6000)
  }

  const toggleStatus = (id) => {
    const item = items.find((i) => i.id === id)
    const next: Record<Status, Status> = { '未着手': '進行中', '進行中': '完了', '完了': '未着手' }
    const newStatus = next[item.status]
    const newItems = items.map((i) => i.id !== id ? i : { ...i, status: newStatus })
    saveItems(newItems, undefined, () => {
      if (filterStatus !== 'すべて' && filterStatus !== newStatus) {
        showToast(`「${item.title}」を「${newStatus}」に変更しました（フィルターにより非表示）`)
      }
      if (newStatus === '完了') {
        const newCount = items.filter((i) => i.status === '完了').length + 1
        showCompletionBanner(item.title, newCount)
      }
    })
  }

  // アクション（TODO）操作
  function toggleActions(id:string) {
    if (expandedId === id) { setExpandedId(null); return }
    setExpandedId(id)
    const key = draftPrefix+'action:'+id
    if (actionInputs[key] !== undefined) return
    try {
      const text = localStorage.getItem(key)
      if (text) setActionInputs(current => ({...current, [key]:text}))
    } catch { setDraftError('アクションの下書きを読み込めませんでした。') }
  }

  function addAction(itemId:string) {
    if (pendingDraft) return
    const draftKey = 'action:'+itemId
    const key = draftPrefix+draftKey
    const text = (actionInputs[key] || '').trim()
    if (!text) return
    const withAction = items.map((i) => i.id !== itemId ? i : {
      ...i,
      actions: [...(i.actions ?? []), { id: crypto.randomUUID(), text, done: false }],
    })
    // アクションが入ったら自動で「進行中」に
    const withStatus = withAction.map((i) => {
      if (i.id !== itemId || i.status !== '未着手') return i
      return { ...i, status: '進行中' as Status }
    })
    saveItems(withStatus, draftKey, () => {
      setActionInputs(current => current[key] === actionInputs[key] ? {...current, [key]: ''} : current)
    })
  }

  function toggleAction(itemId, actionId) {
    const updatedItems = items.map((i) => {
      if (i.id !== itemId) return i
      const actions = (i.actions ?? []).map((a) =>
        a.id !== actionId ? a : { ...a, done: !a.done }
      )
      const allDone = actions.length > 0 && actions.every((a) => a.done)
      return { ...i, actions, status: allDone ? '完了' as const : '進行中' as const }
    })
    saveItems(updatedItems, undefined, () => {
      const originalItem = items.find((i) => i.id === itemId)
      const updatedItem = updatedItems.find((i) => i.id === itemId)
      if (originalItem && updatedItem && originalItem.status !== '完了' && updatedItem.status === '完了') {
        const newCount = updatedItems.filter((i) => i.status === '完了').length
        showCompletionBanner(updatedItem.title, newCount)
      }
    })
  }

  function deleteAction(itemId, actionId) {
    saveItems(items.map((i) => i.id !== itemId ? i : {
      ...i,
      actions: (i.actions ?? []).filter((a) => a.id !== actionId),
    }))
  }

  const filtered = items.filter((item) => {
    const matchStatus = filterStatus === 'すべて' || item.status === filterStatus
    const matchCat = filterCategory === 'すべて' || item.category === filterCategory
    return matchStatus && matchCat
  })

  const completedCount = items.filter((i) => i.status === '完了').length
  const percent = items.length ? Math.round(completedCount * 100 / items.length) : 0

  function finishOnboarding() {
    localStorage.setItem('questboard-onboarding-done', 'true')
    setOnboarding(false)
    if (localStorage.getItem('questboard-tutorial-done') !== 'true') {
      setTutorialStep(0)
    }
  }

  function nextTutorialStep() {
    const TOTAL = 3
    if (tutorialStep === null) return
    if (tutorialStep + 1 >= TOTAL) {
      localStorage.setItem('questboard-tutorial-done', 'true')
      setTutorialStep(null)
    } else {
      setTutorialStep(tutorialStep + 1)
    }
  }

  function skipTutorial() {
    localStorage.setItem('questboard-tutorial-done', 'true')
    setTutorialStep(null)
  }

  function addRapidItem() {
    if (!rapidTitles.length || rapidTooLong) return
    const additions = rapidTitles.map((title): BucketItem => ({
      id: crypto.randomUUID(), title, category: 'その他', deadline: '', notes: '',
      status: '未着手', createdAt: new Date().toISOString(),
    }))
    saveItems([...items, ...additions], 'rapid', () => {
      setRapidInput('')
      rapidField.current?.focus()
    })
  }

  if (syncError) return <p role="alert">{syncError}</p>
  if (auth.currentUser && loadedUid !== auth.currentUser.uid) return <BoardLoading message="人生リストを同期中…"/>

  if (onboarding) {
    return (
      <div className="onboarding">
        <div className="onboarding__inner">
          <div className="onboarding__hero">
            <h1 className="onboarding__title">死ぬまでにやりたいこと<br />100個書いてみよう</h1>
            <p className="onboarding__sub">
              細かいことは後で決めればいい。<br />まず思いつくままに書き出してみよう。
            </p>
          </div>

          <div className="onboarding__counter">
            <span className="onboarding__count-num">{items.length}</span>
            <span className="onboarding__count-label"> / 100</span>
          </div>

          <div className="onboarding__bar-wrap">
            <div
              className="onboarding__bar"
              style={{ width: `${Math.min((items.length / 100) * 100, 100)}%` }}
            />
          </div>

          <div className="onboarding__input-wrap">
            <GoalInputs rows={rapidInput.split('\n')} change={rows => changeRapid(rows.join('\n'))}
              limit={100} firstRef={rapidField} autoFocus/>
            <button className="onboarding__add-btn" disabled={!!pendingDraft || !rapidTitles.length || rapidTooLong} onClick={addRapidItem}>
              {rapidTitles.length > 1 ? rapidTitles.length+'件追加' : '追加'}
            </button>
          </div>


          {draftError && <p role="alert">{draftError}</p>}
          {items.length > 0 && (
            <ul className="onboarding__list">
              {[...items].reverse().slice(0, 10).map((item) => (
                <li key={item.id} className="onboarding__list-item">
                  <span>⬜</span> {item.title}
                </li>
              ))}
              {items.length > 10 && (
                <li className="onboarding__list-more">他 {items.length - 10} 件</li>
              )}
            </ul>
          )}

          <button
            className="onboarding__done-btn"
            onClick={finishOnboarding}
            disabled={items.length === 0}
          >
            {items.length >= 100
              ? '🏆 100個達成！リストを見る'
              : items.length > 0
              ? `${items.length}個書いた — リストへ進む →`
              : 'まず1つ書いてみよう'}
          </button>
          {items.length > 0 && items.length < 100 && (
            <p className="onboarding__encourage">
              あと{100 - items.length}個！思いついたものをどんどん書こう
            </p>
          )}
        </div>
      </div>
    )
  }

  const TUTORIAL_STEPS = [
    {
      emoji: '👆',
      title: 'アイテムをタップ',
      body: 'リストのアイテムをタップすると詳細が開きます。ステータスを「進行中」→「完了」と変えて達成を記録しよう！',
    },
    {
      emoji: '🎲',
      title: 'ガチャでアイデアをゲット',
      body: '「ガチャ」ボタンでやりたいことのアイデアをランダム提案。思いつかないときに使ってみよう！',
    },
    {
      emoji: '🎴',
      title: 'シェアカードでSNSに投稿',
      body: '「シェアカード」でX・LINEにシェアできます。達成したら友達に自慢しよう！',
    },
  ]

  return (
    <div className="bucket-list">
      {tutorialStep !== null && (
        <div className="tutorial-overlay" onClick={nextTutorialStep}>
          <div className="tutorial-card" onClick={(e) => e.stopPropagation()}>
            <div className="tutorial-steps">
              {TUTORIAL_STEPS.map((_, i) => (
                <div key={i} className={`tutorial-dot${i === tutorialStep ? ' tutorial-dot--active' : ''}`} />
              ))}
            </div>
            <div className="tutorial-emoji">{TUTORIAL_STEPS[tutorialStep].emoji}</div>
            <h3 className="tutorial-title">{TUTORIAL_STEPS[tutorialStep].title}</h3>
            <p className="tutorial-body">{TUTORIAL_STEPS[tutorialStep].body}</p>
            <div className="tutorial-actions">
              <button className="tutorial-skip" onClick={skipTutorial}>スキップ</button>
              <button className="tutorial-next" onClick={nextTutorialStep}>
                {tutorialStep + 1 >= TUTORIAL_STEPS.length ? '始めよう 🚀' : '次へ →'}
              </button>
            </div>
          </div>
        </div>
      )}
      {toast && <div className="bucket-toast">{toast}</div>}
      {completionBanner && (
        <div className="completion-banner">
          <span className="completion-banner__text">
            {completionBanner.count >= 10
              ? `${completionBanner.count}個達成！シェアカードを更新しよう`
              : `「${completionBanner.questName}」を達成！✨ シェアしますか？`}
          </span>
          <button
            className="btn btn--primary completion-banner__cta"
            onClick={() => { setShowShareModal(true); setCompletionBanner(null) }}
          >
            シェアカードを見る
          </button>
          <a
            className="btn btn--x-share completion-banner__cta"
            href={`https://twitter.com/intent/tweet?text=${encodeURIComponent('クエスト達成！')}&url=${encodeURIComponent('https://myquestboard.entaku.app')}`}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setCompletionBanner(null)}
          >
            Xでシェア
          </a>
          <button className="completion-banner__close" onClick={() => setCompletionBanner(null)}>✕</button>
        </div>
      )}
      <h2>人生でやりたいこと</h2>
      <section className="annual-summary">
        <div><strong>{percent}%</strong>　{completedCount} / {items.length} 件達成</div>
        <span>進行中 {items.filter(item => item.status === '進行中').length} 件</span>
        <progress value={percent} max="100" aria-label="人生リストの達成率" />
      </section>

      <div className="bucket-list__filters">
        <div className="bucket-list__filter-left">
          <div className="bucket-list__filter-tabs">
            {['すべて', ...STATUSES].map((s) => (
              <button
                key={s}
                className={`btn btn--filter${filterStatus === s ? ' btn--active' : ''}`}
                aria-pressed={filterStatus === s}
                onClick={() => setFilterStatus(s)}
              >
                {s}
              </button>
            ))}
          </div>
          <select aria-label="カテゴリ" value={filterCategory} onChange={(e) => setFilterCategory(e.target.value)}>
            <option value="すべて">全カテゴリ</option>
            {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </div>
        <div className="bucket-list__filter-actions">
          <button className="btn btn--primary" onClick={() => openForm(null,{title:'',category:'その他',deadline:'',notes:'',status:'未着手'})}>
            ＋ 追加
          </button>
          <button className="btn btn--gacha" onClick={() => {
            const unused = GACHA_ITEMS.filter(g => !items.some(i => i.title === g.title))
            const pool = unused.length > 0 ? unused : GACHA_ITEMS
            setGachaSuggestion(pool[Math.floor(Math.random() * pool.length)])
          }}>
            ガチャ
          </button>
          <button className="btn" onClick={() => setShowShareModal(true)}>
            シェアカード
          </button>
          <button className="btn" onClick={() => setShowStats((v) => !v)}>
            グラフ
          </button>
          {user && loadedUid === user.uid && <LifeShare uid={user.uid} items={items} token={shareToken}/>}
        </div>
      </div>

      {showStats && <StatsCard items={items} />}

      {gachaSuggestion && (
        <div className="gacha-suggestion">
          <span className="gacha-suggestion__label">こんなのどう？</span>
          <span className="gacha-suggestion__title">{gachaSuggestion.title}</span>
          <span className="gacha-suggestion__category">{gachaSuggestion.category}</span>
          <button className="btn btn--primary btn--sm" onClick={() => {
            openForm(null,{ title: gachaSuggestion.title, category: gachaSuggestion.category, deadline: '', notes: '', status: '未着手' })
            setGachaSuggestion(null)
          }}>追加する</button>
          <button className="btn btn--ghost btn--sm" onClick={() => {
            const unused = GACHA_ITEMS.filter(g => !items.some(i => i.title === g.title) && g.title !== gachaSuggestion.title)
            const pool = unused.length > 0 ? unused : GACHA_ITEMS.filter(g => g.title !== gachaSuggestion.title)
            setGachaSuggestion(pool[Math.floor(Math.random() * pool.length)])
          }}>もう一回</button>
          <a
            className="btn btn--x-share btn--sm"
            href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(`次のクエストは「${gachaSuggestion.title}」！ #QuestBoard`)}&url=${encodeURIComponent('https://myquestboard.entaku.app')}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            Xでシェア
          </a>
          <button className="btn btn--ghost btn--sm" onClick={() => setGachaSuggestion(null)}>✕</button>
        </div>
      )}

      {pendingDraft && !showForm && <p role="status">保存中…</p>}
      {!showForm && draftError && <p role="alert">{draftError}</p>}
      {showForm && (
        <div
          className="modal-overlay"
          onClick={(e) => { if (e.target === e.currentTarget) closeForm() }}
        >
          <div className="modal-content modal-content--form">
            <div className="modal-header">
              <h3>{editingId !== null ? '編集' : '新規追加'}</h3>
              <button className="modal-close-btn" onClick={closeForm} title="閉じる">✕</button>
            </div>
            {pendingDraft && <p role="status">保存中…</p>}
            <form inert={!!pendingDraft} className="bucket-list__form" onSubmit={handleSubmit}>
              {editingId !== null ? <input type="text" placeholder="タイトル *" value={form.title}
                onChange={e => changeForm({ ...form, title:e.target.value })} required maxLength={100} autoFocus/>
                : <GoalInputs rows={form.title.split('\n')} limit={100} autoFocus
                    change={rows => changeForm({ ...form, title:rows.join('\n') })}/>}
              {editingId === null && titles.length > 1 && <small>{titles.length}件に同じカテゴリ・期限・状態・メモを適用します。</small>}
              <select value={form.category} onChange={(e) => changeForm({ ...form, category: e.target.value })}>
                {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
              </select>
              <input
                type="date"
                value={form.deadline}
                onChange={(e) => changeForm({ ...form, deadline: e.target.value })}
              />
              <select value={form.status} onChange={(e) => changeForm({ ...form, status: e.target.value })}>
                {STATUSES.map((s) => <option key={s}>{s}</option>)}
              </select>
              <textarea
                placeholder="メモ"
                value={form.notes}
                onChange={(e) => changeForm({ ...form, notes: e.target.value })}
                maxLength={500}
                rows={3}
              />
              {draftError ? <small role="alert">{draftError}</small> : <small>入力内容はこのブラウザに自動保存されます。</small>}
              <div className="bucket-list__form-actions">
                <button type="submit" className="btn btn--primary" disabled={!!pendingDraft || !titles.length || tooLong}>{titles.length > 1 ? titles.length+'件保存' : '保存'}</button>
                {editingId === null && <button type="submit" value="continue" disabled={!!pendingDraft || !titles.length || tooLong} className="btn">保存して続ける</button>}
                <button type="button" className="btn" onClick={closeForm}>閉じる</button>
                <button type="button" className="btn" onClick={() => { writeDraft(formKey(editingId),''); closeForm() }}>
                  下書きを破棄
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {(!auth.currentUser || loadedUid === auth.currentUser.uid) && <ReorderList items={filtered} save={ordered => {
        const slots = new Set(filtered)
        let index = 0
        return saveItems(items.map(item => slots.has(item) ? ordered[index++] : item))
      }}/>}
      {filtered.length === 0 ? (
        <p className="bucket-list__empty">
          {items.length === 0 ? 'まだアイテムがありません。追加してみましょう！' : 'フィルター条件に一致するアイテムがありません。'}
        </p>
      ) : (
        <ul className="bucket-list__items">
          {filtered.map((item) => (
            <li key={item.id} className={`bucket-list__item bucket-list__item--${item.status === '完了' ? 'done' : 'active'}`}>
              <div className="bucket-list__item-main">
                <button className="bucket-list__status-btn" onClick={() => toggleStatus(item.id)} aria-label={item.title + "のステータスを変更"} title="ステータスを変更">
                  {item.status === '完了' ? '✓' : item.status === '進行中' ? '◐' : ''}
                </button>
                <div className="bucket-list__item-body" onClick={() => toggleActions(item.id)} style={{ cursor: 'pointer' }}>
                  <span className="bucket-list__item-title" style={item.status === '完了' ? { textDecoration: 'line-through' } : undefined}>{item.title}</span>
                  <div className="bucket-list__item-meta">
                    <span className="bucket-list__tag">{item.category}</span>
                    <span className={`bucket-list__tag bucket-list__tag--status-${item.status === '完了' ? 'done' : item.status === '進行中' ? 'wip' : 'todo'}`}>
                      {item.status}
                    </span>
                    {plan && (!auth.currentUser || loadedUid === auth.currentUser.uid) && (planned?.has(item.id)
                      ? <span className="bucket-list__tag">今年の目標に追加済み</span>
                      : item.status !== '完了' && <button type="button" className="life-plan"
                          aria-label={item.title + 'を今年やる'} onClick={e => {
                            e.stopPropagation()
                            if (plan(item)) showToast('年間ボードに追加しました。予定月は年間ボードで選べます。')
                          }}>＋ 今年やる</button>)}
                    {item.deadline && <span className="bucket-list__deadline">{item.deadline}</span>}
                    {(item.actions ?? []).length > 0 && (
                      <span className="bucket-list__action-badge">
                        ⚡ {(item.actions ?? []).filter((a) => a.done).length}/{(item.actions ?? []).length}
                      </span>
                    )}
                  </div>
                </div>
                <div className="bucket-list__item-actions">
                  <button className="btn btn--icon" onClick={() => toggleActions(item.id)} aria-expanded={expandedId === item.id} aria-label={item.title + "のアクション"} title="アクションを見る">
                    {expandedId === item.id ? '−' : '＋'}
                  </button>
                  <button className="btn btn--icon" onClick={() => handleEdit(item)} title="編集">編集</button>
                  {deletingId === item.id ? (
                    <span className="bucket-delete-confirm">
                      <button className="delete-confirm-yes" onClick={() => confirmDelete(item.id)}>削除</button>
                      <button className="delete-confirm-no" onClick={() => setDeletingId(null)}>戻る</button>
                    </span>
                  ) : (
                    <button className="btn btn--icon" onClick={() => handleDelete(item.id)} title="削除">削除</button>
                  )}
                </div>
              </div>

              {expandedId === item.id && (
                <div className="bucket-list__actions-panel">
                  <ul className="bucket-list__action-list">
                    {(item.actions ?? []).map((action) => (
                      <li key={action.id} className={`bucket-list__action-item ${action.done ? 'done' : ''}`}>
                        <button className="action-check-btn" aria-label={action.text} aria-pressed={action.done} onClick={() => toggleAction(item.id, action.id)}>
                          {action.done ? '☑' : '☐'}
                        </button>
                        <span className="action-text">{action.text}</span>
                        <button className="action-delete-btn" aria-label={action.text + "を削除"} onClick={() => deleteAction(item.id, action.id)}>×</button>
                      </li>
                    ))}
                  </ul>
                  <div className="bucket-list__action-input">
                    <input
                      type="text"
                      placeholder="アクションを追加... (Enter)"
                      aria-label={item.title + "にアクションを追加"}
                      disabled={pendingDraft === 'action:'+item.id}
                      enterKeyHint="done"
                      value={actionInputs[draftPrefix+'action:'+item.id] ?? ''}
                      onChange={e => {
                        const text = e.target.value
                        setActionInputs(current => ({...current, [draftPrefix+'action:'+item.id]:text}))
                        writeDraft('action:'+item.id, text)
                      }}
                      onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && e.keyCode !== 229 && addAction(item.id)}
                      maxLength={100}
                    />
                    <button disabled={!!pendingDraft} onClick={() => addAction(item.id)}>
                      {pendingDraft === 'action:'+item.id ? '保存中…' : '追加'}
                    </button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {/* シェアカードモーダル */}
      {showShareModal && (
        <div
          className="modal-overlay"
          onClick={(e) => { if (e.target === e.currentTarget) setShowShareModal(false) }}
        >
          <div className="modal-content">
            <div className="modal-header">
              <h3>シェアカード</h3>
              <button className="modal-close-btn" onClick={() => setShowShareModal(false)} title="閉じる">✕</button>
            </div>
            <div className="modal-settings">
              <label>
                表示名
                <input
                  type="text"
                  value={userName}
                  onChange={(e) => setUserName(e.target.value)}
                  maxLength={20}
                  placeholder="あなたの名前"
                />
              </label>
            </div>
            <ShareCard
              userName={userName || 'あなた'}
              items={items}
              completedCount={completedCount}
            />
          </div>
        </div>
      )}
    </div>
  )
}
