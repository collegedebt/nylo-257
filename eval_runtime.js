/* Stockfish-style browser/Node v7 inference runtime & evaluator (Contracts a, b, d).
 * Zero external dependencies. Supports:
 *   - Binary FP16/FP32 weight bundle parser (`parseWeightsBin`) for `v7c_eval.bin` (`NYLOEVAL` v1)
 *   - Dual compute backend: WebGPU (`navigator.gpu`) WGSL compute shaders with automatic transparent
 *     fallback to a 4x4 register-tiled Float32Array SGEMM pure-JS CPU engine (zero hot-loop GC)
 *   - Exact v7 forward pass matching `src/nylo/agents/model.py` (ReLU FFN, SiLU opt_mlp/critic head,
 *     LayerNorm eps=1e-5, LOGIT_CAP=12.0 on option/utility, masked options zeroed before opt_mlp)
 *   - Exact Contract (a) HL-Gauss metrics, Top-3 autoregressive policy search, teacher-forced P(actual),
 *     mistake/RNG grading, accuracy %, and Key Moments curation
 * UMD export: Node `module.exports`, browser `window.NyloEvalRuntime`, Worker `self.NyloEvalRuntime`.
 */
(function (root, factory) {
  'use strict';
  const obsMod = (typeof module === 'object' && module.exports && typeof require === 'function')
    ? require('./obs_builder.js')
    : (root ? root.NyloObsBuilder : null);
  const api = factory(obsMod, root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.NyloEvalRuntime = api;
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function (ObsModInit, rootObj) {
  'use strict';

  function getObsBuilder() {
    return ObsModInit || (rootObj && rootObj.NyloObsBuilder) || null;
  }

  // ---------------- constants (exact match to model.py & eval_engine.py) ----------------
  const SCHEMA_VERSION = 1;
  const WEIGHTS_MAGIC = 'NYLOEVAL';
  const WEIGHTS_FORMAT_VERSION = 1;
  const WEIGHTS_FORMAT_NAME = 'nylo-eval-v1';
  const MODEL_VERSION = 7;

  const V_MIN = -18.0;
  const V_MAX = 8.0;
  const NUM_BINS = 104;
  const BIN_WIDTH = (V_MAX - V_MIN) / NUM_BINS; // 0.25
  const WIPE_CUTOFF_BIN = 50;
  const WIPE_CUTOFF_V = V_MIN + WIPE_CUTOFF_BIN * BIN_WIDTH; // -5.5
  const TIME_SCALE = 50.0;
  const PACE_REF_TICK = 296;
  const LOGIT_CAP = 12.0;
  const LN_EPS = 1e-5;

  const MAX_NYLOS = 48;
  const NYLO_FEATURES = 32;
  const PLAYER_FEATURES = 73;
  const ROOM_FEATURES = 21;
  const WAVE_LOOKAHEAD = 4;
  const WAVE_FEATURES = 17;
  const MAX_OPTIONS = 24;
  const OPTION_FEATURES = 32;
  const MAX_SEQ = 3 + WAVE_LOOKAHEAD + MAX_NYLOS; // 55

  const OPT_MODE_BASIC = 0;
  const OPT_MODE_SPECIAL = 1;
  const OPT_MODE_BARRAGE = 2;
  const MODE_ZORYA_EMPOWERED = 3;
  const OPT_MODE_THRUST = 4;
  const AOE_AREAS = new Set(['chins', 'barrage', 'bash', 'line']);

  const DEFAULT_EDGES = new Float32Array(NUM_BINS + 1);
  const DEFAULT_CENTERS = new Float32Array(NUM_BINS);
  for (let i = 0; i <= NUM_BINS; i++) DEFAULT_EDGES[i] = V_MIN + i * BIN_WIDTH;
  for (let i = 0; i < NUM_BINS; i++) DEFAULT_CENTERS[i] = 0.5 * (DEFAULT_EDGES[i] + DEFAULT_EDGES[i + 1]);

  // ---------------- IEEE-754 FP16 -> Float32 exact 65536-entry lookup table ----------------
  const F16_LUT = new Float32Array(65536);
  (function buildF16Lut() {
    for (let h = 0; h < 65536; h++) {
      const sign = (h >>> 15) & 1;
      const exp = (h >>> 10) & 0x1f;
      const mant = h & 0x3ff;
      let val;
      if (exp === 0) {
        val = mant === 0 ? 0.0 : (mant * 5.960464477539063e-8); // mant * 2^-24
      } else if (exp === 31) {
        val = mant === 0 ? Infinity : NaN;
      } else {
        val = (1.0 + mant / 1024.0) * Math.pow(2, exp - 15);
      }
      F16_LUT[h] = sign ? -val : val;
    }
  })();

  // ---------------- base64 encoder (universal: browser, Worker, Node) ----------------
  const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  function encodeBase64(bytes) {
    const len = bytes.length;
    let out = '';
    for (let i = 0; i < len; i += 3) {
      const b0 = bytes[i];
      const b1 = i + 1 < len ? bytes[i + 1] : 0;
      const b2 = i + 2 < len ? bytes[i + 2] : 0;
      const tri = (b0 << 16) | (b1 << 8) | b2;
      out += B64_CHARS[(tri >>> 18) & 63];
      out += B64_CHARS[(tri >>> 12) & 63];
      out += i + 1 < len ? B64_CHARS[(tri >>> 6) & 63] : '=';
      out += i + 2 < len ? B64_CHARS[tri & 63] : '=';
    }
    return out;
  }

  function decodeUtf8(u8, start, end) {
    if (typeof TextDecoder === 'function') {
      return new TextDecoder('utf-8').decode(u8.subarray(start, end));
    }
    let s = '';
    for (let i = start; i < end; i++) s += String.fromCharCode(u8[i]);
    return s;
  }

  function roundDp(v, dp) {
    const m = Math.pow(10, dp);
    const r = Math.round((v + (v >= 0 ? 1e-12 : -1e-12)) * m) / m;
    return r === 0 ? 0 : r;
  }

  function fmtSigned1(v) {
    const r = roundDp(v, 1);
    const s = Math.abs(r).toFixed(1);
    return (r < 0 ? '-' : '+') + s;
  }

  // ---------------- binary weight pack parser (Contract b) ----------------
  function precomputeEmbCtx(embW, numRows, embDim, ctxW, ctxB, width) {
    const out = new Float32Array(numRows * width);
    for (let r = 0; r < numRows; r++) {
      const eOff = r * embDim;
      const oOff = r * width;
      for (let c = 0; c < width; c++) {
        let sum = ctxB[c];
        const wOff = c * embDim;
        for (let k = 0; k < embDim; k++) sum += embW[eOff + k] * ctxW[wOff + k];
        out[oOff + c] = sum;
      }
    }
    return out;
  }

  function unpackEncoder(tensors, prefix, layers) {
    const get = name => {
      const t = tensors[prefix + name];
      if (!t) throw new Error('Missing weight tensor: ' + prefix + name);
      return t;
    };
    const layerObjs = new Array(layers);
    for (let l = 0; l < layers; l++) {
      const lp = 'body.layers.' + l + '.';
      layerObjs[l] = {
        norm1W: get(lp + 'norm1.weight'),
        norm1B: get(lp + 'norm1.bias'),
        inProjW: get(lp + 'self_attn.in_proj_weight'),
        inProjB: get(lp + 'self_attn.in_proj_bias'),
        outProjW: get(lp + 'self_attn.out_proj.weight'),
        outProjB: get(lp + 'self_attn.out_proj.bias'),
        norm2W: get(lp + 'norm2.weight'),
        norm2B: get(lp + 'norm2.bias'),
        lin1W: get(lp + 'linear1.weight'),
        lin1B: get(lp + 'linear1.bias'),
        lin2W: get(lp + 'linear2.weight'),
        lin2B: get(lp + 'linear2.bias'),
      };
    }
    return {
      tokenType: get('token_type'),
      nyloW: get('nylo.weight'), nyloB: get('nylo.bias'),
      playerW: get('player.weight'), playerB: get('player.bias'),
      roomW: get('room.weight'), roomB: get('room.bias'),
      waveW: get('wave.weight'), waveB: get('wave.bias'),
      optMlp0W: get('opt_mlp.0.weight'), optMlp0B: get('opt_mlp.0.bias'),
      optMlp2W: get('opt_mlp.2.weight'), optMlp2B: get('opt_mlp.2.bias'),
      optNormW: get('opt_norm.weight'), optNormB: get('opt_norm.bias'),
      optPoolW: get('opt_pool_proj.weight'), optPoolB: get('opt_pool_proj.bias'),
      layers: layerObjs,
      bodyNormW: get('body.norm.weight'),
      bodyNormB: get('body.norm.bias'),
    };
  }

  function unpackPolicy(tensors, prefix, arch) {
    const get = name => {
      const t = tensors[prefix + name];
      if (!t) throw new Error('Missing policy tensor: ' + prefix + name);
      return t;
    };
    const W = arch.width;
    const CE = arch.cond_embed || 32;
    const kindEmb = get('kind_emb.weight'), kindCtxW = get('kind_ctx.weight'), kindCtxB = get('kind_ctx.bias');
    const moveEmb = get('move_emb.weight'), moveCtxW = get('move_ctx.weight'), moveCtxB = get('move_ctx.bias');
    const utilEmb = get('utility_emb.weight'), utilCtxW = get('utility_ctx.weight'), utilCtxB = get('utility_ctx.bias');
    const prayEmb = get('prayer_emb.weight'), prayCtxW = get('prayer_ctx.weight'), prayCtxB = get('prayer_ctx.bias');
    return {
      encoder: unpackEncoder(tensors, prefix + 'encoder.', arch.layers),
      kindHeadW: get('kind_head.weight'), kindHeadB: get('kind_head.bias'),
      kindCtxPre: precomputeEmbCtx(kindEmb, 3, CE, kindCtxW, kindCtxB, W),
      targetQueryW: get('target_query.weight'), targetQueryB: get('target_query.bias'),
      targetKeyW: get('target_key.weight'), targetKeyB: get('target_key.bias'),
      targetCtxW: get('target_ctx.weight'), targetCtxB: get('target_ctx.bias'),
      optQueryW: get('opt_query.weight'), optQueryB: get('opt_query.bias'),
      optKeyW: get('opt_key.weight'), optKeyB: get('opt_key.bias'),
      optBiasW: get('opt_bias.weight'), optBiasB: get('opt_bias.bias'),
      optionCtxW: get('option_ctx.weight'), optionCtxB: get('option_ctx.bias'),
      moveHeadW: get('move_head.weight'), moveHeadB: get('move_head.bias'),
      moveCtxPre: precomputeEmbCtx(moveEmb, 25, CE, moveCtxW, moveCtxB, W),
      utilityHeadW: get('utility_head.weight'), utilityHeadB: get('utility_head.bias'),
      utilityCtxPre: precomputeEmbCtx(utilEmb, 10, CE, utilCtxW, utilCtxB, W),
      prayerHeadW: get('prayer_head.weight'), prayerHeadB: get('prayer_head.bias'),
      prayerCtxPre: precomputeEmbCtx(prayEmb, 4, CE, prayCtxW, prayCtxB, W),
      lbHeadW: get('lb_head.weight'), lbHeadB: get('lb_head.bias'),
    };
  }

  function parseWeightsBin(input) {
    let ab, byteOffset, byteLength;
    if (input instanceof ArrayBuffer) {
      ab = input;
      byteOffset = 0;
      byteLength = input.byteLength;
    } else if (ArrayBuffer.isView(input)) {
      ab = input.buffer;
      byteOffset = input.byteOffset;
      byteLength = input.byteLength;
    } else {
      throw new Error('Weights input must be an ArrayBuffer or TypedArray');
    }
    if (byteLength < 16) {
      throw new Error('Weights bundle too short (' + byteLength + ' bytes)');
    }
    const u8 = new Uint8Array(ab, byteOffset, byteLength);
    let magic = '';
    for (let i = 0; i < 8; i++) magic += String.fromCharCode(u8[i]);
    if (magic !== WEIGHTS_MAGIC) {
      throw new Error('Invalid weights magic "' + magic + '"; expected "' + WEIGHTS_MAGIC + '"');
    }
    const dv = new DataView(ab, byteOffset, byteLength);
    const version = dv.getUint32(8, true);
    const headerLen = dv.getUint32(12, true);
    if (version !== WEIGHTS_FORMAT_VERSION) {
      throw new Error('Unsupported weights format version ' + version + '; expected ' + WEIGHTS_FORMAT_VERSION);
    }
    const payloadStart = 16 + headerLen;
    if (payloadStart % 8 !== 0 || payloadStart > byteLength) {
      throw new Error('Invalid header_len=' + headerLen + ' (payloadStart=' + payloadStart + ', total=' + byteLength + ')');
    }
    let header;
    try {
      header = JSON.parse(decodeUtf8(u8, 16, payloadStart));
    } catch (err) {
      throw new Error('Corrupt weights JSON header: ' + (err && err.message ? err.message : String(err)));
    }
    if (header.format !== WEIGHTS_FORMAT_NAME || header.model_version !== MODEL_VERSION) {
      throw new Error('Incompatible weights header format=' + header.format + ' model_version=' + header.model_version);
    }
    const arch = header.arch || {};
    if (!Array.isArray(header.tensors) || !header.tensors.length) {
      throw new Error('Weights header missing tensors manifest');
    }

    const tensors = {};
    for (let i = 0; i < header.tensors.length; i++) {
      const entry = header.tensors[i];
      const name = entry.name;
      const dtype = entry.dtype;
      const shape = entry.shape;
      const off = entry.offset | 0;
      const nbytes = entry.nbytes | 0;
      if (off % 8 !== 0 || off < 0) {
        throw new Error('Unaligned tensor ' + name + ' at offset ' + off);
      }
      const start = payloadStart + off;
      const end = start + nbytes;
      if (end > byteLength) {
        throw new Error('Tensor ' + name + ' exceeds buffer size (' + end + ' > ' + byteLength + ')');
      }
      let numel = 1;
      for (let d = 0; d < shape.length; d++) numel *= shape[d];

      const f32 = new Float32Array(numel);
      if (dtype === 'f32') {
        if (nbytes !== numel * 4) throw new Error('Tensor ' + name + ' f32 nbytes mismatch');
        for (let k = 0; k < numel; k++) f32[k] = dv.getFloat32(start + k * 4, true);
      } else if (dtype === 'f16') {
        if (nbytes !== numel * 2) throw new Error('Tensor ' + name + ' f16 nbytes mismatch');
        for (let k = 0; k < numel; k++) f32[k] = F16_LUT[dv.getUint16(start + k * 2, true)];
      } else {
        throw new Error('Unsupported dtype "' + dtype + '" for tensor ' + name);
      }
      tensors[name] = f32;
    }

    const critic = {
      encoder: unpackEncoder(tensors, 'critic.encoder.', arch.layers),
      head0W: tensors['critic.head.0.weight'],
      head0B: tensors['critic.head.0.bias'],
      head2W: tensors['critic.head.2.weight'],
      head2B: tensors['critic.head.2.bias'],
      edges: tensors['critic.edges'] || DEFAULT_EDGES,
      centers: tensors['critic.centers'] || DEFAULT_CENTERS,
    };
    const policies = {
      ranged: unpackPolicy(tensors, 'policy.ranged.', arch),
      mage: unpackPolicy(tensors, 'policy.mage.', arch),
    };

    return {header, arch, settings: header.settings || {}, tensors, critic, policies};
  }

  // ---------------- pure-JS Float32Array 4x4 register-tiled SGEMM & ops ----------------
  function applyAct(v, actMode) {
    if (actMode === 1) return v > 0.0 ? v : 0.0; // ReLU
    if (actMode === 2) return v / (1.0 + Math.exp(-v)); // SiLU
    return v;
  }

  // C[M, N] = act(A[M, K] * W[N, K]^T + bias[N])
  function matMulAddBias(A, M, K, W, N, bias, out, actMode) {
    let m = 0;
    const mLim = M - 3;
    const nLim = N - 3;
    for (; m < mLim; m += 4) {
      const a0 = m * K, a1 = a0 + K, a2 = a1 + K, a3 = a2 + K;
      const o0 = m * N, o1 = o0 + N, o2 = o1 + N, o3 = o2 + N;
      let n = 0;
      for (; n < nLim; n += 4) {
        const w0 = n * K, w1 = w0 + K, w2 = w1 + K, w3 = w2 + K;
        const b0 = bias ? bias[n] : 0.0;
        const b1 = bias ? bias[n + 1] : 0.0;
        const b2 = bias ? bias[n + 2] : 0.0;
        const b3 = bias ? bias[n + 3] : 0.0;
        let c00 = b0, c01 = b1, c02 = b2, c03 = b3;
        let c10 = b0, c11 = b1, c12 = b2, c13 = b3;
        let c20 = b0, c21 = b1, c22 = b2, c23 = b3;
        let c30 = b0, c31 = b1, c32 = b2, c33 = b3;
        for (let k = 0; k < K; k++) {
          const av0 = A[a0 + k], av1 = A[a1 + k], av2 = A[a2 + k], av3 = A[a3 + k];
          const wv0 = W[w0 + k], wv1 = W[w1 + k], wv2 = W[w2 + k], wv3 = W[w3 + k];
          c00 += av0 * wv0; c01 += av0 * wv1; c02 += av0 * wv2; c03 += av0 * wv3;
          c10 += av1 * wv0; c11 += av1 * wv1; c12 += av1 * wv2; c13 += av1 * wv3;
          c20 += av2 * wv0; c21 += av2 * wv1; c22 += av2 * wv2; c23 += av2 * wv3;
          c30 += av3 * wv0; c31 += av3 * wv1; c32 += av3 * wv2; c33 += av3 * wv3;
        }
        if (actMode === 0) {
          out[o0 + n] = c00; out[o0 + n + 1] = c01; out[o0 + n + 2] = c02; out[o0 + n + 3] = c03;
          out[o1 + n] = c10; out[o1 + n + 1] = c11; out[o1 + n + 2] = c12; out[o1 + n + 3] = c13;
          out[o2 + n] = c20; out[o2 + n + 1] = c21; out[o2 + n + 2] = c22; out[o2 + n + 3] = c23;
          out[o3 + n] = c30; out[o3 + n + 1] = c31; out[o3 + n + 2] = c32; out[o3 + n + 3] = c33;
        } else if (actMode === 1) {
          out[o0 + n] = c00 > 0 ? c00 : 0; out[o0 + n + 1] = c01 > 0 ? c01 : 0; out[o0 + n + 2] = c02 > 0 ? c02 : 0; out[o0 + n + 3] = c03 > 0 ? c03 : 0;
          out[o1 + n] = c10 > 0 ? c10 : 0; out[o1 + n + 1] = c11 > 0 ? c11 : 0; out[o1 + n + 2] = c12 > 0 ? c12 : 0; out[o1 + n + 3] = c13 > 0 ? c13 : 0;
          out[o2 + n] = c20 > 0 ? c20 : 0; out[o2 + n + 1] = c21 > 0 ? c21 : 0; out[o2 + n + 2] = c22 > 0 ? c22 : 0; out[o2 + n + 3] = c23 > 0 ? c23 : 0;
          out[o3 + n] = c30 > 0 ? c30 : 0; out[o3 + n + 1] = c31 > 0 ? c31 : 0; out[o3 + n + 2] = c32 > 0 ? c32 : 0; out[o3 + n + 3] = c33 > 0 ? c33 : 0;
        } else {
          out[o0 + n] = c00 / (1.0 + Math.exp(-c00)); out[o0 + n + 1] = c01 / (1.0 + Math.exp(-c01)); out[o0 + n + 2] = c02 / (1.0 + Math.exp(-c02)); out[o0 + n + 3] = c03 / (1.0 + Math.exp(-c03));
          out[o1 + n] = c10 / (1.0 + Math.exp(-c10)); out[o1 + n + 1] = c11 / (1.0 + Math.exp(-c11)); out[o1 + n + 2] = c12 / (1.0 + Math.exp(-c12)); out[o1 + n + 3] = c13 / (1.0 + Math.exp(-c13));
          out[o2 + n] = c20 / (1.0 + Math.exp(-c20)); out[o2 + n + 1] = c21 / (1.0 + Math.exp(-c21)); out[o2 + n + 2] = c22 / (1.0 + Math.exp(-c22)); out[o2 + n + 3] = c23 / (1.0 + Math.exp(-c23));
          out[o3 + n] = c30 / (1.0 + Math.exp(-c30)); out[o3 + n + 1] = c31 / (1.0 + Math.exp(-c31)); out[o3 + n + 2] = c32 / (1.0 + Math.exp(-c32)); out[o3 + n + 3] = c33 / (1.0 + Math.exp(-c33));
        }
      }
      for (; n < N; n++) {
        const w0 = n * K;
        const b0 = bias ? bias[n] : 0.0;
        let c0 = b0, c1 = b0, c2 = b0, c3 = b0;
        for (let k = 0; k < K; k++) {
          const wv = W[w0 + k];
          c0 += A[a0 + k] * wv; c1 += A[a1 + k] * wv; c2 += A[a2 + k] * wv; c3 += A[a3 + k] * wv;
        }
        out[o0 + n] = applyAct(c0, actMode);
        out[o1 + n] = applyAct(c1, actMode);
        out[o2 + n] = applyAct(c2, actMode);
        out[o3 + n] = applyAct(c3, actMode);
      }
    }
    for (; m < M; m++) {
      const a0 = m * K, o0 = m * N;
      let n = 0;
      for (; n < nLim; n += 4) {
        const w0 = n * K, w1 = w0 + K, w2 = w1 + K, w3 = w2 + K;
        let c0 = bias ? bias[n] : 0.0;
        let c1 = bias ? bias[n + 1] : 0.0;
        let c2 = bias ? bias[n + 2] : 0.0;
        let c3 = bias ? bias[n + 3] : 0.0;
        for (let k = 0; k < K; k++) {
          const av = A[a0 + k];
          c0 += av * W[w0 + k]; c1 += av * W[w1 + k]; c2 += av * W[w2 + k]; c3 += av * W[w3 + k];
        }
        out[o0 + n] = applyAct(c0, actMode);
        out[o0 + n + 1] = applyAct(c1, actMode);
        out[o0 + n + 2] = applyAct(c2, actMode);
        out[o0 + n + 3] = applyAct(c3, actMode);
      }
      for (; n < N; n++) {
        const w0 = n * K;
        let c0 = bias ? bias[n] : 0.0;
        for (let k = 0; k < K; k++) c0 += A[a0 + k] * W[w0 + k];
        out[o0 + n] = applyAct(c0, actMode);
      }
    }
  }

  function matVecAddBias(x, xOff, K, W, N, bias, out, outOff, actMode) {
    let n = 0;
    const nLim = N - 3;
    for (; n < nLim; n += 4) {
      const w0 = n * K, w1 = w0 + K, w2 = w1 + K, w3 = w2 + K;
      let c0 = bias ? bias[n] : 0.0;
      let c1 = bias ? bias[n + 1] : 0.0;
      let c2 = bias ? bias[n + 2] : 0.0;
      let c3 = bias ? bias[n + 3] : 0.0;
      for (let k = 0; k < K; k++) {
        const xv = x[xOff + k];
        c0 += xv * W[w0 + k]; c1 += xv * W[w1 + k]; c2 += xv * W[w2 + k]; c3 += xv * W[w3 + k];
      }
      out[outOff + n] = applyAct(c0, actMode);
      out[outOff + n + 1] = applyAct(c1, actMode);
      out[outOff + n + 2] = applyAct(c2, actMode);
      out[outOff + n + 3] = applyAct(c3, actMode);
    }
    for (; n < N; n++) {
      const w0 = n * K;
      let c0 = bias ? bias[n] : 0.0;
      for (let k = 0; k < K; k++) c0 += x[xOff + k] * W[w0 + k];
      out[outOff + n] = applyAct(c0, actMode);
    }
  }

  function layerNormRows(src, rows, D, gamma, beta, dst) {
    const invD = 1.0 / D;
    for (let r = 0; r < rows; r++) {
      const off = r * D;
      let sum = 0.0;
      for (let i = 0; i < D; i++) sum += src[off + i];
      const mean = sum * invD;
      let vSum = 0.0;
      for (let i = 0; i < D; i++) {
        const d = src[off + i] - mean;
        vSum += d * d;
      }
      const invStd = 1.0 / Math.sqrt(vSum * invD + LN_EPS);
      for (let i = 0; i < D; i++) {
        dst[off + i] = (src[off + i] - mean) * invStd * gamma[i] + beta[i];
      }
    }
  }

  function layerNormVec(src, srcOff, D, gamma, beta, dst, dstOff) {
    let sum = 0.0;
    for (let i = 0; i < D; i++) sum += src[srcOff + i];
    const mean = sum / D;
    let vSum = 0.0;
    for (let i = 0; i < D; i++) {
      const d = src[srcOff + i] - mean;
      vSum += d * d;
    }
    const invStd = 1.0 / Math.sqrt(vSum / D + LN_EPS);
    for (let i = 0; i < D; i++) {
      dst[dstOff + i] = (src[srcOff + i] - mean) * invStd * gamma[i] + beta[i];
    }
  }

  function maskedSoftmax(raw, mask, len, outProbs, boundCap) {
    let anyTrue = false;
    for (let i = 0; i < len; i++) if (mask[i]) { anyTrue = true; break; }
    let maxV = -Infinity;
    for (let i = 0; i < len; i++) {
      const legal = anyTrue ? !!mask[i] : (i === 0);
      let v = legal ? raw[i] : -1e9;
      if (legal && boundCap) v = LOGIT_CAP * Math.tanh(v / LOGIT_CAP);
      outProbs[i] = v;
      if (v > maxV) maxV = v;
    }
    let sum = 0.0;
    for (let i = 0; i < len; i++) {
      const e = Math.exp(outProbs[i] - maxV);
      outProbs[i] = e;
      sum += e;
    }
    const inv = sum > 0 ? (1.0 / sum) : 0.0;
    for (let i = 0; i < len; i++) outProbs[i] *= inv;
  }

  function maskedArgmaxAndSoftmax(raw, mask, len, outProbs, boundCap) {
    let anyTrue = false;
    for (let i = 0; i < len; i++) if (mask[i]) { anyTrue = true; break; }
    let maxV = -Infinity;
    let bestIdx = 0;
    for (let i = 0; i < len; i++) {
      const legal = anyTrue ? !!mask[i] : (i === 0);
      let v = legal ? raw[i] : -1e9;
      if (legal && boundCap) v = LOGIT_CAP * Math.tanh(v / LOGIT_CAP);
      outProbs[i] = v;
      if (v > maxV) { maxV = v; bestIdx = i; }
    }
    let sum = 0.0;
    for (let i = 0; i < len; i++) {
      const e = Math.exp(outProbs[i] - maxV);
      outProbs[i] = e;
      sum += e;
    }
    const inv = sum > 0 ? (1.0 / sum) : 0.0;
    for (let i = 0; i < len; i++) outProbs[i] *= inv;
    return bestIdx;
  }

  function createCpuScratch(arch) {
    const W = arch.width || 128;
    const dimFF = arch.dim_ff || (4 * W);
    return {
      W,
      dimFF,
      heads: arch.heads || 4,
      headDim: (arch.width || 128) / (arch.heads || 4),
      optH: new Float32Array(W),
      optE: new Float32Array(W),
      meOptEmb: new Float32Array(MAX_OPTIONS * W),
      meanPool: new Float32Array(W),
      maxPool: new Float32Array(W),
      poolCat: new Float32Array(2 * W),
      optSummary: new Float32Array(2 * W),
      tokens: new Float32Array(MAX_SEQ * W),
      xNorm: new Float32Array(MAX_SEQ * W),
      qkv: new Float32Array(MAX_SEQ * 3 * W),
      attnCtx: new Float32Array(MAX_SEQ * W),
      attnOut: new Float32Array(MAX_SEQ * W),
      ff1: new Float32Array(MAX_SEQ * dimFF),
      ff2: new Float32Array(MAX_SEQ * W),
      attnScores: new Float32Array(MAX_SEQ),
      padding: new Uint8Array(MAX_SEQ),
      nyloTok: new Float32Array(MAX_NYLOS * W),
      criticIn: new Float32Array(3 * W),
      criticH: new Float32Array(W),
      criticLogits: new Float32Array(NUM_BINS),
      criticProbsR: new Float32Array(NUM_BINS),
      criticProbsM: new Float32Array(NUM_BINS),
      // Policy head buffers
      h1Cont: new Float32Array(W),
      h1Atk: new Float32Array(W),
      h1Mv: new Float32Array(W),
      hTmp: new Float32Array(W),
      hTmp2: new Float32Array(W),
      qVec: new Float32Array(W),
      tKeys: new Float32Array(MAX_NYLOS * W),
      oKeys: new Float32Array(MAX_OPTIONS * W),
      oBiases: new Float32Array(MAX_OPTIONS),
      rawKind: new Float32Array(3), pKind: new Float32Array(3),
      rawTarget: new Float32Array(MAX_NYLOS), pTarget: new Float32Array(MAX_NYLOS),
      rawOpt: new Float32Array(MAX_OPTIONS), pOpt: new Float32Array(MAX_OPTIONS),
      condOptMask: new Uint8Array(MAX_OPTIONS),
      rawMove: new Float32Array(25), pMove: new Float32Array(25),
      rawUtil: new Float32Array(10), pUtil: new Float32Array(10),
      rawPray: new Float32Array(4), pPray: new Float32Array(4),
      rawLb: new Float32Array(2), pLb: new Float32Array(2),
    };
  }

  function encodeCpu(enc, obs, sc) {
    const W = sc.W;
    const dimFF = sc.dimFF;
    const heads = sc.heads;
    const headDim = sc.headDim;
    const scale = 1.0 / Math.sqrt(headDim);

    // Count max_n matching model.py: max(1, sum(nylo_mask))
    let maskSum = 0;
    for (let i = 0; i < MAX_NYLOS; i++) if (obs.mask[i]) maskSum++;
    const maxN = Math.max(1, maskSum);
    const S = 3 + WAVE_LOOKAHEAD + maxN;

    // 1. OptionEncoder: zero masked options before opt_mlp (skipping masked options is exact 0.0 equivalent)
    sc.meOptEmb.fill(0.0);
    for (let p = 0; p < 2; p++) {
      let count = 0;
      sc.meanPool.fill(0.0);
      sc.maxPool.fill(-1e9);
      const pMaskOff = p * MAX_OPTIONS;
      const pOptBase = p * MAX_OPTIONS * OPTION_FEATURES;
      for (let o = 0; o < MAX_OPTIONS; o++) {
        if (!obs.option_mask[pMaskOff + o]) continue;
        count++;
        const rowOff = pOptBase + o * OPTION_FEATURES;
        matVecAddBias(obs.options, rowOff, OPTION_FEATURES, enc.optMlp0W, W, enc.optMlp0B, sc.optH, 0, 2); // SiLU
        matVecAddBias(sc.optH, 0, W, enc.optMlp2W, W, enc.optMlp2B, sc.optE, 0, 0);
        layerNormVec(sc.optE, 0, W, enc.optNormW, enc.optNormB, sc.optE, 0);
        if (p === 0) sc.meOptEmb.set(sc.optE, o * W);
        for (let d = 0; d < W; d++) {
          const v = sc.optE[d];
          sc.meanPool[d] += v;
          if (v > sc.maxPool[d]) sc.maxPool[d] = v;
        }
      }
      if (count > 0) {
        const invC = 1.0 / count;
        for (let d = 0; d < W; d++) {
          sc.poolCat[d] = sc.meanPool[d] * invC;
          sc.poolCat[W + d] = sc.maxPool[d];
        }
      } else {
        sc.poolCat.fill(0.0);
      }
      matVecAddBias(sc.poolCat, 0, 2 * W, enc.optPoolW, W, enc.optPoolB, sc.optSummary, p * W, 0);
    }

    // 2. Build tokens [room, p0, p1, waves[0..3], nylos[0..maxN-1]] + token_type
    const tt = enc.tokenType;
    matVecAddBias(obs.room, 0, ROOM_FEATURES, enc.roomW, W, enc.roomB, sc.tokens, 0, 0);
    for (let d = 0; d < W; d++) sc.tokens[d] += tt[d];

    matVecAddBias(obs.players, 0, PLAYER_FEATURES, enc.playerW, W, enc.playerB, sc.tokens, W, 0);
    for (let d = 0; d < W; d++) sc.tokens[W + d] += sc.optSummary[d] + tt[W + d];

    matVecAddBias(obs.players, PLAYER_FEATURES, PLAYER_FEATURES, enc.playerW, W, enc.playerB, sc.tokens, 2 * W, 0);
    for (let d = 0; d < W; d++) sc.tokens[2 * W + d] += sc.optSummary[W + d] + tt[2 * W + d];

    for (let w = 0; w < WAVE_LOOKAHEAD; w++) {
      const dstOff = (3 + w) * W;
      matVecAddBias(obs.waves, w * WAVE_FEATURES, WAVE_FEATURES, enc.waveW, W, enc.waveB, sc.tokens, dstOff, 0);
      for (let d = 0; d < W; d++) sc.tokens[dstOff + d] += tt[3 * W + d];
    }

    for (let i = 0; i < maxN; i++) {
      const dstOff = (3 + WAVE_LOOKAHEAD + i) * W;
      matVecAddBias(obs.nylos, i * NYLO_FEATURES, NYLO_FEATURES, enc.nyloW, W, enc.nyloB, sc.tokens, dstOff, 0);
      for (let d = 0; d < W; d++) sc.tokens[dstOff + d] += tt[4 * W + d];
    }

    sc.padding[0] = 0; sc.padding[1] = 0; sc.padding[2] = 0;
    for (let w = 0; w < WAVE_LOOKAHEAD; w++) sc.padding[3 + w] = obs.wave_mask[w] ? 0 : 1;
    for (let i = 0; i < maxN; i++) sc.padding[3 + WAVE_LOOKAHEAD + i] = obs.mask[i] ? 0 : 1;

    // 3. 3-layer Pre-Norm TransformerEncoder (norm_first=True, ReLU FFN)
    const SW = S * W;
    for (let l = 0; l < enc.layers.length; l++) {
      const L = enc.layers[l];
      layerNormRows(sc.tokens, S, W, L.norm1W, L.norm1B, sc.xNorm);
      matMulAddBias(sc.xNorm, S, W, L.inProjW, 3 * W, L.inProjB, sc.qkv, 0);

      // 4-head masked self-attention
      sc.attnCtx.fill(0.0, 0, SW);
      const qkvStride = 3 * W;
      for (let h = 0; h < heads; h++) {
        const dOff = h * headDim;
        const kBase = W + dOff;
        const vBase = 2 * W + dOff;
        for (let q = 0; q < S; q++) {
          const qOff = q * qkvStride + dOff;
          let maxS = -Infinity;
          for (let k = 0; k < S; k++) {
            if (sc.padding[k]) { sc.attnScores[k] = -1e9; continue; }
            const kOff = k * qkvStride + kBase;
            let dot = 0.0;
            for (let d = 0; d < headDim; d++) dot += sc.qkv[qOff + d] * sc.qkv[kOff + d];
            const sVal = dot * scale;
            sc.attnScores[k] = sVal;
            if (sVal > maxS) maxS = sVal;
          }
          let sumE = 0.0;
          for (let k = 0; k < S; k++) {
            if (sc.padding[k]) { sc.attnScores[k] = 0.0; continue; }
            const e = Math.exp(sc.attnScores[k] - maxS);
            sc.attnScores[k] = e;
            sumE += e;
          }
          const invE = sumE > 0 ? (1.0 / sumE) : 0.0;
          const outOff = q * W + dOff;
          for (let k = 0; k < S; k++) {
            const wt = sc.attnScores[k] * invE;
            if (wt === 0.0) continue;
            const vOff = k * qkvStride + vBase;
            for (let d = 0; d < headDim; d++) sc.attnCtx[outOff + d] += wt * sc.qkv[vOff + d];
          }
        }
      }

      matMulAddBias(sc.attnCtx, S, W, L.outProjW, W, L.outProjB, sc.attnOut, 0);
      for (let i = 0; i < SW; i++) sc.tokens[i] += sc.attnOut[i];

      layerNormRows(sc.tokens, S, W, L.norm2W, L.norm2B, sc.xNorm);
      matMulAddBias(sc.xNorm, S, W, L.lin1W, dimFF, L.lin1B, sc.ff1, 1); // ReLU!
      matMulAddBias(sc.ff1, S, dimFF, L.lin2W, W, L.lin2B, sc.ff2, 0);
      for (let i = 0; i < SW; i++) sc.tokens[i] += sc.ff2[i];
    }

    // 4. Final body.norm
    layerNormRows(sc.tokens, S, W, enc.bodyNormW, enc.bodyNormB, sc.tokens);

    // Extract nylo tokens padded to MAX_NYLOS
    sc.nyloTok.fill(0.0);
    const nyloStart = (3 + WAVE_LOOKAHEAD) * W;
    sc.nyloTok.set(sc.tokens.subarray(nyloStart, nyloStart + maxN * W), 0);
    return maxN;
  }

  function criticProbsCpu(critic, obs, sc, outProbs) {
    const W = sc.W;
    encodeCpu(critic.encoder, obs, sc);
    // concat(me = tokens[1], partner = tokens[2], room = tokens[0])
    sc.criticIn.set(sc.tokens.subarray(W, 2 * W), 0);
    sc.criticIn.set(sc.tokens.subarray(2 * W, 3 * W), W);
    sc.criticIn.set(sc.tokens.subarray(0, W), 2 * W);
    matVecAddBias(sc.criticIn, 0, 3 * W, critic.head0W, W, critic.head0B, sc.criticH, 0, 2); // SiLU
    matVecAddBias(sc.criticH, 0, W, critic.head2W, NUM_BINS, critic.head2B, sc.criticLogits, 0, 0);
    let maxL = -Infinity;
    for (let i = 0; i < NUM_BINS; i++) if (sc.criticLogits[i] > maxL) maxL = sc.criticLogits[i];
    let sum = 0.0;
    for (let i = 0; i < NUM_BINS; i++) {
      const e = Math.exp(sc.criticLogits[i] - maxL);
      outProbs[i] = e;
      sum += e;
    }
    const inv = 1.0 / sum;
    for (let i = 0; i < NUM_BINS; i++) outProbs[i] *= inv;
  }

  // ---------------- WebGPU compute backend (optional accelerator with automatic CPU fallback) ----------------
  const WGSL_MATMUL = [
    'struct Dims { M: u32, K: u32, N: u32, act: u32 };',
    '@group(0) @binding(0) var<uniform> d: Dims;',
    '@group(0) @binding(1) var<storage, read> A: array<f32>;',
    '@group(0) @binding(2) var<storage, read> W: array<f32>;',
    '@group(0) @binding(3) var<storage, read> B: array<f32>;',
    '@group(0) @binding(4) var<storage, read_write> C: array<f32>;',
    'var<workgroup> tileA: array<f32, 256>;',
    'var<workgroup> tileW: array<f32, 256>;',
    '@compute @workgroup_size(16, 16)',
    'fn main(@builtin(global_invocation_id) gid: vec3<u32>, @builtin(local_invocation_id) lid: vec3<u32>) {',
    '  let row = gid.y;',
    '  let col = gid.x;',
    '  var acc: f32 = 0.0;',
    '  let tiles = (d.K + 15u) / 16u;',
    '  for (var t: u32 = 0u; t < tiles; t = t + 1u) {',
    '    let ka = t * 16u + lid.x;',
    '    let kw = t * 16u + lid.y;',
    '    if (row < d.M && ka < d.K) { tileA[lid.y * 16u + lid.x] = A[row * d.K + ka]; } else { tileA[lid.y * 16u + lid.x] = 0.0; }',
    '    if (col < d.N && kw < d.K) { tileW[lid.y * 16u + lid.x] = W[col * d.K + kw]; } else { tileW[lid.y * 16u + lid.x] = 0.0; }',
    '    workgroupBarrier();',
    '    for (var k: u32 = 0u; k < 16u; k = k + 1u) {',
    '      acc = acc + tileA[lid.y * 16u + k] * tileW[k * 16u + lid.x];',
    '    }',
    '    workgroupBarrier();',
    '  }',
    '  if (row < d.M && col < d.N) {',
    '    var v = acc + B[col];',
    '    if (d.act == 1u) { v = max(v, 0.0); }',
    '    else if (d.act == 2u) { v = v / (1.0 + exp(-v)); }',
    '    C[row * d.N + col] = v;',
    '  }',
    '}',
  ].join('\n');

  const WGSL_LAYERNORM = [
    'struct LnDims { rows: u32, D: u32, addRes: u32, pad: u32 };',
    '@group(0) @binding(0) var<uniform> d: LnDims;',
    '@group(0) @binding(1) var<storage, read> X: array<f32>;',
    '@group(0) @binding(2) var<storage, read> G: array<f32>;',
    '@group(0) @binding(3) var<storage, read> B: array<f32>;',
    '@group(0) @binding(4) var<storage, read_write> Y: array<f32>;',
    '@compute @workgroup_size(1)',
    'fn main(@builtin(global_invocation_id) gid: vec3<u32>) {',
    '  let r = gid.x;',
    '  if (r >= d.rows) { return; }',
    '  let off = r * d.D;',
    '  var sum: f32 = 0.0;',
    '  for (var i: u32 = 0u; i < d.D; i = i + 1u) { sum = sum + X[off + i]; }',
    '  let mean = sum / f32(d.D);',
    '  var vsum: f32 = 0.0;',
    '  for (var i: u32 = 0u; i < d.D; i = i + 1u) { let df = X[off + i] - mean; vsum = vsum + df * df; }',
    '  let inv = inverseSqrt(vsum / f32(d.D) + 1e-5);',
    '  for (var i: u32 = 0u; i < d.D; i = i + 1u) {',
    '    Y[off + i] = (X[off + i] - mean) * inv * G[i] + B[i];',
    '  }',
    '}',
  ].join('\n');

  const WGSL_MHA = [
    'struct MhaDims { S: u32, W: u32, heads: u32, headDim: u32 };',
    '@group(0) @binding(0) var<uniform> d: MhaDims;',
    '@group(0) @binding(1) var<storage, read> QKV: array<f32>;',
    '@group(0) @binding(2) var<storage, read> PAD: array<u32>;',
    '@group(0) @binding(3) var<storage, read_write> CTX: array<f32>;',
    '@compute @workgroup_size(1)',
    'fn main(@builtin(global_invocation_id) gid: vec3<u32>) {',
    '  let q = gid.x;',
    '  let h = gid.y;',
    '  if (q >= d.S || h >= d.heads) { return; }',
    '  let stride = 3u * d.W;',
    '  let dOff = h * d.headDim;',
    '  let scale = inverseSqrt(f32(d.headDim));',
    '  var maxS: f32 = -3.4e38;',
    '  var scores: array<f32, 64>;',
    '  for (var k: u32 = 0u; k < d.S; k = k + 1u) {',
    '    if (PAD[k] != 0u) { scores[k] = -1e9; continue; }',
    '    var dot: f32 = 0.0;',
    '    for (var i: u32 = 0u; i < d.headDim; i = i + 1u) {',
    '      dot = dot + QKV[q * stride + dOff + i] * QKV[k * stride + d.W + dOff + i];',
    '    }',
    '    let sv = dot * scale;',
    '    scores[k] = sv;',
    '    if (sv > maxS) { maxS = sv; }',
    '  }',
    '  var sumE: f32 = 0.0;',
    '  for (var k: u32 = 0u; k < d.S; k = k + 1u) {',
    '    if (PAD[k] != 0u) { scores[k] = 0.0; continue; }',
    '    let e = exp(scores[k] - maxS);',
    '    scores[k] = e;',
    '    sumE = sumE + e;',
    '  }',
    '  let inv = select(0.0, 1.0 / sumE, sumE > 0.0);',
    '  for (var i: u32 = 0u; i < d.headDim; i = i + 1u) {',
    '    var acc: f32 = 0.0;',
    '    for (var k: u32 = 0u; k < d.S; k = k + 1u) {',
    '      let wt = scores[k] * inv;',
    '      if (wt != 0.0) { acc = acc + wt * QKV[k * stride + 2u * d.W + dOff + i]; }',
    '    }',
    '    CTX[q * d.W + dOff + i] = acc;',
    '  }',
    '}',
  ].join('\n');

  const WGSL_ADD = [
    'struct AddDims { len: u32, p1: u32, p2: u32, p3: u32 };',
    '@group(0) @binding(0) var<uniform> d: AddDims;',
    '@group(0) @binding(1) var<storage, read> X: array<f32>;',
    '@group(0) @binding(2) var<storage, read_write> Y: array<f32>;',
    '@compute @workgroup_size(64)',
    'fn main(@builtin(global_invocation_id) gid: vec3<u32>) {',
    '  let i = gid.x;',
    '  if (i < d.len) { Y[i] = Y[i] + X[i]; }',
    '}',
  ].join('\n');

  async function tryInitWebGpu(weights) {
    if (typeof navigator === 'undefined' || !navigator || !navigator.gpu || typeof navigator.gpu.requestAdapter !== 'function') {
      return null;
    }
    let device = null;
    try {
      const adapter = await navigator.gpu.requestAdapter();
      if (!adapter) return null;
      device = await adapter.requestDevice();
      if (!device) return null;

      const USAGE = typeof GPUBufferUsage !== 'undefined' ? GPUBufferUsage : {
        MAP_READ: 0x0001, COPY_SRC: 0x0004, COPY_DST: 0x0008, UNIFORM: 0x0040, STORAGE: 0x0080,
      };
      const MAP_READ_MODE = typeof GPUMapMode !== 'undefined' ? GPUMapMode.READ : 0x0001;

      const pMatmul = device.createComputePipeline({
        layout: 'auto',
        compute: {module: device.createShaderModule({code: WGSL_MATMUL}), entryPoint: 'main'},
      });
      const pLn = device.createComputePipeline({
        layout: 'auto',
        compute: {module: device.createShaderModule({code: WGSL_LAYERNORM}), entryPoint: 'main'},
      });
      const pMha = device.createComputePipeline({
        layout: 'auto',
        compute: {module: device.createShaderModule({code: WGSL_MHA}), entryPoint: 'main'},
      });
      const pAdd = device.createComputePipeline({
        layout: 'auto',
        compute: {module: device.createShaderModule({code: WGSL_ADD}), entryPoint: 'main'},
      });

      const mkStorage = arr => {
        const buf = device.createBuffer({
          size: Math.max(16, Math.ceil(arr.byteLength / 4) * 4),
          usage: USAGE.STORAGE | USAGE.COPY_DST,
          mappedAtCreation: true,
        });
        new Float32Array(buf.getMappedRange()).set(arr);
        buf.unmap();
        return buf;
      };

      const uploadEnc = enc => ({
        layers: enc.layers.map(L => ({
          norm1W: mkStorage(L.norm1W), norm1B: mkStorage(L.norm1B),
          inProjW: mkStorage(L.inProjW), inProjB: mkStorage(L.inProjB),
          outProjW: mkStorage(L.outProjW), outProjB: mkStorage(L.outProjB),
          norm2W: mkStorage(L.norm2W), norm2B: mkStorage(L.norm2B),
          lin1W: mkStorage(L.lin1W), lin1B: mkStorage(L.lin1B),
          lin2W: mkStorage(L.lin2W), lin2B: mkStorage(L.lin2B),
        })),
        bodyNormW: mkStorage(enc.bodyNormW),
        bodyNormB: mkStorage(enc.bodyNormB),
      });

      const W = weights.arch.width || 128;
      const dimFF = weights.arch.dim_ff || (4 * W);
      const heads = weights.arch.heads || 4;
      const headDim = W / heads;

      const gpuWeights = {
        critic: uploadEnc(weights.critic.encoder),
        ranged: uploadEnc(weights.policies.ranged.encoder),
        mage: uploadEnc(weights.policies.mage.encoder),
      };

      const mkRW = bytes => device.createBuffer({size: Math.max(16, bytes), usage: USAGE.STORAGE | USAGE.COPY_SRC | USAGE.COPY_DST});
      const bufTok = mkRW(MAX_SEQ * W * 4);
      const bufNorm = mkRW(MAX_SEQ * W * 4);
      const bufQkv = mkRW(MAX_SEQ * 3 * W * 4);
      const bufCtx = mkRW(MAX_SEQ * W * 4);
      const bufOut = mkRW(MAX_SEQ * W * 4);
      const bufFf1 = mkRW(MAX_SEQ * dimFF * 4);
      const bufPad = device.createBuffer({size: 64 * 4, usage: USAGE.STORAGE | USAGE.COPY_DST});
      const bufRead = device.createBuffer({size: MAX_SEQ * W * 4, usage: USAGE.MAP_READ | USAGE.COPY_DST});
      const padU32 = new Uint32Array(64);

      const mkUni = vals => {
        const b = device.createBuffer({size: 16, usage: USAGE.UNIFORM | USAGE.COPY_DST, mappedAtCreation: true});
        new Uint32Array(b.getMappedRange()).set(vals);
        b.unmap();
        return b;
      };

      let lost = false;
      if (device.lost && typeof device.lost.then === 'function') {
        device.lost.then(() => { lost = true; });
      }

      async function runTransformerGpu(gpuEnc, tokensF32, paddingU8, S) {
        if (lost) throw new Error('WebGPU device lost');
        const SW = S * W;
        device.queue.writeBuffer(bufTok, 0, tokensF32.buffer, tokensF32.byteOffset, SW * 4);
        padU32.fill(0);
        for (let i = 0; i < S; i++) padU32[i] = paddingU8[i] ? 1 : 0;
        device.queue.writeBuffer(bufPad, 0, padU32.buffer, 0, 64 * 4);

        const uLn = mkUni([S, W, 0, 0]);
        const uInProj = mkUni([S, W, 3 * W, 0]);
        const uMha = mkUni([S, W, heads, headDim]);
        const uOutProj = mkUni([S, W, W, 0]);
        const uAdd = mkUni([SW, 0, 0, 0]);
        const uFf1 = mkUni([S, W, dimFF, 1]); // ReLU
        const uFf2 = mkUni([S, dimFF, W, 0]);

        const enc = device.createCommandEncoder();
        const dispatch = (pipe, entries, gx, gy) => {
          const pass = enc.beginComputePass();
          pass.setPipeline(pipe);
          pass.setBindGroup(0, device.createBindGroup({layout: pipe.getBindGroupLayout(0), entries}));
          pass.dispatchWorkgroups(gx, gy || 1, 1);
          pass.end();
        };
        const bEnt = (binding, buffer) => ({binding, resource: {buffer}});

        for (let l = 0; l < gpuEnc.layers.length; l++) {
          const L = gpuEnc.layers[l];
          dispatch(pLn, [bEnt(0, uLn), bEnt(1, bufTok), bEnt(2, L.norm1W), bEnt(3, L.norm1B), bEnt(4, bufNorm)], S);
          dispatch(pMatmul, [bEnt(0, uInProj), bEnt(1, bufNorm), bEnt(2, L.inProjW), bEnt(3, L.inProjB), bEnt(4, bufQkv)], Math.ceil((3 * W) / 16), Math.ceil(S / 16));
          dispatch(pMha, [bEnt(0, uMha), bEnt(1, bufQkv), bEnt(2, bufPad), bEnt(3, bufCtx)], S, heads);
          dispatch(pMatmul, [bEnt(0, uOutProj), bEnt(1, bufCtx), bEnt(2, L.outProjW), bEnt(3, L.outProjB), bEnt(4, bufOut)], Math.ceil(W / 16), Math.ceil(S / 16));
          dispatch(pAdd, [bEnt(0, uAdd), bEnt(1, bufOut), bEnt(2, bufTok)], Math.ceil(SW / 64));

          dispatch(pLn, [bEnt(0, uLn), bEnt(1, bufTok), bEnt(2, L.norm2W), bEnt(3, L.norm2B), bEnt(4, bufNorm)], S);
          dispatch(pMatmul, [bEnt(0, uFf1), bEnt(1, bufNorm), bEnt(2, L.lin1W), bEnt(3, L.lin1B), bEnt(4, bufFf1)], Math.ceil(dimFF / 16), Math.ceil(S / 16));
          dispatch(pMatmul, [bEnt(0, uFf2), bEnt(1, bufFf1), bEnt(2, L.lin2W), bEnt(3, L.lin2B), bEnt(4, bufOut)], Math.ceil(W / 16), Math.ceil(S / 16));
          dispatch(pAdd, [bEnt(0, uAdd), bEnt(1, bufOut), bEnt(2, bufTok)], Math.ceil(SW / 64));
        }

        dispatch(pLn, [bEnt(0, uLn), bEnt(1, bufTok), bEnt(2, gpuEnc.bodyNormW), bEnt(3, gpuEnc.bodyNormB), bEnt(4, bufOut)], S);
        enc.copyBufferToBuffer(bufOut, 0, bufRead, 0, SW * 4);
        device.queue.submit([enc.finish()]);

        await bufRead.mapAsync(MAP_READ_MODE, 0, SW * 4);
        const mapped = new Float32Array(bufRead.getMappedRange(0, SW * 4));
        tokensF32.set(mapped, 0);
        bufRead.unmap();
        uLn.destroy(); uInProj.destroy(); uMha.destroy(); uOutProj.destroy();
        uAdd.destroy(); uFf1.destroy(); uFf2.destroy();
      }

      return {
        backend: 'webgpu',
        isHealthy: () => !lost,
        gpuWeights,
        runTransformerGpu,
        destroy: () => { try { device.destroy(); } catch (e) { /* ignore */ } },
      };
    } catch (err) {
      if (device) { try { device.destroy(); } catch (e2) { /* ignore */ } }
      return null;
    }
  }

  async function initBackend(weights, opts) {
    const forceCpu = !!(opts && opts.forceCpu);
    if (!forceCpu) {
      const gpu = await tryInitWebGpu(weights);
      if (gpu) return gpu;
    }
    return {backend: 'js-cpu', isHealthy: () => true, destroy: () => {}};
  }

  async function encodeWithBackend(enc, gpuEnc, obs, sc, backendCtx) {
    if (!backendCtx || backendCtx.backend !== 'webgpu' || !gpuEnc || !backendCtx.isHealthy()) {
      return encodeCpu(enc, obs, sc);
    }
    // Prepare option pooling + input token embeddings on CPU, run 3-layer Transformer on WebGPU
    const W = sc.W;
    let maskSum = 0;
    for (let i = 0; i < MAX_NYLOS; i++) if (obs.mask[i]) maskSum++;
    const maxN = Math.max(1, maskSum);
    const S = 3 + WAVE_LOOKAHEAD + maxN;

    sc.meOptEmb.fill(0.0);
    for (let p = 0; p < 2; p++) {
      let count = 0;
      sc.meanPool.fill(0.0);
      sc.maxPool.fill(-1e9);
      const pMaskOff = p * MAX_OPTIONS;
      const pOptBase = p * MAX_OPTIONS * OPTION_FEATURES;
      for (let o = 0; o < MAX_OPTIONS; o++) {
        if (!obs.option_mask[pMaskOff + o]) continue;
        count++;
        const rowOff = pOptBase + o * OPTION_FEATURES;
        matVecAddBias(obs.options, rowOff, OPTION_FEATURES, enc.optMlp0W, W, enc.optMlp0B, sc.optH, 0, 2);
        matVecAddBias(sc.optH, 0, W, enc.optMlp2W, W, enc.optMlp2B, sc.optE, 0, 0);
        layerNormVec(sc.optE, 0, W, enc.optNormW, enc.optNormB, sc.optE, 0);
        if (p === 0) sc.meOptEmb.set(sc.optE, o * W);
        for (let d = 0; d < W; d++) {
          const v = sc.optE[d];
          sc.meanPool[d] += v;
          if (v > sc.maxPool[d]) sc.maxPool[d] = v;
        }
      }
      if (count > 0) {
        const invC = 1.0 / count;
        for (let d = 0; d < W; d++) {
          sc.poolCat[d] = sc.meanPool[d] * invC;
          sc.poolCat[W + d] = sc.maxPool[d];
        }
      } else {
        sc.poolCat.fill(0.0);
      }
      matVecAddBias(sc.poolCat, 0, 2 * W, enc.optPoolW, W, enc.optPoolB, sc.optSummary, p * W, 0);
    }

    const tt = enc.tokenType;
    matVecAddBias(obs.room, 0, ROOM_FEATURES, enc.roomW, W, enc.roomB, sc.tokens, 0, 0);
    for (let d = 0; d < W; d++) sc.tokens[d] += tt[d];
    matVecAddBias(obs.players, 0, PLAYER_FEATURES, enc.playerW, W, enc.playerB, sc.tokens, W, 0);
    for (let d = 0; d < W; d++) sc.tokens[W + d] += sc.optSummary[d] + tt[W + d];
    matVecAddBias(obs.players, PLAYER_FEATURES, PLAYER_FEATURES, enc.playerW, W, enc.playerB, sc.tokens, 2 * W, 0);
    for (let d = 0; d < W; d++) sc.tokens[2 * W + d] += sc.optSummary[W + d] + tt[2 * W + d];
    for (let w = 0; w < WAVE_LOOKAHEAD; w++) {
      const dstOff = (3 + w) * W;
      matVecAddBias(obs.waves, w * WAVE_FEATURES, WAVE_FEATURES, enc.waveW, W, enc.waveB, sc.tokens, dstOff, 0);
      for (let d = 0; d < W; d++) sc.tokens[dstOff + d] += tt[3 * W + d];
    }
    for (let i = 0; i < maxN; i++) {
      const dstOff = (3 + WAVE_LOOKAHEAD + i) * W;
      matVecAddBias(obs.nylos, i * NYLO_FEATURES, NYLO_FEATURES, enc.nyloW, W, enc.nyloB, sc.tokens, dstOff, 0);
      for (let d = 0; d < W; d++) sc.tokens[dstOff + d] += tt[4 * W + d];
    }

    sc.padding[0] = 0; sc.padding[1] = 0; sc.padding[2] = 0;
    for (let w = 0; w < WAVE_LOOKAHEAD; w++) sc.padding[3 + w] = obs.wave_mask[w] ? 0 : 1;
    for (let i = 0; i < maxN; i++) sc.padding[3 + WAVE_LOOKAHEAD + i] = obs.mask[i] ? 0 : 1;

    await backendCtx.runTransformerGpu(gpuEnc, sc.tokens, sc.padding, S);

    sc.nyloTok.fill(0.0);
    const nyloStart = (3 + WAVE_LOOKAHEAD) * W;
    sc.nyloTok.set(sc.tokens.subarray(nyloStart, nyloStart + maxN * W), 0);
    return maxN;
  }

  // ---------------- policy Top-3 search & teacher-forced P(actual) (exact Contract a) ----------------
  function policyDecodeFromEncoded(pol, obs, mask, act, tm, role, weaponMeta, sc) {
    const Obs = getObsBuilder();
    const W = sc.W;
    const invSqrtW = 1.0 / Math.sqrt(W);
    const meOff = W; // sc.tokens[1]
    const K_T = 6, K_O = 3, K_M = 3;

    // 1. kind probs (3)
    matVecAddBias(sc.tokens, meOff, W, pol.kindHeadW, 3, pol.kindHeadB, sc.rawKind, 0, 0);
    maskedSoftmax(sc.rawKind, mask.kind, 3, sc.pKind, false);

    // Precompute h1 for continue, attack, move
    for (let d = 0; d < W; d++) {
      const mv = sc.tokens[meOff + d];
      sc.h1Cont[d] = mv + pol.kindCtxPre[d];
      sc.h1Atk[d] = mv + pol.kindCtxPre[W + d];
      sc.h1Mv[d] = mv + pol.kindCtxPre[2 * W + d];
    }

    // 2. target probs (48)
    matVecAddBias(sc.h1Atk, 0, W, pol.targetQueryW, W, pol.targetQueryB, sc.qVec, 0, 0);
    matMulAddBias(sc.nyloTok, MAX_NYLOS, W, pol.targetKeyW, W, pol.targetKeyB, sc.tKeys, 0);
    for (let i = 0; i < MAX_NYLOS; i++) {
      let dot = 0.0;
      const kOff = i * W;
      for (let d = 0; d < W; d++) dot += sc.qVec[d] * sc.tKeys[kOff + d];
      sc.rawTarget[i] = dot * invSqrtW;
    }
    maskedSoftmax(sc.rawTarget, mask.target, MAX_NYLOS, sc.pTarget, false);

    // 3. move probs (25)
    matVecAddBias(sc.h1Mv, 0, W, pol.moveHeadW, 25, pol.moveHeadB, sc.rawMove, 0, 0);
    maskedSoftmax(sc.rawMove, mask.move, 25, sc.pMove, false);

    // Precompute option keys & biases once per tick
    matMulAddBias(sc.meOptEmb, MAX_OPTIONS, W, pol.optKeyW, W, pol.optKeyB, sc.oKeys, 0);
    for (let o = 0; o < MAX_OPTIONS; o++) {
      let sum = pol.optBiasB[0];
      const oOff = o * W;
      for (let d = 0; d < W; d++) sum += sc.meOptEmb[oOff + d] * pol.optBiasW[d];
      sc.oBiases[o] = sum;
    }

    const branches = [];
    if (mask.kind[0]) {
      branches.push([sc.pKind[0], 0, -1, -1, 0]);
    }
    if (mask.kind[1]) {
      const pk1 = sc.pKind[1];
      const legalT = [];
      for (let i = 0; i < MAX_NYLOS; i++) if (mask.target[i]) legalT.push(i);
      legalT.sort((a, b) => (sc.pTarget[b] - sc.pTarget[a]) || (a - b));
      const nT = Math.min(K_T, legalT.length);
      for (let jt = 0; jt < nT; jt++) {
        const ti = legalT[jt];
        const pt = sc.pTarget[ti];
        // h2 = h1_atk + target_ctx(nylo_tok[ti])
        matVecAddBias(sc.nyloTok, ti * W, W, pol.targetCtxW, W, pol.targetCtxB, sc.hTmp, 0, 0);
        for (let d = 0; d < W; d++) sc.hTmp[d] += sc.h1Atk[d];
        matVecAddBias(sc.hTmp, 0, W, pol.optQueryW, W, pol.optQueryB, sc.qVec, 0, 0);
        const legalO = [];
        for (let o = 0; o < MAX_OPTIONS; o++) {
          const ok = (obs.option_target_mask[o * MAX_NYLOS + ti] && mask.option[o]) ? 1 : 0;
          sc.condOptMask[o] = ok;
          if (ok) legalO.push(o);
          let dot = 0.0;
          const kOff = o * W;
          for (let d = 0; d < W; d++) dot += sc.qVec[d] * sc.oKeys[kOff + d];
          sc.rawOpt[o] = dot * invSqrtW + sc.oBiases[o];
        }
        maskedSoftmax(sc.rawOpt, sc.condOptMask, MAX_OPTIONS, sc.pOpt, true); // LOGIT_CAP = 12
        legalO.sort((a, b) => (sc.pOpt[b] - sc.pOpt[a]) || (a - b));
        const nO = Math.min(K_O, legalO.length);
        for (let jo = 0; jo < nO; jo++) {
          const oi = legalO[jo];
          branches.push([pk1 * pt * sc.pOpt[oi], 1, ti, oi, 0]);
        }
      }
    }
    if (mask.kind[2]) {
      const pk2 = sc.pKind[2];
      const legalM = [];
      for (let m = 0; m < 25; m++) if (mask.move[m]) legalM.push(m);
      legalM.sort((a, b) => (sc.pMove[b] - sc.pMove[a]) || (a - b));
      const nM = Math.min(K_M, legalM.length);
      for (let jm = 0; jm < nM; jm++) {
        const mi = legalM[jm];
        branches.push([pk2 * sc.pMove[mi], 2, -1, -1, mi]);
      }
    }

    branches.sort((a, b) =>
      (b[0] - a[0]) || (a[1] - b[1]) || (a[2] - b[2]) || (a[3] - b[3]) || (a[4] - b[4])
    );
    const topN = Math.min(3, branches.length);

    const rows = tm.rows;
    const opts = tm.options_by_role[role];
    const pPosX = Math.round(obs.players[2] * 10.0 + 3295.0);
    const pPosY = Math.round(obs.players[3] * 10.0 + 4248.0);
    const zoryaActive = obs.players[46] > 0.0;

    const topOut = [];
    for (let bi = 0; bi < topN; bi++) {
      const [prob, bk, bt, bo, bm] = branches[bi];
      if (bk === 0) {
        sc.hTmp.set(sc.h1Cont);
      } else if (bk === 1) {
        matVecAddBias(sc.nyloTok, bt * W, W, pol.targetCtxW, W, pol.targetCtxB, sc.hTmp, 0, 0);
        matVecAddBias(sc.meOptEmb, bo * W, W, pol.optionCtxW, W, pol.optionCtxB, sc.hTmp2, 0, 0);
        for (let d = 0; d < W; d++) sc.hTmp[d] += sc.h1Atk[d] + sc.hTmp2[d];
      } else {
        const mOff = bm * W;
        for (let d = 0; d < W; d++) sc.hTmp[d] = sc.h1Mv[d] + pol.moveCtxPre[mOff + d];
      }

      // Greedy utility -> prayer -> lightbearer
      matVecAddBias(sc.hTmp, 0, W, pol.utilityHeadW, 10, pol.utilityHeadB, sc.rawUtil, 0, 0);
      const cu = maskedArgmaxAndSoftmax(sc.rawUtil, mask.utility, 10, sc.pUtil, true); // LOGIT_CAP = 12
      const cup = sc.pUtil[cu];
      const uOff = cu * W;
      for (let d = 0; d < W; d++) sc.hTmp[d] += pol.utilityCtxPre[uOff + d];

      matVecAddBias(sc.hTmp, 0, W, pol.prayerHeadW, 4, pol.prayerHeadB, sc.rawPray, 0, 0);
      const cpr = maskedArgmaxAndSoftmax(sc.rawPray, mask.prayer, 4, sc.pPray, false);
      const prOff = cpr * W;
      for (let d = 0; d < W; d++) sc.hTmp[d] += pol.prayerCtxPre[prOff + d];

      matVecAddBias(sc.hTmp, 0, W, pol.lbHeadW, 2, pol.lbHeadB, sc.rawLb, 0, 0);
      const clb = maskedArgmaxAndSoftmax(sc.rawLb, mask.lightbearer, 2, sc.pLb, false);

      if (bk === 1 && bt >= 0 && bt < rows.length && bo >= 0 && bo < opts.length) {
        const nObj = rows[bt];
        const optObj = opts[bo];
        const effM = (optObj.wid === 34725 && optObj.mode === OPT_MODE_BASIC && zoryaActive)
          ? MODE_ZORYA_EMPOWERED : optObj.mode;
        const [lbl, badge] = Obs.formatActionLabel(1, optObj.wid, effM, 0, cu, nObj.label, weaponMeta);
        topOut.push({
          p: roundDp(prob, 4), k: 1, rid: nObj.rid,
          w: optObj.wid | 0, m: effM | 0, mv: 0,
          u: cu, u_p: roundDp(cup, 3), pr: cpr, lb: clb,
          tx: nObj.pos[0] | 0, ty: nObj.pos[1] | 0,
          lbl, badge,
          _row: bt, _area: optObj.area, _dim_safe: !!tm.dim_safe_rows[bt],
        });
      } else if (bk === 2) {
        const [dx, dy] = Obs.MOVES[bm];
        const [lbl, badge] = Obs.formatActionLabel(2, null, null, bm, cu, null, weaponMeta);
        topOut.push({
          p: roundDp(prob, 4), k: 2, rid: null,
          w: null, m: null, mv: bm | 0,
          u: cu, u_p: roundDp(cup, 3), pr: cpr, lb: clb,
          tx: pPosX + dx, ty: pPosY + dy,
          lbl, badge,
          _row: -1, _area: null, _dim_safe: false,
        });
      } else {
        const [lbl, badge] = Obs.formatActionLabel(0, null, null, 0, cu, null, weaponMeta);
        topOut.push({
          p: roundDp(prob, 4), k: 0, rid: null,
          w: null, m: null, mv: 0,
          u: cu, u_p: roundDp(cup, 3), pr: cpr, lb: clb,
          tx: null, ty: null,
          lbl, badge,
          _row: -1, _area: null, _dim_safe: false,
        });
      }
    }

    // Teacher-forced actual action (exact mirror of model.py:Policy.distributions)
    const ak = Math.max(0, Math.min(2, act.k | 0));
    const atr = Math.max(0, Math.min(MAX_NYLOS - 1, Math.max(0, act.target_row | 0)));
    const aoi = Math.max(0, Math.min(MAX_OPTIONS - 1, Math.max(0, act.opt_idx | 0)));
    const amv = Math.max(0, Math.min(24, act.mv | 0));
    const au = Math.max(0, Math.min(9, act.u | 0));
    const apr = Math.max(0, Math.min(3, act.pr | 0));
    const alb = Math.max(0, Math.min(1, act.lb | 0));

    let pAct = 0.0;
    if (ak === 0) {
      sc.hTmp.set(sc.h1Cont);
      pAct = mask.kind[0] ? sc.pKind[0] : 0.0;
    } else if (ak === 1) {
      matVecAddBias(sc.nyloTok, atr * W, W, pol.targetCtxW, W, pol.targetCtxB, sc.hTmp, 0, 0);
      for (let d = 0; d < W; d++) sc.hTmp[d] += sc.h1Atk[d];
      matVecAddBias(sc.hTmp, 0, W, pol.optQueryW, W, pol.optQueryB, sc.qVec, 0, 0);
      for (let o = 0; o < MAX_OPTIONS; o++) {
        sc.condOptMask[o] = (obs.option_target_mask[o * MAX_NYLOS + atr] && mask.option[o]) ? 1 : 0;
        let dot = 0.0;
        const kOff = o * W;
        for (let d = 0; d < W; d++) dot += sc.qVec[d] * sc.oKeys[kOff + d];
        sc.rawOpt[o] = dot * invSqrtW + sc.oBiases[o];
      }
      maskedSoftmax(sc.rawOpt, sc.condOptMask, MAX_OPTIONS, sc.pOpt, true);

      const rawTr = act.target_row | 0;
      const rawOi = act.opt_idx | 0;
      const condLegal = (
        !!mask.kind[1]
        && rawTr >= 0 && rawTr < MAX_NYLOS && !!mask.target[rawTr]
        && rawOi >= 0 && rawOi < MAX_OPTIONS
        && !!(obs.option_target_mask[rawOi * MAX_NYLOS + rawTr] && mask.option[rawOi])
      );
      pAct = condLegal ? (sc.pKind[1] * sc.pTarget[rawTr] * sc.pOpt[rawOi]) : 0.0;

      matVecAddBias(sc.meOptEmb, aoi * W, W, pol.optionCtxW, W, pol.optionCtxB, sc.hTmp2, 0, 0);
      for (let d = 0; d < W; d++) sc.hTmp[d] += sc.hTmp2[d];
    } else {
      const mOff = amv * W;
      for (let d = 0; d < W; d++) sc.hTmp[d] = sc.h1Mv[d] + pol.moveCtxPre[mOff + d];
      const rawMv = act.mv | 0;
      pAct = (mask.kind[2] && rawMv >= 0 && rawMv < 25 && mask.move[rawMv])
        ? (sc.pKind[2] * sc.pMove[rawMv]) : 0.0;
    }

    matVecAddBias(sc.hTmp, 0, W, pol.utilityHeadW, 10, pol.utilityHeadB, sc.rawUtil, 0, 0);
    maskedSoftmax(sc.rawUtil, mask.utility, 10, sc.pUtil, true);
    const pU = sc.pUtil[au];
    const uOff = au * W;
    for (let d = 0; d < W; d++) sc.hTmp[d] += pol.utilityCtxPre[uOff + d];

    matVecAddBias(sc.hTmp, 0, W, pol.prayerHeadW, 4, pol.prayerHeadB, sc.rawPray, 0, 0);
    maskedSoftmax(sc.rawPray, mask.prayer, 4, sc.pPray, false);
    const pPr = sc.pPray[apr];
    const prOff = apr * W;
    for (let d = 0; d < W; d++) sc.hTmp[d] += pol.prayerCtxPre[prOff + d];

    matVecAddBias(sc.hTmp, 0, W, pol.lbHeadW, 2, pol.lbHeadB, sc.rawLb, 0, 0);
    maskedSoftmax(sc.rawLb, mask.lightbearer, 2, sc.pLb, false);
    const pLb = sc.pLb[alb];

    return {
      p_act: roundDp(pAct, 4),
      p_u: roundDp(pU, 3),
      p_pr: roundDp(pPr, 3),
      p_lb: roundDp(pLb, 3),
      act: {
        k: act.k, rid: act.rid, w: act.w, m: act.m,
        mv: act.mv, u: act.u, pr: act.pr, lb: act.lb,
        tx: act.tx, ty: act.ty, lbl: act.lbl,
      },
      top: topOut,
      _act_meta: act,
    };
  }

  // ---------------- HL-Gauss metrics & Contract (a) grading ----------------
  function computeHlGaussMetrics(probs, off, bLb, edges, centers) {
    let pWipe = 0.0, pClear = 0.0, vMean = 0.0;
    for (let i = 0; i < WIPE_CUTOFF_BIN; i++) {
      const p = probs[off + i];
      pWipe += p;
      vMean += p * centers[i];
    }
    for (let i = WIPE_CUTOFF_BIN; i < NUM_BINS; i++) {
      const p = probs[off + i];
      pClear += p;
      vMean += p * centers[i];
    }
    if (pClear > 1e-4) {
      const clearLen = NUM_BINS - WIPE_CUTOFF_BIN;
      const w = new Float64Array(clearLen);
      let vClearMean = 0.0;
      for (let j = 0; j < clearLen; j++) {
        const wj = probs[off + WIPE_CUTOFF_BIN + j] / pClear;
        w[j] = wj;
        vClearMean += wj * centers[WIPE_CUTOFF_BIN + j];
      }
      const deltaBLb = -TIME_SCALE * vClearMean;
      const expBoss = bLb + deltaBLb;
      const qPairs = [['p10', 0.10], ['p25', 0.25], ['p50', 0.50], ['p75', 0.75], ['p90', 0.90]];
      const qs = {};
      for (let qi = 0; qi < qPairs.length; qi++) {
        const qName = qPairs[qi][0], qVal = qPairs[qi][1];
        const u = 1.0 - qVal;
        let cdf = 0.0;
        let foundJ = clearLen - 1;
        for (let j = 0; j < clearLen; j++) {
          if (cdf + w[j] >= u) { foundJ = j; break; }
          cdf += w[j];
        }
        let frac = (u - cdf) / Math.max(w[foundJ], 1e-12);
        if (frac < 0.0) frac = 0.0;
        else if (frac > 1.0) frac = 1.0;
        const vQ = edges[WIPE_CUTOFF_BIN + foundJ] + frac * BIN_WIDTH;
        qs[qName] = roundDp(bLb - TIME_SCALE * vQ, 2);
      }
      return {
        p_wipe: roundDp(pWipe, 4),
        v_mean: roundDp(vMean, 3),
        delta_b_lb: roundDp(deltaBLb, 2),
        exp_boss: roundDp(expBoss, 2),
        p10: qs.p10, p25: qs.p25, p50: qs.p50, p75: qs.p75, p90: qs.p90,
      };
    }
    return {
      p_wipe: roundDp(pWipe, 4),
      v_mean: roundDp(vMean, 3),
      delta_b_lb: null,
      exp_boss: null,
      p10: null, p25: null, p50: null, p75: null, p90: null,
    };
  }

  function encodePdfSqrtB64(probsFlat, nTicks) {
    const total = nTicks * NUM_BINS;
    const bytes = new Uint8Array(total);
    for (let i = 0; i < total; i++) {
      const p = probsFlat[i] > 0 ? probsFlat[i] : 0;
      let q = Math.round(Math.sqrt(p) * 255.0);
      if (q < 0) q = 0;
      else if (q > 255) q = 255;
      bytes[i] = q;
    }
    return encodeBase64(bytes);
  }

  function actionKey(a) {
    const m = a.m === MODE_ZORYA_EMPOWERED ? 0 : a.m;
    return a.k + ':' + (a.rid != null ? a.rid : '') + ':' + (a.w != null ? a.w : '') + ':' + (m != null ? m : '') + ':' + (a.mv != null ? a.mv : 0);
  }

  function gradePlayerTick(args) {
    const {
      t, swing, dwipe, entry, actMeta, inLock, readyNew, canAttackMask,
      atCap, splashCounts, stallTicks, finishedRoom,
    } = args;
    if (inLock || finishedRoom) return ['', null, null, ''];

    const sev = swing + 80.0 * Math.max(0.0, dwipe);
    const pAct = entry.p_act;
    const act = entry.act;
    const top = entry.top;
    const top0 = top.length ? top[0] : null;
    const top0P = top0 ? top0.p : 0.0;
    const notTop1 = !top0 || (actionKey(act) !== actionKey(top0));

    let cat = null, sub = null, whyBase = '';

    // (1) wrong_style_rag
    if (
      act.k === 1
      && actMeta.area === null
      && actMeta.style !== null
      && actMeta.target_style !== null
      && actMeta.style !== actMeta.target_style
    ) {
      cat = 'target_weapon';
      sub = 'wrong_style_rag';
      whyBase = 'Wrong-style rag (' + act.lbl + ' on ' + actMeta.target_style + ')';
    }
    // (2) missed_aoe
    else if (
      (act.k === 1 || readyNew === 0)
      && top0 && top0.k === 1 && top0P >= 0.40
      && AOE_AREAS.has(top0._area)
      && !AOE_AREAS.has(actMeta.area)
      && pAct < 0.20
    ) {
      const t0Row = top0._row | 0;
      const t0Area = top0._area;
      const arr = splashCounts[t0Area] || [];
      const spCnt = (t0Row >= 0 && t0Row < arr.length) ? arr[t0Row] : 0;
      if (spCnt >= 2) {
        cat = 'target_weapon';
        sub = 'missed_aoe';
        const aoeWord = t0Area === 'chins' ? 'Chin' : t0Area === 'barrage' ? 'Barrage' : t0Area === 'bash' ? 'Bulwark' : 'Thrust';
        whyBase = 'Missed ' + spCnt + '-target ' + aoeWord + ' splash (' + top0.lbl + ')';
      }
    }

    // (3) hit_dimmed_small
    if (
      sub === null
      && act.k === 1 && actMeta.target_dim_safe
      && top0 && top0.k === 1 && !top0._dim_safe
      && pAct < 0.20
    ) {
      cat = 'target_weapon';
      sub = 'hit_dimmed_small';
      whyBase = 'Attacked dimmed small (' + act.lbl + ') instead of ' + top0.lbl;
    }

    // (4) stall_miss
    if (
      sub === null
      && (act.k !== 0 || readyNew === 0)
      && top0 && notTop1 && pAct < 0.20 && top0P >= 0.40
    ) {
      let nearStall = false;
      for (let i = 0; i < stallTicks.length; i++) {
        if (stallTicks[i] - 8 <= t && t <= stallTicks[i]) { nearStall = true; break; }
      }
      if (nearStall) {
        cat = 'tempo_stalls';
        sub = 'stall_miss';
        whyBase = 'Pre-stall miss: ' + act.lbl + ' instead of ' + top0.lbl;
      }
    }

    // (5) idle_ready
    if (
      sub === null
      && readyNew === 0 && canAttackMask
      && top0 && top0.k === 1 && top0P >= 0.50
      && act.k === 0 && act.u === 0 && pAct < 0.20
    ) {
      cat = 'tempo_stalls';
      sub = 'idle_ready';
      whyBase = 'Idle off cooldown; engine prefers ' + top0.lbl;
    }

    // (6) unnecessary_move
    if (
      sub === null
      && readyNew === 0
      && top0 && top0.k === 1 && top0P >= 0.50
      && act.k === 2 && pAct < 0.15
    ) {
      cat = 'tempo_stalls';
      sub = 'unnecessary_move';
      whyBase = 'Moved off cooldown instead of ' + top0.lbl;
    }

    // (7) suboptimal_target
    if (
      sub === null
      && act.k === 1 && top0 && notTop1
      && pAct < 0.18 && top0P >= 0.40
    ) {
      cat = 'target_weapon';
      sub = 'suboptimal_target';
      whyBase = 'Suboptimal attack ' + act.lbl + '; engine prefers ' + top0.lbl;
    }

    const hasCat = sub !== null;
    const swingTag = Math.abs(swing) >= 0.05 ? (' (' + fmtSigned1(swing) + 't)') : '';

    if (hasCat && (
      sev >= 4.0
      || (pAct < 0.03 && top0P >= 0.65 && sev >= 2.5)
      || (sub === 'wrong_style_rag' && sev >= 2.0)
      || (dwipe >= 0.05 && pAct < 0.10)
    )) {
      return ['??', cat, sub, whyBase + swingTag];
    }

    if (hasCat && (
      sev >= 2.0
      || (pAct < 0.08 && top0P >= 0.55 && sev >= 1.4)
      || (sub === 'wrong_style_rag' && sev >= 0.5)
      || (dwipe >= 0.025 && pAct < 0.15)
    )) {
      return ['?', cat, sub, whyBase + swingTag];
    }

    if (hasCat && (
      sev >= 1.0
      || ((sub === 'wrong_style_rag' || sub === 'missed_aoe' || sub === 'hit_dimmed_small') && sev >= 0.5 && pAct < 0.12)
    )) {
      return ['?!', cat, sub, whyBase + swingTag];
    }

    // Brilliant (!!)
    if (
      !notTop1 && top0
      && (top0P <= 0.65 || top0.m === 1 || top0.m === 2 || top0.m === 3 || top0.m === 4 || (top0.u || 0) !== 0)
      && (swing <= -2.5 || dwipe <= -0.04)
    ) {
      return ['!!', 'brilliant', 'clutch_play', 'Clutch ' + act.lbl + swingTag];
    }

    // Great (!)
    const top1P = top.length >= 2 ? top[1].p : 0.0;
    const actSplash = actMeta.act_splash | 0;
    if (
      !notTop1 && top0
      && top0P >= 0.55
      && (top.length < 2 || top1P <= 0.25)
      && (act.k === 1 || act.u !== 0)
      && sev <= 0.25
      && (atCap || actSplash >= 2 || act.m === 1 || act.m === 2 || act.m === 3 || act.m === 4)
    ) {
      return ['!', 'brilliant', 'clutch_play', 'Great ' + act.lbl + swingTag];
    }

    return ['', null, null, ''];
  }

  function gradeEpisode(nTicks, swing, dwipe, playersEntries, tickMeta, masksByRole, stallTicks) {
    const counts = {'!!': 0, '!': 0, '?!': 0, '?': 0, '??': 0, '🎲': 0};
    const rngTicks = [];
    const rawMoments = [];
    const accSqrtS = {ranged: [], mage: []};
    const accLoss = {ranged: [], mage: []};
    const roles = ['ranged', 'mage'];

    for (let idx = 0; idx < nTicks; idx++) {
      const tm = tickMeta[idx];
      const t = tm.t;
      const sw = swing[idx];
      const dw = dwipe[idx];
      const sev = sw + 80.0 * Math.max(0.0, dw);
      const finishedRoom = tm.cur_wave >= 32 && tm.alive_count === 0;

      let anyMistake = false;
      for (let ri = 0; ri < 2; ri++) {
        const role = roles[ri];
        const entry = playersEntries[role][idx];
        const actMeta = entry._act_meta;
        delete entry._act_meta;

        const [g, cat, sub, why] = gradePlayerTick({
          t, swing: sw, dwipe: dw, entry, actMeta,
          inLock: tm.in_lock[role],
          readyNew: tm.ready_new[role],
          canAttackMask: !!masksByRole[role][idx].kind[1],
          atCap: tm.at_cap,
          splashCounts: tm.splash_counts[role],
          stallTicks,
          finishedRoom,
        });

        for (let ci = 0; ci < entry.top.length; ci++) {
          delete entry.top[ci]._row;
          delete entry.top[ci]._area;
          delete entry.top[ci]._dim_safe;
        }

        entry.g = g;
        entry.cat = cat;
        entry.sub = sub;
        entry.why = why;
        if (g) counts[g] = (counts[g] || 0) + 1;
        if (g === '??' || g === '?' || g === '?!') anyMistake = true;
        if (g === '??' || g === '?' || g === '?!' || g === '!!') {
          const top0 = entry.top.length ? entry.top[0] : null;
          rawMoments.push({
            t, wave: tm.wave, role, glyph: g, cat, sub,
            d_ticks: sw, d_wipe: dw,
            p_act: entry.p_act,
            act_lbl: entry.act.lbl,
            best_lbl: top0 ? top0.lbl : '',
            best_p: top0 ? top0.p : null,
            why, deep: null,
          });
        }

        const act = entry.act;
        const isActive = !tm.in_lock[role] && !finishedRoom && (tm.ready_new[role] === 0 || act.k !== 0 || act.u !== 0);
        if (isActive) {
          const top0P = entry.top.length ? entry.top[0].p : 1.0;
          const sT = Math.min(1.0, entry.p_act / Math.max(top0P, 1e-6));
          const lossT = Math.max(0.0, sev) * (1.0 - sT);
          accSqrtS[role].push(Math.sqrt(Math.max(0.0, sT)));
          accLoss[role].push(lossT);
        }
      }

      if (!anyMistake && tm.rng_clues.length && (Math.abs(sw) >= 1.8 || Math.abs(dw) >= 0.03)) {
        const clue = tm.rng_clues[0];
        const whyRng = clue.detail + ' (' + fmtSigned1(sw) + 't)';
        rngTicks.push({t, glyph: '🎲', sub: clue.sub, d_ticks: sw, d_wipe: dw, why: whyRng});
        counts['🎲'] += 1;
        rawMoments.push({
          t, wave: tm.wave, role: 'rng', glyph: '🎲', cat: 'rng', sub: clue.sub,
          d_ticks: sw, d_wipe: dw,
          p_act: null, act_lbl: '', best_lbl: '', best_p: null,
          why: whyRng, deep: null,
        });
      }
    }

    let moments;
    if (rawMoments.length > 60) {
      const mustKeep = rawMoments.filter(m => m.glyph === '??' || m.glyph === '?' || m.glyph === '!!');
      const optional = rawMoments.filter(m => m.glyph !== '??' && m.glyph !== '?' && m.glyph !== '!!');
      optional.sort((a, b) => (Math.abs(b.d_ticks) + 80.0 * Math.abs(b.d_wipe)) - (Math.abs(a.d_ticks) + 80.0 * Math.abs(a.d_wipe)));
      const keepN = Math.max(0, 60 - mustKeep.length);
      moments = mustKeep.concat(optional.slice(0, keepN));
    } else {
      moments = rawMoments;
    }
    moments.sort((a, b) => (a.t - b.t) || (a.role < b.role ? -1 : a.role > b.role ? 1 : 0));

    const accuracy = {};
    for (let ri = 0; ri < 2; ri++) {
      const role = roles[ri];
      const arrS = accSqrtS[role];
      if (arrS.length) {
        let sumS = 0.0, sumL = 0.0;
        for (let i = 0; i < arrS.length; i++) { sumS += arrS[i]; sumL += accLoss[role][i]; }
        const val = 0.85 * Math.exp(-0.75 * (sumL / arrS.length)) + 0.15 * (sumS / arrS.length);
        accuracy[role] = roundDp(100.0 * Math.min(1.0, Math.max(0.0, val)), 1);
      } else {
        accuracy[role] = 100.0;
      }
    }

    return {rngTicks, moments, accuracy, counts};
  }

  function finishEvalPayload(recon, probsFlat, playersEntries, weights, backendName, t0Ms) {
    const nTicks = recon.n_ticks;
    const bLb = recon.b_lb;
    const edges = weights.critic.edges;
    const centers = weights.critic.centers;

    const expBoss = new Array(nTicks);
    const deltaBLb = new Array(nTicks);
    const p10 = new Array(nTicks);
    const p25 = new Array(nTicks);
    const p50 = new Array(nTicks);
    const p75 = new Array(nTicks);
    const p90 = new Array(nTicks);
    const pWipe = new Array(nTicks);
    const vMean = new Array(nTicks);

    for (let i = 0; i < nTicks; i++) {
      const m = computeHlGaussMetrics(probsFlat, i * NUM_BINS, bLb[i], edges, centers);
      expBoss[i] = m.exp_boss;
      deltaBLb[i] = m.delta_b_lb;
      p10[i] = m.p10;
      p25[i] = m.p25;
      p50[i] = m.p50;
      p75[i] = m.p75;
      p90[i] = m.p90;
      pWipe[i] = m.p_wipe;
      vMean[i] = m.v_mean;
    }

    const swing = new Array(nTicks);
    const dwipe = new Array(nTicks);
    for (let i = 0; i < nTicks; i++) {
      if (i === nTicks - 1 || expBoss[i] === null || expBoss[i + 1] === null) swing[i] = 0.0;
      else swing[i] = roundDp(expBoss[i + 1] - expBoss[i], 2);
      if (i === nTicks - 1) dwipe[i] = 0.0;
      else dwipe[i] = roundDp(pWipe[i + 1] - pWipe[i], 4);
    }

    const pdfB64 = encodePdfSqrtB64(probsFlat, nTicks);
    const graded = gradeEpisode(nTicks, swing, dwipe, playersEntries, recon.tick_meta, recon.masks, recon.stall_ticks);

    const elapsedMs = Math.round(((typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now()) - t0Ms);
    const startExp = nTicks > 0 ? expBoss[0] : null;
    const finalBoss = recon.payload && recon.payload.boss_spawn != null ? recon.payload.boss_spawn : null;
    let maxWipe = 0.0;
    for (let i = 0; i < nTicks; i++) if (pWipe[i] > maxWipe) maxWipe = pWipe[i];

    return {
      t_start: recon.t_start,
      t_end: recon.t_end,
      b_lb: bLb,
      exp_boss: expBoss,
      delta_b_lb: deltaBLb,
      p10, p25, p50, p75, p90,
      p_wipe: pWipe,
      v_mean: vMean,
      swing,
      dwipe,
      pdf_u8_sqrt_b64: pdfB64,
      players: playersEntries,
      rng_ticks: graded.rngTicks,
      moments: graded.moments,
      meta: {
        schema_version: SCHEMA_VERSION,
        model_id: weights.header.model_id || 'v7c',
        source_kind: recon.source_kind,
        backend: backendName,
        elapsed_ms: elapsedMs,
        role_map: recon.role_map,
        pace_ref_tick: PACE_REF_TICK,
        wipe_cutoff_v: WIPE_CUTOFF_V,
        wipe_cutoff_bin: WIPE_CUTOFF_BIN,
        v_min: V_MIN,
        v_max: V_MAX,
        num_bins: NUM_BINS,
        deep_enabled: false,
        summary: {
          start_exp_boss: startExp,
          final_boss: finalBoss,
          max_wipe_prob: roundDp(maxWipe, 4),
          accuracy_ranged: graded.accuracy.ranged,
          accuracy_mage: graded.accuracy.mage,
          counts: graded.counts,
        },
        reconstruction: {
          is_simulated: recon.is_simulated,
          caveats: recon.caveats,
        },
      },
    };
  }

  function evaluatePayloadSync(payload, weights, tables, opts) {
    const Obs = getObsBuilder();
    if (!Obs) throw new Error('NyloObsBuilder not loaded');
    const t0Ms = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    const o = opts || {};
    const recon = o.recon || Obs.buildEpisodeObs(payload, tables, weights.settings);
    const nTicks = recon.n_ticks;
    const sc = createCpuScratch(weights.arch);
    const probsFlat = new Float32Array(nTicks * NUM_BINS);
    const playersEntries = {ranged: new Array(nTicks), mage: new Array(nTicks)};
    const weaponMeta = tables.weapon_meta;
    const progressEvery = o.progressEvery || 16;

    for (let i = 0; i < nTicks; i++) {
      // Role-symmetric critic
      criticProbsCpu(weights.critic, recon.obs_pre.ranged[i], sc, sc.criticProbsR);
      criticProbsCpu(weights.critic, recon.obs_pre.mage[i], sc, sc.criticProbsM);
      const pOff = i * NUM_BINS;
      for (let b = 0; b < NUM_BINS; b++) {
        probsFlat[pOff + b] = 0.5 * (sc.criticProbsR[b] + sc.criticProbsM[b]);
      }

      // Policies (ranged & mage)
      encodeCpu(weights.policies.ranged.encoder, recon.obs_pol.ranged[i], sc);
      playersEntries.ranged[i] = policyDecodeFromEncoded(
        weights.policies.ranged, recon.obs_pol.ranged[i], recon.masks.ranged[i],
        recon.actual.ranged[i], recon.tick_meta[i], 'ranged', weaponMeta, sc,
      );

      encodeCpu(weights.policies.mage.encoder, recon.obs_pol.mage[i], sc);
      playersEntries.mage[i] = policyDecodeFromEncoded(
        weights.policies.mage, recon.obs_pol.mage[i], recon.masks.mage[i],
        recon.actual.mage[i], recon.tick_meta[i], 'mage', weaponMeta, sc,
      );

      if (o.onProgress && ((i + 1) % progressEvery === 0 || i === nTicks - 1)) {
        o.onProgress(i + 1, nTicks, 'js-cpu');
      }
    }

    const evalData = finishEvalPayload(recon, probsFlat, playersEntries, weights, 'js-cpu', t0Ms);
    if (o.returnDebug) {
      return {evalData, probsFlat, recon};
    }
    return evalData;
  }

  async function evaluatePayload(payload, weights, tables, opts) {
    const Obs = getObsBuilder();
    if (!Obs) throw new Error('NyloObsBuilder not loaded');
    const o = opts || {};
    const backendCtx = o.backendCtx || await initBackend(weights, o);
    if (backendCtx.backend !== 'webgpu' || !backendCtx.isHealthy()) {
      return evaluatePayloadSync(payload, weights, tables, o);
    }

    const t0Ms = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    const recon = o.recon || Obs.buildEpisodeObs(payload, tables, weights.settings);
    const nTicks = recon.n_ticks;
    const sc = createCpuScratch(weights.arch);
    const W = sc.W;
    const probsFlat = new Float32Array(nTicks * NUM_BINS);
    const playersEntries = {ranged: new Array(nTicks), mage: new Array(nTicks)};
    const weaponMeta = tables.weapon_meta;
    const progressEvery = o.progressEvery || 16;
    let activeBackend = 'webgpu';

    async function criticProbsAsync(obs, outProbs) {
      if (activeBackend === 'webgpu') {
        try {
          await encodeWithBackend(weights.critic.encoder, backendCtx.gpuWeights.critic, obs, sc, backendCtx);
        } catch (err) {
          activeBackend = 'js-cpu';
          encodeCpu(weights.critic.encoder, obs, sc);
        }
      } else {
        encodeCpu(weights.critic.encoder, obs, sc);
      }
      sc.criticIn.set(sc.tokens.subarray(W, 2 * W), 0);
      sc.criticIn.set(sc.tokens.subarray(2 * W, 3 * W), W);
      sc.criticIn.set(sc.tokens.subarray(0, W), 2 * W);
      matVecAddBias(sc.criticIn, 0, 3 * W, weights.critic.head0W, W, weights.critic.head0B, sc.criticH, 0, 2);
      matVecAddBias(sc.criticH, 0, W, weights.critic.head2W, NUM_BINS, weights.critic.head2B, sc.criticLogits, 0, 0);
      let maxL = -Infinity;
      for (let b = 0; b < NUM_BINS; b++) if (sc.criticLogits[b] > maxL) maxL = sc.criticLogits[b];
      let sum = 0.0;
      for (let b = 0; b < NUM_BINS; b++) {
        const e = Math.exp(sc.criticLogits[b] - maxL);
        outProbs[b] = e;
        sum += e;
      }
      const inv = 1.0 / sum;
      for (let b = 0; b < NUM_BINS; b++) outProbs[b] *= inv;
    }

    for (let i = 0; i < nTicks; i++) {
      await criticProbsAsync(recon.obs_pre.ranged[i], sc.criticProbsR);
      await criticProbsAsync(recon.obs_pre.mage[i], sc.criticProbsM);
      const pOff = i * NUM_BINS;
      for (let b = 0; b < NUM_BINS; b++) probsFlat[pOff + b] = 0.5 * (sc.criticProbsR[b] + sc.criticProbsM[b]);

      for (const role of ['ranged', 'mage']) {
        if (activeBackend === 'webgpu') {
          try {
            await encodeWithBackend(weights.policies[role].encoder, backendCtx.gpuWeights[role], recon.obs_pol[role][i], sc, backendCtx);
          } catch (err) {
            activeBackend = 'js-cpu';
            encodeCpu(weights.policies[role].encoder, recon.obs_pol[role][i], sc);
          }
        } else {
          encodeCpu(weights.policies[role].encoder, recon.obs_pol[role][i], sc);
        }
        playersEntries[role][i] = policyDecodeFromEncoded(
          weights.policies[role], recon.obs_pol[role][i], recon.masks[role][i],
          recon.actual[role][i], recon.tick_meta[i], role, weaponMeta, sc,
        );
      }

      if (o.onProgress && ((i + 1) % progressEvery === 0 || i === nTicks - 1)) {
        o.onProgress(i + 1, nTicks, activeBackend);
      }
    }

    const evalData = finishEvalPayload(recon, probsFlat, playersEntries, weights, activeBackend, t0Ms);
    if (o.returnDebug) {
      return {evalData, probsFlat, recon};
    }
    return evalData;
  }

  return {
    SCHEMA_VERSION,
    WEIGHTS_MAGIC,
    WEIGHTS_FORMAT_VERSION,
    NUM_BINS,
    WIPE_CUTOFF_BIN,
    WIPE_CUTOFF_V,
    parseWeightsBin,
    initBackend,
    matMulAddBias,
    computeHlGaussMetrics,
    encodePdfSqrtB64,
    evaluatePayloadSync,
    evaluatePayload,
  };
});
