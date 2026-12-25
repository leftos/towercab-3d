/** What the drawer shows in place of its page, and where on the page it was asked to go */
export interface DrawerView {
  /** The text in the search field */
  query: string
  changedOnly: boolean
  /** The id of the item to scroll to and highlight */
  target: string | null
}

/** The page of the current category, with no place to go to */
export const CLOSED_VIEW: DrawerView = { query: '', changedOnly: false, target: null }

/** The view after typing, which ends the changed-only filter */
export function typedQuery(query: string): DrawerView {
  return { ...CLOSED_VIEW, query }
}

/** The view after a press of the Changed button, which clears the search */
export function toggledChanged({ changedOnly }: DrawerView): DrawerView {
  return { ...CLOSED_VIEW, changedOnly: !changedOnly }
}

/** The view after a result is opened: its page, at the item */
export function openedPlace(target: string): DrawerView {
  return { ...CLOSED_VIEW, target }
}

/** What fills the drawer: a search needs more than blanks */
export function bodyKind({ query, changedOnly }: DrawerView): 'page' | 'search' | 'changed' {
  if (query.trim() !== '') return 'search'
  return changedOnly ? 'changed' : 'page'
}
