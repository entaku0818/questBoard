import { fireEvent, render, screen } from '@testing-library/react'
import { test, expect, vi, afterEach } from 'vitest'
import ShareCard from '../components/ShareCard'

vi.mock('../lib/firebase', () => ({ auth:{currentUser:{uid:'owner',getIdToken:async ()=>'token'}}, db:{} }))
vi.mock('../../app/admin/stats', () => ({
  recordUsage: vi.fn().mockRejectedValue(new Error('denied')),
}))

const items = [
  {id:'a',category:'旅行',title:'京都旅行',status:'完了' as const},
  {id:'b',category:'旅行',title:'秘密の計画',status:'未着手' as const},
]
afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

test('非表示設定を画像・コピー・X・LINEで共用し、集計拒否でもコピーできる',async()=>{
  const writeText = vi.fn().mockResolvedValue(undefined)
  vi.stubGlobal('navigator',{clipboard:{writeText}})
  render(<ShareCard items={items} userName="旅人"/>)
  expect(screen.getByRole('img')).toHaveAccessibleName(/京都旅行/)
  const links = screen.getAllByRole('link')
  expect(links).toHaveLength(2)
  for (const link of links) expect(decodeURIComponent(link.getAttribute('href')!)).toContain('秘密の計画')
  fireEvent.click(screen.getByRole('checkbox'))
  expect(screen.getByRole('img')).not.toHaveAccessibleName(/京都旅行/)
  for (const link of links) expect(decodeURIComponent(link.getAttribute('href')!)).not.toMatch(/京都旅行|秘密の計画/)
  fireEvent.click(screen.getByText(/テキストをコピー/))
  await screen.findByText(/コピーしました/)
  expect(writeText.mock.calls[0][0]).not.toMatch(/京都旅行|秘密の計画/)
  expect(writeText.mock.calls[0][0]).toContain('1/2')
})

test('コピー非対応時は手動選択でき、非表示に切り替えると以前の文面が残らない',async()=>{
  vi.stubGlobal('navigator',{})
  render(<ShareCard items={items}/>)
  fireEvent.click(screen.getByText(/テキストをコピー/))
  expect(((await screen.findByRole('textbox')) as HTMLTextAreaElement).value).toContain('秘密の計画')
  fireEvent.click(screen.getByRole('checkbox'))
  expect(screen.queryByRole('textbox')).toBeNull()
  fireEvent.click(screen.getByText(/テキストをコピー/))
  expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).not.toMatch(/京都旅行|秘密の計画/)
  expect(localStorage.getItem('questboard-stats')).toBeNull()
})
