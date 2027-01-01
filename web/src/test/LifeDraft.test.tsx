import { act, fireEvent, render, screen } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import BucketList from '../bucket-list'

const write = vi.hoisted(() => vi.fn())
vi.mock('../lib/firebase', () => ({ auth: { currentUser: { uid: 'test' } }, db: {} }))
vi.mock('firebase/auth', () => ({
  onAuthStateChanged: (auth, notify) => { notify(auth.currentUser) },
}))
vi.mock('firebase/firestore', () => ({
  doc: vi.fn(),
  runTransaction: async (_, callback) => {
    let payload
    await callback({get: async () => ({data: () => ({bucketList: []})}), set: (_, data) => { payload = data }})
    return write(null, payload)
  },
  onSnapshot: (_, __, notify) => { notify({ metadata: {}, data: () => ({ bucketList: [] }) }) },
}))

test('同期拒否時は下書きとメモを保持し、再試行の成功時だけ消す', async () => {
  localStorage.clear()
  const key = 'questboard-life-draft:"test":new'
  let reject: (error: Error) => void
  write.mockReturnValueOnce(new Promise((_, fail) => { reject = fail })).mockResolvedValueOnce(undefined)
  render(<BucketList/>)
  fireEvent.click(screen.getByText('＋ 追加'))
  fireEvent.change(screen.getByLabelText('目標 1'), { target: { value: '旅行' } })
  fireEvent.change(screen.getByPlaceholderText('メモ'), { target: { value: '夏休み' } })
  fireEvent.click(screen.getByText('保存'))
  expect(screen.getByText('保存')).toBeDisabled()
  expect(localStorage.getItem(key)).toContain('夏休み')
  await act(async () => reject(new Error('denied')))
  expect(screen.getByRole('alert')).toHaveTextContent('再試行')
  expect(localStorage.getItem(key)).toContain('旅行')
  await act(async () => fireEvent.click(screen.getByText('保存')))
  expect(localStorage.getItem(key)).toBeNull()
  expect(write.mock.calls[1][1].bucketList).toHaveLength(1)
  expect(screen.queryByPlaceholderText('メモ')).toBeNull()
})
