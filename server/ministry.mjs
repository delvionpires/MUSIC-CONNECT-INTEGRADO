import { records } from './records.mjs'
import { db, timestamp } from './database.mjs'

export class Rejected extends Error {
  constructor(message = 'Acesso negado', status = 403) { super(message); this.status = status }
}
export function requireThat(value, message, status) {
  if (!value) throw new Rejected(message, status)
}
function token(value) {
  requireThat(typeof value === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(value), 'Identificador inválido', 400)
  return value
}
function label(value) {
  requireThat(typeof value === 'string' && value.trim().length >= 2 && value.length <= 80, 'Texto inválido', 400)
  return value.trim()
}
const reasons = ['vinculo-verificado','revisao-administrativa','solicitacao-ministerial']
const managedActions = ['organizar','atribuir-funcao','decidir-solicitacao','consultar-historico','revisar-texto','publicar-texto']
export async function provision(uid, name, minor) {
  const ref = db.collection('members').doc(token(uid))
  await db.runTransaction(async tx => {
    if (!(await tx.get(ref)).exists) tx.create(ref, { name: label(name), minor: minor !== false, status:'pendente', grants:[], assignments:[] })
  })
}
export async function ministry(uid, operation, input, secondFactor, epoch) {
  return db.runTransaction(async tx => {
    const member = id => db.collection('members').doc(token(id))
    const get = async ref => (await tx.get(ref)).data()
    const actor = await get(member(uid))
    requireThat(actor && (actor.epoch??0)===epoch,'Sessão encerrada',401)
    const active = actor.status === 'ativa'
    const general = active && secondFactor && actor.grants.some(g => g.role === 'administrador' && g.scope === 'ministerio')
    const within = (action, path) => general || (active && secondFactor && actor.grants.some(g =>
      g.role === 'coordenador' && g.actions.includes(action) && path.includes(g.scope)))
    const rows = async query => (await tx.get(query)).docs.map(doc => ({...doc.data(), id:doc.id}))
    const own = { id:uid, name:actor.name, status:actor.status, assignments:active ? actor.assignments : [] }
    if (operation === 'painel') {
      const result = { own, general:Boolean(general), scopes:[], units:[], members:[], requests:[], logs:[], settings:[] }
      if (!active) return result
      const units = await rows(db.collection('units'))
      result.scopes = secondFactor ? actor.grants : []
      result.units = units.filter(u => u.kind==='ministerio' || general || managedActions.some(a=>within(a,u.path)) || actor.assignments.some(m=>m.path.includes(u.id)))
      if (general) {
        result.members = (await rows(db.collection('members'))).map(({id,name,status,assignments,grants})=>({id,name,status,assignments,grants}))
        result.settings = await rows(db.collection('settings'))
      }
      if (!general) {
        const visible = new Map()
        for (const u of result.units.filter(u=>u.kind==='equipe' && within('atribuir-funcao',u.path))) {
          for (const person of await rows(db.collection('members').where('teams','array-contains',u.id))) {
            if (person.status !== 'ativa') continue
            const entry = visible.get(person.id) ?? {id:person.id,name:person.minor?'Integrante menor de idade':person.name,assignments:[]}
            entry.assignments.push(...person.assignments.filter(a=>a.scope===u.id))
            visible.set(person.id,entry)
          }
        }
        result.members=[...visible.values()]
      }
      result.requests = await rows(db.collection('requests').where('author','==',uid))
      for (const unit of result.units) {
        if (within('decidir-solicitacao',unit.path)) {
          for(const r of await rows(db.collection('requests').where('scope','==',unit.id))) {
            if (!result.requests.some(item=>item.id===r.id)) result.requests.push(r)
          }
        }
        if (within('consultar-historico',unit.path)) result.logs.push(...await rows(db.collection('audit').where('scope','==',unit.id)))
      }
      return result
    }
    requireThat(active)
    if(operation==='musica'){
      const result=await records(tx,uid,general,actor,input,rows,secondFactor)
      return input.action==='list'?{docs:result}:result
    }
    const unitRef = db.collection('units').doc(token(input.scope))
    const unit = await get(unitRef)
    requireThat(unit)
    const reason = input.reason
    requireThat(reasons.includes(reason), 'Justificativa inválida', 400)
    let target = unitRef.id
    if (operation === 'estado' || operation === 'permissao' || operation === 'funcao') {
      target = token(input.target)
      const ref = member(target)
      const subject = await get(ref)
      requireThat(subject)
      if (operation === 'estado') {
        requireThat(general && target !== uid && unit.id === 'ministerio')
        const transitions = {pendente:['ativa','desligada'],ativa:['suspensa','desligada'],suspensa:['ativa','desligada'],desligada:['pendente']}
        requireThat(transitions[subject.status]?.includes(input.status), 'Transição inválida', 400)
        if (input.status === 'ativa') requireThat(reason === 'vinculo-verificado')
        tx.update(ref,{epoch:(subject.epoch??0)+(['suspensa','desligada'].includes(input.status)?1:0),status:input.status, grants:[], assignments:[],teams:[]})
      } else if (operation === 'permissao') {
        requireThat(general && target !== uid && subject.status === 'ativa')
        requireThat(['administrador','coordenador'].includes(input.role) && typeof input.remove === 'boolean')
        if(input.role === 'administrador') requireThat(unit.id==='ministerio')
        requireThat(Array.isArray(input.actions) && input.actions.every(a=>managedActions.includes(a)))
        if(input.actions.some(a=>['revisar-texto','publicar-texto'].includes(a)))requireThat(unit.id==='ministerio'&&input.role==='coordenador')
        const grants = subject.grants.filter(g=>g.role!==input.role || g.scope!==unit.id)
        if (!input.remove) grants.push({role:input.role,scope:unit.id,actions:[...new Set(input.actions)]})
        tx.update(ref,{grants})
      } else {
        requireThat(within('atribuir-funcao',unit.path) && subject.status === 'ativa' && unit.kind==='equipe')
        // Somente a administração introduz alguém em um novo escopo.
        requireThat(general || subject.assignments.some(a=>a.scope===unit.id))
        const role = label(input.function)
        requireThat(typeof input.remove === 'boolean')
        const assignments = subject.assignments.filter(a=>a.scope!==unit.id || a.function!==role)
        if (!input.remove) assignments.push({scope:unit.id,path:unit.path,function:role})
        tx.update(ref,{assignments,teams:[...new Set(assignments.map(a=>a.scope))]})
      }
    } else if (operation === 'unidade') {
      requireThat(within('organizar',unit.path) && ['ministerio','nucleo'].includes(unit.kind))
      const ref=db.collection('units').doc()
      target=ref.id
      tx.create(ref,{id:target,name:label(input.name),kind:unit.kind==='ministerio'?'nucleo':'equipe',parent:unit.id,path:[...unit.path,target]})
    } else if (operation === 'solicitar') {
      requireThat(unit.kind==='ministerio' || actor.assignments.some(a=>a.path.includes(unit.id)))
      const ref=db.collection('requests').doc()
      target=ref.id
      tx.create(ref,{author:uid,scope:unit.id,reason,status:'pendente',created:timestamp()})
    } else if (operation === 'decidir') {
      requireThat(within('decidir-solicitacao',unit.path))
      target=token(input.target)
      const ref=db.collection('requests').doc(target)
      const request=await get(ref)
      requireThat(request?.scope===unit.id && request.author!==uid && request.status==='pendente')
      requireThat(['aprovada','recusada'].includes(input.status))
      tx.update(ref,{status:input.status,reviewed:timestamp(),reviewer:uid})
    } else if (operation === 'configurar') {
      requireThat(general && unit.kind==='ministerio' && input.key==='nome-demonstracao')
      target=input.key
      tx.set(db.collection('settings').doc(target),{category:'apresentacao',criticality:'baixa',value:label(input.name)})
    } else throw new Rejected()
    tx.create(db.collection('audit').doc(),{actor:uid,action:operation,target,scope:unit.id,reason,result:'concluida',time:timestamp(),
      detail:operation==='estado'||operation==='decidir'?input.status:operation==='permissao'||operation==='funcao'?(input.remove?'removida':'atribuida'):null})
    return {ok:true}
  })
}
