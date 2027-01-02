import { useContext, useEffect, useRef, useState } from 'react'
import { Theme } from './ThemePicker'

type Props = {
  heading: string
  titles: string[]
  count: number
  total?: number
  sample?: boolean
  plan?: boolean
  externalPrivacy?: boolean
}

export default function ReviewImage({ heading, titles, count, total, sample, plan, externalPrivacy }: Props) {
  const { color } = useContext(Theme)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [privateMode, hideTitles] = useState(false)
  const [image, setFile] = useState<{file:File; id:string}>()
  const [attempt, retry] = useState(0)
  const [failed, setFailed] = useState<string>()
  const [message, setMessage] = useState('')
  const lines = JSON.stringify(privateMode ? [] : titles.slice(0,4))

  const id = JSON.stringify([heading,lines,count,total,color,plan,attempt,sample])
  const file = failed !== id && image?.id === id ? image.file : undefined

  useEffect(() => {
    const surface = canvas.current
    if (!surface) return
    let active = true
    function fail() {
      if (active && !sample) setFailed(id)
    }
    async function draw(surface: HTMLCanvasElement) {
      if (typeof CanvasRenderingContext2D === 'undefined') throw new Error('Canvas unavailable')
      const ctx = surface.getContext('2d')
      if (!ctx) throw new Error('Canvas unavailable')
      const entries: string[] = JSON.parse(lines)
      const text = (value:string, x:number, y:number, size:number, ink=color, width=900) => {
        ctx.font = 'bold ' + size + 'px system-ui, sans-serif'
        ctx.fillStyle = ink
        const chars = Array.from(value)
        if (ctx.measureText(value).width > width) {
          while (chars.length && ctx.measureText(chars.join('') + '…').width > width) chars.pop()
        }
        ctx.fillText(chars.join('') + (chars.length < Array.from(value).length ? '…' : ''),x,y)
      }
      const fill = (path:string, ink:string) => {
        ctx.fillStyle = ink
        ctx.fill(new Path2D(path))
      }
      const stroke = (path:string, ink:string, width:number) => {
        ctx.strokeStyle = ink
        ctx.lineWidth = width
        ctx.lineCap = 'round'
        ctx.lineJoin = 'round'
        ctx.stroke(new Path2D(path))
      }
      const sky = ctx.createLinearGradient(0,0,0,900)
      sky.addColorStop(0,'#ffffff')
      sky.addColorStop(1,'#fff8e6')
      ctx.fillStyle = sky
      ctx.fillRect(0,0,1080,1080)
      const tint = ctx.createLinearGradient(0,0,0,860)
      tint.addColorStop(0,color+'12')
      tint.addColorStop(1,color+'00')
      ctx.fillStyle = tint
      ctx.fillRect(0,0,1080,1080)

      // Keep the OGP landscape in its original 1200 × 630 coordinates below the title.
      ctx.save()
      ctx.translate(0,513)
      ctx.scale(.9,.9)
      ctx.fillStyle = '#ffcd72'
      ctx.beginPath()
      ctx.arc(920,337,92,0,Math.PI*2)
      ctx.fill()
      fill('M0 496C260 436 420 567 715 461S1030 438 1200 443V630H0Z',color+'45')
      fill('M0 556C330 487 510 649 805 459Q950 370 1034 370Q1120 370 1200 406V630H0Z',color)
      stroke('M1034 370V258',color,6)
      fill('M1037 258L1108 281L1037 305Z','#d95537')
      ctx.restore()

      ctx.fillStyle = color
      ctx.beginPath()
      ctx.roundRect(72,68,60,60,18)
      ctx.fill()
      stroke('M87 98l11 11 20 -23','white',7)
      text('QuestBoard',150,115,48)
      if (sample) text('SAMPLE',857,109,30)
      text(heading,70,242,65,color,940)
      const digits = String(count)
      const size = Math.min(154, 740 / (digits.length + String(total ?? '').length + 2))
      text(digits,65,413,size)
      const numberWidth = ctx.measureText(digits).width
      text(plan ? '件の目標' : total === undefined ? '件達成' : '/ ' + total + ' 件達成',88+numberWidth,408,Math.min(50,size*.62))
      if (total) {
        text(Math.round(100*count/total)+'%',780,408,76,color,245)
        stroke('M79 460H1001',color+'24',16)
        if (count) stroke('M79 460H'+(79+922*count/total),color,16)
      }
      entries.forEach((entry,i) => {
        const y = (total ? 568 : 520)+i*77
        if (plan) text(String(i+1).padStart(2,'0'),74,y,36)
        else stroke('M79 '+(y-14)+'l10 10 20 -24',color,6)
        text(entry,135,y,40,'#243333',595)
      })
      if (!sample) {
        surface.toBlob(blob => {
          if (!active) return
          if (!blob || !blob.size) return fail()
          setFailed(undefined)
          setFile({id, file:new File([blob],'QuestBoard-'+heading+'.png',{type:'image/png'})})
        },'image/png')
      }
    }
    void draw(surface).catch(fail)
    return () => { active = false }
  }, [heading, lines, count, total, color, sample, plan, id])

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
    <canvas key={id} width="1080" height="1080" ref={canvas} role="img"
      aria-label={heading + '、' + count + (plan ? '件の目標。' : '件達成。') + JSON.parse(lines).join('、')}/>
    {!sample && <>
      {!plan && !externalPrivacy && titles.length > 0 && <label><input type="checkbox" checked={privateMode}
        onChange={e => { setFile(undefined); hideTitles(e.target.checked) }}/> 目標名を隠す</label>}
      <div>
        <button type="button" className="primary" disabled={!file} onClick={share}>画像でシェア</button>
        <button type="button" disabled={!file} onClick={download}>PNGを保存</button>
      </div>
      {failed === id ? <>
        <small role="alert">画像を作成できませんでした。ほかのタブを閉じてから再度お試しください。</small>
        <button type="button" onClick={() => { setMessage(''); retry(n => n+1) }}>画像を作り直す</button>
      </> : <small role="status">{!file ? '画像を作成中…' : message || 'プレビューの内容だけを画像にします。'}</small>}
    </>}
  </div>
}
