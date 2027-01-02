// Run with FIRESTORE_EMULATOR_HOST=127.0.0.1:18732 and the repository's firestore.rules.
import { test, vi, expect } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { initializeApp, deleteApp } from 'firebase/app'
import { connectFirestoreEmulator, getFirestore, getDoc, setDoc, doc, terminate, updateDoc } from 'firebase/firestore'
import { initializeApp as adminApp, deleteApp as deleteAdmin } from 'firebase-admin/app'
import { getFirestore as adminFirestore } from 'firebase-admin/firestore'

const {connections} = vi.hoisted(() => ({connections:{} as Record<string,unknown>}))
vi.mock('../lib/firebase', () => ({get db(){return connections.db},get auth(){return connections.auth}}))
vi.mock('firebase/auth', () => ({onAuthStateChanged: (auth, notify) => { notify(auth.currentUser) }}))
vi.mock('firebase/firestore', async importOriginal => {
  const sdk = await importOriginal<typeof import('firebase/firestore')>()
  return {...sdk, runTransaction: async (...args: Parameters<typeof sdk.runTransaction>) => {
    const before = connections.beforeTransaction as (() => Promise<void>) | undefined
    delete connections.beforeTransaction
    await before?.()
    return sdk.runTransaction(...args)
  }}
})
vi.mock('../lib/firebase-admin', () => ({getAdminApp:vi.fn(),getAdminDb:()=>connections.admin}))
vi.mock('firebase-admin/auth', () => ({getAuth:()=>({
  verifyIdToken:async (token:string, check:boolean) => {
    if (!check || token !== 'verified-test-token') throw new Error('Rejected')
    return {uid:connections.uid,admin:true}
  },
})}))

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
  connections.uid = uid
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
    await expect(updateDoc(doc(clients[2],key),{bucketList:[]})).rejects.toMatchObject({code:'permission-denied'})
    await expect(updateDoc(doc(clients[2],goalPath),{title:'変更'})).rejects.toMatchObject({code:'permission-denied'})
    expect((await getDoc(doc(clients[1],goalPath))).data()).toMatchObject(goal)
    expect((await getDoc(doc(clients[1],key))).data()?.bucketList[0].notes).toBe('非公開')
    const {recordUsage,getStats} = await import('../../app/admin/stats')
    const statsRef = doc(clients[0],'appStats/summary')
    await expect(setDoc(statsRef,{dauTotal:500})).rejects.toMatchObject({code:'permission-denied'})
    const verified = 'verified-test-token'
    const baseline = await getStats(verified)
    expect(baseline).not.toBeNull()
    expect(await recordUsage('invalid','visit')).toBe(false)
    const visits = await Promise.all([recordUsage(verified,'visit'),recordUsage(verified,'visit')])
    expect(visits).toEqual([true,true])
    expect(await recordUsage(verified,'share')).toBe(true)
    const stats = await getStats(verified)
    expect(stats?.dauTotal).toBe((baseline?.dauTotal ?? 0) + 1)
    expect(stats?.shareTotal).toBe((baseline?.shareTotal ?? 0) + 1)
    expect(stats?.dauDays.at(-1)?.count).toBe((baseline?.dauDays.at(-1)?.count ?? 0) + 1)
    await expect(getDoc(statsRef)).rejects.toMatchObject({code:'permission-denied'})
    const guestKey = 'questboard-annual-v1'
    const guestGoal = {id:'guest',year,month:1,title:'端末の旅行',photo:'guest-photo',note:'guest-note'}
    localStorage.setItem(guestKey,JSON.stringify([guestGoal]))
    localStorage.setItem('questboard-annual-pending:'+JSON.stringify(uid),
      JSON.stringify([{id:'onboard',year,month:0,title:'本人の目標'}]))
    const view = render(<SyncedAnnualBoard uid={uid}/>)
    fireEvent.click(await screen.findByText('端末に残す',{}, {timeout:8000}))
    await screen.findByText('本人の目標')
    expect((await getDoc(doc(clients[1],key+'/annual/'+year+'-guest'))).exists()).toBe(false)
    expect((await getDoc(doc(clients[1],key+'/annual/'+year+'-onboard'))).data()?.title).toBe('本人の目標')
    expect(JSON.parse(localStorage.getItem(guestKey)!)).toEqual([guestGoal])
    fireEvent.click(await screen.findByLabelText('旅を達成',{}, {timeout:8000}))
    fireEvent.change(screen.getByLabelText('感想'),{target:{value:'記録'}})
    fireEvent.click(screen.getByText('保存'))
    await waitFor(()=>expect(screen.queryByLabelText('感想')).toBeNull(),{timeout:8000})
    expect((await getDoc(doc(clients[1],goalPath))).data()?.note).toBe('記録')
    expect((await getDoc(doc(clients[1],key))).data()?.bucketList[0].status).toBe('完了')
    const annualPeer = doc(clients[1],goalPath)
    connections.beforeTransaction = () => updateDoc(annualPeer,{note:'別端末の感想',photo:'別端末の写真'})
    fireEvent.change(screen.getByLabelText('旅の予定月'),{target:{value:'6'}})
    await waitFor(async () => expect((await getDoc(annualPeer)).data()).toMatchObject({
      month:6,note:'別端末の感想',photo:'別端末の写真'
    }),{timeout:8000})
    vi.spyOn(window,'confirm').mockReturnValue(true)
    connections.beforeTransaction = () => updateDoc(annualPeer,{photo:'新しい写真'})
    fireEvent.click(await screen.findByLabelText('旅の達成を取り消す'))
    await screen.findByText(/別の端末で目標が更新/,{}, {timeout:8000})
    expect((await getDoc(annualPeer)).data()).toMatchObject({photo:'新しい写真',note:'別端末の感想'})
    expect((await getDoc(doc(clients[1],key))).data()?.bucketList[0].status).toBe('完了')
    fireEvent.click(screen.getByText('再接続'))
    expect(localStorage.getItem(guestKey)).toBe(JSON.stringify([guestGoal]))
    fireEvent.click(await screen.findByLabelText('旅の達成を取り消す'))
    await screen.findByLabelText('旅を達成',{}, {timeout:8000})
    expect((await getDoc(doc(clients[1],key))).data()?.bucketList[0].status).toBe('進行中')
    view.unmount()
    connections.auth = {currentUser:{uid}}
    const {default: BucketList} = await import('../bucket-list')
    const first = {id:'a',title:'旅',status:'進行中',category:'旅行',notes:'元のメモ'}
    const second = {...first,id:'b',title:'読書'}
    const peer = doc(clients[1],key)
    await updateDoc(peer,{bucketList:[first,second]})
    const life = render(<BucketList/>)
    await screen.findByText('読書')
    fireEvent.click(screen.getByLabelText('旅のアクション'))
    const action = screen.getByLabelText('旅にアクションを追加')
    const actionKey = 'questboard-life-draft:'+JSON.stringify(uid)+':action:a'
    fireEvent.change(action,{target:{value:'宿を予約'}})
    expect(localStorage.getItem(actionKey)).toBe('宿を予約')
    connections.beforeTransaction = async () => { localStorage.setItem(actionKey,'別タブの入力') }
    fireEvent.keyDown(action,{key:'Enter'})
    expect(action).toBeDisabled()
    await waitFor(()=>expect(action).toHaveValue(''),{timeout:8000})
    expect(localStorage.getItem(actionKey)).toBe('別タブの入力')
    expect((await getDoc(peer)).data()?.bucketList[0].actions).toMatchObject([{text:'宿を予約'}])
    fireEvent.click(screen.getByLabelText('旅のアクション'))
    await updateDoc(peer,{bucketList:[first,second]})
    await waitFor(()=>expect(screen.queryByText('⚡ 0/1')).toBeNull())
    fireEvent.click(screen.getAllByTitle('編集')[0])
    fireEvent.change(screen.getByPlaceholderText('メモ'),{target:{value:'旅のメモ'}})
    // A second client changes the order, edits another row and adds a goal after submit.
    const revised = {...second,title:'読書会'}
    const extra = {...first,id:'c',title:'登山'}
    connections.beforeTransaction = () => updateDoc(peer,{bucketList:[revised,first,extra]})
    fireEvent.click(screen.getByText('保存'))
    await waitFor(()=>expect(screen.queryByPlaceholderText('メモ')).toBeNull(),{timeout:8000})
    const merged = (await getDoc(peer)).data()?.bucketList
    expect(merged).toMatchObject([revised,{...first,notes:'旅のメモ'},extra])
    await screen.findByText('読書会')
    fireEvent.click(screen.getAllByTitle('編集')[0])
    fireEvent.change(screen.getByPlaceholderText('メモ'),{target:{value:'書きかけ'}})
    connections.beforeTransaction = () => updateDoc(peer,{bucketList:[{...revised,notes:'別端末'},...merged.slice(1)]})
    fireEvent.click(screen.getByText('保存'))
    await screen.findByText(/別の端末で更新/,{}, {timeout:8000})
    expect(screen.getByPlaceholderText('メモ')).toHaveValue('書きかけ')
    expect((await getDoc(peer)).data()?.bucketList[0].notes).toBe('別端末')
    life.unmount()
    const {default: GoalOverview} = await import('../components/GoalOverview')
    const overview = render(<GoalOverview uid={uid} annual={[]}/>)
    fireEvent.click(await screen.findByLabelText('登山を編集'))
    fireEvent.change(screen.getByLabelText('目標名'),{target:{value:'夏山'}})
    const completed = {...extra,status:'完了',beforeCheck:'進行中'}
    const otherRows = (await getDoc(peer)).data()?.bucketList.slice(0,2)
    connections.beforeTransaction = () => updateDoc(peer,{bucketList:[...otherRows,completed]})
    fireEvent.click(screen.getByText('保存'))
    await screen.findByLabelText('夏山の達成を取り消す',{}, {timeout:8000})
    expect((await getDoc(peer)).data()?.bucketList[2]).toEqual({...completed,title:'夏山'})
    overview.unmount()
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
