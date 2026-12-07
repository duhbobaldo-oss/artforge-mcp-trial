'use strict';

/**
 * Procedural 2.5D / 3D Isometric & Perspective Vector Engine (ArtForge v2.0).
 *
 * Projects 3D world geometry (isometric or pinhole perspective camera), shades faces
 * with Lambertian diffuse + hemisphere sky/ground ambient + Blinn-Phong specular highlights
 * + ground-plane cast shadows, depth-sorts via Painter's Algorithm, and emits pure crisp
 * ArtForge vector objects (polygon, ellipse, line, path) that scale infinitely to 4K & 8K!
 */

const { assert } = require('./errors');
const { hexToRgb, toHex, normalizeColor } = require('./paint');

const r2 = (v) => Math.round(Number(v) * 100) / 100;

function vAdd(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
function vSub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function vScale(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }
function vDot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function vCross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
function vNorm(a) {
  const len = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / len, a[1] / len, a[2] / len];
}

function createCamera3D(canvas, cameraSpec) {
  const cam = cameraSpec || {};
  const W = Number(canvas.width) || 1200;
  const H = Number(canvas.height) || 900;
  const mode = String(cam.projection || 'isometric').toLowerCase();
  const cx = cam.centerX === undefined ? W * 0.5 : Number(cam.centerX);
  const cy = cam.centerY === undefined ? H * 0.56 : Number(cam.centerY);

  if (mode === 'perspective') {
    const pos = Array.isArray(cam.position) && cam.position.length === 3 ? cam.position.map(Number) : [9, 7.5, 11];
    const target = Array.isArray(cam.target) && cam.target.length === 3 ? cam.target.map(Number) : [0, 1.5, 0];
    const fovDeg = Number(cam.fov) || 42;
    const focal = (Math.min(W, H) * 0.5) / Math.tan((fovDeg * Math.PI) / 360);
    const forward = vNorm(vSub(target, pos));
    const worldUp = [0, 1, 0];
    const right = vNorm(vCross(forward, worldUp));
    const up = vNorm(vCross(right, forward));

    return {
      mode: 'perspective',
      viewDir: vScale(forward, -1),
      project(pt) {
        const rel = vSub(pt, pos);
        const z = vDot(rel, forward);
        if (z <= 0.15) return null;
        const x = vDot(rel, right);
        const y = vDot(rel, up);
        return {
          x: cx + (x / z) * focal,
          y: cy - (y / z) * focal,
          depth: z,
        };
      },
    };
  }

  // Isometric / orthographic 3D camera (y = up, x = right-forward, z = left-forward)
  const yaw = ((cam.yaw === undefined ? 45 : Number(cam.yaw)) * Math.PI) / 180;
  const pitch = ((cam.pitch === undefined ? 35.264 : Number(cam.pitch)) * Math.PI) / 180;
  const unit = Number(cam.scale) || Math.min(W, H) * 0.068;
  const cosY = Math.cos(yaw); const sinY = Math.sin(yaw);
  const cosP = Math.cos(pitch); const sinP = Math.sin(pitch);
  const viewDir = vNorm([sinY * cosP, sinP, cosY * cosP]);

  return {
    mode: 'isometric',
    unit,
    viewDir,
    project([x, y, z]) {
      const rx = x * cosY - z * sinY;
      const rz = x * sinY + z * cosY;
      const sy = y * cosP - rz * sinP;
      const depth = -(x * viewDir[0] + y * viewDir[1] + z * viewDir[2]);
      return {
        x: cx + rx * unit,
        y: cy - sy * unit,
        depth: 100 + depth,
      };
    },
  };
}

/** Lambertian + Sky/Ground Hemisphere + Blinn-Phong Specular shading. */
function shadeColor(hex, normal, lightDir, viewDir, mat) {
  const rgb = hexToRgb(normalizeColor(hex || '#3b82f6', 'scene3d.color')) || { r: 59, g: 130, b: 246 };
  const N = vNorm(normal);
  const L = vNorm(lightDir);
  const V = vNorm(viewDir);
  const H = vNorm(vAdd(L, V));

  const ndotl = Math.max(0, vDot(N, L));
  const hemi = 0.5 + 0.5 * N[1]; // +Y faces sky (cool bright), -Y faces ground
  const ambient = 0.24 + 0.14 * hemi;
  const diffuse = 0.68 * ndotl;
  const roughness = mat && mat.roughness !== undefined ? Number(mat.roughness) : 0.42;
  const metallic = mat && mat.metallic !== undefined ? Number(mat.metallic) : 0.1;
  const shininess = Math.max(4, Math.round((1 - roughness) * 64));
  const specStrength = (1 - roughness) * (0.28 + metallic * 0.45);
  const spec = Math.pow(Math.max(0, vDot(N, H)), shininess) * specStrength;

  // Cool sky tint in shadows, warm sun highlight on lit faces
  const factor = ambient + diffuse * (1 - metallic * 0.25);
  const skyBounce = (1 - ndotl) * 10;
  const r = Math.min(255, Math.max(0, rgb.r * factor + spec * 255));
  const g = Math.min(255, Math.max(0, rgb.g * factor + skyBounce * 0.35 + spec * 250));
  const b = Math.min(255, Math.max(0, rgb.b * factor + skyBounce + spec * 245));
  return toHex(r, g, b);
}

function addQuadFace(faces, verts, color, mat, stroke, tag) {
  const e1 = vSub(verts[1], verts[0]);
  const e2 = vSub(verts[3], verts[0]);
  const normal = vNorm(vCross(e1, e2));
  const center = vScale(verts.reduce((s, v) => vAdd(s, v), [0, 0, 0]), 1 / verts.length);
  faces.push({ verts, normal, center, color, mat, stroke, tag });
}

function buildBoxFaces(faces, item) {
  const [x, y, z] = item.at || [0, 0, 0];
  const [w, h, d] = item.size || [2, 2, 2];
  const x0 = x - w / 2; const x1 = x + w / 2;
  const y0 = y; const y1 = y + h;
  const z0 = z - d / 2; const z1 = z + d / 2;
  const c = item.color || '#3b82f6';
  const topColor = item.topColor || c;
  const mat = item.material || {};
  const st = item.stroke;

  // 6 outward-facing quads (CCW when viewed from outside: right-hand rule)
  addQuadFace(faces, [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], topColor, mat, st, `${item.id}:top`);
  addQuadFace(faces, [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], c, mat, st, `${item.id}:front`);
  addQuadFace(faces, [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], c, mat, st, `${item.id}:back`);
  addQuadFace(faces, [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], c, mat, st, `${item.id}:right`);
  addQuadFace(faces, [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], c, mat, st, `${item.id}:left`);

  // Optional architectural window strips on buildings/towers
  if (item.windows) {
    const rows = Math.min(12, Math.max(2, Math.floor(h * 1.4)));
    const winColor = item.windowColor || '#bae6fd';
    for (let r = 0; r < rows; r += 1) {
      const wy0 = y0 + h * (0.14 + (r / rows) * 0.78);
      const wy1 = wy0 + (h / rows) * 0.42;
      addQuadFace(faces, [[x0 + w * 0.14, wy0, z1 + 0.02], [x1 - w * 0.14, wy0, z1 + 0.02], [x1 - w * 0.14, wy1, z1 + 0.02], [x0 + w * 0.14, wy1, z1 + 0.02]], winColor, { roughness: 0.12, metallic: 0.4 }, null, `${item.id}:winF:${r}`);
      addQuadFace(faces, [[x1 + 0.02, wy0, z1 - d * 0.14], [x1 + 0.02, wy0, z0 + d * 0.14], [x1 + 0.02, wy1, z0 + d * 0.14], [x1 + 0.02, wy1, z1 - d * 0.14]], winColor, { roughness: 0.12, metallic: 0.4 }, null, `${item.id}:winR:${r}`);
    }
  }
}

function buildPyramidFaces(faces, item) {
  const [x, y, z] = item.at || [0, 0, 0];
  const [w, h, d] = item.size || [2.4, 2.8, 2.4];
  const x0 = x - w / 2; const x1 = x + w / 2;
  const z0 = z - d / 2; const z1 = z + d / 2;
  const apex = [x, y + h, z];
  const c = item.color || '#f59e0b';
  const mat = item.material || {};
  const addTri = (a, b, p, tag) => {
    const normal = vNorm(vCross(vSub(b, a), vSub(p, a)));
    const center = vScale(vAdd(vAdd(a, b), p), 1 / 3);
    faces.push({ verts: [a, b, p], normal, center, color: c, mat, stroke: item.stroke, tag });
  };
  addTri([x0, y, z1], [x1, y, z1], apex, `${item.id}:front`);
  addTri([x1, y, z1], [x1, y, z0], apex, `${item.id}:right`);
  addTri([x1, y, z0], [x0, y, z0], apex, `${item.id}:back`);
  addTri([x0, y, z0], [x0, y, z1], apex, `${item.id}:left`);
}

function buildCylinderFaces(faces, item) {
  const [x, y, z] = item.at || [0, 0, 0];
  const radius = Number(item.radius) || (item.size ? Number(item.size[0]) / 2 : 1.1);
  const h = Number(item.height) || (item.size ? Number(item.size[1]) : 2.5);
  const segs = Math.max(12, Math.min(36, Number(item.segments) || 20));
  const c = item.color || '#ec4899';
  const mat = item.material || { roughness: 0.3 };
  const topRing = [];
  for (let i = 0; i < segs; i += 1) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    const p0 = [x + Math.cos(a0) * radius, y, z + Math.sin(a0) * radius];
    const p1 = [x + Math.cos(a1) * radius, y, z + Math.sin(a1) * radius];
    const p2 = [p1[0], y + h, p1[2]];
    const p3 = [p0[0], y + h, p0[2]];
    topRing.push(p3);
    const mid = (a0 + a1) / 2;
    const normal = [Math.cos(mid), 0, Math.sin(mid)];
    const center = [(p0[0] + p2[0]) / 2, y + h / 2, (p0[2] + p2[2]) / 2];
    faces.push({ verts: [p0, p1, p2, p3], normal, center, color: c, mat, stroke: null, tag: `${item.id}:side:${i}` });
  }
  faces.push({ verts: topRing.slice().reverse(), normal: [0, 1, 0], center: [x, y + h, z], color: item.topColor || c, mat, stroke: item.stroke, tag: `${item.id}:cap` });
}

function buildStairsFaces(faces, item) {
  const [x, y, z] = item.at || [0, 0, 0];
  const [w, h, d] = item.size || [2.4, 1.8, 2.8];
  const steps = Math.max(2, Math.min(16, Number(item.steps) || 5));
  for (let s = 0; s < steps; s += 1) {
    const sh = ((s + 1) / steps) * h;
    const sd = d / steps;
    const sz = (z + d / 2) - (s + 0.5) * sd;
    buildBoxFaces(faces, {
      id: `${item.id}_step${s}`,
      at: [x, y, sz],
      size: [w, sh, sd],
      color: item.color || '#cbd5e1',
      material: item.material,
      stroke: item.stroke,
    });
  }
}

/** Deterministic procedural noise for 3D terrain heightmaps. */
function hashNoise(ix, iz, seed) {
  let n = (Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed, 1442695041)) >>> 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}
function smoothNoise(x, z, seed) {
  const ix = Math.floor(x); const iz = Math.floor(z);
  const fx = x - ix; const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx); const uz = fz * fz * (3 - 2 * fz);
  const a = hashNoise(ix, iz, seed); const b = hashNoise(ix + 1, iz, seed);
  const c = hashNoise(ix, iz + 1, seed); const d = hashNoise(ix + 1, iz + 1, seed);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function buildTerrainFaces(faces, item, seed) {
  const cols = Math.max(3, Math.min(28, Number(item.cols) || 12));
  const rows = Math.max(3, Math.min(28, Number(item.rows) || 12));
  const [cx, baseY, cz] = item.at || [0, 0, 0];
  const [spanW, amp, spanD] = item.size || [10, 2.2, 10];
  const cellW = spanW / cols;
  const cellD = spanD / rows;
  for (let gx = 0; gx < cols; gx += 1) {
    for (let gz = 0; gz < rows; gz += 1) {
      const n = smoothNoise(gx * 0.32, gz * 0.32, seed) * 0.7 + smoothNoise(gx * 0.7, gz * 0.7, seed + 19) * 0.3;
      const h = Math.max(0.18, Number((n * amp).toFixed(2)));
      const biomeColor = h < amp * 0.28 ? '#38bdf8' : (h < amp * 0.58 ? '#4ade80' : (h < amp * 0.82 ? '#94a3b8' : '#f8fafc'));
      buildBoxFaces(faces, {
        id: `${item.id}_${gx}_${gz}`,
        at: [cx - spanW / 2 + (gx + 0.5) * cellW, baseY, cz - spanD / 2 + (gz + 0.5) * cellD],
        size: [cellW * 0.98, h, cellD * 0.98],
        color: item.color || biomeColor,
        material: { roughness: h < amp * 0.28 ? 0.15 : 0.65 },
      });
    }
  }
}

function buildScene3D(canvas, spec) {
  assert(spec && typeof spec === 'object', 'INVALID_SCENE3D', 'scene3d spec must be an object');
  const rawItems = Array.isArray(spec.objects) ? spec.objects : [];
  assert(rawItems.length > 0 && rawItems.length <= 400, 'INVALID_SCENE3D', 'scene3d.objects must contain 1..400 items');
  const items = rawItems.map((raw, idx) => {
    const at = Array.isArray(raw.at) ? raw.at.map(Number) : [Number(raw.x) || 0, Number(raw.y) || 0, Number(raw.z) || 0];
    const size = Array.isArray(raw.size) ? raw.size.map(Number) : [Number(raw.w) || 2, Number(raw.h) || 2, Number(raw.d) || 2];
    const radius = raw.radius !== undefined ? Number(raw.radius) : (raw.r !== undefined ? Number(raw.r) : undefined);
    return Object.assign({ id: raw.id || `solid_${idx}` }, raw, { at, size, ...(radius !== undefined ? { radius } : {}) });
  });

  const cam = createCamera3D(canvas, Object.assign({}, spec.camera, spec.projection ? { projection: spec.projection } : {}));
  const lightDir = vNorm(Array.isArray(spec.light?.direction) ? spec.light.direction.map(Number) : [0.58, 0.76, 0.42]);
  const seed = Number(spec.seed) || 42;
  const prefix = spec.name || spec.prefix || 'scene3d';
  const out = [];
  const faces = [];
  const specialRenderables = [];

  // Optional 3D ground grid
  if (spec.grid !== false) {
    const gSize = Number(spec.gridSize) || 10;
    const gStep = Number(spec.gridStep) || 1;
    const gridColor = spec.gridColor || 'rgba(148,163,184,0.28)';
    for (let k = -gSize / 2; k <= gSize / 2 + 0.001; k += gStep) {
      const a = cam.project([k, 0, -gSize / 2]);
      const b = cam.project([k, 0, gSize / 2]);
      if (a && b) out.push({ type: 'line', name: `${prefix}:grid:x`, x1: r2(a.x), y1: r2(a.y), x2: r2(b.x), y2: r2(b.y), stroke: gridColor, strokeWidth: 1 });
      const c = cam.project([-gSize / 2, 0, k]);
      const d = cam.project([gSize / 2, 0, k]);
      if (c && d) out.push({ type: 'line', name: `${prefix}:grid:z`, x1: r2(c.x), y1: r2(c.y), x2: r2(d.x), y2: r2(d.y), stroke: gridColor, strokeWidth: 1 });
    }
  }

  // Ground cast shadows (projected onto y = 0 opposite lightDir)
  if (spec.shadows !== false && lightDir[1] > 0.15) {
    for (const [idx, raw] of items.entries()) {
      if (raw.type === 'terrain' || raw.shadow === false) continue;
      const [x, y, z] = raw.at || [0, 0, 0];
      const [w, h, d] = raw.size || [2, 2, 2];
      const sx = -lightDir[0] / lightDir[1] * (h * 0.55);
      const sz = -lightDir[2] / lightDir[1] * (h * 0.55);
      const corners = [
        [x - w * 0.48 + sx, 0, z - d * 0.48 + sz],
        [x + w * 0.48 + sx, 0, z - d * 0.48 + sz],
        [x + w * 0.48 + sx, 0, z + d * 0.48 + sz],
        [x - w * 0.48 + sx, 0, z + d * 0.48 + sz],
      ].map((p) => cam.project(p));
      if (corners.every(Boolean)) {
        out.push({
          type: 'polygon',
          name: `scene3d:shadow:${raw.id || idx}`,
          points: corners.map((p) => ({ x: r2(p.x), y: r2(p.y) })),
          closed: true,
          fill: 'rgba(15,23,42,0.22)',
          blur: 6,
        });
      }
    }
  }

  // Build faces / analytical 3D solids
  items.forEach((raw, idx) => {
    const item = Object.assign({ id: raw.id || `solid_${idx}` }, raw);
    const kind = String(item.type || 'box').toLowerCase();
    if (kind === 'box' || kind === 'platform' || kind === 'tower') buildBoxFaces(faces, item);
    else if (kind === 'pyramid') buildPyramidFaces(faces, item);
    else if (kind === 'cylinder') buildCylinderFaces(faces, item);
    else if (kind === 'stairs') buildStairsFaces(faces, item);
    else if (kind === 'terrain') buildTerrainFaces(faces, item, seed + idx);
    else if (kind === 'sphere' || kind === 'pin') {
      const center = item.at || [0, 1.5, 0];
      const proj = cam.project(center);
      if (proj) specialRenderables.push({ kind, item, proj, depth: proj.depth });
    } else {
      assert(false, 'INVALID_SCENE3D', `unsupported 3D primitive type: ${item.type}`);
    }
  });

  // Backface cull (keep faces oriented toward camera or doubleSided) & project
  const projected = [];
  for (const face of faces) {
    if (vDot(face.normal, cam.viewDir) < -0.08) continue;
    const pts = face.verts.map((v) => cam.project(v));
    if (pts.some((p) => !p)) continue;
    const depth = pts.reduce((s, p) => s + p.depth, 0) / pts.length;
    const fill = shadeColor(face.color, face.normal, lightDir, cam.viewDir, face.mat);
    projected.push({
      depth,
      kind: 'face',
      obj: {
        type: 'polygon',
        name: `scene3d:${face.tag}`,
        points: pts.map((p) => ({ x: r2(p.x), y: r2(p.y) })),
        closed: true,
        fill,
        stroke: face.stroke !== undefined ? face.stroke : fill,
        strokeWidth: face.stroke !== undefined ? 1.2 : 0.6,
        lineJoin: 'round',
      },
    });
  }

  for (const sp of specialRenderables) {
    projected.push({ depth: sp.depth, kind: sp.kind, sp });
  }

  // Painter's Algorithm: farthest depth first
  projected.sort((a, b) => b.depth - a.depth);

  for (const entry of projected) {
    if (entry.kind === 'face') {
      out.push(entry.obj);
    } else if (entry.kind === 'sphere') {
      const { item, proj } = entry.sp;
      const radWorld = Number(item.radius) || 1.2;
      const edgePt = cam.project([item.at[0] + radWorld, item.at[1], item.at[2]]) || { x: proj.x + 60 };
      const R = Math.max(8, Math.abs(edgePt.x - proj.x));
      const baseHex = normalizeColor(item.color || '#ef4444', 'sphere.color');
      const hi = shadeColor(baseHex, lightDir, lightDir, cam.viewDir, { roughness: 0.12, metallic: 0.2 });
      const dark = shadeColor(baseHex, vScale(lightDir, -1), lightDir, cam.viewDir, { roughness: 0.7 });
      out.push({
        type: 'ellipse',
        name: `scene3d:${item.id}:sphere`,
        x: r2(proj.x - R),
        y: r2(proj.y - R),
        w: r2(R * 2),
        h: r2(R * 2),
        fill: {
          type: 'radial',
          cx: 0.34,
          cy: 0.3,
          r: 0.68,
          smooth: true,
          stops: [
            { offset: 0, color: '#ffffff' },
            { offset: 0.18, color: hi },
            { offset: 0.68, color: baseHex },
            { offset: 1, color: dark },
          ],
        },
      });
    } else if (entry.kind === 'pin') {
      // Glossy 3D Location Pin (inspired by ازرار واشكال تجميليه & OBR posters)
      const { item, proj } = entry.sp;
      const scalePx = Math.max(28, (Number(item.scale) || 1.4) * (cam.unit || 64));
      const tipX = proj.x; const tipY = proj.y;
      const headR = scalePx * 0.56;
      const headCy = tipY - scalePx * 1.18;
      const baseHex = normalizeColor(item.color || '#e11d48', 'pin.color');
      const rimColor = shadeColor(baseHex, [-0.8, 0.2, -0.5], lightDir, cam.viewDir, { roughness: 0.3 });
      const litColor = shadeColor(baseHex, lightDir, lightDir, cam.viewDir, { roughness: 0.15, metallic: 0.25 });

      // Extruded 3D side rim (offset slightly right-back for volumetric thickness)
      const extrude = Math.max(5, scalePx * 0.11);
      const pinSegments = (ox) => [
        { op: 'M', x: r2(tipX + ox), y: r2(tipY) },
        { op: 'C', c1x: r2(tipX + ox - headR * 0.55), c1y: r2(tipY - scalePx * 0.45), c2x: r2(tipX + ox - headR), c2y: r2(headCy + headR * 0.45), x: r2(tipX + ox - headR), y: r2(headCy) },
        { op: 'C', c1x: r2(tipX + ox - headR), c1y: r2(headCy - headR * 1.32), c2x: r2(tipX + ox + headR), c2y: r2(headCy - headR * 1.32), x: r2(tipX + ox + headR), y: r2(headCy) },
        { op: 'C', c1x: r2(tipX + ox + headR), c1y: r2(headCy + headR * 0.45), c2x: r2(tipX + ox + headR * 0.55), c2y: r2(tipY - scalePx * 0.45), x: r2(tipX + ox), y: r2(tipY) },
        { op: 'Z' },
      ];
      out.push({ type: 'path', name: `scene3d:${item.id}:pinExtrude`, segments: pinSegments(extrude), closed: true, fill: rimColor });
      out.push({
        type: 'path',
        name: `scene3d:${item.id}:pinFront`,
        segments: pinSegments(0),
        closed: true,
        fill: {
          type: 'linear',
          angle: 125,
          smooth: true,
          stops: [
            { offset: 0, color: litColor },
            { offset: 0.55, color: baseHex },
            { offset: 1, color: rimColor },
          ],
        },
        stroke: 'rgba(255,255,255,0.35)',
        strokeWidth: 1.5,
      });
      const holeR = headR * 0.44;
      out.push({
        type: 'ellipse',
        name: `scene3d:${item.id}:pinInnerBevel`,
        x: r2(tipX - holeR - 2),
        y: r2(headCy - holeR - 2),
        w: r2((holeR + 2) * 2),
        h: r2((holeR + 2) * 2),
        fill: rimColor,
      });
      out.push({
        type: 'ellipse',
        name: `scene3d:${item.id}:pinHole`,
        x: r2(tipX - holeR),
        y: r2(headCy - holeR),
        w: r2(holeR * 2),
        h: r2(holeR * 2),
        fill: item.holeColor || '#f8fafc',
      });
    }
  }

  return { projection: cam.mode, objects: out, faceCount: projected.length };
}

module.exports = { buildScene3D, createCamera3D, shadeColor };
