import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { test, expect, vi } from 'vitest'
import LifeShare from '../components/LifeShare'
import { GET } from '../../app/api/share/[uid]/route'

const {get,where,setDoc} = vi.hoisted(() => ({get:vi.fn(),where:vi.fn(),setDoc:vi.fn()}))
vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: () => ({collection:() => ({where})})
}))
vi.mock('../lib/firebase', () => ({auth:{currentUser:{uid:'owner'}},db:{}}))
vi.mock('firebase/firestore', () => ({doc:()=> 'users/owner',setDoc}))
const request = (uid:string) => GET(new Request('https://example.test'), {params:Promise.resolve({uid})})

test('旧アカウントIDは検索せず、新しい共有は選択した公開項目のみで停止できる', async () => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  expect((await request('owner')).status).toBe(404)
  expect(where).not.toHaveBeenCalled()
  const items = ['公開','非公開'].map(title => ({id:title,title,category:'旅行',status:'進行中',notes:'秘密',deadline:'2027-12-01'}))
  const view = render(<LifeShare uid="owner" items={items}/>)
  fireEvent.click(screen.getByText('共有'))
  fireEvent.click(screen.getAllByRole('checkbox')[0])
  fireEvent.click(screen.getByText('1件のリンクを作成'))
  await screen.findByText('リンクを作成しました。')
  const {lifeShare} = setDoc.mock.calls[0][1]
  expect(lifeShare.items).toEqual([{title:'公開',category:'旅行',status:'進行中'}])
  where.mockReturnValue({limit:()=>({get})})
  get.mockResolvedValue({docs:[{data:()=>({bucketList:items,lifeShare:{...lifeShare,items:[items[0]]}})}]})
  const result = await request(lifeShare.token)
  expect(where).toHaveBeenCalledWith('lifeShare.token','==',lifeShare.token)
  expect(await result.json()).toEqual({bucketList:[{...lifeShare.items[0],id:'0'}]})
  expect(result.headers.get('cache-control')).toContain('no-store')
  view.rerender(<LifeShare uid="owner" items={items} token={lifeShare.token}/>)
  fireEvent.click(screen.getByText('共有を停止'))
  await waitFor(() => expect(setDoc).toHaveBeenLastCalledWith('users/owner',{lifeShare:null},{merge:true}))
  get.mockResolvedValue({docs:[]})
  expect((await request(lifeShare.token)).status).toBe(404)
})
