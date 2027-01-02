// Explicit project selection, dry run by default. Never delete user data or Auth accounts.
import { initializeApp, deleteApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore, Timestamp } from 'firebase-admin/firestore'

const [projectId, mode = '--dry-run', ...extra] = process.argv.slice(2)
const local = projectId === 'demo-questboard'
const hosts = [process.env.FIREBASE_AUTH_EMULATOR_HOST, process.env.FIRESTORE_EMULATOR_HOST]
if (extra.length || !['--dry-run','--apply'].includes(mode) ||
    !(local ? hosts.every(host => /^127\.0\.0\.1:\d+$/.test(host ?? ''))
        : projectId === 'questboard-entaku' && hosts.every(host => host === undefined))) {
  throw new Error('Specify demo-questboard with both local emulators or questboard-entaku without emulators, then --dry-run or --apply')
}

const app = initializeApp({projectId})
try {
  const db = getFirestore(app)
  const auth = getAuth(app)
  const cutoff = Timestamp.now()
  const report = {mode, projectId, eligible:0, retained:0, deleted:0}
  let query = db.collection('deletedAccounts').where('expiresAt', '<=', cutoff).orderBy('expiresAt').limit(100)
  for (;;) {
    const page = await query.get()
    for (const snapshot of page.docs) {
      const { startedAt, expiresAt } = snapshot.data()
      const uid = snapshot.id
      if (!(startedAt instanceof Timestamp) || !(expiresAt instanceof Timestamp) ||
          !/^[A-Za-z0-9_-]{1,128}$/.test(uid) ||
          expiresAt.toMillis() > snapshot.readTime.toMillis() ||
          snapshot.readTime.toMillis() - startedAt.toMillis() < 86400000) {
        report.retained++
        continue
      }
      try {
        await auth.getUser(uid)
        report.retained++
        continue
      } catch (error) {
        if (error.code !== 'auth/user-not-found') throw error
      }
      const user = db.collection('users').doc(uid)
      if ((await user.get()).exists || !(await user.collection('annual').limit(1).get()).empty) {
        report.retained++
        continue
      }
      report.eligible++
      if (mode === '--apply') {
        await snapshot.ref.delete({lastUpdateTime:snapshot.updateTime})
        report.deleted++
      }
    }
    if (page.size < 100) break
    query = query.startAfter(page.docs[page.size-1])
  }
  console.log(JSON.stringify(report))
} catch {
  console.error('Fence inspection stopped. Check access and retry a dry run before applying further changes.')
  process.exitCode = 1
} finally {
  await deleteApp(app)
}
