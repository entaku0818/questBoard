import type { Metadata } from 'next'
import Link from 'next/link'
import Image from 'next/image'
import { notFound } from 'next/navigation'


type Props = { searchParams: Promise<Record<string,string|string[] | undefined>> }

async function readPlan({searchParams}:Props) {
  const {year,count,color,goal} = await searchParams
  if (typeof year !== 'string' || !/^[1-9]\d{3}$/.test(year) ||
      typeof count !== 'string' || !/^[1-9]\d{0,5}$/.test(count) ||
      typeof color !== 'string' || !/^[a-f0-9]{6}$/.test(color)) notFound()
  const goals = (Array.isArray(goal) ? goal : goal ? [goal] : []).slice(0,Math.min(4,Number(count)))
  if (goals.some(g => Array.from(g).length > 14)) notFound()
  const params = new URLSearchParams({year,count,color})
  const image = '/api/og?plan=1&'+params
  goals.forEach(g => params.append('goal',g))
  return {year,count,color,goals,image,url:'/goals?'+params}
}

export async function generateMetadata(props:Props):Promise<Metadata> {
  const {year,count,goals,image,url} = await readPlan(props)
  const title = year+'年のやりたいこと '+count+'件 | QuestBoard'
  const description = goals.join(' ・ ') || '今年の目標をQuestBoardで立てました。'
  return {title,description,robots:{index:false,follow:false},alternates:{canonical:url},
    openGraph:{title,description,url,images:[{url:image,width:1200,height:630,alt:title}]},
    twitter:{card:'summary_large_image',title,description,images:[image]}}
}

export default async function Goals(props:Props) {
  const {year,count,color,goals,image} = await readPlan(props)
  return <main className="board-app" style={{padding:'6vh 5%',textAlign:'center'}}>
    <div style={{maxWidth:640,margin:'auto'}}>
      <Image unoptimized width={1200} height={630} style={{width:'100%',height:'auto',borderRadius:20}} src={image} alt={year+'年の目標 '+count+'件'}/>
      <h1 style={{color:'#'+color,margin:'24px auto'}}>{year}年のやりたいこと</h1>
      {goals.map((g,i)=><p key={i} style={{padding:12,overflowWrap:'anywhere'}}>{g}</p>)}
      <Link href="/" style={{display:'inline-block',marginTop:26,padding:'14px 24px',background:'#'+color,color:'white',borderRadius:12}}>自分の目標を作る</Link>
    </div>
  </main>
}
