import { render, screen, fireEvent } from '@testing-library/react'
import { test, expect, vi } from 'vitest'
import GoalOverview from '../components/GoalOverview'

vi.mock('../lib/firebase', () => ({db:{}}))
vi.mock('firebase/firestore', () => ({
  doc: vi.fn(),
  onSnapshot: (_:unknown, cb: (snapshot: { data: () => { bucketList: { id:string; title:string; category:string; status:string }[] } }) => void) => {
    cb({data:() => ({bucketList:[{id:'cloud',title:'水泳',category:'健康',status:'進行中'}]})})
    return () => {}
  }
}))

test('一覧はIDで連携し、未連携の同名目標を残して年・検索・達成で絞り込む', () => {
  const year = new Date().getFullYear()
  localStorage.setItem('questboard-bucket-list',JSON.stringify([
    {id:'a',title:'海',category:'旅行',status:'完了'},
    {id:'b',title:'海',category:'健康',status:'未着手'},
  ]))
  render(<GoalOverview annual={[
    {id:'1',year,month:2,title:'海',bucketId:'a',date:year+'-02-01'},
    {id:'2',year,month:0,title:'散歩'},
    {id:'3',year:year-1,month:3,title:'山'},
  ]}/>)
  expect(screen.getAllByRole('article')).toHaveLength(3)
  expect(screen.getAllByText('海')).toHaveLength(2)
  fireEvent.click(screen.getByRole('button',{name:'達成済み'}))
  expect(screen.getByRole('article')).toHaveTextContent('旅行')
  fireEvent.click(screen.getByText('人生リスト',{selector:'button'}))
  const search = screen.getByRole('searchbox')
  fireEvent.change(search,{target:{value:'海　健康'}})
  expect(screen.queryByRole('article')).toBeNull()
  fireEvent.click(screen.getByRole('button',{name:'未達成'}))
  expect(screen.getByRole('article')).toHaveTextContent('未着手')
  fireEvent.click(screen.getByText('条件をクリア'))
  expect(search).toHaveValue('')
  expect(screen.getAllByRole('article')).toHaveLength(3)
  fireEvent.change(screen.getByRole('combobox'),{target:{value:String(year-1)}})
  expect(screen.getByText('山')).toBeVisible()
  expect(screen.queryByText('散歩')).toBeNull()
  localStorage.clear()
})

test('ログイン中の一覧は端末の人生リストを混ぜない', () => {
  localStorage.setItem('questboard-bucket-list',JSON.stringify([{id:'local',title:'端末'}]))
  render(<GoalOverview uid="user" annual={[]}/>)
  expect(screen.getByText('水泳')).toBeVisible()
  expect(screen.queryByText('端末')).toBeNull()
  localStorage.clear()
})

test('一覧から人生リストを編集してチェックを戻すと進行中に戻る', () => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  const key = 'questboard-bucket-list'
  localStorage.setItem(key,JSON.stringify([{id:'a',title:'水泳',category:'健康',status:'進行中',actions:[{id:'task'}]}]))
  render(<GoalOverview annual={[]}/>)
  fireEvent.click(screen.getByLabelText('水泳を編集'))
  fireEvent.change(screen.getByLabelText('目標名'),{target:{value:'海で泳ぐ'}})
  fireEvent.click(screen.getByText('保存'))
  fireEvent.click(screen.getByLabelText('海で泳ぐを達成'))
  expect(JSON.parse(localStorage.getItem(key)!)[0].status).toBe('完了')
  fireEvent.click(screen.getByLabelText('海で泳ぐの達成を取り消す'))
  expect(JSON.parse(localStorage.getItem(key)!)[0]).toMatchObject({title:'海で泳ぐ',status:'進行中',actions:[{id:'task'}]})
  localStorage.clear()
})

test('一覧で年間目標を編集し、達成と取り消しを連携元に反映する', async () => {
  const {default: AnnualBoard} = await import('../components/AnnualBoard')
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  const year = new Date().getFullYear()
  localStorage.setItem('questboard-annual-v1',JSON.stringify([{id:'annual',bucketId:'a',title:'海',year,month:1}]))
  const key = 'questboard-bucket-list'
  localStorage.setItem(key,JSON.stringify([{id:'a',title:'海',status:'進行中',category:'旅行'}]))
  render(<AnnualBoard life={props => <GoalOverview {...props}/>}/>)
  fireEvent.change(screen.getByRole('searchbox'),{target:{value:'海'}})
  fireEvent.click(screen.getByLabelText('海を編集'))
  fireEvent.change(screen.getByLabelText('やりたいこと'),{target:{value:'海へ行く'}})
  fireEvent.change(screen.getByLabelText('予定月'),{target:{value:'8'}})
  fireEvent.click(screen.getByText('保存'))
  expect(screen.getByRole('article')).toHaveTextContent('8月')
  fireEvent.click(screen.getByLabelText('海へ行くを達成'))
  fireEvent.change(screen.getByLabelText('感想'),{target:{value:'晴れ'}})
  fireEvent.click(screen.getByText('保存'))
  expect(screen.getByRole('article')).toHaveTextContent('人生リスト（完了）')
  vi.spyOn(window,'confirm').mockReturnValue(true)
  fireEvent.click(screen.getByLabelText('海へ行くの達成を取り消す'))
  expect(screen.getByRole('article')).toHaveTextContent('人生リスト（進行中）')
  expect(screen.getByRole('searchbox')).toHaveValue('海')
  vi.restoreAllMocks()
  localStorage.clear()
})

test('一覧で編集中に別タブで達成した目標を未達成に戻さず、同じ項目の競合では下書きを残す', () => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  localStorage.clear()
  const key = 'questboard-bucket-list'
  const item = {id:'b',title:'練習',category:'健康',status:'進行中'}
  localStorage.setItem(key,JSON.stringify([item]))
  render(<GoalOverview annual={[]}/>)
  fireEvent.click(screen.getByLabelText('練習を編集'))
  fireEvent.change(screen.getByLabelText('目標名'),{target:{value:'水泳'}})
  const done = {...item,status:'完了',beforeCheck:'進行中'}
  localStorage.setItem(key,JSON.stringify([done]))
  fireEvent.click(screen.getByText('保存'))
  expect(JSON.parse(localStorage.getItem(key)!)).toEqual([{...done,title:'水泳'}])
  fireEvent.click(screen.getByLabelText('水泳を編集'))
  fireEvent.change(screen.getByLabelText('目標名'),{target:{value:'海で泳ぐ'}})
  localStorage.setItem(key,JSON.stringify([{...done,title:'川で泳ぐ'}]))
  fireEvent.click(screen.getByText('保存'))
  expect(screen.getByRole('alert')).toHaveTextContent('別の端末')
  expect(localStorage.getItem(key)).toContain('川で泳ぐ')
  expect(localStorage.getItem('questboard-life-draft:null:edit:b')).toContain('海で泳ぐ')
  localStorage.clear()
})
