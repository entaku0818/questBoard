import { useRef, useState } from 'react'

type Item = { id: string; title: string }

export default function ReorderList<T extends Item>({ items, save }: {
  items: T[]
  save: (next: T[]) => boolean | Promise<boolean>
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [order, setOrder] = useState<string[]>([])
  const [drag, setDrag] = useState<{id:string; target:number}>()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(false)
  const lookup = new Map(items.map(item => [item.id,item]))
  const changed = order.length !== items.length || order.some(id => !lookup.has(id))

  function move(from:number, to:number) {
    if (from === to || to < 0 || to >= order.length) return
    const next = [...order]
    next.splice(to,0,...next.splice(from,1))
    setOrder(next)
  }

  if (items.length < 2 && !order.length) return null
  return <div className="sort-panel">
    <button type="button" aria-haspopup="dialog" onClick={() => {
      setOrder(items.map(item => item.id))
      setError(false)
      dialog.current?.showModal()
    }}>↕ 並べ替え</button>
    <dialog onCancel={e => { if (saving) e.preventDefault() }} ref={dialog} aria-label="目標の並べ替え" onClose={() => { setOrder([]); setDrag(undefined) }}>
      <div className="sort-content" aria-busy={saving} inert={saving}>
        <strong>並べ替え</strong>
        <p>左のつまみをドラッグするか、矢印で移動できます。</p>
        {changed && order.length > 0 ? <p role="alert">一覧が変わりました。開き直してください。</p> :
          <ol>{order.map((id,i) => {
            const title = lookup.get(id)!.title
            return <li key={id} data-moving={drag?.id === id}
              data-drop={drag && drag.target === i && drag.id !== id ? (i < order.indexOf(drag.id) ? 'before' : 'after') : undefined}>
              <span className="sort-grip" aria-hidden="true"
                onPointerDown={e => {
                  if (!e.isPrimary || e.button !== 0) return
                  e.currentTarget.setPointerCapture(e.pointerId)
                  setDrag({id,target:i})
                }}
                onPointerMove={e => {
                  if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
                  const list = e.currentTarget.closest('ol')!
                  const rect = list.getBoundingClientRect()
                  if (e.clientY < rect.top + 28) list.scrollTop -= 12
                  if (e.clientY > rect.bottom - 28) list.scrollTop += 12
                  const target = Array.from(list.children).findIndex(row => row.getBoundingClientRect().bottom > e.clientY)
                  setDrag({id,target:target < 0 ? order.length-1 : target})
                }}
                onPointerUp={() => { if (drag?.id === id) move(i,drag.target); setDrag(undefined) }}
                onLostPointerCapture={() => setDrag(undefined)}>⠿</span>
              <span>{title}</span>
              <button aria-label={title+'を上へ'} disabled={!i} onClick={() => move(i,i-1)}>↑</button>
              <button aria-label={title+'を下へ'} disabled={i === order.length-1} onClick={() => move(i,i+1)}>↓</button>
            </li>
          })}</ol>}
        {error && <p role="alert">保存できませんでした。ページを再読み込みしてください。</p>}
        <div className="sort-actions">
          <button onClick={() => dialog.current?.close()}>キャンセル</button>
          <button disabled={changed || saving} onClick={async () => {
            setSaving(true)
            try {
              const result = save(order.map(id => lookup.get(id)!))
              if (typeof result === 'boolean' ? result : await result) dialog.current?.close()
              else setError(true)
            } catch { setError(true) }
            finally { setSaving(false) }
          }}>{saving ? '保存中…' : '順番を保存'}</button>
        </div>
      </div>
    </dialog>
  </div>
}
