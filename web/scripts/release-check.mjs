// Read-only checks for the production backend used by the App Store build.
import { GoogleAuth } from 'google-auth-library'
import { readFile } from 'node:fs/promises'

const project = 'projects/questboard-entaku'
const credential = new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/cloud-platform.read-only'] })

async function config(host, path) {
  return credential.request({
    url: 'https://' + host + '/' + path, method: 'GET',
    redirect: 'error', timeout: 15000, validateStatus: () => true
  })
}

async function check(label, inspect) {
  try {
    const reason = await inspect()
    if (reason) process.exitCode = 1
    console.log(label, reason ?? 'OK')
  } catch {
    // Never dump credential or HTTP client error objects.
    process.exitCode = 1
    console.error(label, 'UNVERIFIED: check network and Application Default Credentials')
  }
}

for (const provider of ['google.com','apple.com']) {
  await check(provider, async () => {
    const name = project + '/defaultSupportedIdpConfigs/' + provider
    const {status, data} = await config('identitytoolkit.googleapis.com', 'admin/v2/' + name + '?fields=name,enabled')
    if (status !== 200) return 'HTTP ' + status
    if (![name, name.replace(project, 'projects/356855826194')].includes(data.name)) return 'unexpected provider'
    if (data.enabled !== true) return 'not enabled'
  })
}

await check('Firestore rules', async () => {
  const host = 'firebaserules.googleapis.com'
  const release = await config(host, 'v1/' + project + '/releases/cloud.firestore')
  if (release.status !== 200) return 'release HTTP ' + release.status
  const name = release.data.rulesetName
  if (!name?.startsWith(project + '/rulesets/')) return 'unexpected ruleset'
  const rules = await config(host, 'v1/' + name)
  if (rules.status !== 200) return 'ruleset HTTP ' + rules.status
  const files = rules.data.source?.files
  const local = await readFile(new URL('../../firestore.rules', import.meta.url), 'utf8')
  if (files?.length !== 1 || files[0].content?.trim() !== local.trim()) return 'differs from firestore.rules'
})

await check('Account deletion availability', async () => {
  const response = await fetch('https://myquestboard.entaku.app/api/account', {
    redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(15000)
  })
  if (response.status !== 204) return 'HTTP ' + response.status
})
