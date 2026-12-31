import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import SyncedAnnualBoard from '../components/SyncedAnnualBoard'

const store = vi.hoisted(() => new Map<string,unknown>())
vi.mock('../lib/firebase', () => ({ db:{} }))
vi.mock('firebase/firestore', () => {
  const set = (id:string, value:unknown) => store.set(id,value)
  return {
    collection: (_:unknown, ...parts:string[]) => parts.join('/'),
    doc: (path:string,id:string) => path + '/' + id,
    runTransaction: (_:unknown, fn: (tx:unknown) => Promise<void>) =>
      fn({ get:(id:string) => ({exists:()=>store.has(id)}), set }),
    writeBatch: () => ({set, delete:(id:string)=>store.delete(id),commit:async()=>{}}),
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
  expect(screen.getByRole('status')).toHaveTextContent('年間ボードを同期中…')
  await screen.findByText('クラウド')
  expect(screen.queryByText('年間ボードを同期中…')).toBeNull()
  expect(store.get('users/alice/annual/'+(year+1)+'-one')).toMatchObject({photo:'photo',note:'感想'})
  expect(localStorage.getItem('questboard-annual-v1')).toBeNull()
  fireEvent.change(screen.getByLabelText('クラウドの予定月'),{target:{value:'6'}})
  expect(store.get(path)).toMatchObject({month:6})
  view.unmount()
  render(<SyncedAnnualBoard uid="bob"/>)
  await waitFor(()=>expect(screen.getByText('Googleアカウントに同期済み')).toBeVisible())
  expect(screen.queryByText('クラウド')).toBeNull()
})
