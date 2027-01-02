import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import AuthButton from '../components/AuthButton'
import Support from '../../app/support/page'

const login = vi.hoisted(() => vi.fn())
vi.mock('../lib/firebase', () => ({auth:{currentUser:null}, googleProvider:{}}))
vi.mock('firebase/auth', () => ({signInWithPopup:login, onAuthStateChanged:()=>()=>{}}))
afterEach(() => vi.unstubAllEnvs())

test.each([
  ['auth/popup-blocked', 'ポップアップを許可'],
  ['auth/network-request-failed', '通信状態を確認'],
])('ログイン失敗後に別タブから対処方法を読める %s', async (code, hint) => {
  login.mockRejectedValueOnce({code})
  render(<AuthButton/>)
  const button = screen.getByRole('button',{name:'Googleでログイン'})
  fireEvent.click(button)
  expect(await screen.findByRole('alert')).toHaveTextContent(hint)
  const help = screen.getByRole('link')
  expect(help).toHaveAttribute('target','_blank')
  expect(help).toHaveAttribute('href','/support#login')
  expect(button).toBeEnabled()
})

test('削除機能の提供状況に合わせて案内を切り替える', () => {
  vi.stubEnv('QUESTBOARD_ACCOUNT_DELETION', undefined)
  const view = render(<Support/>)
  expect(document.getElementById('login')).toBeVisible()
  expect(document.getElementById('deletion')).toBeVisible()
  expect(screen.getByText(/アカウント削除は準備中/)).toBeVisible()
  vi.stubEnv('QUESTBOARD_ACCOUNT_DELETION','enabled')
  view.rerender(<Support/>)
  expect(screen.queryByText(/アカウント削除は準備中/)).toBeNull()
  expect(screen.getByText(/本人確認に進んでください/)).toBeVisible()
})

test.each([
  ['help@example.org','mailto:help@example.org'],
  ['https://example.org/help','https://example.org/help'],
  [undefined,null],
  ['javascript:alert(1)',null],
  ['https://user:pass@example.org',null],
  ['help@example.org?bcc=other@example.org',null],
])('一般向け連絡先の設定を確認する %s', (contact, href) => {
  vi.stubEnv('QUESTBOARD_SUPPORT_CONTACT',contact)
  render(<Support/>)
  expect(screen.getByText(/ベータフィードバック/)).toBeVisible()
  const link = document.getElementById('public-contact')
  if (href) expect(link).toHaveAttribute('href',href)
  else expect(link).toBeNull()
})
