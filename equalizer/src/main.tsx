import { createRoot } from 'react-dom/client'
import { connectNative } from './native'
import { App } from './ui/App'
import './styles.css'

connectNative()
createRoot(document.getElementById('root')!).render(<App />)
