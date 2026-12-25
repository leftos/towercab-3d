import { DRAWER_CATEGORIES } from '@/components/UI/settings/DrawerRail'
import { isAvailable } from '@/components/UI/settings/pageRules'
import { isPanel } from '@/components/UI/settings/registry'
import { REGISTRY_PAGES, type RegistryPageId } from '@/components/UI/settings/registry/pages'
import type { SectionItem } from '@/components/UI/settings/registry/types'

/** One setting or panel with the place it stands in */
export interface CatalogEntry {
  category: RegistryPageId
  categoryName: string
  section: string
  item: SectionItem
}

/** What is found in one section */
export interface ResultGroup extends Omit<CatalogEntry, 'item'> {
  items: readonly SectionItem[]
}

export interface SearchResults {
  /** How many settings and panels match */
  count: number
  plain: readonly ResultGroup[]
  /** The advanced settings that match */
  expert: readonly ResultGroup[]
}

/**
 * Everything the registry pages can show on this device, in the order of the rail and the pages.
 *
 * @param remote - Whether this is a remote browser, which leaves out what works only in the desktop app
 */
export function catalog(remote: boolean): readonly CatalogEntry[] {
  return DRAWER_CATEGORIES.flatMap(({ id, name }) => {
    if (id === 'mods' || id === 'about') return []
    return REGISTRY_PAGES[id].flatMap(({ title, items }) =>
      items
        .filter((item) => isAvailable(item, remote))
        .map((item) => ({ category: id, categoryName: name, section: title, item })),
    )
  })
}

/** Lower case, without accents */
function fold(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

function wordsOf(text: string): string[] {
  return fold(text)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
}

/** The words typed, without the s of a plural, so that either number finds the other */
function queryWords(query: string): string[] {
  return wordsOf(query).map((word) => (word.length > 3 ? word.replace(/s$/, '') : word))
}

const startsWord = (words: readonly string[], typed: string) => words.some((word) => word.startsWith(typed))

/** What an entry is searched by, split into words; a panel has no hint, and its place does not count */
interface SearchWords {
  label: readonly string[]
  keywords: readonly string[]
  place: readonly string[]
  hint: readonly string[]
}

function searchWords({ item, section, categoryName }: CatalogEntry): SearchWords {
  const own = { label: wordsOf(item.label), keywords: wordsOf(item.keywords?.join(' ') ?? '') }
  if (isPanel(item)) return { ...own, place: [], hint: [] }
  return { ...own, place: wordsOf(`${section} ${categoryName}`), hint: wordsOf(item.hint ?? '') }
}

/** How well one typed word matches: best at the start of a word of the label, worst in the hint, 0 not at all */
function wordScore(typed: string, { label, keywords, place, hint }: SearchWords): number {
  if (startsWord(label, typed)) return 10
  if (label.some((word) => word.includes(typed))) return 7
  if (startsWord(keywords, typed)) return 5
  if (startsWord(place, typed)) return 4
  // A short word is inside many others, so in the hint it has to start one
  const inHint = typed.length > 3 ? hint.some((word) => word.includes(typed)) : startsWord(hint, typed)
  return inHint ? 1 : 0
}

/** The sum over the typed words, or 0 when one of them does not match */
function entryScore(entry: CatalogEntry, typed: readonly string[]): number {
  const words = searchWords(entry)
  const scores = typed.map((word) => wordScore(word, words))
  return scores.includes(0) ? 0 : scores.reduce((sum, score) => sum + score, 0)
}

/** Puts the entries of one section together; sections and their items keep the order in which they come */
export function groupEntries(entries: readonly CatalogEntry[]): readonly ResultGroup[] {
  const groups = new Map<string, CatalogEntry[]>()
  for (const entry of entries) {
    const key = `${entry.category}/${entry.section}`
    groups.set(key, [...(groups.get(key) ?? []), entry])
  }
  return [...groups.values()].map((group) => {
    const [{ category, categoryName, section }] = group
    return { category, categoryName, section, items: group.map(({ item }) => item) }
  })
}

/** Whether an item is left out of its page while "Show advanced" is off */
export function isExpert(item: SectionItem): boolean {
  return !isPanel(item) && item.advanced === true
}

/**
 * Finds settings and panels by their words. Every word typed has to match; case and accents do not matter.
 *
 * @param entries - What to search, from `catalog`
 * @param query - The text typed
 * @returns The matches in their sections, best first, with the advanced settings apart
 */
export function searchSettings(entries: readonly CatalogEntry[], query: string): SearchResults {
  const typed = queryWords(query)
  const hits = entries
    .map((entry) => ({ entry, score: entryScore(entry, typed) }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .map(({ entry }) => entry)
  return {
    count: hits.length,
    plain: groupEntries(hits.filter(({ item }) => !isExpert(item))),
    expert: groupEntries(hits.filter(({ item }) => isExpert(item))),
  }
}

export interface TextPart {
  text: string
  marked: boolean
  /** Where the part starts in the text */
  start: number
}

/** A text folded as `fold` does, with the place in the text that each folded character comes from */
function foldWithPlaces(text: string): { folded: string; places: number[] } {
  let folded = ''
  const places: number[] = []
  let at = 0
  for (const character of text) {
    const part = fold(character)
    folded += part
    for (let i = 0; i < part.length; i++) places.push(at)
    at += character.length
  }
  return { folded, places: [...places, text.length] }
}

/** Which characters of a folded text the typed words cover */
function coveredCharacters(folded: string, typed: readonly string[]): boolean[] {
  const covered = Array.from(folded, () => false)
  for (const word of typed) {
    for (let at = folded.indexOf(word); at !== -1; at = folded.indexOf(word, at + word.length)) {
      const end = at + word.length + (folded[at + word.length] === 's' ? 1 : 0)
      covered.fill(true, at, end)
    }
  }
  return covered
}

/**
 * Splits a text into the parts the typed words match and those between them. A single letter marks nothing.
 *
 * @param text - The text to show
 * @param query - The text typed
 * @returns The parts in order, which together are the text
 */
export function markedParts(text: string, query: string): readonly TextPart[] {
  const { folded, places } = foldWithPlaces(text)
  const covered = coveredCharacters(
    folded,
    queryWords(query).filter((word) => word.length > 1),
  )
  const starts = covered.flatMap((on, i) => (i === 0 || on !== covered[i - 1] ? [i] : []))
  return starts.map((from, i) => ({
    text: text.slice(places[from], places[starts[i + 1] ?? folded.length]),
    marked: covered[from],
    start: places[from],
  }))
}
