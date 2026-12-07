'use strict';

/**
 * Deterministic Constraint & Anti-Overlap Layout Solver (ArtForge v2.0).
 *
 * Repairs layout defects directly on document objects using real HarfBuzz/Skia
 * text metrics and rendered backdrop pixels:
 *   1. Container Auto-Fit: fits text inside enclosing card/cell rects with safe padding.
 *   2. Canvas Boundary Clamping: pulls TEXT_OUTSIDE_CANVAS inside safe margins.
 *   3. Pairwise Text Anti-Collision: separates overlapping text boxes (TEXT_OVERLAP).
 *   4. WCAG Contrast Auto-Repair: adjusts text lightness in OKLab when LOW_CONTRAST.
 */

const { createCanvas } = require('@napi-rs/canvas');
const { bboxOf } = require('./renderer');
const { layoutText, normalizeFont } = require('./text');
const { hexToRgb, toHex } = require('./paint');
const { renderToCanvas } = require('./exporter');
const layerTree = require('./layer-tree');

function luminance(r, g, b) {
  const lin = (c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrastRatio(a, b) {
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

function overlapArea(a, b) {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

function sameStructuredGroup(nameA, nameB) {
  if (!nameA || !nameB) return false;
  const prefixA = String(nameA).split(':').slice(0, 2).join(':');
  const prefixB = String(nameB).split(':').slice(0, 2).join(':');
  if (prefixA && prefixA === prefixB && /^(table|flow|diagram):/.test(prefixA)) return true;
  return false;
}

function solveDocumentLayout(doc, images, options) {
  const opts = options || {};
  const W = Math.round(doc.canvas.width);
  const H = Math.round(doc.canvas.height);
  const scaleFactor = Math.max(1, Math.min(W, H) / 1080);
  const minFontSize = Math.max(10, Math.round(11 * scaleFactor));
  const safeMargin = opts.marginPx !== undefined
    ? Number(opts.marginPx)
    : Math.max(8, Math.round(Math.min(W, H) * 0.02));
  const measure = createCanvas(16, 16).getContext('2d');
  const fixes = [];

  // Collect visible rects (potential containers) and visible text objects.
  const containers = [];
  const textEntries = [];
  const canvasArea = W * H;

  for (const layer of doc.layers || []) {
    if (!layerTree.effectiveVisible(doc.layers, layer) || layer.locked) continue;
    for (const obj of layer.objects || []) {
      if (obj.opacity === 0) continue;
      if (obj.type === 'rect') {
        const area = obj.w * obj.h;
        if (area > 400 && area < canvasArea * 0.82) {
          containers.push({ obj, box: { x: obj.x, y: obj.y, w: obj.w, h: obj.h } });
        }
      } else if (obj.type === 'text' && String(obj.text || '').trim()) {
        textEntries.push({ obj, layer });
      }
    }
  }

  // 1. Container Auto-Fit (shrink overflowing single words or tall text inside small cells/cards)
  if (opts.fitContainers !== false) {
    for (const entry of textEntries) {
      const { obj } = entry;
      if (/^(table|ruled):/.test(String(obj.name || ''))) continue;
      let box = bboxOf(obj, measure);
      const cx = box.x + box.w / 2;
      const cy = box.y + box.h / 2;
      // Smallest container rect enclosing this text's center
      const enclosing = containers
        .filter((c) => cx >= c.box.x && cx <= c.box.x + c.box.w && cy >= c.box.y && cy <= c.box.y + c.box.h)
        .sort((a, b) => (a.box.w * a.box.h) - (b.box.w * b.box.h))[0];

      if (enclosing) {
        const c = enclosing.box;
        const padX = Math.max(6, Math.min(24 * scaleFactor, Math.round(c.w * 0.1)));
        const padY = Math.max(4, Math.min(18 * scaleFactor, Math.round(c.h * 0.08)));
        const availW = Math.max(16, c.w - padX * 2);
        const availH = Math.max(14, c.h - padY * 2);

        if (!obj.maxWidth || obj.maxWidth > availW) {
          const layCheck = layoutText(measure, obj);
          if (layCheck.contentWidth > availW) {
            obj.maxWidth = Math.round(availW);
            fixes.push({ kind: 'clamp-container-width', objectId: obj.id, maxWidth: obj.maxWidth });
          }
        }

        let guard = 0;
        while (guard < 12) {
          guard += 1;
          const lay = layoutText(measure, obj);
          box = bboxOf(obj, measure);
          const overflowsWord = lay.overflowWords.length > 0;
          const overflowsBox = box.w > availW + 2 || (c.h < H * 0.35 && box.h > availH + 2 && textEntries.filter((t) => {
            const tb = bboxOf(t.obj, measure);
            return tb.x + tb.w / 2 >= c.x && tb.x + tb.w / 2 <= c.x + c.w && tb.y + tb.h / 2 >= c.y && tb.y + tb.h / 2 <= c.y + c.h;
          }).length === 1);
          if ((!overflowsWord && !overflowsBox) || obj.font.size <= minFontSize) break;
          const nextSize = Math.max(minFontSize, Math.floor(obj.font.size * 0.88));
          if (nextSize === obj.font.size) break;
          obj.font = normalizeFont(Object.assign({}, obj.font, { size: nextSize }));
          fixes.push({ kind: 'shrink-font-to-container', objectId: obj.id, size: nextSize });
        }

        // Keep text horizontally inside its enclosing container
        box = bboxOf(obj, measure);
        if (box.x < c.x + padX * 0.5) {
          obj.x += (c.x + padX * 0.5) - box.x;
          fixes.push({ kind: 'nudge-inside-container-x', objectId: obj.id });
        } else if (box.x + box.w > c.x + c.w - padX * 0.5) {
          obj.x -= (box.x + box.w) - (c.x + c.w - padX * 0.5);
          fixes.push({ kind: 'nudge-inside-container-x', objectId: obj.id });
        }
      }
    }
  }

  // 2. Canvas Boundary Clamping (fixes TEXT_OUTSIDE_CANVAS &TEXT_WORD_OVERFLOW on canvas)
  if (opts.clampCanvas !== false) {
    const maxCanvasTextW = Math.max(32, W - safeMargin * 2);
    for (const { obj } of textEntries) {
      let guard = 0;
      while (guard < 10) {
        guard += 1;
        const lay = layoutText(measure, obj);
        if (!lay.overflowWords.length && lay.contentWidth <= maxCanvasTextW) break;
        if (!obj.maxWidth || obj.maxWidth > maxCanvasTextW) {
          obj.maxWidth = maxCanvasTextW;
          fixes.push({ kind: 'clamp-canvas-maxWidth', objectId: obj.id, maxWidth: obj.maxWidth });
          const recheck = layoutText(measure, obj);
          if (!recheck.overflowWords.length) break;
        }
        if (obj.font.size <= minFontSize) break;
        const nextSize = Math.max(minFontSize, Math.floor(obj.font.size * 0.88));
        if (nextSize === obj.font.size) break;
        obj.font = normalizeFont(Object.assign({}, obj.font, { size: nextSize }));
        fixes.push({ kind: 'shrink-overflow-word', objectId: obj.id, size: nextSize });
      }

      const box = bboxOf(obj, measure);
      let dx = 0;
      let dy = 0;
      if (box.x < safeMargin) dx = safeMargin - box.x;
      else if (box.x + box.w > W - safeMargin) dx = (W - safeMargin) - (box.x + box.w);
      if (box.y < safeMargin) dy = safeMargin - box.y;
      else if (box.y + box.h > H - safeMargin) dy = (H - safeMargin) - (box.y + box.h);
      if (Math.abs(dx) >= 1 || Math.abs(dy) >= 1) {
        obj.x = Math.round((obj.x + dx) * 10) / 10;
        obj.y = Math.round((obj.y + dy) * 10) / 10;
        fixes.push({ kind: 'clamp-inside-canvas', objectId: obj.id, dx: Math.round(dx), dy: Math.round(dy) });
      }
    }
  }

  // 3. Pairwise Text Anti-Collision (fixes TEXT_OVERLAP)
  if (opts.resolveOverlaps !== false && textEntries.length >= 2) {
    const minGap = Math.max(4, Math.round(6 * scaleFactor));
    for (let pass = 0; pass < 8; pass += 1) {
      let movedInPass = false;
      const measured = textEntries.map((e) => ({ obj: e.obj, box: bboxOf(e.obj, measure) }))
        .sort((a, b) => a.box.y - b.box.y || a.box.x - b.box.x);

      for (let i = 0; i < measured.length; i += 1) {
        for (let j = i + 1; j < measured.length; j += 1) {
          const A = measured[i];
          const B = measured[j];
          if (sameStructuredGroup(A.obj.name, B.obj.name)) continue;
          const area = overlapArea(A.box, B.box);
          if (area <= 0) continue;
          const smaller = Math.min(A.box.w * A.box.h, B.box.w * B.box.h) || 1;
          if (area / smaller <= 0.08) continue;

          const overlapX = Math.min(A.box.x + A.box.w, B.box.x + B.box.w) - Math.max(A.box.x, B.box.x);
          const overlapY = Math.min(A.box.y + A.box.h, B.box.y + B.box.h) - Math.max(A.box.y, B.box.y);

          // Same horizontal row (e.g. math operator & result side by side) -> separate horizontally if faster
          const sameLine = Math.abs((A.box.y + A.box.h / 2) - (B.box.y + B.box.h / 2)) < Math.min(A.box.h, B.box.h) * 0.45;
          if (sameLine && overlapX < overlapY * 1.8 && A.box.w + B.box.w + minGap * 3 < W - safeMargin * 2) {
            const shiftX = Math.ceil(overlapX / 2 + minGap);
            const aLeft = (A.box.x + A.box.w / 2) <= (B.box.x + B.box.w / 2);
            A.obj.x += aLeft ? -shiftX : shiftX;
            B.obj.x += aLeft ? shiftX : -shiftX;
            A.box = bboxOf(A.obj, measure);
            B.box = bboxOf(B.obj, measure);
            fixes.push({ kind: 'separate-horizontal-overlap', objects: [A.obj.id, B.obj.id], shiftX });
            movedInPass = true;
          } else {
            const pushDown = Math.ceil((A.box.y + A.box.h + minGap) - B.box.y);
            if (pushDown > 0) {
              if (B.box.y + B.box.h + pushDown <= H - safeMargin) {
                B.obj.y += pushDown;
                B.box = bboxOf(B.obj, measure);
                fixes.push({ kind: 'push-down-overlap', objects: [A.obj.id, B.obj.id], dy: pushDown });
                movedInPass = true;
              } else if (A.box.y - pushDown >= safeMargin) {
                A.obj.y -= pushDown;
                A.box = bboxOf(A.obj, measure);
                fixes.push({ kind: 'pull-up-overlap', objects: [A.obj.id, B.obj.id], dy: -pushDown });
                movedInPass = true;
              } else if (B.obj.font.size > minFontSize) {
                B.obj.font = normalizeFont(Object.assign({}, B.obj.font, { size: Math.max(minFontSize, Math.floor(B.obj.font.size * 0.88)) }));
                B.box = bboxOf(B.obj, measure);
                fixes.push({ kind: 'shrink-for-overlap', objectId: B.obj.id, size: B.obj.font.size });
                movedInPass = true;
              }
            }
          }
        }
      }
      if (!movedInPass) break;
    }
  }

  // 4. WCAG Contrast Auto-Repair (fixes LOW_CONTRAST)
  if (opts.fixContrast !== false && textEntries.length > 0) {
    const noText = Object.assign({}, doc, {
      layers: doc.layers.map((l) => Object.assign({}, l, { objects: (l.objects || []).filter((o) => o.type !== 'text') })),
    });
    const bgRender = renderToCanvas(noText, { images: images || {}, applyAnimation: false });
    const pixels = bgRender.ctx.getImageData(0, 0, W, H).data;

    for (const { obj } of textEntries) {
      if (typeof obj.fill !== 'string') continue;
      const fill = hexToRgb(obj.fill);
      if (!fill) continue;
      const box = bboxOf(obj, measure);
      const x0 = Math.max(0, Math.floor(box.x));
      const y0 = Math.max(0, Math.floor(box.y));
      const x1 = Math.min(W - 1, Math.ceil(box.x + box.w));
      const y1 = Math.min(H - 1, Math.ceil(box.y + box.h));
      if (x1 <= x0 || y1 <= y0) continue;
      const samples = [];
      const step = Math.max(1, Math.floor(Math.sqrt(((x1 - x0) * (y1 - y0)) / 500)));
      for (let y = y0; y <= y1; y += step) {
        for (let x = x0; x <= x1; x += step) {
          const idx = (y * W + x) * 4;
          samples.push(luminance(pixels[idx], pixels[idx + 1], pixels[idx + 2]));
        }
      }
      if (samples.length < 8) continue;
      samples.sort((a, b) => a - b);
      const bgL = samples[Math.floor(samples.length / 2)];
      const textL = luminance(fill.r, fill.g, fill.b);
      const ratio = contrastRatio(textL, bgL);
      const large = Number((obj.font || {}).size || 0) >= 24 || (Number((obj.font || {}).size || 0) >= 18.5 && Number((obj.font || {}).weight || 400) >= 700);
      const minRequired = large ? 3.0 : 4.5;
      if (ratio < minRequired) {
        // Move RGB smoothly toward dark ink (#0f172a) if bg is bright, or light ink (#f8fafc) if bg is dark
        const target = bgL > 0.42 ? { r: 15, g: 23, b: 42 } : { r: 248, g: 250, b: 252 };
        let bestHex = toHex(target.r, target.g, target.b);
        for (let t = 0.2; t <= 1.001; t += 0.1) {
          const r = Math.round(fill.r + (target.r - fill.r) * Math.min(1, t));
          const g = Math.round(fill.g + (target.g - fill.g) * Math.min(1, t));
          const b = Math.round(fill.b + (target.b - fill.b) * Math.min(1, t));
          if (contrastRatio(luminance(r, g, b), bgL) >= minRequired + 0.25) {
            bestHex = toHex(r, g, b);
            break;
          }
        }
        obj.fill = bestHex;
        fixes.push({ kind: 'boost-text-contrast', objectId: obj.id, previousRatio: Number(ratio.toFixed(2)), fill: bestHex });
      }
    }
  }

  return {
    fixedCount: fixes.length,
    fixes,
  };
}

module.exports = { solveDocumentLayout };
