import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, expect, test, vi } from 'vitest'
import { auth } from '../lib/firebase'
import { signInWithPopup } from 'firebase/auth'
import GoalOnboarding from '../components/GoalOnboarding'

vi.mock('firebase/auth', () => ({ signInWithPopup: vi.fn() }))
vi.mock('../lib/firebase', () => ({ auth: { currentUser: null }, googleProvider: {} }))

beforeEach(() => {
  localStorage.clear()
  Object.assign(auth,{currentUser:null})
  vi.clearAllMocks()
})

test('入力後にだけログインを表示し、キャンセルと再読み込みを経ても既存の目標を残す', async () => {
  const finish = vi.fn()
  const view = render(<GoalOnboarding onFinish={finish}/>)
  expect(screen.queryByText(/Google/)).toBeNull()
  expect(screen.getByText('次へ')).toBeDisabled()
  fireEvent.change(screen.getByLabelText('目標 1'), { target:{value:'  登山  '} })
  fireEvent.click(screen.getByText('次へ'))
  expect(screen.getByRole('img')).toHaveAccessibleName(/登山/)
  expect(screen.getByText('画像でシェア')).toBeVisible()
  expect(screen.getByText('リンクでシェア')).toBeVisible()
  expect(screen.queryByRole('button',{name:/Google/})).toBeNull()
  fireEvent.click(screen.getByText('次へ進む'))
  expect(signInWithPopup).not.toHaveBeenCalled()
  vi.mocked(signInWithPopup).mockRejectedValueOnce(new Error('cancelled'))
  fireEvent.click(screen.getByRole('button',{name:/Google/}))
  await screen.findByRole('alert')
  expect(finish).not.toHaveBeenCalled()
  expect(localStorage.getItem('questboard-annual-v1')).toBeNull()
  view.unmount()
  localStorage.setItem('questboard-annual-v1', JSON.stringify([{ title:'読書' }]))
  render(<GoalOnboarding onFinish={finish}/>)
  expect(screen.getByText('登山')).toBeVisible()
  vi.mocked(signInWithPopup).mockImplementationOnce(async () => {
    Object.assign(auth,{currentUser:{uid:'alice'}})
    return {user:auth.currentUser} as never
  })
  fireEvent.click(screen.getByRole('button',{name:/Google/}))
  await waitFor(() => expect(finish).toHaveBeenCalledOnce())
  expect(JSON.parse(localStorage.getItem('questboard-annual-v1')!)).toEqual([{title:'読書'}])
  expect(JSON.parse(localStorage.getItem('questboard-annual-pending:"alice"')!)).toEqual([
    expect.objectContaining({ title:'登山', month:0 }),
  ])
  expect(localStorage.getItem('questboard-welcome-draft')).toBeNull()
})

test('複数の目標を確認画面から修正できる', () => {
  render(<GoalOnboarding onFinish={vi.fn()}/>)
  fireEvent.change(screen.getByLabelText('目標 1'), {target:{ value:'旅行' }})
  fireEvent.click(screen.getByText('＋ 目標を追加'))
  fireEvent.change(screen.getByLabelText('目標 2'), {target:{ value:'読書' }})
  fireEvent.click(screen.getByText('次へ'))
  fireEvent.click(screen.getByText('目標を編集'))
  fireEvent.click(screen.getByLabelText('目標 1 を削除'))
  fireEvent.click(screen.getByText('次へ'))
  expect(screen.getByRole('img')).toHaveAccessibleName(/読書/)
  fireEvent.click(screen.getByText('次へ進む'))
  expect(screen.getByText('読書')).toBeVisible()
  expect(screen.queryByText('旅行')).toBeNull()
})

test('初回に年間の流れとテーマ、月別・年間の作例を表示する', () => {
  render(<GoalOnboarding onFinish={vi.fn()}/>)
  expect(screen.getByText('年末にまとめる')).toBeVisible()
  expect(screen.getByRole('group',{name:'テーマカラー'})).toBeVisible()
  expect(screen.getAllByRole('img')).toHaveLength(2)
})

test('使い方を何度開いて閉じても初回設定や目標を変更しない', () => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  const close = vi.fn()
  const finish = vi.fn()
  localStorage.setItem('questboard-annual-v1','[{"title":"既存"}]')
  for (let i=0; i<2; i++) {
    const view = render(<GoalOnboarding onFinish={finish} onDismiss={close}/>)
    expect(screen.getByLabelText('目標 1')).toHaveValue('')
    fireEvent.change(screen.getByLabelText('目標 1'),{target:{value:'旅行'}})
    fireEvent.click(screen.getByText('次へ'))
    fireEvent.click(screen.getByText('閉じる ×'))
    view.unmount()
  }
  expect(close).toHaveBeenCalledTimes(2)
  expect(finish).not.toHaveBeenCalled()
  expect(localStorage.getItem('questboard-welcome-draft')).toBeNull()
  expect(localStorage.getItem('questboard-annual-v1')).toBe('[{"title":"既存"}]')
})

test('変換の確定では進まず、Enterで次の欄に移り複数行を展開する', () => {
  render(<GoalOnboarding onFinish={vi.fn()}/>)
  const first = screen.getByLabelText('目標 1')
  fireEvent.change(first, {target:{value:'旅行'}})
  fireEvent.keyDown(first, {key:'Enter', isComposing:true})
  expect(screen.queryByLabelText('目標 2')).toBeNull()
  fireEvent.keyDown(first, {key:'Enter', isComposing:false, keyCode:229})
  expect(screen.queryByLabelText('目標 2')).toBeNull()
  expect(first).toHaveValue('旅行')
  fireEvent.keyDown(first, {key:'Enter'})
  const next = screen.getByLabelText('目標 2')
  expect(next).toHaveFocus()
  fireEvent.paste(next, {clipboardData:{getData:() => '読書\r\n\n 登山 '}})
  expect(next).toHaveValue('読書')
  expect(screen.getByLabelText('目標 3')).toHaveValue('登山')
  expect(screen.getByLabelText('目標 3')).toHaveFocus()
})

test('次へ進む前の入力とシェアから戻った編集内容を復元する', () => {
  const open = () => render(<GoalOnboarding onFinish={vi.fn()}/>)
  const first = open()
  fireEvent.paste(screen.getByLabelText('目標 1'),{clipboardData:{getData:()=> '読書\n旅行'}})
  first.unmount()
  const second = open()
  expect(screen.getByLabelText('目標 2')).toHaveValue('旅行')
  fireEvent.click(screen.getByText('次へ'))
  fireEvent.click(screen.getByText('目標を編集'))
  fireEvent.change(screen.getByLabelText('目標 1'),{target:{value:'登山'}})
  second.unmount()
  open()
  expect(screen.getByLabelText('目標 1')).toHaveValue('登山')
  expect(localStorage.getItem('questboard-annual-v1')).toBeNull()
})

test('認証中にアカウントが変わったら両方への保存を止め、下書きと保存先を表示する', async () => {
  const finish = vi.fn()
  render(<GoalOnboarding onFinish={finish}/>)
  fireEvent.change(screen.getByLabelText('目標 1'), {target:{value:'旅行'}})
  fireEvent.click(screen.getByText('次へ'))
  fireEvent.click(screen.getByText('次へ進む'))
  vi.mocked(signInWithPopup).mockImplementationOnce(async () => {
    Object.assign(auth,{currentUser:{uid:'bob',email:'bob@example.test'}})
    return {user:{uid:'alice'}} as never
  })
  fireEvent.click(screen.getByRole('button',{name:/Google/}))
  expect(await screen.findByRole('alert')).toHaveTextContent('保存先を確認')
  expect(screen.getByText('bob@example.test')).toBeVisible()
  expect(finish).not.toHaveBeenCalled()
  for (const uid of ['alice','bob']) {
    expect(localStorage.getItem('questboard-annual-pending:'+JSON.stringify(uid))).toBeNull()
  }
  expect(localStorage.getItem('questboard-welcome-draft')).toContain('旅行')
  fireEvent.click(screen.getByText('年間ボードに追加する'))
  expect(finish).toHaveBeenCalledOnce()
  expect(localStorage.getItem('questboard-annual-pending:"bob"')).toContain('旅行')
  expect(localStorage.getItem('questboard-welcome-draft')).toBeNull()
})

test.each([
  ['auth/network-request-failed','接続が戻ったら'],
  ['auth/popup-blocked','ポップアップを許可'],
])('認証失敗 %s で復旧方法を示し、再読み込みしても目標を復元する',async (code,message)=>{
  const finish = vi.fn()
  const view = render(<GoalOnboarding onFinish={finish}/>)
  fireEvent.change(screen.getByLabelText('目標 1'), {target:{value:'写真集を作る'}})
  fireEvent.click(screen.getByText('次へ'))
  fireEvent.click(screen.getByText('次へ進む'))
  vi.mocked(signInWithPopup).mockRejectedValueOnce({code})
  fireEvent.click(screen.getByRole('button',{name:/Google/}))
  expect(await screen.findByRole('alert')).toHaveTextContent(message)
  expect(finish).not.toHaveBeenCalled()
  view.unmount()
  render(<GoalOnboarding onFinish={finish}/>)
  expect(screen.getByText('写真集を作る')).toBeVisible()
  expect(screen.getByRole('button',{name:/Google/})).toBeEnabled()
})

test('入力完了でフォーカスだけを外し、次へ進むまで下書きと入力画面を保つ', () => {
  const finish = vi.fn()
  render(<GoalOnboarding onFinish={finish}/>)
  const field = screen.getByLabelText('目標 1')
  field.focus()
  fireEvent.change(field,{target:{value:'散歩'}})
  fireEvent.click(screen.getByText('入力完了'))
  expect(field).not.toHaveFocus()
  expect(field).toHaveValue('散歩')
  expect(localStorage.getItem('questboard-welcome-draft')).toContain('散歩')
  expect(screen.getByText('次へ')).toBeEnabled()
  expect(finish).not.toHaveBeenCalled()
})

test('狭いキーボード表示では入力欄を上に寄せ、拡大中やフォーカス解除後は移動しない', () => {
  vi.useFakeTimers()
  const viewport = Object.assign(new EventTarget(),{scale:1,height:75,offsetTop:0})
  vi.stubGlobal('visualViewport',viewport)
  try {
    const view = render(<GoalOnboarding onFinish={vi.fn()}/>)
    const field = screen.getByLabelText('目標 1')
    const scroll = vi.fn()
    field.scrollIntoView = scroll
    field.focus()
    vi.advanceTimersByTime(500)
    expect(scroll).toHaveBeenCalledWith(expect.objectContaining({block:'start'}))
    viewport.scale = 2
    viewport.dispatchEvent(new Event('resize'))
    vi.advanceTimersByTime(500)
    viewport.scale = 1
    viewport.dispatchEvent(new Event('resize'))
    field.blur()
    vi.advanceTimersByTime(500)
    expect(scroll).toHaveBeenCalledTimes(1)
    view.unmount()
  } finally {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  }
})

test.each([
  ['京都\r\n\n大阪', '春に京都', '大阪へ行く', 2],
  ['奈良\n', '春に奈良へ行く', '春に奈良へ行く', 4],
] as const)('目標の一部を貼り替えた直後は挿入した文字の末尾から入力できる %s', (text, start, end, caret) => {
  render(<GoalOnboarding onFinish={vi.fn()}/>)
  const first = screen.getByLabelText<HTMLInputElement>('目標 1')
  fireEvent.change(first, {target:{value:'春に東京へ行く'}})
  first.focus()
  first.setSelectionRange(2, 4)
  fireEvent.paste(first, {clipboardData:{getData:() => text}})
  expect(first).toHaveValue(start)
  const last = screen.getByLabelText<HTMLInputElement>(start === end ? '目標 1' : '目標 2')
  expect(last).toHaveFocus()
  expect(last).toHaveValue(end)
  expect([last.selectionStart, last.selectionEnd]).toEqual([caret, caret])
})

test('別タブで更新した下書きは明示的に上書きするまで保持する', () => {
  const key = 'questboard-welcome-draft'
  render(<GoalOnboarding onFinish={vi.fn()}/>)
  const other = JSON.stringify({year:2027, titles:['読書'], review:false})
  localStorage.setItem(key, other)
  fireEvent.change(screen.getByLabelText('目標 1'), {target:{value:'旅行'}})
  expect(screen.getByRole('alert')).toHaveTextContent('別のタブ')
  expect(screen.queryByText('このブラウザに下書き保存済み')).toBeNull()
  expect(localStorage.getItem(key)).toBe(other)
  localStorage.setItem(key, other.replace('読書','散歩'))
  fireEvent.click(screen.getByText('この内容で下書きを上書きする'))
  expect(localStorage.getItem(key)).toContain('散歩')
  fireEvent.click(screen.getByText('この内容で下書きを上書きする'))
  expect(localStorage.getItem(key)).toContain('旅行')
  expect(screen.queryByRole('alert')).toBeNull()
})

test('認証中に別のタブで登録が完了したら同じ目標を再登録しない', async () => {
  const finish = vi.fn()
  render(<GoalOnboarding onFinish={finish}/>)
  fireEvent.change(screen.getByLabelText('目標 1'), {target:{value:'旅行'}})
  fireEvent.click(screen.getByText('次へ'))
  fireEvent.click(screen.getByText('次へ進む'))
  const key = 'questboard-annual-pending:"alice"'
  vi.mocked(signInWithPopup).mockImplementationOnce(async () => {
    Object.assign(auth,{currentUser:{uid:'alice'}})
    localStorage.setItem(key, JSON.stringify([{title:'旅行'}]))
    localStorage.removeItem('questboard-welcome-draft')
    return {user:auth.currentUser} as never
  })
  fireEvent.click(screen.getByRole('button',{name:/Google/}))
  expect(await screen.findByRole('alert')).toHaveTextContent('登録が完了')
  expect(screen.getByText('年間ボードに追加する')).toBeDisabled()
  expect(finish).not.toHaveBeenCalled()
  expect(JSON.parse(localStorage.getItem(key)!)).toHaveLength(1)
})

test('破損した下書きでも入力を開始でき、確認なしに置き換えない', () => {
  localStorage.setItem('questboard-welcome-draft','{')
  render(<GoalOnboarding onFinish={vi.fn()}/>)
  fireEvent.change(screen.getByLabelText('目標 1'), {target:{value:'読書'}})
  expect(screen.getByRole('alert')).toHaveTextContent('読み込めません')
  expect(localStorage.getItem('questboard-welcome-draft')).toBe('{')
})
