'use server'

import { getAdminApp, getAdminDb } from '@/lib/firebase-admin'
import { getAuth } from 'firebase-admin/auth'

export async function getStats(token:string) {
  if (!token || typeof token !== 'string') return null
  try {
    const identity = await getAuth(getAdminApp()).verifyIdToken(token,true)
    if (identity.admin !== true && (!identity.uid || identity.uid !== process.env.QUESTBOARD_ADMIN_UID)) return null
  } catch { return null }

  try {
    const db = getAdminDb()

    // サマリー（累計DAU・シェア数）
    const summarySnap = await db.collection('appStats').doc('summary').get()
    const summary = summarySnap.exists ? summarySnap.data() ?? {} : {}

    // 直近7日のDAU
    const today = new Date()
    const dauDays: { date: string; count: number }[] = []
    for (let i = 6; i >= 0; i--) {
      const d = new Date(today)
      d.setDate(today.getDate() - i)
      const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      const snap = await db.collection('appStats').doc('daily').collection(date).count().get()
      dauDays.push({ date, count: snap.data().count })
    }

    // 総ユーザー数
    const usersSnap = await db.collection('users').count().get()
    const totalUsers = usersSnap.data().count

    return {
      dauTotal: summary.dauTotal ?? 0,
      shareTotal: summary.shareTotal ?? 0,
      totalUsers,
      dauDays,
    }
  } catch {
    return null
  }
}
