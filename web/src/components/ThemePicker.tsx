import { createContext, useContext } from 'react'

export const themes = [
  { name:'森', color:'#11614c' },
  { name:'海', color:'#235ca0' },
  { name:'夕暮れ', color:'#ac482c' },
  { name:'藤', color:'#73509b' },
  { name:'桜', color:'#a23b63' },
]

export const Theme = createContext<{ color:string; select:(color:string) => void }>({ color:themes[0].color, select: () => {} })

export default function ThemePicker() {
  const { color, select } = useContext(Theme)
  return <div className="palette" role="group" aria-label="テーマカラー">
    {themes.map(t => <button key={t.color} type="button" aria-label={t.name} title={t.name}
      aria-pressed={color === t.color} style={{ backgroundColor:t.color }}
      onClick={() => select(t.color)}>{color === t.color ? '✓' : ''}</button>)}
  </div>
}
