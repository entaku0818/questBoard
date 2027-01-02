import { fireEvent, render, screen } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import BucketList from '../bucket-list'

vi.mock('../lib/firebase', () => ({ auth: {currentUser:null}, db:{} }))
vi.mock('firebase/auth', () => ({ onAuthStateChanged: vi.fn() }))

test('保存して続けるとタイトル欄に戻り、通常保存で閉じる', () => {
  localStorage.clear()
  localStorage.setItem('questboard-onboarding-done','true')
  localStorage.setItem('questboard-tutorial-done','true')
  render(<BucketList/>)
  fireEvent.click(screen.getByText('＋ 追加'))
  const input = screen.getByLabelText('目標 1')
  fireEvent.change(input,{target:{value:'屋久島を歩く'}})
  fireEvent.keyDown(input,{key:'Enter'})
  expect(screen.getByLabelText('目標 2')).toHaveFocus()
  fireEvent.click(screen.getByText('保存して続ける'))
  expect(input).toHaveFocus()
  expect(input).toHaveValue('')
  fireEvent.change(input,{target:{value:'高尾山に登る'}})
  fireEvent.click(screen.getByText('保存'))
  expect(input).not.toBeInTheDocument()
  expect(screen.getByText('屋久島を歩く')).toBeVisible()
  expect(screen.getByText('高尾山に登る')).toBeVisible()
})

test('複数行の新規追加はメモを共有し、それぞれ別の項目になる', () => {
  localStorage.clear()
  localStorage.setItem('questboard-bucket-list','[]')
  render(<BucketList/>)
  fireEvent.click(screen.getByText('＋ 追加'))
  const field = screen.getByLabelText<HTMLInputElement | HTMLTextAreaElement>('目標 1')
  fireEvent.paste(field,{clipboardData:{getData:() => '旅行\n'+'あ'.repeat(101)}})
  expect(screen.getByText('2件保存')).toBeDisabled()
  fireEvent.click(screen.getByLabelText('目標 2 を削除'))
  field.select()
  fireEvent.paste(field,{clipboardData:{getData:() => ' 旅行 \n\n登山'}})
  expect(screen.getByLabelText('目標 2')).toHaveFocus()
  const form = field.closest('form')!
  fireEvent.change(form.querySelector('select')!,{target:{value:'旅行'}})
  fireEvent.change(form.querySelector('input[type=date]')!,{target:{value:'2027-08-01'}})
  fireEvent.change(screen.getByPlaceholderText('メモ'),{target:{value:'夏休み'}})
  fireEvent.click(screen.getByText('2件保存'))
  const items = JSON.parse(localStorage.getItem('questboard-bucket-list')!)
  expect(items).toMatchObject([{title:'旅行',notes:'夏休み'},{title:'登山',notes:'夏休み'}])
  for (const item of items) expect(item).toMatchObject({category:'旅行',deadline:'2027-08-01'})
  expect(items[0].id).not.toBe(items[1].id)
})

test('人生リストの初回入力でも複数行を追加する', () => {
  localStorage.clear()
  render(<BucketList/>)
  fireEvent.paste(screen.getByLabelText('目標 1'),{clipboardData:{getData:() => '読書\r\n\n散歩'}})
  fireEvent.click(screen.getByText('2件追加'))
  expect(JSON.parse(localStorage.getItem('questboard-bucket-list')!)).toMatchObject([{title:'読書'},{title:'散歩'}])
})

test('今年やるは同名でもIDで連携し、達成を取り消すと元の進行状態に戻る', async () => {
  const { default: AnnualBoard } = await import('../components/AnnualBoard')
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  localStorage.clear()
  const key = 'questboard-bucket-list'
  localStorage.setItem(key, JSON.stringify(['a','b'].map(id => ({
    id, title:'散歩', status:'進行中', category:'健康', notes:'早朝', deadline:'', createdAt:'2026-01-01'
  }))))
  const list = <AnnualBoard life={props => <BucketList {...props}/>}/>
  const view = render(list)
  fireEvent.click(screen.getAllByLabelText('散歩を今年やる')[0])
  expect(screen.getAllByLabelText('散歩を今年やる')).toHaveLength(1)
  expect(screen.getByText('今年の目標に追加済み')).toBeVisible()
  view.rerender(<AnnualBoard/>)
  expect(screen.getByLabelText('散歩の予定月')).toHaveValue('0')
  fireEvent.click(screen.getByLabelText('散歩を達成'))
  fireEvent.click(screen.getByText('保存'))
  view.rerender(list)
  expect(screen.getByText('完了', {selector:'li span'})).toBeVisible()
  expect(JSON.parse(localStorage.getItem(key)!)).toMatchObject([
    {id:'a',status:'完了',notes:'早朝'}, {id:'b',status:'進行中'}
  ])
  view.rerender(<AnnualBoard/>)
  vi.spyOn(window,'confirm').mockReturnValueOnce(true)
  fireEvent.click(screen.getByLabelText('散歩の達成を取り消す'))
  expect(JSON.parse(localStorage.getItem(key)!)[0].status).toBe('進行中')
  vi.restoreAllMocks()
})

test('人生リストの並べ替えはキャンセル可能で、保存後も順番を保持する', () => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event('close')) }
  localStorage.clear()
  const key = 'questboard-bucket-list'
  localStorage.setItem(key,JSON.stringify(['読書','散歩'].map(title => ({title,id:title,status:'未着手',category:'その他'}))))
  render(<BucketList/>)
  for (const action of ['キャンセル','順番を保存']) {
    fireEvent.click(screen.getByText(/並べ替え/,{selector:'button'}))
    fireEvent.click(screen.getByLabelText('読書を下へ'))
    fireEvent.click(screen.getByText(action))
    expect(JSON.parse(localStorage.getItem(key)!)[0].id).toBe(action === 'キャンセル' ? '読書' : '散歩')
  }
})

test('人生リストの追加を開き直すと目標とメモが戻り、保存後は空になる', () => {
  localStorage.clear()
  localStorage.setItem('questboard-bucket-list','[]')
  const first = render(<BucketList/>)
  fireEvent.click(screen.getByText('＋ 追加'))
  fireEvent.change(screen.getByLabelText('目標 1'),{target:{value:'読書'}})
  fireEvent.change(screen.getByPlaceholderText('メモ'),{target:{value:'図書館'}})
  first.unmount()
  render(<BucketList/>)
  fireEvent.click(screen.getByText('＋ 追加'))
  expect(screen.getByLabelText('目標 1')).toHaveValue('読書')
  expect(screen.getByPlaceholderText('メモ')).toHaveValue('図書館')
  fireEvent.click(screen.getByText('保存'))
  fireEvent.click(screen.getByText('＋ 追加'))
  expect(screen.getByLabelText('目標 1')).toHaveValue('')
})

test('端末の容量不足で登録に失敗したら入力を残して再試行できる', () => {
  localStorage.clear()
  render(<BucketList/>)
  const input = screen.getByLabelText('目標 1')
  fireEvent.change(input,{target:{value:'海を見る'}})
  const spy = vi.spyOn(Storage.prototype,'setItem').mockImplementationOnce(() => { throw new Error('quota') })
  fireEvent.click(screen.getByText('追加'))
  spy.mockRestore()
  expect(input).toHaveValue('海を見る')
  expect(screen.getByRole('alert')).toHaveTextContent('再試行')
  fireEvent.click(screen.getByText('追加'))
  expect(input).toHaveValue('')
  expect(localStorage.getItem('questboard-life-draft:null:rapid')).toBeNull()
})

test('最後のアクションを未完了に戻すと人生リストを進行中に戻し、古い達成情報を残さない', () => {
  localStorage.clear()
  localStorage.setItem('questboard-onboarding-done','true')
  localStorage.setItem('questboard-tutorial-done','true')
  const key = 'questboard-bucket-list'
  localStorage.setItem(key, JSON.stringify([{
    id:'a', title:'散歩', category:'健康', status:'完了', beforeCheck:'未着手',
    notes:'早朝', actions:[{id:'step', text:'公園へ行く', done:true}]
  }]))
  render(<BucketList/>)
  fireEvent.click(screen.getByText('散歩'))
  fireEvent.click(screen.getByRole('button',{name:'公園へ行く',pressed:true}))
  const read = () => JSON.parse(localStorage.getItem(key)!)[0]
  expect(read().status).toBe('進行中')
  expect(read().beforeCheck).toBeUndefined()
  expect(read().notes).toBe('早朝')
  fireEvent.click(screen.getByRole('button',{name:'公園へ行く',pressed:false}))
  expect(read().status).toBe('完了')
  expect(read().beforeCheck).toBeUndefined()
})

test('アクション下書きは目標ごとに復元し、変換中や保存失敗時は消さない', () => {
  localStorage.clear()
  const key = 'questboard-bucket-list'
  localStorage.setItem(key, JSON.stringify(['旅行','読書'].map((title,id) => ({
    id:String(id), title, status:'未着手', category:'その他', notes:'', deadline:'', createdAt:'2027-01-01'
  }))))
  const input = () => screen.getByPlaceholderText(/アクションを追加/)
  const open = (name:string) => fireEvent.click(screen.getByText(name,{selector:'.bucket-list__item-title'}))
  const view = render(<BucketList/>)
  open('旅行')
  fireEvent.change(input(),{target:{value:'宿を探す'}})
  fireEvent.keyDown(input(),{key:'Enter',isComposing:true})
  expect(input()).toHaveValue('宿を探す')
  open('読書')
  expect(input()).toHaveValue('')
  view.unmount()
  render(<BucketList/>)
  open('旅行')
  expect(input()).toHaveValue('宿を探す')
  const set = vi.spyOn(Storage.prototype,'setItem').mockImplementationOnce(()=>{throw new Error('quota')})
  fireEvent.keyDown(input(),{key:'Enter'})
  set.mockRestore()
  expect(input()).toHaveValue('宿を探す')
  expect(screen.getByRole('alert')).toHaveTextContent('保存できませんでした')
  fireEvent.keyDown(input(),{key:'Enter'})
  expect(input()).toHaveValue('')
  expect(localStorage.getItem('questboard-life-draft:null:action:0')).toBeNull()
  expect(JSON.parse(localStorage.getItem(key)!)[0].actions).toMatchObject([{text:'宿を探す'}])
})

test('人生リストの登録後に別タブの新規下書きを消さない', () => {
  localStorage.clear()
  localStorage.setItem('questboard-onboarding-done','true')
  localStorage.setItem('questboard-tutorial-done','true')
  render(<BucketList/>)
  fireEvent.click(screen.getByText('＋ 追加'))
  fireEvent.change(screen.getByLabelText('目標 1'),{target:{value:'旅行'}})
  const key = 'questboard-life-draft:null:new'
  expect(localStorage.getItem(key)).toContain('旅行')
  const newer = JSON.stringify({title:'読書'})
  localStorage.setItem(key,newer)
  fireEvent.click(screen.getByText('保存して続ける'))
  expect(localStorage.getItem(key)).toBe(newer)
  expect(screen.getByLabelText('目標 1')).toHaveValue('読書')
})
