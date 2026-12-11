import { expect, it } from 'vitest'
import {collection,connect,getDocs,doc,updateDoc} from '../services/records'
import {db} from '../firebase/config'
import { fixturesEnabled } from '../services/environment'
import { formatDatePtBr } from '../shared/date'

it.each(['development', 'test', 'production'])('modo %s permite apenas dados locais', mode => {
  expect(fixturesEnabled(mode)).toBe(true)
  expect(fixturesEnabled(mode, 'remote')).toBe(false)
})
it('bloqueia modo desconhecido', () => expect(fixturesEnabled('unknown')).toBe(false))
it.each([['2030-05-14', '14/05/2030'], ['', ''], ['texto', 'texto']])('formata data civil %s', (input, output) => {
  expect(formatDatePtBr(input)).toBe(output)
})
it('a demonstração vincula escala e repertório ao ensaio e reinicia sem persistir confirmações', async () => {
  connect('')
  const events = await getDocs(collection(db,'events'))
  const schedules = collection(db,'schedules')
  const slot = (await getDocs(schedules)).docs[0]
  const repertoire = (await getDocs(collection(db,'repertoires'))).docs[0]
  expect(slot.data().eventId).toBe(events.docs[0].id)
  expect(repertoire.data().eventId).toBe(events.docs[0].id)
  await updateDoc(doc(db,'schedules',slot.id),{status:'Confirmado'})
  expect((await getDocs(schedules)).docs[0].data().status).toBe('Confirmado')
  connect('')
  expect((await getDocs(schedules)).docs[0].data().status).toBe('Aguardando confirmação')
})
