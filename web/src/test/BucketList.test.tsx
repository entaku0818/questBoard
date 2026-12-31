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
