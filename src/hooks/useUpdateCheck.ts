/**
 * useUpdateCheck — checks for a newer ElectroniX release on GitHub.
 *
 * Runs once on mount (after a 10 s delay to let the app settle).
 * Returns `{ newVersion }` where `newVersion` is the available version string,
 * or `null` when already up-to-date / check failed.
 */
import { useEffect, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'

export function useUpdateCheck() {
  const [newVersion, setNewVersion] = useState<string | null>(null)

  useEffect(() => {
    // Delay the check so it doesn't compete with startup IO
    const timer = setTimeout(async () => {
      try {
        const result = await invoke<string | null>('check_for_update')
        if (result) setNewVersion(result)
      } catch {
        // Silently ignore — user may be offline or on a dev build
      }
    }, 10_000)

    return () => clearTimeout(timer)
  }, [])

  return { newVersion }
}
