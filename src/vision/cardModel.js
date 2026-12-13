// The trained card model in the browser (see model.js and training/train.py). It is downloaded the
// first time a photo is read (about 6 MB with the runtime, kept afterwards for offline use), so the
// app itself stays small. If it can't be loaded (no internet the first time, an old phone), the
// photo screen reads with the picture search alone, as before.
import modelUrl from './cards.onnx?url';
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import { readPhotoWithModel } from './model.js';

// the model's input size and how many views of each place it looks at (training: CARD_SIZE)
const MODEL = { size: 160, views: 1 };

let loading = null;
export function loadCardModel() {
  loading ??= (async () => {
    const ort = await import('onnxruntime-web/wasm');
    ort.env.wasm.wasmPaths = { wasm: wasmUrl };
    ort.env.wasm.numThreads = 1; // threads need a cross-origin-isolated page, which a static site isn't
    const session = await ort.InferenceSession.create(modelUrl, { executionProviders: ['wasm'] });
    return { ort, session };
  })().catch((e) => { loading = null; throw e; });
  return loading;
}

// Reads the photo with the model; throws if the model can't be loaded (the caller falls back).
export async function readWithModel(image, templates) {
  const { ort, session } = await loadCardModel();
  return readPhotoWithModel(image, templates, session, ort, MODEL);
}
