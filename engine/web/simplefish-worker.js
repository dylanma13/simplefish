// Prefer Wasm GC; load the JS fallback only if needed.
async function loadEngine() {
  try {
    // Minimal WebAssembly module declaring one empty GC struct type.
    const gc = Uint8Array.of(0, 97, 115, 109, 1, 0, 0, 0, 1, 3, 1, 95, 0)
    if (typeof WebAssembly !== 'undefined' && WebAssembly.validate(gc)) {
      importScripts('/teavm.js')
      return (await TeaVM.wasmGC.load('/simplefish.wasm')).exports.analyze
    }
  } catch {
    // Some browsers support GC but cannot instantiate the full module.
  }
  return loadCompatibilityEngine()
}

function loadCompatibilityEngine() {
  importScripts('/simplefish-compat.js')
  return self.analyze
}

let search
self.onmessage = async ({ data }) => {
  try {
    search ??= await loadEngine()
    const args = [data.moves, data.playing ? 1800 : data.review ? 240 : 1150, 17, data.playing ? 1 : 3]
    let text
    try {
      text = search(...args)
    } catch (error) {
      // A Wasm trap during the first real search can follow successful loading.
      if (search === self.analyze) throw error
      search = loadCompatibilityEngine()
      text = search(...args)
    }
    self.postMessage({ text })
  } catch (error) {
    self.postMessage({ error: String(error) })
  }
}
