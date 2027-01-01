import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { initializeApp, deleteApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, createUserWithEmailAndPassword } from 'firebase/auth'
import { connectFirestoreEmulator, getFirestore, collection, getDocsFromServer, doc, setDoc, getDocFromServer, onSnapshot, updateDoc, terminate } from 'firebase/firestore'

assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST, '127.0.0.1:19099')
assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:18732')
const app = initializeApp({projectId:'demo-questboard', apiKey:'demo-key'})
const auth = getAuth(app)
connectAuthEmulator(auth, 'http://127.0.0.1:19099', {disableWarnings:true})
const db = getFirestore(app)
connectFirestoreEmulator(db, '127.0.0.1', 18732)
const seed = crypto.randomUUID()
const server = createServer((req, res) => {
  if (req.url !== '/questboard-test') return res.writeHead(404).end()
  res.setHeader('Cache-Control','no-store')
  res.end(seed)
})
let stop
try {
  const {user} = await createUserWithEmailAndPassword(auth, seed+'@example.test', seed)
  const ref = doc(db, 'users', user.uid)
  const first = {id:'web',title:'読書',status:'進行中',notes:'感想',webOnly:'保持'}
  const second = {id:'other',title:'旅行',status:'未着手'}
  await setDoc(ref,{bucketList:[first,second],profile:'保持'})
  const annual = doc(ref,'annual','2027-life-web')
  const record = {id:'life-web',title:'読書',year:2027,month:3,bucketId:'web',date:'2027-04-20',note:'感想',photo:'data:image/jpeg;base64,YQ==',position:4}
  await setDoc(annual,record)
  const carry = {id:'carry',year:2026,month:7,title:'島旅',bucketId:'other',position:3}
  const existing = {...carry,id:'existing',title:'京都'}
  const protectedGoal = {...existing,year:2027,title:'京都の夏',date:'2027-07-02',note:'大切な感想',photo:'記録'}
  const completed = {...carry,id:'completed',date:'2026-07-11'}
  const late = {...carry,id:'late'}
  for (const row of [carry,existing,protectedGoal,completed,late]) {
    await setDoc(doc(ref,'annual',row.year+'-'+row.id),row)
  }
  let observed = false
  let failure
  stop = onSnapshot(ref, snapshot => {
    if (observed || snapshot.metadata.hasPendingWrites) return
    const rows = snapshot.data()?.bucketList
    if (rows?.[0]?.status !== '完了') return
    observed = true
    try {
      assert.deepEqual(rows,[{...first,status:'完了',beforeCheck:'進行中'},second])
      updateDoc(ref,{bucketList:[{...rows[0],title:'読書会'},second]}).catch(error=>{ failure=error })
    } catch (error) { failure=error }
  }, error=>{ failure=error })
  server.listen(18733,'127.0.0.1')
  await once(server,'listening')
  const child = spawn('xcodebuild',process.argv.slice(2),{stdio:'inherit'})
  const [code] = await once(child,'exit')
  if (failure) throw failure
  assert.equal(code,0)
  assert.equal(observed,true,'No iOS update reached the Web client')
  const final = (await getDocFromServer(ref)).data()
  assert.equal(final.profile,'保持')
  assert.deepEqual(final.bucketList.slice(0,2),[{...first,title:'読書会'},{...second,status:'完了',beforeAnnual:'未着手'}])
  assert.equal(final.bucketList.length,3)
  assert.equal(final.bucketList[2].title,'散歩')
  assert.equal(final.bucketList[2].status,'未着手')
  assert.equal(final.bucketList[2].beforeAnnual,undefined)
  assert.deepEqual((await getDocFromServer(annual)).data(),{...record,month:5})
  const saved = await getDocsFromServer(collection(ref,'annual'))
  const added = saved.docs.filter(d=>d.id!==annual.id && d.data().year===2027 && !d.data().bucketId).sort((a,b)=>a.id.localeCompare(b.id))
  assert.deepEqual(added.map(d=>d.data().title),['花見','登山'])
  for (const entry of added) {
    assert.equal(entry.data().month,4)
    assert.equal(entry.data().year,2027)
    assert.equal(entry.id,'2027-'+entry.data().id)
  }
  const byId = Object.fromEntries(saved.docs.map(d=>[d.id,d.data()]))
  for (const year of [2025,2026]) {
    assert.deepEqual(byId[year+'-check'],{year,id:'check',month:8,title:'散歩',bucketId:'ios'})
  }
  assert.deepEqual(byId['2026-carry'],carry)
  const {photo,...reflection} = byId['2027-carry']
  assert.match(photo,/^data:image\/jpeg;base64,\/9j\//)
  assert.deepEqual(reflection,{id:'carry',year:2027,month:7,title:'島旅',bucketId:'other',date:'2027-07-12',note:'海がきれいだった'})
  assert.deepEqual(byId['2027-existing'],protectedGoal)
  assert.equal(byId['2027-completed'],undefined)
  assert.equal(byId['2027-late'],undefined)
  console.log('Web → iOS → Web round trip passed')
} finally {
  stop?.()
  server.close()
  await terminate(db)
  await deleteApp(app)
}
