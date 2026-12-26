import { markedParts } from '@/components/UI/settings/settingSearch'

/** A text with the words of a search marked in it; an empty search marks nothing */
export function MarkedText({ text, query }: { text: string; query: string }) {
  if (query === '') return text
  return markedParts(text, query).map((part) =>
    part.marked ? <mark key={part.start}>{part.text}</mark> : <span key={part.start}>{part.text}</span>,
  )
}
