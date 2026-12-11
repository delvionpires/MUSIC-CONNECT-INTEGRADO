import { ready } from './readiness.mjs'
import { validate } from './input.mjs'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { resolve, sep, extname } from 'node:path'
import { account, identify, logout, verifyFactor, limit } from './identity.mjs'
import { ministry, Rejected, requireThat } from './ministry.mjs'
const root=resolve('dist')
export function server() {
  const previewOrigin = process.env.MC_CLOUD_PREVIEW === '1' ? process.env.MC_PREVIEW_ORIGIN : undefined
  if (previewOrigin && !/^https:\/\/[a-z0-9-]+--3000--preview\.chatgpt\.site$/.test(previewOrigin)) {
    throw Error('Origem de prévia inválida')
  }
  return createServer(async(req,res)=>{
    res.setHeader('Cache-Control','no-store')
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Referrer-Policy','no-referrer')
    res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; connect-src 'self'; style-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'")
    try {
      const path=new URL(req.url,'http://localhost').pathname
      if(path==='/local-ready' && req.method==='GET') { res.setHeader('Content-Type','application/json');res.end(JSON.stringify({ready:await ready()})); return }
      if(path==='/api') {
        res.setHeader('Content-Type','application/json')
        requireThat(req.method==='POST' && req.headers['content-type']?.split(';')[0]==='application/json','Requisição inválida',400)
        if (req.headers.origin) {
          const sameHost = ['http://','https://'].some(protocol => req.headers.origin === protocol + req.headers.host)
          requireThat(sameHost || req.headers.origin === previewOrigin, 'Origem da prévia não autorizada', 403)
        }
        let body=''
        for await(const chunk of req) { body+=chunk; requireThat(Buffer.byteLength(body)<=131072,'Requisição extensa',413) }
        let data
        try { data=JSON.parse(body) } catch { throw new Rejected('JSON inválido',400) }
        requireThat(data && !Array.isArray(data) && typeof data==='object','Dados inválidos',400)
        validate(data)
        let result
        if(['cadastro','entrar'].includes(data.op)) {
          requireThat(await ready(),'Emuladores locais indisponíveis',503)
          limit('login:'+req.socket.remoteAddress,60)
          result=await account(data.op,data)
        } else {
          const key=req.headers.authorization?.replace(/^Bearer /,'')
          const session=identify(key)
          if(data.op==='sair') { logout(key); result={ok:true} }
          else if(data.op==='mfa') { await verifyFactor(session,data.code); result={ok:true} }
          else result=await ministry(session.uid,data.op,data,session.secondFactor,session.epoch)
        }
        res.end(JSON.stringify(result))
      } else {
        requireThat(req.method==='GET' && (path==='/' || /^\/assets\/[\w.-]+$/.test(path)),'Não encontrado',404)
        const file=resolve(root,'.'+(path==='/'?'/index.html':path))
        requireThat(file.startsWith(root+sep))
        const bytes=await readFile(file)
        res.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.woff2':'font/woff2'})[extname(file)]??'application/octet-stream')
        res.end(bytes)
      }
    } catch(err) {
      res.statusCode=err instanceof Rejected?err.status:503
      res.setHeader('Content-Type','application/json')
      res.end(JSON.stringify({error:err instanceof Rejected?err.message:'Serviço local indisponível'}))
    }
  })
}
