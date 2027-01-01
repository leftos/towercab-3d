/** Tells the host which converted models this window has in use, by which it knows what was used last */

import { invoke } from '@tauri-apps/api/core'
import type { ModelInfo } from '@/services/AircraftModelService'
import { type ConvertedModel, convertedOf } from '@/services/convertedAnswers'
import { isRemoteMode } from '@/utils/remoteMode'

/** How long nothing is sent after a failed call: each call has the host read its settings file */
const RETRY_AFTER_MS = 5_000

/** The models last told to the host: by source, each livery title with the last pass that had it */
const told: Record<ConvertedModel['source'], Map<string, number>> = { fsltl: new Map(), aig: new Map() }

let pass = 0
let isSending = false
/** Whether the host may hold another set than `told`: one from before this page was loaded, or after a failed call */
let mustSend = true
let isFailureLogged = false
/** When the next report may be sent, on the clock of `performance.now()` */
let sendableFrom = 0

function dropUnlessInPass(lastPass: number, title: string, titles: Map<string, number>): void {
  if (lastPass !== pass) titles.delete(title)
}

/** Make `told` the converted models of the answers, allocating nothing for a set that stays. Returns whether it changed. */
function takeIn(answers: Iterable<ModelInfo>): boolean {
  pass++
  const before = told.fsltl.size + told.aig.size
  for (const info of answers) {
    const model = convertedOf(info)
    if (model) told[model.source].set(model.modelName, pass)
  }
  const withNew = told.fsltl.size + told.aig.size
  told.fsltl.forEach(dropUnlessInPass)
  told.aig.forEach(dropUnlessInPass)
  return withNew !== before || told.fsltl.size + told.aig.size !== withNew
}

async function send(): Promise<void> {
  const models = [
    ...Array.from(told.fsltl.keys(), (title) => ({ source: 'fsltl', title })),
    ...Array.from(told.aig.keys(), (title) => ({ source: 'aig', title })),
  ]
  isSending = true
  mustSend = false
  try {
    await invoke('report_models_on_screen', { models })
    isFailureLogged = false
  } catch (error) {
    mustSend = true
    sendableFrom = performance.now() + RETRY_AFTER_MS
    if (!isFailureLogged) {
      console.error('[MSFSConversion] The host did not take which models are on screen; asking again:', error)
    }
    isFailureLogged = true
  } finally {
    isSending = false
  }
}

/**
 * Report the converted models among the answers to the host when they are others than last reported. Only the desktop
 * app's own page reports; a call under way is waited for, and after a failed one nothing is sent for a while, not even another set.
 *
 * @param answers - The answer of every aircraft the page has data for
 */
export function reportOnScreen(answers: Iterable<ModelInfo>): void {
  if (isSending || isRemoteMode() || performance.now() < sendableFrom) return
  if (takeIn(answers) || mustSend) void send()
}
