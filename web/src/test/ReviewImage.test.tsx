import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import ReviewImage from '../components/ReviewImage'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function setup() {
  vi.stubGlobal('CanvasRenderingContext2D',class {})
  vi.stubGlobal('Path2D',class {})
  const ctx = new Proxy({
    measureText:()=>({width:40}),
    createLinearGradient:()=>({addColorStop:vi.fn()}),
  }, { get:(obj,key)=>Reflect.get(obj,key) ?? vi.fn() })
  vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue(ctx as unknown as CanvasRenderingContext2D)
  const callbacks:BlobCallback[] = []
  vi.spyOn(HTMLCanvasElement.prototype,'toBlob').mockImplementation(fn=>{callbacks.push(fn)})
  render(<ReviewImage heading="今月" count={1} titles={['旅行']}/>)
  return callbacks
}

test('PNGの生成に失敗しても同じ画面で再試行できる',()=>{
  const callbacks = setup()
  act(()=>callbacks[0](null))
  expect(screen.getByRole('alert')).toBeVisible()
  expect(screen.getByText('PNGを保存')).toBeDisabled()
  fireEvent.click(screen.getByText('画像を作り直す'))
  act(()=>callbacks[1](new Blob(['image'])))
  expect(screen.getByText('PNGを保存')).toBeEnabled()
  expect(screen.queryByRole('alert')).toBeNull()
})

test('非表示にした後で古い画像が完成しても共有せず、共有キャンセル時に保存しない',async()=>{
  const callbacks = setup()
  const share = vi.fn().mockRejectedValue(new DOMException('cancel','AbortError'))
  vi.stubGlobal('navigator',{canShare:()=>true,share})
  const click = vi.spyOn(HTMLAnchorElement.prototype,'click').mockImplementation(()=>{})
  fireEvent.click(screen.getByLabelText('目標名を隠す'))
  act(()=>callbacks[0](new Blob(['private'])))
  expect(screen.getByText('画像でシェア')).toBeDisabled()
  act(()=>callbacks[1](new Blob(['safe'])))
  await act(async()=>{fireEvent.click(screen.getByText('画像でシェア'))})
  expect(share.mock.calls[0][0].files[0].size).toBe(4)
  expect(click).not.toHaveBeenCalled()
  expect(screen.queryByText(/共有できませんでした/)).toBeNull()
})

test('画像共有に対応しない端末ではPNGの保存を案内する',()=>{
  const callbacks = setup()
  act(()=>callbacks[0](new Blob(['image'])))
  const share = vi.fn()
  vi.stubGlobal('navigator',{canShare:()=>false,share})
  vi.stubGlobal('URL',{createObjectURL:()=> 'blob:preview',revokeObjectURL:vi.fn()})
  const click = vi.spyOn(HTMLAnchorElement.prototype,'click').mockImplementation(()=>{})
  vi.useFakeTimers()
  try {
    fireEvent.click(screen.getByText('画像でシェア'))
    expect(share).not.toHaveBeenCalled()
    expect(click).toHaveBeenCalledOnce()
    expect(screen.getByText(/画像を保存してから共有/)).toBeVisible()
    vi.advanceTimersByTime(30000)
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:preview')
  } finally { vi.useRealTimers() }
})
