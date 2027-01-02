import { metric } from '@vercel/functions'
import { getAuth } from 'firebase-admin/auth'
import { FieldValue } from 'firebase-admin/firestore'
import { getAdminApp, getAdminDb } from '@/lib/firebase-admin'

export const maxDuration = 60

// Check availability before asking Apple to revoke the user's authorization.
export async function GET() {
  return new Response(null, {
    status: process.env.QUESTBOARD_ACCOUNT_DELETION === 'enabled' ? 204 : 503,
    headers: { 'Cache-Control': 'no-store' },
  })
}

export async function DELETE(request: Request) {
  const reply = (status: number) => new Response(null, { status, headers: { 'Cache-Control': 'no-store' } })
  const token = request.headers.get('authorization')?.match(/^Bearer (\S+)$/)?.[1]
  if (!token) return reply(401)
  const auth = getAuth(getAdminApp())
  const claims = await auth.verifyIdToken(token, true).catch(() => null)
  if (!claims) return reply(401)
  const { uid, auth_time } = claims
  const age = Math.floor(Date.now() / 1000) - auth_time
  if (!Number.isFinite(age) || age < -60 || age > 300) return reply(401)
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(uid) || request.headers.get('x-confirm-delete') !== uid) return reply(403)
  // Only enable after deploying the rules that fence off stale client sessions.
  if (process.env.QUESTBOARD_ACCOUNT_DELETION !== 'enabled') return reply(501)
  const start = performance.now()
  let outcome = 'error'
  try {
    const db = getAdminDb()
    const lock = db.collection('deletedAccounts').doc(uid)
    const user = db.collection('users').doc(uid)
    // A second request may have verified its token before the first finished.
    // Preserve the original start time on retries and never reopen a completed fence.
    const completed = await db.runTransaction(async tx => {
      const fence = await tx.get(lock)
      if (fence.get('expiresAt')) return true
      if (!fence.exists) tx.create(lock, { startedAt: FieldValue.serverTimestamp() })
      tx.delete(user)
      return false
    })
    if (completed) {
      outcome = 'already_deleted'
      return reply(204)
    }
    // A missing parent document does not remove its subcollections.
    await db.recursiveDelete(user.collection('annual'))
    const days = await db.collection('appStats').doc('daily').listCollections()
    for (let start = 0; start < days.length; start += 400) {
      const visits = db.batch()
      for (const day of days.slice(start, start + 400)) visits.delete(day.doc(uid))
      await visits.commit()
    }
    // Keep authentication available until cleanup succeeds so the owner can retry.
    try {
      await auth.deleteUser(uid)
    } catch (error) {
      // Another verified request can finish Auth cleanup while this one drains Firestore.
      if ((error as { code?: string })?.code !== 'auth/user-not-found') throw error
    }
    // Only completed deletions may expire. Old ID tokens expire within this window.
    outcome = 'deleted'
    await db.runTransaction(async tx => {
      const fence = await tx.get(lock)
      if (!fence.get('expiresAt')) {
        tx.update(lock, { expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) })
      }
    }).catch(() => {
      outcome = 'expiry_pending'
      console.error('Account deletion fence needs expiry maintenance')
    })
    return reply(204)
  } catch {
    return reply(503)
  } finally {
    metric('questboard.account_deletion', 1, { outcome })
    metric('questboard.account_deletion.duration_ms', performance.now() - start, { outcome })
  }
}
