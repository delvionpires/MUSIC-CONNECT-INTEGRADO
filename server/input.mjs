import { requireThat } from './ministry.mjs'
const fields={
  musica:['bucket','action','id','body'],
  cadastro:['email','password','name','minor'],entrar:['email','password'],sair:[],painel:[],mfa:['code'],
  estado:['scope','target','status','reason'],permissao:['scope','target','role','actions','remove','reason'],
  funcao:['scope','target','function','remove','reason'],unidade:['scope','name','reason'],
  solicitar:['scope','reason'],decidir:['scope','target','status','reason'],configurar:['scope','key','name','reason']
}
export function validate(data) {
  requireThat(Object.hasOwn(fields,data.op) && Object.keys(data).every(k=>k==='op'||fields[data.op].includes(k)),'Campos não permitidos',400)
}
