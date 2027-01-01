import { useState } from 'react'
import { doc, setDoc } from 'firebase/firestore'
import { auth, db } from '../lib/firebase'

type Entry = { id:string; title:string; category:string; status:string }

export default function LifeShare({uid,items,token}:{uid:string; items:Entry[]; token?:string}) {
  const [open,setOpen] = useState(false)
  const [selected,setSelected] = useState<string[]>([])
  const [busy,setBusy] = useState(false)
  const [message,setMessage] = useState('')
  const chosen = items.filter(item => selected.includes(item.id))
  const url = token && typeof window !== 'undefined' ? window.location.origin+'/share/'+token : ''

  async function publish() {
    if (auth.currentUser?.uid !== uid || busy) return
    setBusy(true)
    setMessage('')
    try {
      const lifeShare = token ? null : {
        token:'v1-'+crypto.randomUUID(),
        items:chosen.map(({title,category,status}) => ({title,category,status})),
      }
      await setDoc(doc(db,'users',uid), {lifeShare}, {merge:true})
      setMessage(token ? '共有を停止しました。' : 'リンクを作成しました。')
      setSelected([])
    } catch { setMessage('共有設定を保存できませんでした。接続を確認してください。') }
    finally { setBusy(false) }
  }

  return <>
    <button className="btn" onClick={() => { setOpen(true); setMessage(''); setSelected([]) }}>{token ? '共有中' : '共有'}</button>
    {open && <dialog className="life-share" aria-label="人生リストの共有"
      ref={el => { if (el && !el.open) el.showModal() }} onCancel={() => setOpen(false)}>
      <h3>人生リストの共有</h3>
      {token ? <>
        <p>リンクを知っている人は作成時の内容を閲覧できます。内容を変更するには共有を停止し、リンクを作り直してください。</p>
        <input readOnly aria-label="共有リンク" value={url} onFocus={e => e.target.select()}/>
        <button className="btn btn--primary" disabled={busy} onClick={async () => {
          try { await navigator.clipboard.writeText(url); setMessage('コピーしました。') }
          catch { setMessage('リンクを長押ししてコピーしてください。') }
        }}>リンクをコピー</button>
      </> : <>
        <p>リンクを知っている人に、選んだ目標の名前・カテゴリ・状態を公開します。あとからの変更は反映されません。</p>
        <div>{items.map(item => <label key={item.id}>
          <input type="checkbox" disabled={busy} checked={selected.includes(item.id)}
            onChange={e => setSelected(e.target.checked ? [...selected,item.id] : selected.filter(id => id !== item.id))}/>
          {item.title}（{item.category}・{item.status}）
        </label>)}</div>
      </>}
      <button className="btn" disabled={busy || (!token && !chosen.length)} onClick={publish}>
        {busy ? '保存中…' : token ? '共有を停止' : chosen.length+'件のリンクを作成'}
      </button>
      {message && <p role="status">{message}</p>}
      <button className="btn" onClick={() => setOpen(false)}>閉じる</button>
    </dialog>}
  </>
}
