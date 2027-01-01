import AdminDashboard from './AdminDashboard'
import { Metadata } from 'next'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Admin — QuestBoard', robots: 'noindex' }

export default function AdminPage() {
  return <AdminDashboard/>
}
