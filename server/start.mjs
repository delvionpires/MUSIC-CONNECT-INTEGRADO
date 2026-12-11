import { server } from './http.mjs'
import { config } from './database.mjs'
console.log('MUSIC CONNECT · '+config.project+' · porta 3000')
server().listen(3000,process.env.MC_CLOUD_PREVIEW==='1'?'0.0.0.0':'127.0.0.1')
