import { beforeEach, expect, test, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import AnnualBoard from '../components/AnnualBoard'

beforeEach(() => {
  localStorage.clear()
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
})

function add(title: string) {
  fireEvent.change(screen.getByLabelText('目標 1'), { target: { value: title } })
  fireEvent.click(screen.getByText('追加'))
}

test('月の変更を保存して再表示できる', () => {
  const view = render(<AnnualBoard />)
  add('観戦')
  fireEvent.change(screen.getByLabelText('観戦の予定月'), { target: { value: '3' } })
  view.unmount()
  render(<AnnualBoard />)
  expect(screen.getByLabelText('観戦の予定月')).toHaveValue('3')
  fireEvent.click(screen.getByRole('button', { name:'4月' }))
  expect(screen.queryByText('観戦')).toBeNull()
})

test('感想を振り返り、未達成の項目だけを一度引き継ぐ', () => {
  vi.spyOn(window, 'confirm').mockReturnValue(true)
  render(<AnnualBoard />)
  add('旅行')
  fireEvent.click(screen.getByText('閉じる'))
  add('読書')
  fireEvent.click(screen.getByLabelText('旅行を達成'))
  fireEvent.change(screen.getByLabelText('感想'), { target: { value:'楽しかった' } })
  fireEvent.click(screen.getByText('保存'))
  fireEvent.click(screen.getByText('振り返り'))
  expect(screen.getByText('楽しかった')).toBeVisible()
  expect(screen.getByText('50%')).toBeVisible()
  fireEvent.click(screen.getByText('未達成の1件を翌年に引き継ぐ'))
  expect(screen.queryByText('未達成の1件を翌年に引き継ぐ')).toBeNull()
  fireEvent.click(screen.getByLabelText('翌年'))
  fireEvent.click(screen.getByText('リスト'))
  expect(screen.getByText('読書')).toBeVisible()
  expect(screen.queryByText('旅行')).toBeNull()
  vi.restoreAllMocks()
})

test('先月は予定月ではなく達成日で集計し、年をまたぐ記録を表示できる', () => {
  const now = new Date()
  const last = new Date(now.getFullYear(),now.getMonth()-1,1)
  const previous = last.getFullYear()+'-'+String(last.getMonth()+1).padStart(2,'0')+'-10'
  localStorage.setItem('questboard-annual-v1',JSON.stringify([
    {id:'a',title:'読了',year:now.getFullYear()-1,month:0,date:previous},
    {id:'b',title:'予定のみ',year:now.getFullYear(),month:last.getMonth()+1},
  ]))
  render(<AnnualBoard/>)
  fireEvent.click(screen.getByText('振り返り'))
  fireEvent.click(screen.getByText('先月'))
  expect(screen.getByRole('img')).toHaveAccessibleName(/1件達成。読了/)
  expect(screen.queryByText('予定のみ')).toBeNull()
  fireEvent.click(screen.getByLabelText('目標名を隠す'))
  expect(screen.getByRole('img')).not.toHaveAccessibleName(/読了/)
  fireEvent.click(screen.getByText('今月'))
  expect(screen.getByRole('img')).toHaveAccessibleName(/0件達成/)
})

test('最初の未達成目標を画像とリンクで共有でき、非選択の目標はURLに含めない', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined)
  Object.defineProperty(navigator,'clipboard',{value:{writeText},configurable:true})
  render(<AnnualBoard/>)
  add('旅行')
  expect(screen.getByRole('img')).toHaveAccessibleName(/1件の目標。旅行/)
  fireEvent.click(screen.getByText('閉じる'))
  add('読書')
  expect(screen.queryByRole('dialog')).toBeNull()
  fireEvent.click(screen.getByText('目標をシェア'))
  fireEvent.click(screen.getByText(/載せる目標/))
  fireEvent.click(screen.getByLabelText('読書'))
  fireEvent.click(screen.getByText('リンクをコピー'))
  await screen.findByText('リンクをコピーしました')
  const url = new URL(writeText.mock.calls[0][0])
  expect(url.pathname).toBe('/goals')
  expect(url.searchParams.getAll('goal')).toEqual(['旅行'])
  expect(url.searchParams.get('count')).toBe('2')
})

test('未ログインの年間ボードでは共有画面を閉じた後に同期を案内する', () => {
  render(<AnnualBoard login={<button>ログイン</button>}/>)
  add('旅行')
  expect(screen.queryByText('ログイン')).toBeNull()
  fireEvent.click(screen.getByText('閉じる'))
  expect(screen.getByText('ログイン')).toBeVisible()
  fireEvent.click(screen.getByText('あとで'))
  expect(screen.getByText('旅行')).toBeVisible()
})

test('連続追加では予定月を維持し、入力欄に戻る', () => {
  render(<AnnualBoard/>)
  fireEvent.change(screen.getByLabelText('予定月'), {target:{value:'5'}})
  add('旅行')
  add('読書')
  expect(screen.getByLabelText('読書の予定月')).toHaveValue('5')
  expect(screen.getByLabelText('目標 1')).toHaveValue('')
  expect(screen.getByLabelText('目標 1')).toHaveFocus()
})

test('複数行の目標を空行を除いて同じ月に追加する', () => {
  render(<AnnualBoard/>)
  fireEvent.change(screen.getByLabelText('予定月'), {target:{value:'7'}})
  const field = screen.getByLabelText<HTMLInputElement | HTMLTextAreaElement>('目標 1')
  fireEvent.paste(field,{clipboardData:{getData:() => '旅行\n'+'あ'.repeat(151)}})
  expect(screen.getByText('2件追加')).toBeDisabled()
  fireEvent.click(screen.getByLabelText('目標 2 を削除'))
  field.select()
  fireEvent.paste(field,{clipboardData:{getData:() => ' 旅行 \r\n  \n登山'}})
  expect(screen.getByLabelText('目標 2')).toHaveFocus()
  fireEvent.click(screen.getByText('2件追加'))
  expect(screen.getByLabelText('旅行の予定月')).toHaveValue('7')
  expect(screen.getByLabelText('登山の予定月')).toHaveValue('7')
  expect(field).toHaveValue('')
})

test('翌年に引き継いだ達成が残る間は人生リストの完了を維持する', () => {
  const year = new Date().getFullYear()
  const goal = {year, id:'life-a', bucketId:'a', month:0, title:'旅'}
  localStorage.setItem('questboard-annual-v1', JSON.stringify([goal]))
  const key = 'questboard-bucket-list'
  localStorage.setItem(key, JSON.stringify([{id:'a',status:'未着手'}]))
  vi.spyOn(window,'confirm').mockReturnValue(true)
  render(<AnnualBoard/>)
  fireEvent.click(screen.getByText('未達成の1件を翌年に引き継ぐ'))
  fireEvent.click(screen.getByLabelText('翌年'))
  fireEvent.click(screen.getByLabelText('旅を達成'))
  fireEvent.click(screen.getByText('保存'))
  expect(JSON.parse(localStorage.getItem(key)!)[0].status).toBe('完了')
  fireEvent.click(screen.getByLabelText('前年'))
  fireEvent.click(screen.getByLabelText('旅を達成'))
  fireEvent.click(screen.getByText('保存'))
  fireEvent.click(screen.getByLabelText('旅の達成を取り消す'))
  expect(JSON.parse(localStorage.getItem(key)!)[0].status).toBe('完了')
  vi.restoreAllMocks()
})

test('予定月を絞って並べ替えても他の月の位置と連携を維持する', () => {
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event('close')) }
  const year = new Date().getFullYear()
  localStorage.setItem('questboard-annual-v1', JSON.stringify(['海','山','川'].map((title,i) =>
    ({id:title, title, year, month:i === 1 ? 2 : 1, bucketId:title}))))
  const view = render(<AnnualBoard/>)
  fireEvent.click(screen.getByRole('button',{name:'1月'}))
  fireEvent.click(screen.getByText(/並べ替え/,{selector:'button'}))
  fireEvent.click(screen.getByLabelText('川を上へ'))
  fireEvent.click(screen.getByText('順番を保存'))
  view.unmount()
  render(<AnnualBoard/>)
  expect(screen.getAllByRole('article').map(row => row.querySelector('b')?.textContent)).toEqual(['川','山','海'])
  expect(screen.getAllByText('人生リストから')).toHaveLength(3)
})

test('年間ボードもEnterで保存せず次の目標に移動し、空行は登録しない', () => {
  render(<AnnualBoard/>)
  const first = screen.getByLabelText('目標 1')
  fireEvent.change(first,{target:{value:'旅行'}})
  fireEvent.keyDown(first,{key:'Enter',isComposing:true})
  expect(screen.queryByLabelText('目標 2')).toBeNull()
  fireEvent.keyDown(first,{key:'Enter'})
  expect(screen.getByLabelText('目標 2')).toHaveFocus()
  expect(screen.queryByRole('article')).toBeNull()
  fireEvent.click(screen.getByText('追加'))
  expect(screen.getAllByRole('article')).toHaveLength(1)
  expect(screen.queryByLabelText('目標 2')).toBeNull()
})

test('下書きは年とアカウント別に復元し、登録したら消す', () => {
  const first = render(<AnnualBoard owner="a"/>)
  fireEvent.change(screen.getByLabelText('予定月'),{target:{value:'7'}})
  fireEvent.change(screen.getByLabelText('目標 1'),{target:{value:'水泳'}})
  fireEvent.click(screen.getByLabelText('翌年'))
  expect(screen.getByLabelText('目標 1')).toHaveValue('')
  first.unmount()
  const other = render(<AnnualBoard owner="b"/>)
  expect(screen.getByLabelText('目標 1')).toHaveValue('')
  other.unmount()
  const second = render(<AnnualBoard owner="a"/>)
  expect(screen.getByLabelText('予定月')).toHaveValue('7')
  expect(screen.getByLabelText('目標 1')).toHaveValue('水泳')
  fireEvent.click(screen.getByText('追加'))
  second.unmount()
  render(<AnnualBoard owner="a"/>)
  expect(screen.getByLabelText('目標 1')).toHaveValue('')
  expect(screen.getAllByRole('article')).toHaveLength(1)
})

test('感想は下書きから再開でき、保存までは達成にならない', () => {
  const first = render(<AnnualBoard/>)
  add('旅')
  fireEvent.click(screen.getByText('閉じる'))
  fireEvent.click(screen.getByLabelText('旅を達成'))
  fireEvent.change(screen.getByLabelText('感想'),{target:{value:'最高'}})
  first.unmount()
  render(<AnnualBoard/>)
  fireEvent.click(screen.getByLabelText('旅を達成'))
  expect(screen.getByLabelText('感想')).toHaveValue('最高')
  fireEvent.click(screen.getByText('下書きを破棄'))
  fireEvent.click(screen.getByLabelText('旅を達成'))
  expect(screen.getByLabelText('感想')).toHaveValue('')
})

test('記録の下書きがあっても予定の編集だけでは達成せず、感想を再開できる', () => {
  render(<AnnualBoard/>)
  add('旅行')
  fireEvent.click(screen.getByText('閉じる'))
  fireEvent.click(screen.getByLabelText('旅行を達成'))
  fireEvent.change(screen.getByLabelText('感想'),{target:{value:'晴天'}})
  fireEvent.click(screen.getByText('閉じる'))
  fireEvent.click(screen.getByText('旅行'))
  expect(screen.queryByLabelText('達成日')).toBeNull()
  fireEvent.change(screen.getByLabelText('やりたいこと'),{target:{value:'京都旅行'}})
  fireEvent.click(screen.getByText('保存'))
  fireEvent.click(screen.getByLabelText('京都旅行を達成'))
  expect(screen.getByLabelText('感想')).toHaveValue('晴天')
  expect(screen.getByLabelText('やりたいこと')).toHaveValue('京都旅行')
})

test('取り込み中の端末の記録はログアウト後のゲストや別タブに表示しない', () => {
  const key = 'questboard-annual-v1'
  localStorage.setItem(key, JSON.stringify([{id:'p',year:new Date().getFullYear(),month:0,title:'非公開の目標'}]))
  const view = render(<AnnualBoard />)
  expect(screen.getByText('非公開の目標')).toBeVisible()
  localStorage.setItem(key+'-owner','alice')
  fireEvent(window,new StorageEvent('storage',{key:key+'-owner'}))
  expect(screen.queryByText('非公開の目標')).toBeNull()
  expect(screen.getByRole('status')).toHaveTextContent('取り込み途中')
  localStorage.removeItem(key)
  localStorage.removeItem(key+'-owner')
  fireEvent(window,new StorageEvent('storage',{key:key+'-owner'}))
  expect(screen.queryByText('非公開の目標')).toBeNull()
  view.unmount()
  localStorage.setItem('questboard-bucket-list','[{"title":"同期途中"}]')
  localStorage.setItem('questboard-bucket-list-owner','alice')
  const life = vi.fn()
  render(<AnnualBoard life={life}/>)
  expect(life).not.toHaveBeenCalled()
  expect(screen.getByRole('status')).toHaveTextContent('ログイン')
})

test('目標名だけの下書きを復元しても別端末で更新した感想・写真・予定月を残す', () => {
  const year = new Date().getFullYear()
  const goal = {id:'a',year,month:2,title:'旅',date:year+'-02-01',note:'旧',photo:'old'}
  const save = vi.fn(()=>true)
  const cloud = {goals:[goal],status:'同期済み',save}
  const view = render(<AnnualBoard owner="a" cloud={cloud}/>)
  fireEvent.click(screen.getByText('旅'))
  fireEvent.change(screen.getByLabelText('やりたいこと'),{target:{value:'旅の記録'}})
  view.unmount()
  const latest = {...goal,note:'最新',month:4,photo:'new'}
  render(<AnnualBoard owner="a" cloud={{...cloud,goals:[latest]}}/>)
  fireEvent.click(screen.getByText('旅'))
  expect(screen.getByLabelText('感想')).toHaveValue('最新')
  expect(screen.getByAltText('写真のプレビュー')).toHaveAttribute('src','new')
  fireEvent.click(screen.getByText('保存'))
  expect(save).toHaveBeenCalledWith([expect.objectContaining({...latest,title:'旅の記録'})],undefined,false,expect.any(Function),expect.any(Function))
})

test('下書きと保存済みの感想が競合した場合は明示的に選ぶまで書き込まない', () => {
  const year = new Date().getFullYear()
  const goal = {id:'a',year,month:2,title:'旅',date:year+'-02-01',note:'旧'}
  const save = vi.fn(()=>true)
  const cloud = {goals:[goal],status:'同期済み',save}
  const view = render(<AnnualBoard owner="a" cloud={cloud}/>)
  fireEvent.click(screen.getByText('旅'))
  fireEvent.change(screen.getByLabelText('感想'),{target:{value:'書きかけ'}})
  view.unmount()
  render(<AnnualBoard owner="a" cloud={{...cloud,goals:[{...goal,note:'最新'}]}}/>)
  fireEvent.click(screen.getByText('旅'))
  expect(screen.getByRole('alert')).toHaveTextContent('感想')
  fireEvent.submit(screen.getByLabelText('感想').closest('form')!)
  expect(save).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText('下書きを使って編集'))
  expect(screen.getByLabelText('感想')).toHaveValue('書きかけ')
})

test('年間目標の登録中に別タブが入力した目標と予定月を保持する', () => {
  const key = 'questboard-annual-draft:"a":'+new Date().getFullYear()
  const newer = JSON.stringify({rows:['読書'],month:8})
  const save = vi.fn((_goals, _life, _sorting, done) => {
    localStorage.setItem(key,newer)
    done()
    return true
  })
  render(<AnnualBoard owner="a" cloud={{goals:[],status:'同期済み',save}}/>)
  add('旅行')
  expect(localStorage.getItem(key)).toBe(newer)
  expect(screen.getByLabelText('目標 1')).toHaveValue('読書')
  expect(screen.getByLabelText('予定月')).toHaveValue('8')
})
