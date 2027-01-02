import { buildPavementMask, type MaskAnswer, type MaskRequest } from '@/utils/pavementMask'

/** The part of a worker's global scope used here, which the DOM's types leave out */
interface WorkerScope {
  onmessage: ((event: MessageEvent<MaskRequest>) => void) | null
  postMessage(answer: MaskAnswer, transfer: Transferable[]): void
}

const scope = self as unknown as WorkerScope

// An error goes uncaught, which the page hears as the worker's error event.
scope.onmessage = ({ data }) => {
  const startMs = performance.now()
  const mask = buildPavementMask(data)
  scope.postMessage({ mask, workerMs: performance.now() - startMs }, mask ? [mask.texels.buffer] : [])
}
