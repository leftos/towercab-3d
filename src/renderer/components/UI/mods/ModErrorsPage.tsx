import { ExternalLink } from '@/components/UI/settings/ExternalLink'
import type { ModLoadingResult } from '@/services/ModService'
import { type ModErrorEntry, modErrorEntries } from '@/utils/modsScreen'

/** The Errors page: what did not load, where it is, and what puts it right */
function ModErrorsPage({ result, isRemote }: { result: ModLoadingResult; isRemote: boolean }) {
  const entries = modErrorEntries(result, isRemote)

  if (entries.length === 0) {
    return (
      <>
        <h3 className="mods-page-title">Errors</h3>
        <div className="mods-empty">
          <b>No errors</b>
          <span>No mod reported a problem.</span>
        </div>
      </>
    )
  }

  return (
    <>
      <h3 className="mods-page-title">Errors</h3>
      {result.loadFailure === null && (
        <p className="mods-hint">
          These mods, or parts of them, did not load. Everything else works. Corrected files are read at the next start
          of the app.
        </p>
      )}
      <div className="mods-list errors-list">
        {entries.map((entry) => (
          <ErrorItem key={entry.key} entry={entry} />
        ))}
      </div>
    </>
  )
}

function ErrorItem({ entry }: { entry: ModErrorEntry }) {
  return (
    <div className="mod-item">
      <h4 className="mod-error-name">
        {entry.name} {entry.kind && <span>· {entry.kind}</span>}
      </h4>
      <dl className="mod-error">
        {entry.path && (
          <>
            <dt>Where</dt>
            <dd className="mod-error-path">{entry.path}</dd>
          </>
        )}
        <dt>Problem</dt>
        <dd>{entry.problem}</dd>
        {entry.fix && (
          <>
            <dt>To fix it</dt>
            <dd>
              {entry.fix} {entry.guideUrl && <ExternalLink url={entry.guideUrl}>Open the guide</ExternalLink>}
            </dd>
          </>
        )}
      </dl>
    </div>
  )
}

export default ModErrorsPage
