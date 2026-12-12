import { loadIdiomPreview } from '../game/idiomPreview'
import IdiomGame from './IdiomGame'

// 开发预览复用正式页面。异常场景只在首次翻开时生效，点重试可继续试玩。
const load = (retry: boolean) => loadIdiomPreview(retry ? null : new URLSearchParams(window.location.search).get('idiomPreview'))

export function IdiomPreview() {
  return <IdiomGame load={load} onClose={() => window.location.replace(import.meta.env.BASE_URL)} />
}
