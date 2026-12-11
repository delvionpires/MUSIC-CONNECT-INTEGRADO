export function environment(env = process.env) {
  const test = env.MC_MODE === 'test'
  const project = test ? 'demo-music-connect-test' : 'demo-music-connect-dev'
  const auth = test ? '127.0.0.1:9199' : '127.0.0.1:9099'
  const firestore = test ? '127.0.0.1:8280' : '127.0.0.1:8180'
  if (!['development','test'].includes(env.MC_MODE) || env.NODE_ENV === 'production'
    || env.GCLOUD_PROJECT !== project || env.FIREBASE_AUTH_EMULATOR_HOST !== auth
    || env.FIRESTORE_EMULATOR_HOST !== firestore || env.GOOGLE_APPLICATION_CREDENTIALS
    || (env.VITE_DATA_SOURCE && env.VITE_DATA_SOURCE !== 'fixture')) throw Error('Ambiente de emulação inválido')
  return { project, auth, firestore }
}
