import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { ImageResponse } from 'next/og'

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url)
  const count = Number(searchParams.get('count'))
  const total = Number(searchParams.get('total'))
  const headers = { 'Cache-Control': 'public, max-age=86400' }
  const year = searchParams.get('year') ?? ''
  const color = searchParams.get('color') ?? ''
  if (searchParams.get('plan') === '1' && /^[1-9]\d{3}$/.test(year) &&
      Number.isInteger(count) && count > 0 && count <= 999999 && /^[a-f0-9]{6}$/.test(color)) {
    const bg = await readFile(join(process.cwd(), 'public/og-plan.png'), 'base64')
    return new ImageResponse(
      <div style={{ display:'flex', width:1200, height:630, alignItems:'flex-start',
        backgroundImage:'url(data:image/png;base64,'+bg+')', padding:'275px 0 0 80px' }}>
        <div style={{display:'flex',fontSize:count > 999 ? 48 : 58, fontWeight:700,
          padding:'14px 30px',background:'#'+color,color:'white',borderRadius:22}}>
          {year + '  /  ' + count + (count === 1 ? ' GOAL' : ' GOALS')}
        </div>
      </div>, {width:1200,height:630,headers})
  }
  if (!Number.isInteger(total) || total <= 0 || total > 999999 ||
      !Number.isInteger(count) || count < 0 || count > total) {
    const image = await readFile(join(process.cwd(), 'public/og-questboard.png'))
    return new Response(new Uint8Array(image), { headers: { ...headers, 'Content-Type': 'image/png' } })
  }

  const background = await readFile(join(process.cwd(), 'public/og-progress.png'), 'base64')
  const pct = Math.round(count / total * 100)
  return new ImageResponse(
    <div style={{
      display:'flex', flexDirection:'column', width:1200, height:630,
      backgroundImage:'url(data:image/png;base64,' + background + ')',
      padding:'245px 0 0 80px', color:'#104f40', fontWeight:700,
    }}>
      <div style={{ display:'flex', alignItems:'center', width:610, justifyContent:'space-between' }}>
        <span style={{ fontSize:total > 9999 ? 44 : 62 }}>{count} / {total}</span>
        <span style={{ fontSize:84 }}>{pct}%</span>
      </div>
      <div style={{ display:'flex', marginTop:22, width:610, height:18, borderRadius:9, background:'#d7e6db' }}>
        <div style={{ width:610 * count / total, height:18, borderRadius:9, background:'#11614c' }}/>
      </div>
    </div>,
    { width:1200, height:630, headers }
  )
}
