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
  fireEvent.change(search,{target:{value:'健康'}})
  expect(screen.getByRole('article')).toHaveTextContent('未着手')
  fireEvent.change(search,{target:{value:''}})
  fireEvent.click(screen.getByText('すべて'))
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
