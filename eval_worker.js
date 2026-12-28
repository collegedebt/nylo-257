/* Web Worker entry point for live browser Stockfish evaluation.
 * Bundled by `viz.eval_worker_bundle_js()` after `eval_tables.json`, `obs_builder.js`,
 * and `eval_runtime.js`. Zero external dependencies and zero literal close-script tags.
 *
 * Protocol:
 *   Main -> Worker: {cmd: 'init', weightsBuffer}
 *   Worker -> Main: {type: 'ready', backend, modelId} | {type: 'error', message}
 *   Main -> Worker: {cmd: 'eval', payload}
 *   Worker -> Main: {type: 'progress', done, total, backend} ...
 *                   {type: 'result', evalData} | {type: 'error', message}
 */
(function (root) {
  'use strict';

  function createWorkerHandler(postFn, runtimeOverride, tablesOverride) {
    let weights = null;
    let backendCtx = null;

    async function handleMessage(msg) {
      const m = msg || {};
      const Runtime = runtimeOverride || (root && root.NyloEvalRuntime);
      const tables = tablesOverride || (root && root.__NYLO_EVAL_TABLES__);
      try {
        if (m.cmd === 'init') {
          if (!Runtime) throw new Error('NyloEvalRuntime is not available in worker');
          if (!m.weightsBuffer) throw new Error('Missing weightsBuffer in init message');
          if (backendCtx && typeof backendCtx.destroy === 'function') backendCtx.destroy();
          weights = Runtime.parseWeightsBin(m.weightsBuffer);
          backendCtx = await Runtime.initBackend(weights, {forceCpu: !!m.forceCpu});
          postFn({
            type: 'ready',
            backend: backendCtx.backend,
            modelId: (weights.header && weights.header.model_id) || 'v7c',
          });
        } else if (m.cmd === 'eval') {
          if (!Runtime) throw new Error('NyloEvalRuntime is not available in worker');
          if (!weights) throw new Error('Worker not initialized; send init with weightsBuffer first');
          if (!tables) throw new Error('Static eval_tables not available in worker');
          if (!m.payload) throw new Error('Missing payload in eval message');
          const evalData = await Runtime.evaluatePayload(m.payload, weights, tables, {
            backendCtx,
            progressEvery: 16,
            onProgress: (done, total, backend) => {
              postFn({type: 'progress', done, total, backend});
            },
          });
          postFn({type: 'result', evalData});
        } else {
          throw new Error('Unknown worker command: ' + String(m.cmd));
        }
      } catch (err) {
        postFn({
          type: 'error',
          message: err && err.message ? String(err.message) : String(err),
        });
      }
    }

    return {handleMessage};
  }

  if (typeof module === 'object' && module.exports) {
    module.exports = {createWorkerHandler};
  }
  if (typeof self !== 'undefined' && typeof self.postMessage === 'function' && typeof window === 'undefined') {
    const handler = createWorkerHandler(msg => self.postMessage(msg));
    self.onmessage = function (ev) {
      handler.handleMessage(ev && ev.data);
    };
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this));
