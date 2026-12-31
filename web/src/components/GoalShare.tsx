import { useContext, useState } from 'react'
import ReviewImage from './ReviewImage'
import { Theme } from './ThemePicker'

type Props = { year:number; titles:string[]; onClose?:()=>void }

export default function GoalShare({ year, titles, onClose }: Props) {
  const { color } = useContext(Theme)
  const [selected, setSelected] = useState(() => titles.slice(0,4).map((_,i) => i))
  const [message, setMessage] = useState('')
  const heading = year + '年のやりたいこと'
  const names = selected.map(i => {
    const chars = Array.from(titles[i])
    return chars.length > 14 ? chars.slice(0,13).join('') + '…' : titles[i]
  })
  const query = new URLSearchParams({ year:String(year), count:String(titles.length), color:color.slice(1) })
  names.forEach(name => query.append('goal',name))
  const url = new URL('/goals?' + query, window.location.origin).href

  async function send(copy:boolean) {
    try {
      if (!copy && navigator.share) {
        await navigator.share({title:heading,url})
      } else {
        await navigator.clipboard.writeText(url)
        setMessage('リンクをコピーしました')
      }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setMessage('下のリンクを選択してコピーしてください')
    }
  }

  const preview = <>
    <ReviewImage plan heading={heading} count={titles.length} titles={names}/>
    <details>
      <summary>載せる目標を選ぶ（{selected.length} / 4）</summary>
      {titles.map((title,i) => <label key={i}>
        <input type="checkbox" checked={selected.includes(i)} disabled={!selected.includes(i) && selected.length >= 4}
          onChange={e => {
            setSelected(e.target.checked ? [...selected,i] : selected.filter(n => n !== i))
            setMessage('')
          }}/> {title}
      </label>)}
    </details>
    <p>リンクを知っている人に、年・件数と画像に表示した目標名が伝わります。共有後の編集は反映されません。</p>
    <div className="link-buttons">
      <button className="primary" onClick={() => send(false)}>リンクでシェア</button>
      <button onClick={() => send(true)}>リンクをコピー</button>
    </div>
    <small role="status">{message}</small>
    {message.startsWith('下の') && <input readOnly value={url} onFocus={e=>e.target.select()}/>}
  </>

  if (!onClose) return <section className="goal-share">{preview}</section>
  return <dialog className="goal-share annual" aria-label="目標をシェア"
    ref={el => { if (el && !el.open) el.showModal() }} onCancel={onClose}>
    <header><h3>目標をシェア</h3><button onClick={onClose}>閉じる</button></header>
    {preview}
  </dialog>
}
