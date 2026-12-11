import test from 'node:test'
import assert from 'node:assert/strict'
import {environment} from '../server/environment.mjs'
const local={MC_MODE:'test',GCLOUD_PROJECT:'demo-music-connect-test',FIREBASE_AUTH_EMULATOR_HOST:'127.0.0.1:9199',FIRESTORE_EMULATOR_HOST:'127.0.0.1:8280'}
test('aceita apenas o conjunto local do ambiente selecionado',()=>assert.equal(environment(local).project,local.GCLOUD_PROJECT))
for(const [key,value] of Object.entries({GCLOUD_PROJECT:'outro',FIRESTORE_EMULATOR_HOST:'example.test:443',MC_MODE:'development',FIREBASE_AUTH_EMULATOR_HOST:'',NODE_ENV:'production',VITE_DATA_SOURCE:'remota',GOOGLE_APPLICATION_CREDENTIALS:'arquivo'})){
  test('recusa '+key,()=>assert.throws(()=>environment({...local,[key]:value})))
}
