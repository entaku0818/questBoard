import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { expect, test, vi, afterEach } from 'vitest'
import AuthButton from '../components/AuthButton'
import App from '../App'

const {logout,transaction} = vi.hoisted(() => ({logout:vi.fn(),transaction:vi.fn()}))
vi.mock('../lib/firebase', () => ({auth:{},db:{}}))
vi.mock('firebase/auth', () => ({
  signOut:logout,
  onAuthStateChanged: (_, callback) => {
    callback({uid:'test',displayName:'ログイン中',getIdToken:async ()=>'token'})
    return () => {}
  },
}))
vi.mock('../../app/admin/stats', () => ({recordUsage:transaction}))
vi.mock('next/dynamic', () => ({default:()=>()=> <div>ボード</div>}))
afterEach(()=>{ vi.restoreAllMocks(); localStorage.clear() })

test('ログアウトに失敗したらログイン中の状態を示して再試行できる', async () => {
  logout.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(undefined)
  render(<AuthButton/>)
  fireEvent.click(screen.getByText('ログアウト'))
  expect(await screen.findByRole('alert')).toHaveTextContent('ログアウトできませんでした')
  expect(screen.getByText('ログイン中')).toBeVisible()
  fireEvent.click(screen.getByText('ログアウト'))
  await waitFor(()=>expect(screen.queryByRole('alert')).toBeNull())
  expect(logout).toHaveBeenCalledTimes(2)
})

test('統計へのアクセスが拒否されてもログイン中のボードを表示する',async()=>{
  const warn = vi.spyOn(console,'warn').mockImplementation(()=>{})
  transaction.mockRejectedValueOnce(new Error('permission-denied'))
  render(<App/>)
  await waitFor(()=>expect(warn).toHaveBeenCalledWith('利用統計を記録できませんでした。'))
  expect(screen.getByText('ボード')).toBeVisible()
  expect(screen.getByText('ログイン中')).toBeVisible()
})
