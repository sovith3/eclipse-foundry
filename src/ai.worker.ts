import {WebWorkerMLCEngineHandler} from '@mlc-ai/web-llm'

const scope = self as unknown as {onmessage: ((event: MessageEvent) => void) | null}
const handler = new WebWorkerMLCEngineHandler()
scope.onmessage = (event: MessageEvent) => handler.onmessage(event)
