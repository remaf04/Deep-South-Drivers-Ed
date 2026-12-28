// Fewer triangles, while borders between parts and the shading keep their course. node simplify.mjs in.bin out.bin triangles weight error
import { readFileSync, writeFileSync } from 'node:fs'; import { MeshoptSimplifier as M } from 'meshoptimizer';
const [, , inp, out, want, weight, err] = process.argv; await M.ready; const b = readFileSync(inp), h = new Uint32Array(b.buffer, b.byteOffset, 2); const [n, m] = h; let o = b.byteOffset + 8; const buf = b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
const P = new Float32Array(buf, 8, n * 3), N = new Float32Array(buf, 8 + n * 12, n * 3), I = new Uint32Array(buf, 8 + n * 24, m * 3), lock = new Uint8Array(buf, 8 + n * 24 + m * 12, n);
const w = +weight; const [r, e] = M.simplifyWithAttributes(I, P, 3, N, 3, [w, w, w], lock, +want * 3, +err, ['ErrorAbsolute']); writeFileSync(out, Buffer.from(r.buffer, r.byteOffset, r.byteLength)); console.log('simplified', m, '->', r.length / 3, 'error', e.toFixed(5));
