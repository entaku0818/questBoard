import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { ImageResponse } from 'next/og'

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url)
  const count = Number(searchParams.get('count'))
  const total = Number(searchParams.get('total'))
  const headers = { 'Cache-Control': 'public, max-age=86400' }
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
