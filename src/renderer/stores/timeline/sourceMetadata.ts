/**
 * What an aircraft's sources tell of it besides its position (type, squawk, flight plan), with ADS-B's kept apart from the
 * other sources': under one callsign it is seldom the same aircraft, and a drawn one is given that of the source it is
 * drawn from.
 *
 * The module imports no store.
 */
import type {
  AircraftDataSource,
  AircraftMetadata,
  AircraftObservation,
  AircraftTimeline,
  MetadataBySource,
} from '@/types/aircraft-timeline'

/** The metadata of a timeline, or of what is kept of one. */
export type HeldMetadata = Pick<AircraftTimeline, 'metadata' | 'metadataBySource'>

function partsOf({ metadata, metadataBySource }: HeldMetadata): MetadataBySource {
  return metadataBySource ?? { others: metadata }
}

/** The parts as a timeline holds them: the other sources' alone when ADS-B has none; undefined when neither has any. */
function heldOf({ adsb, others }: MetadataBySource): HeldMetadata | undefined {
  if (!adsb) return others && { metadata: others, metadataBySource: undefined }
  return { metadata: others ?? adsb, metadataBySource: { adsb, others } }
}

/** The metadata with that of one source's part merged anew, `merge` being given what the part has so far. */
export function withMergedMetadata(
  held: HeldMetadata | undefined,
  source: AircraftDataSource,
  merge: (existing: AircraftMetadata | undefined) => AircraftMetadata,
): HeldMetadata {
  const parts = held ? partsOf(held) : {}
  if (source === 'adsb') {
    const adsb = merge(parts.adsb)
    return { metadata: parts.others ?? adsb, metadataBySource: { adsb, others: parts.others } }
  }
  const others = merge(parts.others)
  return { metadata: others, metadataBySource: parts.adsb && { adsb: parts.adsb, others } }
}

/** The metadata of an aircraft drawn from a source's samples. */
export function drawnMetadata(held: HeldMetadata, source: AircraftDataSource): AircraftMetadata {
  const { adsb, others } = partsOf(held)
  return (source === 'adsb' ? adsb : others) ?? held.metadata
}

/** The metadata without ADS-B's, or undefined when no other source has any. */
export function metadataWithoutAdsb(held: HeldMetadata): HeldMetadata | undefined {
  return heldOf({ others: partsOf(held).others })
}

/** Whether a timeline has samples of both ADS-B and another source once one of `source` is added. */
export function isMixedWith({ metadataBySource }: HeldMetadata, source: AircraftDataSource): boolean {
  const hasAdsb = metadataBySource !== undefined || source === 'adsb'
  return hasAdsb && (source !== 'adsb' || metadataBySource === undefined || metadataBySource.others !== undefined)
}

/** The metadata of the sources that have samples left, so that nothing is told of an aircraft whose samples are gone. */
export function metadataOfSamples(held: HeldMetadata, observations: AircraftObservation[]): HeldMetadata {
  const { metadata, metadataBySource } = held
  if (!metadataBySource) return { metadata, metadataBySource }
  const { adsb, others } = metadataBySource
  const left = {
    adsb: observations.some(({ source }) => source === 'adsb') ? adsb : undefined,
    others: observations.some(({ source }) => source !== 'adsb') ? others : undefined,
  }
  return heldOf(left) ?? { metadata, metadataBySource }
}

/** The metadata of a recording: each part of the newer, or of what was kept before where the newer has none. */
export function joinedMetadata(kept: HeldMetadata | undefined, newer: HeldMetadata): HeldMetadata {
  if (!kept) return { metadata: newer.metadata, metadataBySource: newer.metadataBySource }
  const [before, after] = [partsOf(kept), partsOf(newer)]
  return heldOf({ adsb: after.adsb ?? before.adsb, others: after.others ?? before.others }) ?? newer
}
