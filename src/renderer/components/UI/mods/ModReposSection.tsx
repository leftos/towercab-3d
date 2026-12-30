import { useCallback, useState } from 'react'
import CollapsibleSection from '@/components/UI/settings/CollapsibleSection'
import { useUIFeedbackStore } from '@/stores/uiFeedbackStore'
import { type GitUpdateAllResult, modApi } from '@/utils/tauriApi'

type Feedback = { message: string; type: 'success' | 'error' }

/** What the message says once an update of the repositories has run */
export function updateFeedback({ total, updated, failed }: GitUpdateAllResult): Feedback {
  if (total === 0) return { message: 'The mods folder holds no git repositories', type: 'success' }
  if (updated > 0 && failed > 0) {
    return { message: `Updated: ${updated}, not updated: ${failed}. Restart the app.`, type: 'error' }
  }
  if (updated > 0) {
    return { message: `Updated: ${updated} of ${total}. Restart the app.`, type: 'success' }
  }
  if (failed > 0) return { message: `Not updated: ${failed} of ${total}. See each name.`, type: 'error' }
  return { message: 'All repositories are up to date', type: 'success' }
}

function repoStatusClass({ success, updated }: GitUpdateAllResult['results'][number]): string {
  if (!success) return 'failed'
  return updated ? 'updated' : 'up-to-date'
}

/** The git repositories in the mods folder, and the button that updates them all */
function ModReposSection({ repoCount }: { repoCount: number }) {
  const [isUpdating, setIsUpdating] = useState(false)
  const [updateResult, setUpdateResult] = useState<GitUpdateAllResult | null>(null)
  const showFeedback = useUIFeedbackStore((state) => state.showFeedback)

  const handleUpdate = useCallback(async () => {
    setIsUpdating(true)
    setUpdateResult(null)
    try {
      const result = await modApi.updateModRepos()
      setUpdateResult(result)
      const { message, type } = updateFeedback(result)
      showFeedback(message, type)
    } catch (error) {
      showFeedback(
        `Could not update the repositories: ${error instanceof Error ? error.message : String(error)}`,
        'error',
      )
    } finally {
      setIsUpdating(false)
    }
  }, [showFeedback])

  return (
    <CollapsibleSection title={`Git repositories (${repoCount})`}>
      <div className="git-repos-section">
        <p className="mods-hint">
          Mods from a git repository: {repoCount}. The button gets the newest version of each.
        </p>
        <button
          type="button"
          className="control-button update-repos-button"
          onClick={handleUpdate}
          disabled={isUpdating}
        >
          {isUpdating ? 'Updating...' : 'Update all repositories'}
        </button>
        {updateResult && (
          <div className="update-result">
            {updateResult.results.map((repo) => (
              <div key={repo.repoName} className={`update-result-item ${repoStatusClass(repo)}`}>
                <span className="update-repo-name">{repo.repoName}</span>
                <span className="update-status">{repo.message}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </CollapsibleSection>
  )
}

export default ModReposSection
