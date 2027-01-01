import { render, screen, fireEvent } from '@testing-library/react'
import { test, expect, vi } from 'vitest'
import App from '../App'

vi.mock('../lib/firebase', () => ({ auth:{}, db:{} }))
vi.mock('firebase/auth', () => ({
  onAuthStateChanged: (_:unknown, callback:(user:null)=>void) => {
    callback(null)
    return () => {}
  },
}))

test('初回設定の保存色と選択色をSafariとページ背景に反映する', async () => {
  const meta = document.createElement('meta')
  meta.name = 'theme-color'
  meta.content = '#11614c'
  document.head.append(meta)
  localStorage.setItem('questboard-theme','#235ca0')
  const view = render(<App />)
  try {
    const pink = await screen.findByRole('button',{name:'桜'})
    expect(meta.content).toBe('#235ca0')
    fireEvent.click(pink)
    expect(document.querySelector('meta[name="theme-color"]')?.getAttribute('content')).toBe('#a23b63')
    expect(document.documentElement.style.getPropertyValue('--board-edge')).toBe('#a23b63')
  } finally {
    view.unmount()
    meta.remove()
    localStorage.clear()
  }
})

test.each([
  ['森','#11614c'],['海','#235ca0'],['夕暮れ','#ac482c'],['藤','#73509b'],['桜','#a23b63'],
])('%sの選択と再表示で上下の色・保存値・選択ボタンが一致する', async (name, color) => {
  localStorage.clear()
  const first = render(<App />)
  fireEvent.click(await screen.findByRole('button',{name}))
  expect(localStorage.getItem('questboard-theme')).toBe(color)
  first.unmount()
  const second = render(<App />)
  try {
    expect(await screen.findByRole('button',{name,pressed:true})).toHaveStyle({backgroundColor:color})
    expect(document.querySelectorAll('meta[name="theme-color"]')).toHaveLength(1)
    expect(document.querySelector('meta[name="theme-color"]')).toHaveAttribute('content',color)
    expect(document.documentElement.style.getPropertyValue('--board-edge')).toBe(color)
  } finally {
    second.unmount()
    localStorage.clear()
  }
})
