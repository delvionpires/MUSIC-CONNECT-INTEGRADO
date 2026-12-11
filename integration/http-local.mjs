import test, {before,after} from 'node:test'
import assert from 'node:assert/strict'
import {server} from '../server/http.mjs'
import {db} from '../server/database.mjs'
import {codeFor} from '../server/identity.mjs'
let app,base
before(async()=>{app=server();await new Promise(resolve=>app.listen(0,'127.0.0.1',resolve));base='http://127.0.0.1:'+app.address().port})
after(async()=>{await new Promise(r=>app.close(r));await db.terminate()})
function request(op,data={},headers={}) {
  return fetch(base+'/api',{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify({op,...data})})
}
test('backend nega leitura sem sessão',async()=>assert.equal((await request('painel')).status,401))
test('cadastro com papel privilegiado é recusado antes da persistência',async()=>assert.equal((await request('cadastro',{role:'administrador'})).status,400))
test('backend rejeita origem externa',async()=>assert.equal((await request('entrar',{}, {Origin:'https://example.test'})).status,403))
test('rotas de arquivos privados ficam indisponíveis',async()=>assert.equal((await fetch(base+'/server/database.mjs')).status,404))
test('resposta da API impede cache privado',async()=>assert.equal((await request('painel')).headers.get('Cache-Control'),'no-store'))
test('gerador de seis dígitos atende ao vetor TOTP de referência',()=>assert.equal(codeFor(Buffer.from('12345678901234567890').toString('hex'),1),'287082'))
