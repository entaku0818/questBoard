// @vitest-environment node
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { expect, test, vi } from 'vitest'
import { initializeApp, deleteApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut } from 'firebase/auth'
import { connectFirestoreEmulator, disableNetwork, enableNetwork, doc, getDocFromCache, getDocFromServer, getFirestore, setDoc, terminate, updateDoc } from 'firebase/firestore'
import { initializeApp as initAdmin, deleteApp as deleteAdmin } from 'firebase-admin/app'
import { getAuth as adminAuth } from 'firebase-admin/auth'
import { recordUsage, getStats } from '../../app/admin/stats'
import { GET } from '../../app/api/share/[uid]/route'

import { DELETE, GET as availability } from '../../app/api/account/route'
import { getFirestore as adminDb } from 'firebase-admin/firestore'

const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST
const dbHost = process.env.FIRESTORE_EMULATOR_HOST

test.skipIf(!authHost)('ログイン・端末切替・公開停止・アカウント無効化をAuthとFirestoreで確認する', async () => {
  if (![authHost, dbHost].every(host => host && /^127\.0\.0\.1:\d+$/.test(host))) {
    throw new Error('Both emulators must be local')
  }
  const projectId = 'demo-questboard'
  const admin = initAdmin({ projectId })
  const clients = [0, 1, 2].map(index => {
    const app = initializeApp({ projectId, apiKey: 'demo-key' }, 'device-' + index)
    const auth = getAuth(app)
    connectAuthEmulator(auth, 'http://' + authHost, { disableWarnings: true })
    const db = getFirestore(app)
    connectFirestoreEmulator(db, '127.0.0.1', Number(dbHost?.split(':')[1]))
    return { app, auth, db }
  })
  const [first, second, offline] = clients
  const email = crypto.randomUUID() + '@example.test'
  const password = crypto.randomUUID()
  try {
    const { user } = await createUserWithEmailAndPassword(first.auth, email, password)
    const token = await user.getIdToken()
    expect(await recordUsage(token, 'visit')).toBe(true)
    expect(await getStats(token)).toBeNull()
    const link = 'v1-' + crypto.randomUUID()
    const read = () => GET(new Request('http://localhost'), { params: Promise.resolve({ uid: link }) })
    const item = { title: '星を見る', category: '旅行', status: '進行中' }
    const ref = doc(second.db, 'users', user.uid)
    await setDoc(doc(first.db, 'users', user.uid), {
      bucketList: [{ ...item, notes: '非公開' }], lifeShare: { token: link, items: [item] },
    })
    await signInWithEmailAndPassword(second.auth, email, password)
    expect((await getDocFromServer(ref)).data()?.bucketList[0].notes).toBe('非公開')
    await signOut(second.auth)
    const stop = () => updateDoc(ref, { lifeShare: null })
    await expect(stop()).rejects.toMatchObject({ code: 'permission-denied' })
    await createUserWithEmailAndPassword(second.auth, 'other-' + email, password)
    await expect(getDocFromServer(ref)).rejects.toMatchObject({ code: 'permission-denied' })
    await expect(stop()).rejects.toMatchObject({ code: 'permission-denied' })
    const visible = await read()
    expect(visible.headers.get('Cache-Control')).toContain('no-store')
    expect(await visible.json()).toEqual({ bucketList: [{ ...item, id: '0' }] })
    await signInWithEmailAndPassword(second.auth, email, password)
    await stop()
    expect((await read()).status).toBe(404)
    const disposable = await createUserWithEmailAndPassword(first.auth, 'delete-' + email, password)
    const owner = disposable.user.uid
    const fresh = await disposable.user.getIdToken()
    const remove = (id: string, bearer: string) => DELETE(new Request('http://localhost/api/account', {
      method: 'DELETE', headers: { authorization: 'Bearer ' + bearer, 'x-confirm-delete': id },
    }))
    const db = adminDb(admin)
    const annual = doc(first.db, 'users', owner, 'annual', '2027-a')
    await setDoc(annual, { photo: 'test-photo' })
    await setDoc(doc(first.db,'users',owner), {lifeShare:{token:link,items:[item]}})
    expect((await read()).status).toBe(200)
    // Another signed-in device edits both lists before learning of deletion.
    const peer = await signInWithEmailAndPassword(offline.auth, 'delete-' + email, password)
    expect(peer.user.uid).toBe(owner)
    const peerLife = doc(offline.db, 'users', owner)
    const peerAnnual = doc(offline.db, annual.path)
    expect((await getDocFromServer(peerAnnual)).data()?.photo).toBe('test-photo')
    expect((await getDocFromServer(peerLife)).exists()).toBe(true)
    await disableNetwork(offline.db)
    const queued = Promise.allSettled([
      setDoc(peerLife, {bucketList:[item], lifeShare:{token:link,items:[item]}}),
      setDoc(peerAnnual, {photo:'offline-photo'}),
    ])
    for (const entry of [peerLife, peerAnnual]) {
      expect((await getDocFromCache(entry)).metadata.hasPendingWrites).toBe(true)
    }
    expect(await recordUsage(fresh,'visit')).toBe(true)
    await expect(setDoc(doc(first.db,'deletedAccounts',owner),{})).rejects.toMatchObject({code:'permission-denied'})
    vi.stubEnv('QUESTBOARD_ACCOUNT_DELETION','disabled')
    expect((await availability()).status).toBe(503)
    expect((await remove(owner,fresh)).status).toBe(501)
    vi.stubEnv('QUESTBOARD_ACCOUNT_DELETION','enabled')
    expect((await availability()).status).toBe(204)
    expect((await remove(owner,'invalid')).status).toBe(401)
    expect((await remove(owner,token)).status).toBe(403)
    expect((await db.doc(annual.path).get()).exists).toBe(true)
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 360_000)
    try { expect((await remove(owner,fresh)).status).toBe(401) }
    finally { clock.mockRestore() }
    const annualCollection = db.collection('users').doc(owner).collection('annual')
    const years = db.batch()
    for (let i = 0; i < 501; i++) years.set(annualCollection.doc('goal-'+i), { year: 2026 })
    await years.commit()
    const interruption = vi.spyOn(adminAuth(admin), 'deleteUser').mockRejectedValueOnce(new Error('retry'))
    try { expect((await remove(owner,fresh)).status).toBe(503) }
    finally { interruption.mockRestore() }
    const fence = db.doc('deletedAccounts/' + owner)
    expect((await fence.get()).get('expiresAt')).toBeUndefined()
    expect((await read()).status).toBe(404)
    await expect(setDoc(annual,{photo:'stale'})).rejects.toMatchObject({code:'permission-denied'})
    // Hold one verified request until a second device has completely finished.
    const auth = adminAuth(admin)
    const verify = auth.verifyIdToken.bind(auth)
    let resume!: () => void
    const pause = new Promise<void>(resolve => { resume = resolve })
    let signal!: () => void
    const verified = new Promise<void>(resolve => { signal = resolve })
    const delayed = vi.spyOn(auth,'verifyIdToken').mockImplementationOnce(async (...args) => {
      const claims = await verify(...args)
      signal()
      await pause
      return claims
    })
    const late = remove(owner,fresh)
    await verified
    const started = (await fence.get()).get('startedAt')
    // Also pause a cleanup after its data has drained but before Auth deletion.
    let unblock!: () => void
    const blocked = new Promise<void>(resolve => { unblock = resolve })
    let drained!: () => void
    const ready = new Promise<void>(resolve => { drained = resolve })
    const deleteUser = auth.deleteUser.bind(auth)
    const overlapping = vi.spyOn(auth,'deleteUser').mockImplementationOnce(async id => {
      drained()
      await blocked
      return deleteUser(id)
    })
    const concurrent = remove(owner,fresh)
    await ready
    const firstResult = await remove(owner,fresh)
    const completed = await fence.get()
    unblock()
    resume()
    const [lateResult, concurrentResult] = await Promise.all([late, concurrent])
    delayed.mockRestore()
    overlapping.mockRestore()
    expect(concurrentResult.status).toBe(204)
    expect(completed.get('startedAt')).toEqual(started)
    expect(firstResult.status).toBe(204)
    const expiry = completed.get('expiresAt').toMillis()
    expect(expiry).toBeGreaterThan(Date.now())
    expect((await fence.get()).get('expiresAt')?.toMillis()).toBe(expiry)
    expect(lateResult.status).toBe(204)
    await enableNetwork(offline.db)
    const denied = {status:'rejected', reason:{code:'permission-denied'}}
    expect(await queued).toMatchObject([denied, denied])
    expect((await db.doc(peerLife.path).get()).exists).toBe(false)
    for (const entry of [peerLife, peerAnnual]) {
      await expect(getDocFromServer(entry)).rejects.toMatchObject({code:'permission-denied'})
    }
    expect((await annualCollection.limit(1).get()).empty).toBe(true)
    expect((await db.doc(annual.path).get()).exists).toBe(false)
    expect((await read()).status).toBe(404)
    await expect(adminAuth(admin).getUser(owner)).rejects.toMatchObject({code:'auth/user-not-found'})
    await expect(setDoc(annual,{photo:'stale'})).rejects.toMatchObject({code:'permission-denied'})
    await expect(setDoc(doc(first.db,'users',owner),{})).rejects.toMatchObject({code:'permission-denied'})
    const days = await db.doc('appStats/daily').listCollections()
    expect(days.length).toBeGreaterThan(0)
    for (const day of days) expect((await day.doc(owner).get()).exists).toBe(false)
    expect((await db.doc(ref.path).get()).exists).toBe(true)
    // Exercise the same dry run and conditional deletes used for non-TTL maintenance.
    const inspect = async (...flags:string[]) => {
      const result = await promisify(execFile)(process.execPath,['scripts/expired-fences.mjs','demo-questboard',...flags])
      return JSON.parse(result.stdout)
    }
    const locks = db.collection('deletedAccounts')
    const expired = {startedAt:new Date(Date.now()-172800000),expiresAt:new Date(Date.now()-10000)}
    const fixtures = db.batch()
    for (let i=0; i<101; i++) fixtures.set(locks.doc('expired-'+i),expired)
    fixtures.set(locks.doc('unfinished'),{startedAt:expired.startedAt})
    fixtures.set(locks.doc('recent'),{...expired,startedAt:new Date()})
    fixtures.set(locks.doc('still-data'),expired)
    fixtures.set(db.doc('users/still-data/annual/year'),{title:'keep'})
    fixtures.set(locks.doc(second.auth.currentUser!.uid),expired)
    await fixtures.commit()
    expect(await inspect()).toMatchObject({eligible:101,retained:3,deleted:0})
    expect((await locks.doc('expired-1').get()).exists).toBe(true)
    expect(await inspect('--apply')).toMatchObject({eligible:101,retained:3,deleted:101})
    expect((await locks.doc('unfinished').get()).exists).toBe(true)
    expect((await locks.doc('recent').get()).exists).toBe(true)
    expect((await locks.doc('still-data').get()).exists).toBe(true)
    expect((await locks.doc(second.auth.currentUser!.uid).get()).exists).toBe(true)
    expect((await fence.get()).exists).toBe(true)
    await adminAuth(admin).updateUser(user.uid, { disabled: true })
    expect(await recordUsage(token, 'visit')).toBe(false)
  } finally {
    vi.unstubAllEnvs()
    await Promise.all(clients.map(async ({ app, db }) => {
      await terminate(db)
      await deleteApp(app)
    }))
    await deleteAdmin(admin)
  }
}, 30000)
