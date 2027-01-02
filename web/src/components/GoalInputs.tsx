import { useEffect, useRef, type Ref } from 'react'
import { flushSync } from 'react-dom'

export default function GoalInputs({ rows, change, limit = 150, firstRef, autoFocus = false }: {
  rows: string[]
  change: (rows: string[]) => void
  limit?: number
  firstRef?: Ref<HTMLInputElement>
  autoFocus?: boolean
}) {
  const group = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const viewport = window.visualViewport
    const container = group.current
    if (!viewport || !container) return
    let timer: number
    function revealInput() {
      window.clearTimeout(timer)
      // Wait for the keyboard animation and browser's own focus scrolling.
      timer = window.setTimeout(() => {
        const input = container?.querySelector<HTMLInputElement>('input:focus')
        if (!input || !viewport || viewport.scale !== 1 || window.innerHeight - viewport.height <= 120) return
        const field = input.getBoundingClientRect()
        const actions = container?.querySelector('.goal-input-actions')?.getBoundingClientRect()
        const last = !input.parentElement?.nextElementSibling?.classList.contains('goal-row')
        const bottom = last && actions && actions.bottom - field.top + 8 <= viewport.height
          ? actions.bottom : field.bottom
        // In landscape the IME suggestion strip can cover the bottom of the visual viewport.
        if (viewport.height < 120) {
          input.scrollIntoView({block:'start',behavior:'instant'})
          return
        }
        const visibleTop = viewport.offsetTop
        if (bottom + 8 > visibleTop + viewport.height || field.top < visibleTop + 4) {
          input.scrollIntoView({block:'center',behavior:'instant'})
        }
      }, 420)
    }
    viewport.addEventListener('resize', revealInput)
    container.addEventListener('focusin', revealInput)
    return () => {
      window.clearTimeout(timer)
      viewport.removeEventListener('resize', revealInput)
      container.removeEventListener('focusin', revealInput)
    }
  }, [])

  function focus(next: string[], index: number, caret?: number) {
    // Keep keyboard focus in the same user gesture on mobile.
    flushSync(() => change(next))
    const target = group.current?.querySelectorAll('input')[index]
    target?.focus()
    if (caret !== undefined) target?.setSelectionRange(caret, caret)
  }

  return <div className="goal-inputs" ref={group}>
    <small>改行で次の目標へ。複数行の貼り付けもできます。</small>
    {rows.map((title,i) => <div key={i} className="goal-row">
      <input ref={!i ? firstRef : undefined} autoFocus={!i && autoFocus}
        enterKeyHint="next" aria-label={'目標 ' + (i+1)} value={title}
        aria-invalid={title.trim().length > limit}
        placeholder={i === 0 ? '例）屋久島で星空を見る' : 'やりたいことを入力'}
        onChange={e => change(rows.map((t,j) => i === j ? e.target.value : t))}
        onKeyDown={e => {
          if (e.key !== 'Enter' || e.nativeEvent.isComposing || e.keyCode === 229) return
          e.preventDefault()
          const last = i === rows.length-1
          if (e.repeat || (last && !title.trim())) return
          focus(last ? [...rows,''] : rows, i+1)
        }}
        onPaste={e => {
          const text = e.clipboardData.getData('text/plain')
          if (!/[\r\n]/.test(text)) return
          e.preventDefault()
          const lines = text.split(/\r\n?|\n/).map(t => t.trim()).filter(Boolean)
          if (!lines.length) return
          const input = e.currentTarget
          lines[0] = title.slice(0,input.selectionStart ?? 0) + lines[0]
          const caret = lines[lines.length-1].length
          lines[lines.length-1] += title.slice(input.selectionEnd ?? title.length)
          const next = [...rows]
          next.splice(i,1,...lines)
          focus(next,i+lines.length-1,caret)
        }}/>
      {rows.length > 1 && <button type="button" aria-label={'目標 ' + (i+1) + ' を削除'}
        onClick={() => focus(rows.filter((_,j) => j !== i), Math.min(i, rows.length-2))}>×</button>}
    </div>)}
    {rows.some(t => t.trim().length > limit) && <small role="alert">目標は1件{limit}文字以内で入力してください。</small>}
    <div className="goal-input-actions">
      <button type="button" onClick={() => focus([...rows,''], rows.length)}>＋ 目標を追加</button>
      <button type="button" className="goal-input-done" onClick={() => {
        group.current?.querySelector<HTMLInputElement>('input:focus')?.blur()
      }}>入力完了</button>
    </div>
  </div>
}
