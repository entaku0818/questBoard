import { getAdminDb } from '@/lib/firebase-admin'

export async function GET(_req: Request, { params }: { params: Promise<{ uid: string }> }) {
  const { uid: token } = await params
  const headers = { 'Cache-Control':'private, no-store', 'X-Robots-Tag':'noindex, nofollow' }
  const missing = () => Response.json({ error:'not found' }, { status:404, headers })
  // Legacy account IDs must never resolve to a private user document.
  if (!/^v1-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(token)) return missing()
  try {
    const matches = await getAdminDb().collection('users')
      .where('lifeShare.token','==',token).limit(2).get()
    if (matches.docs.length !== 1) return missing()
    const share = matches.docs[0].data().lifeShare
    if (share?.token !== token || !Array.isArray(share.items)) return missing()
    const bucketList = share.items.flatMap((item:Record<string,unknown>, index:number) => {
      if (typeof item?.title !== 'string' || typeof item.category !== 'string' ||
        typeof item.status !== 'string' || !['未着手','進行中','完了'].includes(item.status)) return []
      return [{id:String(index), title:item.title, category:item.category, status:item.status}]
    })
    return Response.json({bucketList}, {headers})
  } catch {
    return Response.json({error:'unavailable'}, {status:503, headers})
  }
}
