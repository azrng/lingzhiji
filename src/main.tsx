import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './styles/theme.css'

// 开发预览不加载正式游戏模块，避免触发存档监听或读取。
async function start() {
  let Screen = App
  if (import.meta.env.DEV) {
    const query = new URLSearchParams(window.location.search)
    if (query.has('idiomPreview')) Screen = (await import('./components/IdiomPreview')).IdiomPreview
    else if (query.has('journeyPreview')) Screen = (await import('./screens/JourneyPrototype')).default
  }
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <Screen />
    </StrictMode>,
  )
}
void start()

// Service Worker（T60）：仅生产注册——dev 的 HMR 与 SW 缓存互斥；注册失败静默（SW 是增强不是依赖）
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {})
  })
}
