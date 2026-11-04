// Signed-distance-field modelling for the procedural pieces in the blocks: shape helpers, gradient noise,
// adaptive grid sampling and surface-nets meshing (lifted from the old head sculptor).
const { sqrt, abs, min, max, sin, cos, floor, atan2, PI } = Math;

/* ---------------------------------------------------------- helpers */
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export function smin(a, b, k) { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * 0.25; }
export function smax(a, b, k) { const h = max(k - abs(a - b), 0) / k; return max(a, b) + h * h * k * 0.25; }

export function ell(px, py, pz, rx, ry, rz) {
  const ax = px / rx, ay = py / ry, az = pz / rz;
  const k0 = sqrt(ax * ax + ay * ay + az * az);
  const bx = ax / rx, by = ay / ry, bz = az / rz;
  const k1 = sqrt(bx * bx + by * by + bz * bz);
  return k1 < 1e-9 ? -min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
}
export const sph = (px, py, pz, r) => sqrt(px * px + py * py + pz * pz) - r;
export function cap(px, py, pz, ax, ay, az, bx, by, bz, r1, r2) {
  const pax = px - ax, pay = py - ay, paz = pz - az;
  const bax = bx - ax, bay = by - ay, baz = bz - az;
  const h = clamp((pax * bax + pay * bay + paz * baz) / (bax * bax + bay * bay + baz * baz), 0, 1);
  const dx = pax - bax * h, dy = pay - bay * h, dz = paz - baz * h;
  return sqrt(dx * dx + dy * dy + dz * dz) - (r1 + (r2 - r1) * h);
}

/* ---------------------------------------------------------- gradient noise */
const G = [1,1,0,-1,1,0,1,-1,0,-1,-1,0,1,0,1,-1,0,1,1,0,-1,-1,0,-1,0,1,1,0,-1,1,0,1,-1,0,-1,-1];
function grad(ix, iy, iz, x, y, z) {
  let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(iz, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  const g = ((h >>> 0) % 12) * 3;
  return G[g] * x + G[g + 1] * y + G[g + 2] * z;
}
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
export function perlin(x, y, z) {
  const xi = floor(x), yi = floor(y), zi = floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const u = fade(xf), v = fade(yf), w = fade(zf);
  const n000 = grad(xi, yi, zi, xf, yf, zf);
  const n100 = grad(xi + 1, yi, zi, xf - 1, yf, zf);
  const n010 = grad(xi, yi + 1, zi, xf, yf - 1, zf);
  const n110 = grad(xi + 1, yi + 1, zi, xf - 1, yf - 1, zf);
  const n001 = grad(xi, yi, zi + 1, xf, yf, zf - 1);
  const n101 = grad(xi + 1, yi, zi + 1, xf - 1, yf, zf - 1);
  const n011 = grad(xi, yi + 1, zi + 1, xf, yf - 1, zf - 1);
  const n111 = grad(xi + 1, yi + 1, zi + 1, xf - 1, yf - 1, zf - 1);
  const x00 = n000 + (n100 - n000) * u, x10 = n010 + (n110 - n010) * u;
  const x01 = n001 + (n101 - n001) * u, x11 = n011 + (n111 - n011) * u;
  const y0 = x00 + (x10 - x00) * v, y1 = x01 + (x11 - x01) * v;
  return y0 + (y1 - y0) * w;
}

/* ---------------------------------------------------------- grid sampling */
// Samples fn on a grid; blocks far from the surface are interpolated from a coarse pass.
export function sampleGrid(fn, bounds, h) {
  const S = 4;
  const [x0, y0, z0, x1, y1, z1] = bounds;
  const nx = S * Math.ceil((x1 - x0) / (h * S)) + 1;
  const ny = S * Math.ceil((y1 - y0) / (h * S)) + 1;
  const nz = S * Math.ceil((z1 - z0) / (h * S)) + 1;
  const cnx = (nx - 1) / S + 1, cny = (ny - 1) / S + 1, cnz = (nz - 1) / S + 1;
  const coarse = new Float32Array(cnx * cny * cnz);
  for (let k = 0; k < cnz; k++) for (let j = 0; j < cny; j++) for (let i = 0; i < cnx; i++)
    coarse[i + cnx * (j + cny * k)] = fn(x0 + i * S * h, y0 + j * S * h, z0 + k * S * h);

  const f = new Float32Array(nx * ny * nz);
  const exact = new Uint8Array(nx * ny * nz);
  const thr = S * h * 1.732 * 1.6;
  let evals = coarse.length;
  for (let ck = 0; ck < cnz - 1; ck++) for (let cj = 0; cj < cny - 1; cj++) for (let ci = 0; ci < cnx - 1; ci++) {
    const c = (a, b, e) => coarse[ci + a + cnx * (cj + b + cny * (ck + e))];
    const c000 = c(0, 0, 0), c100 = c(1, 0, 0), c010 = c(0, 1, 0), c110 = c(1, 1, 0);
    const c001 = c(0, 0, 1), c101 = c(1, 0, 1), c011 = c(0, 1, 1), c111 = c(1, 1, 1);
    const mn = min(c000, c100, c010, c110, c001, c101, c011, c111);
    const mx = max(c000, c100, c010, c110, c001, c101, c011, c111);
    const skip = mn > thr || mx < -thr;
    for (let dk = 0; dk <= S; dk++) for (let dj = 0; dj <= S; dj++) for (let di = 0; di <= S; di++) {
      const i = ci * S + di, j = cj * S + dj, k = ck * S + dk;
      const idx = i + nx * (j + ny * k);
      if (exact[idx]) continue;
      if (skip) {
        const u = di / S, v = dj / S, w = dk / S;
        const a = c000 + (c100 - c000) * u, b = c010 + (c110 - c010) * u;
        const cc = c001 + (c101 - c001) * u, dd = c011 + (c111 - c011) * u;
        const e = a + (b - a) * v, g = cc + (dd - cc) * v;
        f[idx] = e + (g - e) * w;
      } else {
        f[idx] = fn(x0 + i * h, y0 + j * h, z0 + k * h);
        exact[idx] = 1;
        evals++;
      }
    }
  }
  return { f, nx, ny, nz, x0, y0, z0, h, evals };
}

/* ---------------------------------------------------------- surface nets */
const EDGES = [0,1, 2,3, 4,5, 6,7, 0,2, 1,3, 4,6, 5,7, 0,4, 1,5, 2,6, 3,7];

function trilinear(f, nx, ny, nz, gx, gy, gz) {
  gx = clamp(gx, 0, nx - 1.001); gy = clamp(gy, 0, ny - 1.001); gz = clamp(gz, 0, nz - 1.001);
  const i = floor(gx), j = floor(gy), k = floor(gz);
  const u = gx - i, v = gy - j, w = gz - k;
  const o = i + nx * (j + ny * k), sy = nx, sz = nx * ny;
  const a = f[o] + (f[o + 1] - f[o]) * u;
  const b = f[o + sy] + (f[o + sy + 1] - f[o + sy]) * u;
  const c = f[o + sz] + (f[o + sz + 1] - f[o + sz]) * u;
  const d = f[o + sz + sy] + (f[o + sz + sy + 1] - f[o + sz + sy]) * u;
  const e = a + (b - a) * v, g = c + (d - c) * v;
  return e + (g - e) * w;
}

// Mesh the zero level set of field f (negative = inside). Returns positions, normals, indices.
export function surfaceNets(grid, f, jMin = 0, jMax = grid.ny - 1) {
  const { nx, ny, nz, x0, y0, z0, h } = grid;
  const sy = nx, sz = nx * ny;
  const cell = new Int32Array(nx * ny * nz).fill(-1);
  const pos = [], idx = [];
  const v = new Float32Array(8);
  jMin = max(0, jMin); jMax = min(ny - 1, jMax);

  for (let k = 0; k < nz - 1; k++) for (let j = jMin; j < jMax; j++) for (let i = 0; i < nx - 1; i++) {
    const o = i + sy * j + sz * k;
    let mask = 0;
    for (let c = 0; c < 8; c++) {
      const val = f[o + (c & 1) + ((c >> 1) & 1) * sy + ((c >> 2) & 1) * sz];
      v[c] = val;
      if (val < 0) mask |= 1 << c;
    }
    if (mask === 0 || mask === 255) continue;
    let sx = 0, syy = 0, szz = 0, n = 0;
    for (let e = 0; e < 24; e += 2) {
      const a = EDGES[e], b = EDGES[e + 1];
      if ((v[a] < 0) === (v[b] < 0)) continue;
      const t = v[a] / (v[a] - v[b]);
      const ax = a & 1, ay = (a >> 1) & 1, az = (a >> 2) & 1;
      const bx = b & 1, by = (b >> 1) & 1, bz = (b >> 2) & 1;
      sx += ax + (bx - ax) * t; syy += ay + (by - ay) * t; szz += az + (bz - az) * t; n++;
    }
    cell[o] = pos.length / 3;
    pos.push(i + sx / n, j + syy / n, k + szz / n);
  }

  const quad = (c00, c10, c11, c01, flip) => {
    const a = cell[c00], b = cell[c10], c = cell[c11], d = cell[c01];
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) idx.push(a, c, b, a, d, c);
    else idx.push(a, b, c, a, c, d);
  };
  for (let k = 1; k < nz - 1; k++) for (let j = max(1, jMin); j < jMax; j++) for (let i = 1; i < nx - 1; i++) {
    const o = i + sy * j + sz * k;
    const inside = f[o] < 0;
    // x-edge: (a=x, b=y, c=z)
    if (inside !== (f[o + 1] < 0)) quad(o - sy - sz, o - sz, o, o - sy, !inside);
    // y-edge: (a=y, b=z, c=x)
    if (j + 1 < ny && inside !== (f[o + sy] < 0)) quad(o - sz - 1, o - 1, o, o - sz, !inside);
    // z-edge: (a=z, b=x, c=y)
    if (inside !== (f[o + sz] < 0)) quad(o - 1 - sy, o - sy, o, o - 1, !inside);
  }

  const count = pos.length / 3;
  const P = new Float32Array(count * 3), N = new Float32Array(count * 3);
  for (let q = 0; q < count; q++) {
    const gx = pos[q * 3], gy = pos[q * 3 + 1], gz = pos[q * 3 + 2];
    P[q * 3] = x0 + gx * h; P[q * 3 + 1] = y0 + gy * h; P[q * 3 + 2] = z0 + gz * h;
    const dx = trilinear(f, nx, ny, nz, gx + 0.5, gy, gz) - trilinear(f, nx, ny, nz, gx - 0.5, gy, gz);
    const dy = trilinear(f, nx, ny, nz, gx, gy + 0.5, gz) - trilinear(f, nx, ny, nz, gx, gy - 0.5, gz);
    const dz = trilinear(f, nx, ny, nz, gx, gy, gz + 0.5) - trilinear(f, nx, ny, nz, gx, gy, gz - 0.5);
    const l = sqrt(dx * dx + dy * dy + dz * dz) || 1;
    N[q * 3] = dx / l; N[q * 3 + 1] = dy / l; N[q * 3 + 2] = dz / l;
  }
  return { position: P, normal: N, index: count > 65535 ? new Uint32Array(idx) : new Uint16Array(idx) };
}

