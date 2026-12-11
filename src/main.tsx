import { createRoot } from 'react-dom/client'
import App from './App'
import { fixturesEnabled } from './services/environment'
import './index.css'

const enabled = fixturesEnabled(import.meta.env.MODE, import.meta.env.VITE_DATA_SOURCE)
createRoot(document.getElementById('root')!).render(enabled ? <App /> : <p>Configuração local indisponível.</p>)
