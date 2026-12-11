import {before,after,test} from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {server} from '../server/http.mjs'
import {codeFor} from '../server/identity.mjs'
import {db, config} from '../server/database.mjs'
if(config.project!=='demo-music-connect-test') throw Error('Somente emuladores de testes')
let api,base,admin,user,coord,other,team,nucleus,outside
const reason='vinculo-verificado'
const root='ministerio'
const secret=randomBytes(20).toString('hex')
async function post(who,op,data={}) {
  const r=await fetch(base+'/api',{method:'POST',headers:{'Content-Type':'application/json',...(who?{Authorization:'Bearer '+who.session}:{})},body:JSON.stringify({op,...data})})
  return {status:r.status,...await r.json()}
}
async function ok(who,op,data={}) {
  const r=await post(who,op,data)
  assert.equal(r.status,200,r.error);return r
}
async function denied(who,op,data={}) {assert.ok([400,401,403].includes((await post(who,op,data)).status),op)}
function detail(target, scope=root) {return {target:target.uid,scope,reason}}
async function signup(name,minor=false) {
  const email=randomBytes(7).toString('hex')+'@example.test',password=randomBytes(24).toString('hex')
  return {...await ok(null,'cadastro',{name,email,password,minor}),email,password}
}
async function status(target,value) {return ok(admin,'estado',{...detail(target),status:value})}
async function grant(target,scope,actions,remove=false) {return ok(admin,'permissao',{...detail(target,scope),role:'coordenador',actions,remove})}
before(async()=>{
  api=server();await new Promise(r=>api.listen(0,'127.0.0.1',r));base='http://127.0.0.1:'+api.address().port
  admin=await signup('Administrador demonstrativo')
  user=await signup('Jovem fictício',true);coord=await signup('Coordenação fictícia');other=await signup('Integrante fictício')
  await db.collection('units').doc(root).set({id:root,kind:'ministerio',name:'Ministério',path:[root]})
  await db.collection('members').doc(admin.uid).update({status:'ativa',grants:[{role:'administrador',scope:root,actions:[]}]})
  for(const who of [admin,coord]) await db.collection('factors').doc(who.uid).set({secret})
})
after(async()=>{if(api) await new Promise(r=>api.close(r));await db.terminate()})
test('sessão obrigatória, vínculo pendente e campos protegidos',async()=>{
  await denied(null,'painel');assert.equal((await ok(user,'painel')).own.status,'pendente')
  await denied(user,'estado',{...detail(user),status:'ativa'})
  await denied(user,'painel',{actor:admin.uid})
  await denied(null,'cadastro',{status:'ativa'})
})
test('aprovação humana exige segundo fator, com proteção contra reuso',async()=>{
  await denied(admin,'estado',{...detail(user),status:'ativa'})
  const code=codeFor(secret,Math.floor(Date.now()/30000))
  await ok(admin,'mfa',{code})
  await denied(admin,'mfa',{code})
  for(const who of [coord,user,other]) await status(who,'ativa')
  await denied(admin,'estado',{...detail(admin),status:'suspensa'})
  assert.equal((await ok(user,'painel')).own.status,'ativa')
})
test('organização hierárquica, atribuição e múltiplos escopos',async()=>{
  await ok(admin,'unidade',{scope:root,reason,name:'Núcleo A'})
  await ok(admin,'unidade',{scope:root,reason,name:'Núcleo B'})
  let p=await ok(admin,'painel');nucleus=p.units.find(u=>u.name==='Núcleo A').id;outside=p.units.find(u=>u.name==='Núcleo B').id
  await ok(admin,'unidade',{scope:nucleus,reason,name:'Equipe A'})
  team=(await ok(admin,'painel')).units.find(u=>u.kind==='equipe').id
  await ok(admin,'funcao',{...detail(user,team),function:'Voz',remove:false})
  await ok(admin,'funcao',{...detail(user,team),function:'Teclado',remove:false})
  await grant(coord,nucleus,['atribuir-funcao','consultar-historico','decidir-solicitacao'])
  await grant(coord,outside,['organizar'])
  await ok(coord,'mfa',{code:codeFor(secret,Math.floor(Date.now()/30000))})
  p=await ok(coord,'painel')
  assert.equal(p.members.find(m=>m.id===user.uid).name,'Integrante menor de idade')
  assert.equal(p.own.assignments.length,0)
  await ok(coord,'unidade',{scope:outside,reason,name:'Equipe B'})
  await denied(coord,'unidade',{scope:nucleus,reason,name:'Outra equipe'})
  await denied(coord,'permissao',{...detail(other,team),role:'coordenador',actions:[],remove:false})
  await denied(user,'funcao',{...detail(other,team),function:'Voz',remove:false})
})
test('solicitação, decisão autorizada, auditoria segmentada e configurações',async()=>{
  await ok(user,'solicitar',{scope:team,reason})
  const id=(await ok(user,'painel')).requests[0].id
  await denied(coord,'decidir',{scope:outside,target:id,reason,status:'aprovada'})
  await ok(coord,'decidir',{scope:team,target:id,reason,status:'aprovada'})
  assert.equal((await ok(user,'painel')).requests[0].status,'aprovada')
  assert.equal((await ok(user,'painel')).logs.length,0)
  assert.ok((await ok(coord,'painel')).logs.every(l=>[team,nucleus].includes(l.scope)))
  await ok(admin,'configurar',{scope:root,reason,key:'nome-demonstracao',name:'Ministério fictício'})
  await denied(admin,'configurar',{scope:root,reason,key:'autorizacao',name:'Valor inválido'})
  await denied(admin,'confidencial')
})
test('escala, confirmação individual, presença e repertório',async()=>{
  const change=(who,bucket,action,id,body)=>ok(who,'musica',{bucket,action,id,body})
  const list=(who,bucket)=>change(who,bucket,'list')
  await denied(user,'musica',{bucket:'events',action:'create',id:'evento',body:{title:'Evento'}})
  await change(admin,'events','create','evento',{title:'Ensaio',type:'Ensaio Geral',date:'2030-02-02'})
  const slot={memberId:user.uid,eventId:'evento',roleName:'Violão',status:'Aguardando confirmação'}
  await change(admin,'schedules','create','escala',slot)
  assert.equal((await post(admin,'musica',{bucket:'schedules',action:'create',id:'duplicada',body:slot})).status,409)
  await denied(other,'musica',{bucket:'schedules',action:'update',id:'escala',body:{status:'Confirmado'}})
  await denied(user,'musica',{bucket:'schedules',action:'update',id:'escala',body:{present:true}})
  await change(user,'schedules','update','escala',{status:'Confirmado'})
  assert.equal((await list(admin,'schedules')).docs[0].present,undefined)
  await change(admin,'schedules','update','escala',{present:true})
  assert.equal((await list(user,'schedules')).docs[0].present,true)
  assert.equal((await list(other,'schedules')).docs.length,0)
  await change(admin,'repertoires','create','lista',{title:'Lista',eventId:'evento',songs:[{title:'Exemplo',privateNotes:'reservado'}]})
  assert.equal((await list(user,'repertoires')).docs[0].songs[0].privateNotes,undefined)
  await change(admin,'events','delete','evento')
  assert.equal((await list(admin,'schedules')).docs.length,0)
})
test('devocional depende de revisão e publicação autorizadas',async()=>{
  const entry={bucket:'devotionals',id:'texto'}
  await ok(user,'musica',{...entry,action:'create',body:{title:'Reflexão',stage:'published'}})
  const visible=async()=> (await ok(other,'musica',{bucket:'devotionals',action:'list'})).docs.length
  assert.equal(await visible(),0)
  const approve={...entry,action:'update',body:{stage:'approved'}}
  const publish={...entry,action:'update',body:{stage:'published'}}
  await denied(admin,'musica',approve)
  await grant(coord,root,['revisar-texto'])
  await ok(coord,'musica',approve)
  await denied(coord,'musica',publish)
  await grant(coord,root,['publicar-texto'])
  await ok(coord,'musica',publish)
  assert.equal(await visible(),1)
  await grant(coord,root,[],true)
})
test('regras reais bloqueiam leitura confidencial e escrita direta de logs e perfis',{skip:process.env.MC_STORE==='sqlite' ? 'Requer emulador Firestore' : false},async()=>{
  const auth=await fetch('http://'+config.auth+'/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:admin.email,password:admin.password,returnSecureToken:true})})
  const {idToken}=await auth.json();assert.ok(idToken)
  const docs='http://'+config.firestore+'/v1/projects/'+config.project+'/databases/(default)/documents/'
  for(const [path,method] of [['factors/'+admin.uid,'GET'],['audit/indevido','PATCH'],['members/'+user.uid,'PATCH']]){
    const r=await fetch(docs+path,{method,headers:{Authorization:'Bearer '+idToken,'Content-Type':'application/json'},...(method==='PATCH'?{body:JSON.stringify({fields:{}})}:{})})
    assert.equal(r.status,403)
  }
})
test('revogação imediata, suspensão, reativação e desligamento',async()=>{
  await grant(coord,nucleus,[],true)
  assert.ok(!(await ok(coord,'painel')).units.some(u=>u.id===team))
  await denied(coord,'funcao',{...detail(user,team),function:'Voz',remove:true})
  await status(user,'suspensa')
  await denied(user,'solicitar',{scope:root,reason})
  await status(user,'ativa')
  await denied(user,'painel')
  const fresh=await ok(null,'entrar',{email:user.email,password:user.password})
  assert.deepEqual((await ok(fresh,'painel')).own.assignments,[])
  assert.deepEqual((await ok(fresh,'painel')).scopes,[])
  await status(user,'desligada');await denied(fresh,'solicitar',{scope:root,reason})
  await ok(coord,'sair');await denied(coord,'painel')
})
