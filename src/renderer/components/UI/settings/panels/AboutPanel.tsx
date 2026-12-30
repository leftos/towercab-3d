import * as Cesium from 'cesium'
import type { ReactNode } from 'react'
import { useEffect, useState } from 'react'
import CollapsibleSection from '@/components/UI/settings/CollapsibleSection'
import { buildingTypeService } from '@/services/BuildingTypeService'
import type { FixedMapCredit } from '@/utils/mapCredits'
import {
  buildMapCreditList,
  FIXED_MAP_CREDITS,
  openCreditLink,
  readCesiumCreditHtml,
  STAR_CREDITS,
} from '@/utils/mapCredits'
import { shellApi } from '@/utils/tauriApi'
import '@/components/UI/settings/panels/AboutPanel.css'

/** Extracts a credit's visible text from its html. */
function htmlToText(html: string): string {
  return new DOMParser().parseFromString(html, 'text/html').body.textContent ?? ''
}

/** Cesium's own credits as read when the page opened, and whether they could be read. */
interface CesiumCreditSnapshot {
  html: readonly string[]
  unavailable: boolean
}

/**
 * Reads Cesium's credits once, when the page opens.
 *
 * The credits belong to the viewer's last rendered frame, so this is a snapshot of what the app is
 * showing right now rather than a live subscription.
 */
function readCesiumCredits(): CesiumCreditSnapshot {
  try {
    return { html: readCesiumCreditHtml(), unavailable: false }
  } catch (error) {
    console.error('Failed to read the Cesium imagery and terrain credits:', error)
    return { html: [], unavailable: true }
  }
}

/** One Cesium credit, rendered as Cesium's own sanitized element. */
function CesiumCredit({ html }: { html: string }) {
  return (
    <li
      ref={(element) => {
        if (!element) return
        element.replaceChildren(new Cesium.Credit(html).element.cloneNode(true))
      }}
    />
  )
}

/** A list of credits, whose links open in the system browser. */
function CreditList({ children }: { children: ReactNode }) {
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: the links inside take the focus; this only routes their clicks
    <ul className="about-credit-list" onClick={(event) => openCreditLink(event, shellApi.openExternal)}>
      {children}
    </ul>
  )
}

/** One of the app's own credits, as a link to its source. */
function FixedCredit({ credit }: { credit: Pick<FixedMapCredit, 'text' | 'href'> }) {
  return (
    <li>
      <a href={credit.href} target="_blank" rel="noopener noreferrer">
        {credit.text}
      </a>
    </li>
  )
}

/** The app's version and the credits of the map and star data it shows */
export function AboutPanel() {
  const [cesiumCredits] = useState(readCesiumCredits)
  const [buildingTypeLines, setBuildingTypeLines] = useState<readonly string[] | null>(null)
  const [buildingTypeCreditsUnavailable, setBuildingTypeCreditsUnavailable] = useState(false)

  useEffect(() => {
    let cancelled = false
    buildingTypeService.loadAttribution().then(
      (lines) => {
        if (cancelled) return
        setBuildingTypeLines(lines)
      },
      (error: unknown) => {
        if (cancelled) return
        console.error('Failed to load the building type credits:', error)
        setBuildingTypeCreditsUnavailable(true)
      },
    )
    return () => {
      cancelled = true
    }
  }, [])

  const credits = buildMapCreditList(FIXED_MAP_CREDITS, buildingTypeLines ?? [], cesiumCredits.html, htmlToText)

  return (
    <>
      <CollapsibleSection title="TowerCab 3D" defaultExpanded>
        <div className="setting-item">
          <p className="setting-hint">Version {APP_VERSION}</p>
        </div>
      </CollapsibleSection>

      <CollapsibleSection title="Map data" defaultExpanded>
        <img className="about-ion-logo" src={Cesium.buildModuleUrl('Assets/Images/ion-credit.png')} alt="Cesium ion" />
        <CreditList>
          {credits.map((credit) =>
            credit.kind === 'fixed' ? (
              <FixedCredit key={credit.href} credit={credit} />
            ) : credit.kind === 'text' ? (
              <li key={credit.text}>{credit.text}</li>
            ) : (
              <CesiumCredit key={credit.html} html={credit.html} />
            ),
          )}
        </CreditList>
        {cesiumCredits.unavailable && <p className="setting-hint">Imagery and terrain credits are unavailable.</p>}
        {buildingTypeCreditsUnavailable && <p className="setting-hint">Building type credits are unavailable.</p>}
      </CollapsibleSection>

      <CollapsibleSection title="Star data" defaultExpanded>
        <CreditList>
          {STAR_CREDITS.map((credit) => (
            <FixedCredit key={credit.href} credit={credit} />
          ))}
        </CreditList>
      </CollapsibleSection>
    </>
  )
}
