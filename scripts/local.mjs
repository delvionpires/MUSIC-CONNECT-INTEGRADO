// Inicia processos com destinos fixos; nenhuma credencial de aplicação é necessária.
import { spawn } from 'node:child_process'
import { resolve } from 'node:path'
import { mkdirSync } from 'node:fs'
const [task, mode='development', ...args]=process.argv.slice(2)
if (!['development','test'].includes(mode) || process.env.NODE_ENV==='production' || process.env.GOOGLE_APPLICATION_CREDENTIALS) throw Error('Modo local obrigatório')
const test=mode==='test'
const project=test?'demo-music-connect-test':'demo-music-connect-dev'
const expected={MC_MODE:mode,GCLOUD_PROJECT:project,FIREBASE_AUTH_EMULATOR_HOST:'127.0.0.1:'+(test?9199:9099),FIRESTORE_EMULATOR_HOST:'127.0.0.1:'+(test?8280:8180)}
for(const [key,value] of Object.entries(expected)) if(process.env[key] && process.env[key]!==value) throw Error('Destino incompatível: '+key)
const cache=resolve('.firebase')
mkdirSync(cache,{recursive:true,mode:0o700})
const env={...process.env,...expected,XDG_CONFIG_HOME:cache,FIREBASE_EMULATORS_PATH:resolve(cache,'emulators'),CI:'true'}
const cli=resolve('node_modules/firebase-tools/lib/bin/firebase.js')
const flags=['--project',project,'--config',test?'firebase.test.json':'firebase.json','--only',process.env.MC_STORE==='sqlite'?'auth':'auth,firestore']
const commands={
  emulators:[process.execPath,cli,'emulators:start',...flags],
  integration:[process.execPath,cli,'emulators:exec',...flags,'node --test integration/security.test.mjs'],
  checks:[process.execPath,'--test','integration/http-local.mjs'],
  serve:[process.execPath,'server/start.mjs'],
  fixture:[process.execPath,'scripts/fixture.mjs',...args]
}
if(!(task in commands) || (task==='integration' && !test)) throw Error('Comando inválido')
const [command,...argv]=commands[task]
const child=spawn(command,argv,{env,stdio:'inherit'})
for(const s of ['SIGINT','SIGTERM']) process.on(s,()=>child.kill(s))
child.on('exit',(code,signal)=>process.exit(code??(signal?1:0)))
