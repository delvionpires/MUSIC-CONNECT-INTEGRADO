import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
const root='http://127.0.0.1:9199/identitytoolkit.googleapis.com/v1/accounts:'
const credentials={email:randomBytes(6).toString('hex')+'@example.test',password:randomBytes(18).toString('hex'),returnSecureToken:true}
async function request(op, data) {
  const response=await fetch(root+op+'?key=demo',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})
  return {status:response.status,body:await response.json()}
}
const registered=await request('signUp',credentials)
assert.equal(registered.status,200)
assert.equal((await request('signInWithPassword',credentials)).body.localId,registered.body.localId)
assert.equal((await request('signInWithPassword',{...credentials,password:'invalida-ficticia'})).status,400)
console.log('Auth real emulado: cadastro, login e recusa de senha incorreta confirmados.')
