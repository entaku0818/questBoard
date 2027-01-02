'use server'

import { getAdminApp, getAdminDb } from '@/lib/firebase-admin'
import { getAuth } from 'firebase-admin/auth'
import { FieldValue } from 'firebase-admin/firestore'
import { metric } from '@vercel/functions'

function japanDay(offset = 0) {
  return new Date(Date.now() + 9 * 3600000 - offset * 86400000).toISOString().slice(0,10)
}

export async function recordUsage(token: string, event: 'visit' | 'share') {
  if (!token || typeof token !== 'string' || (event !== 'visit' && event !== 'share')) return false
  const start = performance.now()
  let outcome = 'denied'
  try {
    const { uid } = await getAuth(getAdminApp()).verifyIdToken(token, true)
    if (!uid || uid.includes('/')) return false
    outcome = 'error'
    const db = getAdminDb()
    const stats = db.collection('appStats')
    const summary = stats.doc('summary')
    if (event === 'visit') {
      const daily = stats.doc('daily').collection(japanDay()).doc(uid)
      const recorded = await db.runTransaction(async tx => {
        if ((await tx.get(db.collection('deletedAccounts').doc(uid))).exists) return false
        if ((await tx.get(daily)).exists) return false
        tx.create(daily, {uid, visitedAt: Date.now()})
        tx.set(summary, {dauTotal: FieldValue.increment(1)}, {merge:true})
        return true
      }).catch((error: unknown) => {
        // Concurrent visits can both see an empty day before create() commits.
        if ((error as {code?: number})?.code === 6) return false
        throw error
      })
      outcome = recorded ? 'recorded' : 'duplicate'
    } else {
      await summary.set({shareTotal: FieldValue.increment(1)}, {merge:true})
      outcome = 'recorded'
    }
    return true
  } catch {
    return false
  } finally {
    metric('questboard.usage', 1, {event,outcome})
    metric('questboard.usage.duration_ms', performance.now() - start, {event})
  }
}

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
    const dauDays: { date: string; count: number }[] = []
    for (let i = 6; i >= 0; i--) {
      const date = japanDay(i)
      const snap = await db.collection('appStats').doc('daily').collection(date).count().get()
      dauDays.push({ date, count: snap.data().count })
    }

    // 総ユーザー数
    const usersSnap = await db.collection('users').count().get()
    const totalUsers = usersSnap.data().count

    return {
      dauTotal: summary.dauTotal ?? null,
      shareTotal: summary.shareTotal ?? null,
      totalUsers,
      dauDays,
    }
  } catch {
    return null
  }
}
