// 键名与格式版本解耦，版本演进只走存档迁移。
export const SAVE_KEY = 'lingzhiji.save.v1'

export function readStoredSave(): string | null {
  try {
    return localStorage.getItem(SAVE_KEY)
  } catch {
    return null
  }
}
