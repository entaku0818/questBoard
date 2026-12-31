export default function BoardLoading({ message }: { message: string }) {
  return (
    <div className="board-loading" role="status" aria-atomic="true">
      <svg viewBox="0 0 160 96" width="144" height="86" aria-hidden="true">
        <defs>
          <clipPath id="loading-hills"><rect width="160" height="96" rx="24"/></clipPath>
        </defs>
        <g clipPath="url(#loading-hills)" fill="currentColor">
          <circle cx="79" cy="49" r="22" fill="#ffcd72"/>
          <path opacity=".23" d="M0 62C46 44 65 84 160 45V96H0Z"/>
          <path d="M0 78C65 89 78 45 114 45Q142 45 160 59V96H0Z"/>
          <path d="M114 46V12" stroke="currentColor" strokeWidth="3" strokeLinecap="round"/>
          <path d="M115 12L138 20L115 28Z" fill="#d95537"/>
        </g>
      </svg>
      <span>{message}</span>
      <div className="loading-track" aria-hidden="true"/>
    </div>
  )
}
