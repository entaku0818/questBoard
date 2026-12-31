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
  const input = screen.getByPlaceholderText('タイトル *')
  fireEvent.change(input,{target:{value:'屋久島を歩く'}})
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
  const field = screen.getByPlaceholderText('タイトル *')
  fireEvent.change(field,{target:{value:'旅行\n'+'あ'.repeat(101)}})
  expect(screen.getByText('2件保存')).toBeDisabled()
  fireEvent.change(field,{target:{value:' 旅行 \n\n登山'}})
  fireEvent.change(screen.getByPlaceholderText('メモ'),{target:{value:'夏休み'}})
  fireEvent.click(screen.getByText('2件保存'))
  const items = JSON.parse(localStorage.getItem('questboard-bucket-list')!)
  expect(items).toMatchObject([{title:'旅行',notes:'夏休み'},{title:'登山',notes:'夏休み'}])
  expect(items[0].id).not.toBe(items[1].id)
})

test('人生リストの初回入力でも複数行を追加する', () => {
  localStorage.clear()
  render(<BucketList/>)
  fireEvent.change(screen.getByPlaceholderText(/複数行OK/),{target:{value:'読書\r\n\n散歩'}})
  fireEvent.click(screen.getByText('2件追加'))
  expect(JSON.parse(localStorage.getItem('questboard-bucket-list')!)).toMatchObject([{title:'読書'},{title:'散歩'}])
})
