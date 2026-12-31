// Run from web/ with Node and librsvg (rsvg-convert) on macOS.
import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'

for (const progress of [false,true]) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="sky" x2="0" y2="1">
      <stop stop-color="#edf6ef"/><stop offset=".73" stop-color="#fff8e6"/>
    </linearGradient>
    <linearGradient id="sun" x2="0" y2="1">
      <stop stop-color="#ffd474"/><stop offset="1" stop-color="#ff9b44"/>
    </linearGradient>
    <path id="pine" d="M0 0l-10 23h5l-10 18h7l-13 22h18v10h6V63h18L8 41h7L5 23h5Z"/>
  </defs>
  <rect width="1200" height="630" fill="url(#sky)"/>
  <circle cx="1000" cy="247" r="167" fill="#ffdf89" opacity=".24"/>
  <circle cx="1000" cy="247" r="132" fill="url(#sun)"/>
  <g fill="none" stroke="#397163" stroke-linecap="round" stroke-width="4">
    <path d="M732 133q14 -3 24 9q4 -15 21 -20M787 87q9 -2 17 6q5 -10 14 -12M834 159q12 -4 18 5q6 -12 16 -11"/>
  </g>
  <path fill="#bcd9be" d="M440 558Q720 360 799 350T1027 278T1210 201V630H440Z"/>
  <path fill="#80b6a0" d="M0 504Q200 426 426 499T811 423T1200 302V630H0Z"/>
  <path fill="#418a73" d="M0 571Q269 478 474 542C750 621 799 293 1034 292Q1102 292 1200 330V630H0Z"/>
  <path fill="#ffe1a4" d="M1034 292C866 343 1099 361 971 419S784 476 915 577L749 590C682 449 949 438 983 380S878 339 1034 292Z"/>
  <path d="M1034 292V193" stroke="#124f43" stroke-width="6" stroke-linecap="round"/>
  <path d="M1037 195q19 -6 39 4t42 3l-12 22 9 18q-21 7 -42 -3t-36 -4Z" fill="#d95537"/>
  <g fill="#196451">
    <use href="#pine" transform="translate(1140 323) scale(1.4)"/><use href="#pine" transform="translate(1094 364) scale(.92)"/>
    <use href="#pine" transform="translate(1188 286) scale(2)"/>
    <path d="M0 494C244 427 460 650 800 558Q1007 505 1200 382V630H0Z"/>
  </g>
  <path fill="#0b4d40" d="M0 563Q189 500 424 567T807 592T1200 488V630H0Z"/>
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
