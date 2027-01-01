// Run with FIRESTORE_EMULATOR_HOST=127.0.0.1:18732 and the repository's firestore.rules.
import { test, vi, expect } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { initializeApp, deleteApp } from 'firebase/app'
import { connectFirestoreEmulator, getFirestore, getDoc, setDoc, doc, terminate, updateDoc } from 'firebase/firestore'
import { initializeApp as adminApp, deleteApp as deleteAdmin } from 'firebase-admin/app'
import { getFirestore as adminFirestore } from 'firebase-admin/firestore'

const {connections} = vi.hoisted(() => ({connections:{} as Record<string,unknown>}))
vi.mock('../lib/firebase', () => ({get db(){return connections.db}}))
vi.mock('../lib/firebase-admin', () => ({getAdminDb:()=>connections.admin}))

const host = process.env.FIRESTORE_EMULATOR_HOST
test.skipIf(!host)('Firestoreで所有者・別端末・別アカウントと公開リンクの範囲を確認する',async () => {
  if (!host || !/^127\.0\.0\.1:\d+$/.test(host)) throw new Error('Only a local emulator is supported')
  const projectId = 'demo-questboard'
  const uid = crypto.randomUUID()
  const apps = [0,1,2].map(i => initializeApp({projectId},uid+i))
  const clients = apps.map((app,i) => {
    const db = getFirestore(app)
    connectFirestoreEmulator(db,'127.0.0.1',Number(host.split(':')[1]),{mockUserToken:{sub:i === 2 ? 'other' : uid}})
    return db
  })
  const admin = adminApp({projectId},uid)
  connections.db = clients[0]
  connections.admin = adminFirestore(admin)
  const {default: SyncedAnnualBoard} = await import('../components/SyncedAnnualBoard')
  const {GET} = await import('../../app/api/share/[uid]/route')
  const year = new Date().getFullYear()
  const key = 'users/'+uid
  const goalPath = key+'/annual/'+year+'-life-a'
  const goal = {id:'life-a',bucketId:'a',year,month:5,title:'旅'}
  localStorage.clear()
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  try {
    await setDoc(doc(clients[0],key),{bucketList:[{id:'a',title:'旅',status:'進行中',notes:'非公開'}]})
    await setDoc(doc(clients[0],goalPath),goal)
    await expect(getDoc(doc(clients[2],key))).rejects.toMatchObject({code:'permission-denied'})
    await expect(getDoc(doc(clients[2],goalPath))).rejects.toMatchObject({code:'permission-denied'})
    const view = render(<SyncedAnnualBoard uid={uid}/>)
    fireEvent.click(await screen.findByLabelText('旅を達成',{}, {timeout:8000}))
    fireEvent.change(screen.getByLabelText('感想'),{target:{value:'記録'}})
    fireEvent.click(screen.getByText('保存'))
    await waitFor(()=>expect(screen.queryByLabelText('感想')).toBeNull(),{timeout:8000})
    expect((await getDoc(doc(clients[1],goalPath))).data()?.note).toBe('記録')
    expect((await getDoc(doc(clients[1],key))).data()?.bucketList[0].status).toBe('完了')
    vi.spyOn(window,'confirm').mockReturnValue(true)
    fireEvent.click(await screen.findByLabelText('旅の達成を取り消す'))
    await screen.findByLabelText('旅を達成',{}, {timeout:8000})
    expect((await getDoc(doc(clients[1],key))).data()?.bucketList[0].status).toBe('進行中')
    view.unmount()
    const token = 'v1-'+crypto.randomUUID()
    const read = () => GET(new Request('http://localhost'),{params:Promise.resolve({uid:token})})
    await updateDoc(doc(clients[0],key),{lifeShare:{token,items:[{title:'旅',category:'旅行',status:'進行中'}]}})
    expect(await (await read()).json()).toEqual({bucketList:[{id:'0',title:'旅',category:'旅行',status:'進行中'}]})
    await updateDoc(doc(clients[0],key),{lifeShare:null})
    expect((await read()).status).toBe(404)
  } finally {
    vi.restoreAllMocks()
    await Promise.all(clients.map(db=>terminate(db)))
    await Promise.all(apps.map(app=>deleteApp(app)))
    await deleteAdmin(admin)
  }
},30000)
