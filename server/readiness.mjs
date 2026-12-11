import { config, sqlite } from './database.mjs'
export async function ready() {
  const probes=[
    'http://'+config.auth+'/emulator/v1/projects/'+config.project+'/config',
    'http://'+config.firestore+'/'
  ]
  if(sqlite) probes.pop()
  const results=await Promise.allSettled(probes.map(async url=>{
    const response=await fetch(url,{signal:AbortSignal.timeout(1000),redirect:'error'})
    await response.arrayBuffer()
    return response.ok
  }))
  return results.every(r=>r.status==='fulfilled'&&r.value)
}
