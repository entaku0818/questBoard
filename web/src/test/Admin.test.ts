import { expect, test, vi } from 'vitest'
import { getStats } from '../../app/admin/stats'

const {verify,db} = vi.hoisted(() => ({verify:vi.fn(),db:vi.fn()}))
vi.mock('@/lib/firebase-admin', () => ({getAdminApp:vi.fn(),getAdminDb:db}))
vi.mock('firebase-admin/auth', () => ({getAuth:()=>({verifyIdToken:verify})}))

test('権限のないアクセスでは集計を読み込まない',async()=>{
  vi.stubEnv('QUESTBOARD_ADMIN_UID','admin-user')
  try {
    expect(await getStats('')).toBeNull()
    verify.mockRejectedValueOnce(new Error('invalid'))
    expect(await getStats('expired')).toBeNull()
    verify.mockResolvedValueOnce({uid:'regular'})
    expect(await getStats('regular')).toBeNull()
    expect(db).not.toHaveBeenCalled()
    verify.mockResolvedValueOnce({uid:'admin-user'})
    await getStats('allowed')
    expect(verify).toHaveBeenCalledWith('allowed',true)
    expect(db).toHaveBeenCalledOnce()
  } finally { vi.unstubAllEnvs() }
})
