import type { Viewport } from 'next'
import App from '../src/App'

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
}

export default function Page() {
  return <App />
}
