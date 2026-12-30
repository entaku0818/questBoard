import { useContext, useEffect, useRef, useState } from 'react'
import { Theme } from './ThemePicker'

type Props = {
  heading: string
  titles: string[]
  count: number
  total?: number
  sample?: boolean
}

export default function ReviewImage({ heading, titles, count, total, sample }: Props) {
  const { color } = useContext(Theme)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [privateMode, hideTitles] = useState(false)
  const [image, setFile] = useState<{file:File; id:string}>()
  const [message, setMessage] = useState('')
  const lines = JSON.stringify(privateMode ? [] : titles.slice(0,4))

  const id = JSON.stringify([heading,lines,count,total,color])
  const file = image?.id === id ? image.file : undefined

  useEffect(() => {
    const surface = canvas.current
    if (!surface || typeof CanvasRenderingContext2D === 'undefined') return
    const ctx = surface.getContext('2d')
    if (!ctx) return
    let active = true
    const entries: string[] = JSON.parse(lines)
    const text = (value:string, x:number, y:number, size:number, ink=color, width=900) => {
      ctx.font = 'bold ' + size + 'px system-ui, sans-serif'
      ctx.fillStyle = ink
      const chars = Array.from(value)
      while (chars.length && ctx.measureText(chars.join('') + '…').width > width) chars.pop()
      ctx.fillText(chars.join('') + (chars.length < Array.from(value).length ? '…' : ''),x,y)
    }
    ctx.fillStyle = '#fffdfa'
    ctx.fillRect(0,0,1080,1080)
    ctx.fillStyle = color + '0e'
    ctx.fillRect(0,0,1080,1080)
    text('QuestBoard',70,94,40)
    text(sample ? 'SAMPLE' : 'MY JOURNAL',769,90,30)
    text(heading,70,208,58)
    text(String(count),62,398,185)
    const numberWidth = ctx.measureText(String(count)).width
    text(total === undefined ? '件達成' : '/ ' + total + ' 件達成',90+numberWidth,389,54)
    if (total) {
      ctx.fillStyle = color+'25'
      ctx.fillRect(70,449,940,12)
      ctx.fillStyle = color
      ctx.fillRect(70,449,940*count/total,12)
    }
    entries.forEach((entry,i) => {
      text('✓',74,550+i*78,42)
      text(entry,144,550+i*78,42,'#243333',864)
    })
    // Layered landscape, drawn at export resolution in the selected palette.
    ctx.fillStyle = '#f6b958'
    ctx.beginPath()
    ctx.arc(845,918,86,0,Math.PI*2)
    ctx.fill()
    for (const [path,alpha] of [
      ['M0 866 Q180 768 431 924 T1080 848','40'],
      ['M0 984 Q220 839 437 972 C768 1076 811 790 1080 920','88'],
      ['M0 932 C339 1122 722 865 1080 1005','ff'],
    ]) {
      ctx.fillStyle = color+alpha
      ctx.fill(new Path2D(path+' L1080 1080 H0 Z'))
    }
    if (!sample) {
      surface.toBlob(blob => {
        if (active && blob) setFile({id, file:new File([blob],'QuestBoard-'+heading+'.png',{type:'image/png'})})
      },'image/png')
    }
    return () => { active = false }
  }, [heading, lines, count, total, color, sample, id])

  function download() {
    if (!file) return
    const url = URL.createObjectURL(file)
    const link = document.createElement('a')
    link.download = file.name
    link.href = url
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 30000)
  }

  async function share() {
    if (!file) return
    setMessage('')
    try {
      if (navigator.canShare?.({files:[file]})) {
        await navigator.share({files:[file]})
      } else {
        download()
        setMessage('このブラウザでは画像を保存してから共有してください。')
      }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setMessage('共有できませんでした。PNGを保存してお使いください。')
    }
  }

  return <div className="review-image">
    <canvas width="1080" height="1080" ref={canvas} role="img"
      aria-label={heading + '、' + count + '件達成。' + JSON.parse(lines).join('、')}/>
    {!sample && <>
      {titles.length > 0 && <label><input type="checkbox" checked={privateMode}
        onChange={e => { setFile(undefined); hideTitles(e.target.checked) }}/> 目標名を隠す</label>}
      <div>
        <button type="button" className="primary" disabled={!file} onClick={share}>画像でシェア</button>
        <button type="button" disabled={!file} onClick={download}>PNGを保存</button>
      </div>
      <small role="status">{message || 'プレビューの内容だけを画像にします。'}</small>
    </>}
  </div>
}
