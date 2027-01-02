import type { SourceModelInfo } from '@/services/MSFSModelConversionService'

function pairKey(aircraftType: string, other: string): string {
  return `${aircraftType}\n${other}`
}

function keepFirst<K, V>(map: Map<K, V>, key: K, value: V): void {
  if (!map.has(key)) map.set(key, value)
}

/**
 * A source's models with the plain livery of a type and airline ahead of a special one listed first, since
 * a package lists special liveries beside the plain one in no useful order. When the first model met of a
 * pair is named with a " - " suffix and the source holds the pair's model named without it, that one moves
 * to just before the first; nothing else moves.
 */
export function plainBeforeSpecial(models: SourceModelInfo[]): SourceModelInfo[] {
  const firstOfPair = new Map<string, SourceModelInfo>()
  const plainFor = new Map<SourceModelInfo, SourceModelInfo>()
  for (const model of models) {
    if (model.airlineCode === null) continue
    const key = pairKey(model.aircraftType, model.airlineCode)
    const first = firstOfPair.get(key)
    if (!first) {
      firstOfPair.set(key, model)
    } else if (first.modelName.includes(' - ') && model.modelName === first.modelName.split(' - ')[0]) {
      keepFirst(plainFor, first, model)
    }
  }
  const moved = new Set(plainFor.values())
  return models.flatMap((model) => {
    if (moved.has(model)) return []
    const plain = plainFor.get(model)
    return plain ? [plain, model] : [model]
  })
}
