import { useContext, useEffect, useRef, useState } from 'react'
import { Theme } from './ThemePicker'

type Props = {
  heading: string
  titles: string[]
  count: number
  total?: number
  sample?: boolean
  plan?: boolean
}

export default function ReviewImage({ heading, titles, count, total, sample, plan }: Props) {
  const { color } = useContext(Theme)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [privateMode, hideTitles] = useState(false)
  const [image, setFile] = useState<{file:File; id:string}>()
  const [message, setMessage] = useState('')
  const lines = JSON.stringify(privateMode ? [] : titles.slice(0,4))

  const id = JSON.stringify([heading,lines,count,total,color,plan])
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
    const sun = ctx.createLinearGradient(0,115,0,379)
    sun.addColorStop(0,'#ffd474')
    sun.addColorStop(1,'#ff9b44')
    for (const radius of [167,132]) {
      ctx.fillStyle = radius === 167 ? '#ffdf893d' : sun
      ctx.beginPath()
      ctx.arc(1000,247,radius,0,Math.PI*2)
      ctx.fill()
    }
    fill('M440 558Q720 360 799 350T1027 278T1210 201V630H440Z',color+'45')
    fill('M0 504Q200 426 426 499T811 423T1200 302V630H0Z',color+'70')
    fill('M0 571Q269 478 474 542C750 621 799 293 1034 292Q1102 292 1200 330V630H0Z',color+'b0')
    fill('M1034 292C866 343 1099 361 971 419S784 476 915 577L749 590C682 449 949 438 983 380S878 339 1034 292Z','#ffe1a4')
    stroke('M1034 292V193','#124f43',6)
    fill('M1037 195q19 -6 39 4t42 3l-12 22 9 18q-21 7 -42 -3t-36 -4Z','#d95537')
    for (const [x,y,scale] of [[1140,323,1.4],[1094,364,.92],[1188,286,2]]) {
      ctx.save()
      ctx.translate(x,y)
      ctx.scale(scale,scale)
      fill('M0 0l-10 23h5l-10 18h7l-13 22h18v10h6V63h18L8 41h7L5 23h5Z',color)
      ctx.restore()
    }
    fill('M0 494C244 427 460 650 800 558Q1007 505 1200 382V630H0Z',color)
    fill('M0 563Q189 500 424 567T807 592T1200 488V630H0Z','#001b2545')
    ctx.restore()
    stroke('M795 549q14 -3 24 9q4 -15 21 -20M850 503q9 -2 17 6q5 -10 14 -12M897 575q12 -4 18 5q6 -12 16 -11',color,4)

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
        if (active && blob) setFile({id, file:new File([blob],'QuestBoard-'+heading+'.png',{type:'image/png'})})
      },'image/png')
    }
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
    <canvas width="1080" height="1080" ref={canvas} role="img"
      aria-label={heading + '、' + count + (plan ? '件の目標。' : '件達成。') + JSON.parse(lines).join('、')}/>
    {!sample && <>
      {!plan && titles.length > 0 && <label><input type="checkbox" checked={privateMode}
        onChange={e => { setFile(undefined); hideTitles(e.target.checked) }}/> 目標名を隠す</label>}
      <div>
        <button type="button" className="primary" disabled={!file} onClick={share}>画像でシェア</button>
        <button type="button" disabled={!file} onClick={download}>PNGを保存</button>
      </div>
      <small role="status">{message || 'プレビューの内容だけを画像にします。'}</small>
    </>}
  </div>
}
