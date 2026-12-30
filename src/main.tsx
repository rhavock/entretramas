import { createRoot } from 'react-dom/client'
import App from './App'
import { confirmar } from './ui'
import '@fontsource/cormorant-garamond/500.css'
import '@fontsource/cormorant-garamond/600.css'
import '@fontsource/cormorant-garamond/700.css'
import '@fontsource/cormorant-garamond/500-italic.css'
import '@fontsource-variable/literata/wght.css'
import '@fontsource-variable/literata/wght-italic.css'
// fontes do manuscrito, em pesos fixos (as mesmas que vão embutidas no PDF)
import '@fontsource/literata/400.css'
import '@fontsource/literata/400-italic.css'
import '@fontsource/literata/700.css'
import '@fontsource/literata/700-italic.css'
import '@fontsource/eb-garamond/400.css'
import '@fontsource/eb-garamond/400-italic.css'
import '@fontsource/eb-garamond/700.css'
import '@fontsource/eb-garamond/700-italic.css'
import '@fontsource/cormorant-garamond/400.css'
import '@fontsource/cormorant-garamond/400-italic.css'
import '@fontsource/cormorant-garamond/700-italic.css'
// reservas de Arial, Times New Roman e Georgia: só são baixadas onde o aparelho não tem essas fontes
import '@fontsource/arimo/400.css'
import '@fontsource/arimo/400-italic.css'
import '@fontsource/arimo/700.css'
import '@fontsource/arimo/700-italic.css'
import '@fontsource/tinos/400.css'
import '@fontsource/tinos/400-italic.css'
import '@fontsource/tinos/700.css'
import '@fontsource/tinos/700-italic.css'
import '@fontsource/gelasio/400.css'
import '@fontsource/gelasio/400-italic.css'
import '@fontsource/gelasio/700.css'
import '@fontsource/gelasio/700-italic.css'
import './estilo.css'

createRoot(document.getElementById('root')!).render(<App />)

// A página ficou aberta enquanto saía uma versão nova: os pedaços da versão antiga (PDF, DOCX…) já não existem no servidor.
// Em vez de um erro técnico, o autor é avisado e recarrega; os livros ficam guardados no navegador e não se perdem.
let avisouVersao = false
window.addEventListener('vite:preloadError', () => {
  if (avisouVersao) return
  avisouVersao = true
  void confirmar('Saiu uma versão nova do Entretramas e esta página ainda é a anterior. Recarregue para continuar; seus livros estão guardados e não se perdem.', 'Recarregar agora', false)
    .then(sim => { if (sim) setTimeout(() => window.location.reload(), 600); else avisouVersao = false })
})
