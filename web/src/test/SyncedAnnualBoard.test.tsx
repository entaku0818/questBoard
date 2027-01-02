import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import SyncedAnnualBoard from '../components/SyncedAnnualBoard'

const store = vi.hoisted(() => new Map<string,unknown>())
vi.mock('../lib/firebase', () => ({ db:{} }))
vi.mock('firebase/firestore', () => {
  const set = (id:string, value:unknown) => store.set(id,value)
  return {
    collection: (_:unknown, ...parts:string[]) => parts.join('/'),
    doc: (path:string,...parts:string[]) => [typeof path === 'string' ? path : '', ...parts].filter(Boolean).join('/'),
    runTransaction: (_:unknown, fn: (tx:unknown) => Promise<void>) =>
      fn({ delete:(id:string)=>store.delete(id), get:(id:string) => ({exists:()=>store.has(id), data:()=>store.get(id)}), set,
        update:(id:string, data:object) => set(id, {...(store.get(id) as object), ...data}) }),
    writeBatch: () => ({set, update:(id:string, data:object) => set(id, {...(store.get(id) as object), ...data}), delete:(id:string)=>store.delete(id),commit:async()=>{}}),
    onSnapshot: (path:string,_:unknown,cb:(snapshot:unknown)=>void) => {
      cb({docs:[...store].filter(([id])=>id.startsWith(path+'/')).map(([,g])=>({data:()=>g})), metadata:{}})
      return () => {}
    },
  }
})

test('移行時にクラウド側の編集を保持し、年別に保存してアカウントを分離する',async()=>{
  const year=new Date().getFullYear()
  const goal={id:'one',year,month:0,title:'端末'}
  const path='users/alice/annual/'+year+'-one'
  store.set(path,{...goal,title:'クラウド'})
  localStorage.setItem('questboard-annual-v1',JSON.stringify([goal,{...goal,year:year+1,photo:'photo',note:'感想'}]))
  const view=render(<SyncedAnnualBoard uid="alice"/>)
  fireEvent.click(await screen.findByText('自分の目標を取り込む'))
  await screen.findByText('クラウド')
  expect(screen.queryByText('年間ボードを同期中…')).toBeNull()
  expect(store.get('users/alice/annual/'+(year+1)+'-one')).toMatchObject({photo:'photo',note:'感想'})
  expect(localStorage.getItem('questboard-annual-v1')).toBeNull()
  fireEvent.change(screen.getByLabelText('クラウドの予定月'),{target:{value:'6'}})
  await waitFor(()=>expect(store.get(path)).toMatchObject({month:6}))
  view.unmount()
  render(<SyncedAnnualBoard uid="bob"/>)
  await waitFor(()=>expect(screen.getByText('Googleアカウントに同期済み')).toBeVisible())
  expect(screen.queryByText('クラウド')).toBeNull()
})

test('ログイン時に連携元を取り込み、他の人生リスト項目を残して達成を同期する', async () => {
  localStorage.clear()
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  const year = new Date().getFullYear()
  const goal = {id:'life-hike',bucketId:'hike',title:'登山',month:0,year}
  localStorage.setItem('questboard-annual-v1', JSON.stringify([goal]))
  localStorage.setItem('questboard-bucket-list', JSON.stringify([{id:'hike',title:'登山',status:'未着手'}]))
  store.set('users/test',{bucketList:[{id:'other',status:'進行中'}]})
  render(<SyncedAnnualBoard uid="test"/>)
  fireEvent.click(await screen.findByText('自分の目標を取り込む'))
  fireEvent.click(await screen.findByLabelText('登山を達成'))
  expect(localStorage.getItem('questboard-bucket-list')).toBeNull()
  fireEvent.click(screen.getByText('保存'))
  await waitFor(() => expect(store.get('users/test')).toMatchObject({
    bucketList:[{id:'other',status:'進行中'},{id:'hike',status:'完了'}]
  }))
  expect(store.get('users/test/annual/'+year+'-life-hike')).toHaveProperty('date')
})

test('クラウドの並べ替えで他端末の感想を上書きせず、再取得した順番を復元する', async () => {
  localStorage.clear()
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event('close')) }
  const year = new Date().getFullYear()
  const path = 'users/sort/annual/'+year+'-'
  const first = {id:'a', year, title:'登山', month:1}
  store.set(path+'a',first)
  store.set(path+'b',{...first,id:'b',title:'旅行'})
  const view = render(<SyncedAnnualBoard uid="sort"/>)
  fireEvent.click(await screen.findByRole('button',{name:/並べ替え/}))
  store.set(path+'a',{...first,note:'別端末で記録'})
  fireEvent.click(screen.getByLabelText('旅行を上へ'))
  fireEvent.click(screen.getByText('順番を保存'))
  expect(store.get(path+'a')).toMatchObject({note:'別端末で記録',position:1})
  view.unmount()
  render(<SyncedAnnualBoard uid="sort"/>)
  expect((await screen.findAllByRole('article'))[0]).toHaveTextContent('旅行')
})

test('別アカウントへの端末リストの自動取り込みを防ぐ',async()=>{
  localStorage.clear()
  const key = 'questboard-bucket-list'
  const local = JSON.stringify([{id:'private',title:'端末の記録'}])
  localStorage.setItem(key,local)
  render(<SyncedAnnualBoard uid="shared-device"/>)
  fireEvent.click(await screen.findByText('端末に残す'))
  await screen.findByText('Googleアカウントに同期済み')
  expect(localStorage.getItem(key)).toBe(local)
  expect(store.has('users/shared-device')).toBe(false)
  localStorage.clear()
})

test.each([false,true])('クラウドへの保存失敗後も予定月と目標を再送できる 容量不足 %s',async(full)=>{
  if (full) vi.spyOn(Storage.prototype,'setItem').mockImplementation(() => {throw new DOMException('full','QuotaExceededError')})
  localStorage.clear()
  vi.spyOn(await import('firebase/firestore'),'runTransaction').mockRejectedValueOnce(new Error('offline'))
  render(<SyncedAnnualBoard uid="retry"/>)
  const field = await screen.findByLabelText('目標 1')
  fireEvent.change(field,{target:{value:'映画'}})
  fireEvent.change(screen.getByLabelText('予定月'),{target:{value:'3'}})
  fireEvent.click(screen.getByText('追加'))
  await screen.findByText(/変更を保存できませんでした/)
  expect(await screen.findByLabelText('目標 1')).toHaveValue('映画')
  expect(screen.getByLabelText('予定月')).toHaveValue('3')
  if (full) expect(screen.getByText(/下書きを保存できません/)).toBeVisible()
  fireEvent.click(screen.getByText('追加'))
  await waitFor(()=>expect(field).toHaveValue(''))
  expect([...store].filter(([key])=>key.startsWith('users/retry/annual/')).map(([,value])=>value))
    .toMatchObject([{title:'映画',month:3}])
  for (const key of store.keys()) if (key.startsWith('users/retry/')) store.delete(key)
  vi.restoreAllMocks()
  localStorage.clear()
})

test('年間だけの共用端末で写真を自動転送せず、本人の新規目標だけ同期する',async()=>{
  localStorage.clear()
  const year = new Date().getFullYear()
  const key = 'questboard-annual-v1'
  const raw = JSON.stringify([{year,id:'guest',month:2,title:'旅行',photo:'private',note:'記録'}])
  localStorage.setItem(key,raw)
  const queue = 'questboard-annual-pending:"newUser"'
  localStorage.setItem(queue,JSON.stringify([{year,id:'mine',month:0,title:'自分の目標'}]))
  const other = render(<SyncedAnnualBoard uid="other"/>)
  expect(await screen.findByText(/写真と感想も/)).toBeVisible()
  expect(localStorage.getItem(queue)).not.toBeNull()
  other.unmount()
  render(<SyncedAnnualBoard uid="newUser"/>)
  fireEvent.click(await screen.findByText('端末に残す'))
  await screen.findByText('自分の目標')
  expect(localStorage.getItem(queue)).toBeNull()
  expect(localStorage.getItem(key)).toBe(raw)
  expect(store.has('users/newUser/annual/'+year+'-guest')).toBe(false)
  expect(store.has('users/other/annual/'+year+'-guest')).toBe(false)
  expect(store.has('users/other/annual/'+year+'-mine')).toBe(false)
  localStorage.clear()
})

test('確認中に別タブが年間データを変更したら新しい内容で確認し直す',async()=>{
  localStorage.clear()
  const year = new Date().getFullYear()
  const key = 'questboard-annual-v1'
  const goal = {year,id:'changed',month:3,title:'端末の目標'}
  localStorage.setItem(key,JSON.stringify([goal]))
  render(<SyncedAnnualBoard uid="reviewer"/>)
  const button = await screen.findByText('自分の目標を取り込む')
  localStorage.setItem(key,JSON.stringify([{...goal,photo:'追加された写真'}]))
  fireEvent.click(button)
  expect(await screen.findByText('自分の目標を取り込む')).toBeVisible()
  expect(store.has('users/reviewer/annual/'+year+'-changed')).toBe(false)
  fireEvent.click(screen.getByText('端末に残す'))
  await screen.findByText('Googleアカウントに同期済み')
  localStorage.clear()
})

test('別端末が編集した年間目標の削除を止め、下書きを保持する',async()=>{
  localStorage.clear()
  const year = new Date().getFullYear()
  const path = 'users/erase/annual/'+year+'-a'
  const goal = {id:'a',year,month:1,title:'旅'}
  store.set(path,goal)
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  vi.spyOn(window,'confirm').mockReturnValue(true)
  render(<SyncedAnnualBoard uid="erase"/>)
  fireEvent.click(await screen.findByText('旅'))
  fireEvent.change(screen.getByLabelText('やりたいこと'),{target:{value:'書きかけ'}})
  store.set(path,{...goal,title:'旅の計画'})
  fireEvent.click(screen.getByText('削除'))
  await screen.findByText(/別の端末で目標が更新/)
  expect(store.get(path)).toMatchObject({title:'旅の計画'})
  expect(localStorage.getItem('questboard-annual-draft:"erase":'+year+':edit:a')).toContain('書きかけ')
  vi.restoreAllMocks()
  localStorage.clear()
})

test('翌年に同じ目標が既にあれば別端末の達成記録を引き継ぎで消さない',async()=>{
  localStorage.clear()
  const year = new Date().getFullYear()
  const path = 'users/carry/annual/'
  const goal = {id:'a',year,month:1,title:'旅'}
  store.set(path+year+'-a',goal)
  vi.spyOn(window,'confirm').mockReturnValue(true)
  render(<SyncedAnnualBoard uid="carry"/>)
  const carry = await screen.findByText(/翌年に引き継ぐ/)
  const next = {...goal,year:year+1,note:'完了',date:(year+1)+'-02-01'}
  store.set(path+(year+1)+'-a',next)
  fireEvent.click(carry)
  await screen.findByText(/別の端末で目標が更新/)
  expect(store.get(path+(year+1)+'-a')).toEqual(next)
  vi.restoreAllMocks()
})

test('写真の下書きが容量不足で書けず通信も失敗した場合、入力を残して再送できる',async()=>{
  localStorage.clear()
  const year = new Date().getFullYear()
  const path = 'users/photo-retry/annual/'+year+'-a'
  const goal = {id:'a',year,month:1,title:'星空'}
  store.set(path,goal)
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  const photo = 'data:image/jpeg;base64,YQ=='
  const close = vi.fn()
  vi.stubGlobal('createImageBitmap',async()=>({width:800,height:600,close}))
  vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue({drawImage:vi.fn()} as unknown as CanvasRenderingContext2D)
  vi.spyOn(HTMLCanvasElement.prototype,'toDataURL').mockReturnValue(photo)
  const confirm = vi.spyOn(window,'confirm').mockReturnValue(false)
  const write = Storage.prototype.setItem
  vi.spyOn(Storage.prototype,'setItem').mockImplementation(function(this:Storage,key,value) {
    if (value.includes(photo)) throw new DOMException('full','QuotaExceededError')
    write.call(this,key,value)
  })
  try {
    vi.spyOn(await import('firebase/firestore'),'runTransaction').mockRejectedValueOnce(new Error('offline'))
    render(<SyncedAnnualBoard uid="photo-retry"/>)
    fireEvent.click(await screen.findByLabelText('星空を達成'))
    fireEvent.change(screen.getByLabelText('写真'),{target:{files:[new File(['a'],'sky.jpg')]}})
    expect(await screen.findByAltText('写真のプレビュー')).toHaveAttribute('src',photo)
    expect(close).toHaveBeenCalledOnce()
    fireEvent.change(screen.getByLabelText('感想'),{target:{value:'流れ星を見た'}})
    expect(screen.getByText(/下書きを保存できません/)).toBeVisible()
    fireEvent.click(screen.getByText('保存'))
    expect(await screen.findByText(/変更を保存できませんでした/)).toBeVisible()
    expect(store.get(path)).toEqual(goal)
    fireEvent.click(screen.getByText('閉じる'))
    expect(confirm).toHaveBeenCalledOnce()
    expect(screen.getByLabelText('感想')).toHaveValue('流れ星を見た')
    expect(screen.getByAltText('写真のプレビュー')).toHaveAttribute('src',photo)
    fireEvent.click(screen.getByText('保存'))
    await waitFor(()=>expect(store.get(path)).toMatchObject({photo,note:'流れ星を見た'}))
    expect(screen.queryByLabelText('感想')).toBeNull()
  } finally {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    localStorage.clear()
  }
})

test('引き継ぎの確認中に別端末で達成した目標は翌年へコピーしない',async()=>{
  localStorage.clear()
  const year = new Date().getFullYear()
  const path = 'users/finished/annual/'
  const goal = {id:'a',year,month:1,title:'旅行'}
  store.set(path+year+'-a',goal)
  vi.spyOn(window,'confirm').mockReturnValue(true)
  try {
    render(<SyncedAnnualBoard uid="finished"/>)
    const button = await screen.findByText(/翌年に引き継ぐ/)
    const done = {...goal,date:year+'-12-31',note:'行けた'}
    store.set(path+year+'-a',done)
    fireEvent.click(button)
    await screen.findByText(/別の端末で目標が更新/)
    expect(store.has(path+(year+1)+'-a')).toBe(false)
    expect(store.get(path+year+'-a')).toEqual(done)
  } finally { vi.restoreAllMocks() }
})
