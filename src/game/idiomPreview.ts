import { createIdiomDeck, type IdiomDeck } from './idioms'

export async function loadIdiomPreview(preset: string | null): Promise<IdiomDeck | null> {
  const [seed] = crypto.getRandomValues(new Uint32Array(1))
  await new Promise(resolve => window.setTimeout(resolve, 200 + seed % 400))
  if (preset === 'empty') return null
  if (preset === 'error') throw new Error('未能翻开成语册')
  return createIdiomDeck(seed)
}
