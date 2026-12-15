import {
  newQuickJSWASMModuleFromVariant,
  newVariant,
} from 'quickjs-emscripten-core'
import release from '@jitl/quickjs-wasmfile-release-sync'
import wasmLocation from '@jitl/quickjs-wasmfile-release-sync/wasm?url'

// Keep one lazy boundary. Named imports let Vite drop the unused Asyncify
// runtime and resolve the WASM URL without requesting another JS module.
export function loadQuickJS() {
  return newQuickJSWASMModuleFromVariant(newVariant(release, { wasmLocation }))
}
