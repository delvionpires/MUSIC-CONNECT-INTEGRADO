import { randomBytes } from 'node:crypto'
import { db, timestamp } from '../server/database.mjs'
import { account, codeFor } from '../server/identity.mjs'
const [command,uid]=process.argv.slice(2)
if(command==='admin') {
  const email='demo-'+randomBytes(8).toString('hex')+'@example.test'
  const password=randomBytes(20).toString('base64url')
  const identity=await account('cadastro',{email,password,name:'Administração fictícia',minor:false})
  const root=db.collection('units').doc('ministerio')
  await db.runTransaction(async tx=>{
    if(!(await tx.get(root)).exists) tx.create(root,{id:'ministerio',kind:'ministerio',parent:null,path:['ministerio'],name:'Ministério demonstrativo'})
    tx.update(db.collection('members').doc(identity.uid),{status:'ativa',grants:[{role:'administrador',scope:'ministerio',actions:[]}]})
    tx.create(db.collection('factors').doc(identity.uid),{secret:randomBytes(20).toString('hex')})
    tx.create(db.collection('audit').doc(),{actor:'fixture-local',target:identity.uid,action:'bootstrap',scope:'ministerio',result:'concluida',time:timestamp()})
  })
  console.log('Conta fictícia temporária:',email,'Senha:',password,'UID:',identity.uid)
} else if(['fator','codigo'].includes(command) && /^[a-zA-Z0-9_-]{1,100}$/.test(uid??'')) {
  const ref=db.collection('factors').doc(uid)
  if(command==='fator') {
    if(!(await db.collection('members').doc(uid).get()).exists) throw Error('Conta ausente')
    await ref.create({secret:randomBytes(20).toString('hex')})
  }
  const factor=(await ref.get()).data()
  if(!factor) throw Error('Fator não cadastrado')
  console.log(codeFor(factor.secret,Math.floor(Date.now()/30000)))
} else throw Error('Use admin, fator UID ou codigo UID')
await db.terminate()
