import { convertFileSrc, invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import type { Backend } from './types'

/** Desktop app: commands run in the local Rust process over Tauri IPC. */
export const tauriBackend: Backend = {
  kind: 'tauri',
  invoke: (cmd, args) => invoke(cmd, args),
  listen: (event, handler) => listen(event, handler),
  assetUrl: (path) => convertFileSrc(path),
}
