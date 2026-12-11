import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { config, db } from './database.mjs'
import { provision, requireThat } from './ministry.mjs'

const sessions = new Map()
const attempts = new Map()
export function limit(key, count) {
  const now = Date.now()
  for(const [k,v] of attempts) if(v.until<=now) attempts.delete(k)
  const slot=attempts.get(key) ?? { used:0, until:now+60_000 }
  attempts.set(key,slot)
  requireThat(++slot.used<=count,'Aguarde um minuto',429)
}
export async function account(action, data) {
  requireThat(typeof data.email==='string' && /^[a-z0-9._+-]{1,60}@example\.test$/i.test(data.email),'Use um endereço fictício @example.test',400)
  requireThat(typeof data.password==='string' && data.password.length>=12 && data.password.length<=128,'Senha fictícia de 12 a 128 caracteres',400)
  const signup=action==='cadastro'
  if(signup) requireThat(typeof data.name==='string' && data.name.trim().length>=2 && data.name.length<=80 && typeof data.minor==='boolean','Dados inválidos',400)
  const response=await fetch('http://'+config.auth+'/identitytoolkit.googleapis.com/v1/accounts:'+(signup?'signUp':'signInWithPassword')+'?key=demo',{
    method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:data.email,password:data.password,returnSecureToken:true})
  })
  requireThat(response.ok,'Não foi possível autenticar a conta fictícia',401)
  const {localId}=await response.json()
  await provision(localId, signup?data.name:'Integrante fictício', signup?data.minor:true)
  const profile=(await db.collection('members').doc(localId).get()).data()
  const session=randomBytes(32).toString('hex')
  for(const [key,value] of sessions) if(value.until<=Date.now()) sessions.delete(key)
  sessions.set(session,{uid:localId,epoch:profile.epoch??0,until:Date.now()+30*60_000,secondFactor:false})
  return {session,uid:localId}
}
export function identify(key) {
  const session=sessions.get(key)
  requireThat(session && session.until>Date.now(),'Sessão encerrada',401)
  return session
}
export function logout(key) { sessions.delete(key) }
export function codeFor(secret, step) {
  const counter=Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(step))
  const mac=createHmac('sha1', Buffer.from(secret,'hex')).update(counter).digest()
  const offset=mac[19]&15
  return String((mac.readUInt32BE(offset)&0x7fffffff)%1_000_000).padStart(6,'0')
}
export async function verifyFactor(session, code) {
  limit('factor:'+session.uid,5)
  requireThat(typeof code==='string' && /^\d{6}$/.test(code))
  await db.runTransaction(async tx=>{
    const ref=db.collection('factors').doc(session.uid)
    const factor=(await tx.get(ref)).data()
    const step=Math.floor(Date.now()/30_000)
    requireThat(factor && (factor.lastStep??0)<step && timingSafeEqual(Buffer.from(code),Buffer.from(codeFor(factor.secret,step))))
    tx.update(ref,{lastStep:step})
  })
  session.secondFactor=true
}
