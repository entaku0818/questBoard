// Run from web/ with Node and librsvg (rsvg-convert) on macOS.
import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'

for (const progress of [false,true]) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="sky" x2="0" y2="1">
      <stop stop-color="#edf6ef"/><stop offset=".73" stop-color="#fff8e6"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#sky)"/>
  <circle cx="920" cy="337" r="92" fill="#ffcd72"/>
  <path fill="#bcd9be" d="M0 496C260 436 420 567 715 461S1030 438 1200 443V630H0Z"/>
  <path fill="#11614c" d="M0 556C330 487 510 649 805 459Q950 370 1034 370Q1120 370 1200 406V630H0Z"/>
  <path d="M1034 370V258" stroke="#11614c" stroke-width="6" stroke-linecap="round"/>
  <path d="M1037 258L1108 281L1037 305Z" fill="#d95537"/>
  <g font-family="Hiragino Sans, sans-serif" fill="#104f40" font-weight="bold">
    <rect x="80" y="71" width="54" height="54" rx="16" fill="#11614c"/>
    <path d="M93 98l10 10 18 -21" fill="none" stroke="white" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
    <text x="151" y="114" font-family="Helvetica Neue,sans-serif" font-size="45" letter-spacing="-2">QuestBoard</text>
    ${progress ? '<text x="80" y="225" font-size="54">人生リストの達成率</text>' : `<text x="76" y="252" font-size="68">今年、やりたいこと。</text>
    <text x="76" y="346" font-size="68">ひとつずつ、叶えよう。</text>
    <text x="82" y="419" font-size="28" font-weight="normal">月ごとに計画して、写真と感想で振り返る。</text>`}
  </g>
</svg>`
  if (progress) {
    const plan = svg.replace('人生リストの達成率','やりたいことリスト')
    execFileSync('rsvg-convert',['-o','public/og-plan.png'],{input:plan})
  }
  if (!progress) writeFileSync('public/og-image.svg',svg)
  execFileSync('rsvg-convert',['-o', progress ? 'public/og-progress.png' : 'public/og-questboard.png'],{input:svg})
}
