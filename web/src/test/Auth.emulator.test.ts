// @vitest-environment node
import { expect, test } from 'vitest'
import { initializeApp, deleteApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut } from 'firebase/auth'
import { connectFirestoreEmulator, doc, getDocFromServer, getFirestore, setDoc, terminate, updateDoc } from 'firebase/firestore'
import { initializeApp as initAdmin, deleteApp as deleteAdmin } from 'firebase-admin/app'
import { getAuth as adminAuth } from 'firebase-admin/auth'
import { recordUsage, getStats } from '../../app/admin/stats'
import { GET } from '../../app/api/share/[uid]/route'

const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST
const dbHost = process.env.FIRESTORE_EMULATOR_HOST

test.skipIf(!authHost)('ログイン・端末切替・公開停止・アカウント無効化をAuthとFirestoreで確認する', async () => {
  if (![authHost, dbHost].every(host => host && /^127\.0\.0\.1:\d+$/.test(host))) {
    throw new Error('Both emulators must be local')
  }
  const projectId = 'demo-questboard'
  const admin = initAdmin({ projectId })
  const clients = [0, 1].map(index => {
    const app = initializeApp({ projectId, apiKey: 'demo-key' }, 'device-' + index)
    const auth = getAuth(app)
    connectAuthEmulator(auth, 'http://' + authHost, { disableWarnings: true })
    const db = getFirestore(app)
    connectFirestoreEmulator(db, '127.0.0.1', Number(dbHost?.split(':')[1]))
    return { app, auth, db }
  })
  const [first, second] = clients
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
    await adminAuth(admin).updateUser(user.uid, { disabled: true })
    expect(await recordUsage(token, 'visit')).toBe(false)
  } finally {
    await Promise.all(clients.map(async ({ app, db }) => {
      await terminate(db)
      await deleteApp(app)
    }))
    await deleteAdmin(admin)
  }
}, 30000)
