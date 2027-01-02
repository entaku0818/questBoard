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
  try {
    const db = getAdminDb()
    const lock = db.collection('deletedAccounts').doc(uid)
    const user = db.collection('users').doc(uid)
    const batch = db.batch()
    batch.set(lock, { startedAt: FieldValue.serverTimestamp() })
    batch.delete(user)
    await batch.commit()
    // A missing parent document does not remove its subcollections.
    await db.recursiveDelete(user.collection('annual'))
    const days = await db.collection('appStats').doc('daily').listCollections()
    for (let start = 0; start < days.length; start += 400) {
      const visits = db.batch()
      for (const day of days.slice(start, start + 400)) visits.delete(day.doc(uid))
      await visits.commit()
    }
    // Keep authentication available until cleanup succeeds so the owner can retry.
    await auth.deleteUser(uid)
    // Only completed deletions may expire. Old ID tokens expire within this window.
    await lock.update({ expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) })
      .catch(() => console.error('Account deletion fence needs expiry maintenance'))
    return reply(204)
  } catch {
    return reply(503)
  }
}
