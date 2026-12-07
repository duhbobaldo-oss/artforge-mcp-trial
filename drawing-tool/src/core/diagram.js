'use strict';

/**
 * Educational, Mathematical & Geometric Diagram Engine (ArtForge v2.0).
 *
 * Produces pure, collision-free vector primitives (rect, ellipse, line, polygon, path, text)
 * for four structured diagram families:
 *   1. `grid`     : Numbered matrices/squares (e.g. DNG-DZLE-geometry), headers, cell highlights,
 *                   geometric angle arcs/markers, and edge-clipped sequence paths with arrows.
 *   2. `geometry` : Explicit geometric figures (points, segments, polygons, angle arcs + degree labels,
 *                   right-angle markers, coordinate axes).
 *   3. `cards`    : Modular N-column educational step/lesson cards with centered semantic top-pill tabs,
 *                   icons/badges, subtle dividers, and auto-fitted RTL/LTR copy.
 *   4. `flowchart`: Layered nodes (start, process, decision, equation) + non-overlapping connectors.
 */

const { assert } = require('./errors');
const { normalizeFont, fontString, measureLine, wrapLine, isRtlText } = require('./text');

const DEFAULT_PILL_COLORS = [
  '#f5c242', '#f27348', '#63b353', '#4ac0d5', '#3373ae', '#8d68ae', '#e92e8b', '#8e7766', '#14b8a6',
];

const round = (v) => Math.round(Number(v) * 100) / 100;

function fitTextSize(measure, text, baseFont, maxW, maxH, minSize) {
  let size = baseFont.size;
  const floor = minSize || 11;
  const rtl = isRtlText(String(text || ''));
  while (size > floor) {
    const f = normalizeFont(Object.assign({}, baseFont, { size }));
    measure.font = fontString(f);
    const lines = [];
    const overflow = [];
    for (const raw of String(text || '').split('\n')) {
      for (const w of wrapLine(measure, raw, maxW, rtl, overflow)) lines.push(w);
    }
    const h = lines.length * f.size * f.lineHeight;
    const widest = Math.max(0, ...lines.map((l) => measureLine(measure, l, rtl)));
    if (!overflow.length && widest <= maxW + 1 && (!maxH || h <= maxH + 1)) return { font: f, lines, height: h };
    size = Math.max(floor, Math.floor(size * 0.88));
    if (size === f.size) break;
  }
  const finalFont = normalizeFont(Object.assign({}, baseFont, { size }));
  measure.font = fontString(finalFont);
  const lines = [];
  for (const raw of String(text || '').split('\n')) {
    for (const w of wrapLine(measure, raw, maxW, rtl, [])) lines.push(w);
  }
  return { font: finalFont, lines, height: Math.max(finalFont.size * finalFont.lineHeight, lines.length * finalFont.size * finalFont.lineHeight) };
}

/** Clip segment P1->P2 outside circles/boxes of radius `pad` around endpoints so arrows never cross cell numbers. */
function shortenSegment(x1, y1, x2, y2, startTrim, endTrim) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len <= (startTrim + endTrim + 4)) return { x1: round(x1), y1: round(y1), x2: round(x2), y2: round(y2) };
  const ux = dx / len;
  const uy = dy / len;
  return {
    x1: round(x1 + ux * startTrim),
    y1: round(y1 + uy * startTrim),
    x2: round(x2 - ux * endTrim),
    y2: round(y2 - uy * endTrim),
  };
}

/** Build SVG-like cubic/line path segments for a circular angle arc from startDeg to endDeg. */
function angleArcObject(cx, cy, radius, startDeg, endDeg, options) {
  const opts = options || {};
  const objs = [];
  const a0 = (Number(startDeg) * Math.PI) / 180;
  const a1 = (Number(endDeg) * Math.PI) / 180;
  if (opts.rightAngle || Math.abs(Math.abs(endDeg - startDeg) - 90) < 0.5 && opts.rightAngle !== false) {
    const s = radius * 0.65;
    const ux0 = Math.cos(a0) * s; const uy0 = Math.sin(a0) * s;
    const ux1 = Math.cos(a1) * s; const uy1 = Math.sin(a1) * s;
    objs.push({
      type: 'polygon',
      name: `${opts.prefix || 'diagram'}:angle-right`,
      points: [
        { x: round(cx + ux0), y: round(cy + uy0) },
        { x: round(cx + ux0 + ux1), y: round(cy + uy0 + uy1) },
        { x: round(cx + ux1), y: round(cy + uy1) },
      ],
      closed: false,
      fill: null,
      stroke: opts.color || '#d97706',
      strokeWidth: opts.strokeWidth || 2,
    });
  } else {
    const steps = Math.max(8, Math.ceil(Math.abs(endDeg - startDeg) / 10));
    const segments = [];
    for (let i = 0; i <= steps; i += 1) {
      const t = a0 + ((a1 - a0) * i) / steps;
      segments.push({ op: i === 0 ? 'M' : 'L', x: round(cx + Math.cos(t) * radius), y: round(cy + Math.sin(t) * radius) });
    }
    objs.push({
      type: 'path',
      name: `${opts.prefix || 'diagram'}:angle-arc`,
      segments,
      closed: false,
      fill: opts.fill || null,
      stroke: opts.color || '#d97706',
      strokeWidth: opts.strokeWidth || 2.2,
    });
  }

  if (opts.label) {
    const mid = (a0 + a1) / 2;
    const labelDist = radius + (opts.labelOffset || Math.max(16, radius * 0.55));
    const lx = round(cx + Math.cos(mid) * labelDist);
    const ly = round(cy + Math.sin(mid) * labelDist - (opts.fontSize || 16) * 0.55);
    objs.push({
      type: 'text',
      name: `${opts.prefix || 'diagram'}:angle-label`,
      x: lx,
      y: ly,
      text: String(opts.label),
      align: 'center',
      rtl: isRtlText(String(opts.label)),
      font: normalizeFont({ family: opts.fontFamily || 'Tajawal', size: opts.fontSize || 16, weight: 700, lineHeight: 1.15 }),
      fill: opts.labelColor || opts.color || '#b45309',
    });
  }
  return objs;
}

function layoutGridDiagram(measure, spec, box, prefix) {
  const objects = [];
  const rawCellsInput = Array.isArray(spec.cells) ? spec.cells : [];
  let cellsInput = rawCellsInput;
  if (rawCellsInput.length > 0 && !Array.isArray(rawCellsInput[0]) && typeof rawCellsInput[0] === 'object' && rawCellsInput[0] !== null) {
    const grid2d = [];
    for (const item of rawCellsInput) {
      const r = Math.max(0, Number(item.row) || 0);
      const c = Math.max(0, Number(item.col) || 0);
      if (!grid2d[r]) grid2d[r] = [];
      const text = item.text !== undefined ? item.text : (item.label !== undefined ? (item.sublabel ? `${item.label}\n${item.sublabel}` : String(item.label)) : '');
      grid2d[r][c] = Object.assign({}, item, { text });
    }
    cellsInput = grid2d;
  }
  const rows = Math.max(1, Number(spec.rows) || cellsInput.length || 3);
  const cols = Math.max(1, Number(spec.cols) || (Array.isArray(cellsInput[0]) ? cellsInput[0].length : 3));
  const gap = spec.gap === undefined ? Math.round(Math.min(box.w, box.h) * 0.018) : Number(spec.gap);
  const headerH = spec.title ? Math.round(Math.min(box.h * 0.12, 72)) : 0;
  const colHeaders = Array.isArray(spec.colHeaders) ? spec.colHeaders : [];
  const rowHeaders = Array.isArray(spec.rowHeaders) ? spec.rowHeaders : [];
  const topBand = headerH + (colHeaders.length ? 38 : 0);
  const sideBand = rowHeaders.length ? 64 : 0;

  if (spec.title) {
    const fitted = fitTextSize(measure, spec.title, { family: spec.fontFamily || 'Amiri', size: Math.round(headerH * 0.55), weight: 700, lineHeight: 1.2 }, box.w, headerH, 16);
    objects.push({
      type: 'text',
      name: `${prefix}:title`,
      x: round(box.x + box.w / 2),
      y: round(box.y),
      text: String(spec.title),
      align: 'center',
      rtl: isRtlText(String(spec.title)),
      maxWidth: round(box.w),
      font: fitted.font,
      fill: spec.titleColor || '#0f172a',
    });
  }

  const availW = Math.max(40, box.w - sideBand);
  const availH = Math.max(40, box.h - topBand);
  const square = spec.squareCells !== false;
  let cellW = (availW - gap * (cols - 1)) / cols;
  let cellH = (availH - gap * (rows - 1)) / rows;
  if (square) {
    const side = Math.min(cellW, cellH);
    cellW = side;
    cellH = side;
  }
  const gridW = cellW * cols + gap * (cols - 1);
  const gridH = cellH * rows + gap * (rows - 1);
  const startX = box.x + sideBand + (availW - gridW) / 2;
  const startY = box.y + topBand + (availH - gridH) / 2;

  const centerOf = (r, c) => ({
    x: startX + c * (cellW + gap) + cellW / 2,
    y: startY + r * (cellH + gap) + cellH / 2,
  });

  if (colHeaders.length) {
    colHeaders.slice(0, cols).forEach((label, c) => {
      objects.push({
        type: 'text',
        name: `${prefix}:colHeader:${c}`,
        x: round(startX + c * (cellW + gap) + cellW / 2),
        y: round(startY - 30),
        text: String(label),
        align: 'center',
        font: normalizeFont({ family: spec.fontFamily || 'Tajawal', size: Math.min(20, Math.max(13, Math.round(cellW * 0.24))), weight: 700 }),
        fill: spec.headerColor || '#334155',
      });
    });
  }
  if (rowHeaders.length) {
    rowHeaders.slice(0, rows).forEach((label, r) => {
      objects.push({
        type: 'text',
        name: `${prefix}:rowHeader:${r}`,
        x: round(startX - 14),
        y: round(startY + r * (cellH + gap) + cellH / 2 - 10),
        text: String(label),
        align: 'right',
        font: normalizeFont({ family: spec.fontFamily || 'Tajawal', size: Math.min(20, Math.max(13, Math.round(cellH * 0.24))), weight: 700 }),
        fill: spec.headerColor || '#334155',
      });
    });
  }

  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const rawCell = (cellsInput[r] && cellsInput[r][c] !== undefined)
        ? cellsInput[r][c]
        : (spec.autoNumber ? r * cols + c + 1 : '');
      const cell = (rawCell && typeof rawCell === 'object') ? rawCell : { text: String(rawCell) };
      const cx = startX + c * (cellW + gap);
      const cy = startY + r * (cellH + gap);
      objects.push({
        type: 'rect',
        name: `${prefix}:cell:${r}_${c}`,
        x: round(cx),
        y: round(cy),
        w: round(cellW),
        h: round(cellH),
        radius: spec.cellRadius === undefined ? Math.min(10, Math.round(cellW * 0.1)) : Number(spec.cellRadius),
        fill: cell.fill || (cell.highlight ? '#fef3c7' : (spec.cellFill || '#ffffff')),
        stroke: cell.stroke || (cell.highlight ? '#d97706' : (spec.cellStroke || '#1e293b')),
        strokeWidth: cell.strokeWidth || (cell.highlight ? 2.5 : (spec.cellStrokeWidth || 2)),
      });
      if (cell.text !== undefined && String(cell.text).trim() !== '') {
        const pad = Math.max(8, cellW * 0.18);
        const targetSize = Math.min(42, Math.max(14, Math.round(Math.min(cellW, cellH) * 0.34)));
        const fitted = fitTextSize(measure, cell.text, { family: spec.fontFamily || 'Tajawal', size: targetSize, weight: cell.bold === false ? 500 : 700, lineHeight: 1.15 }, cellW - pad * 2, cellH - pad * 2, 11);
        objects.push({
          type: 'text',
          name: `${prefix}:cellText:${r}_${c}`,
          x: round(cx + cellW / 2),
          y: round(cy + (cellH - fitted.height) / 2),
          text: String(cell.text),
          align: 'center',
          rtl: isRtlText(String(cell.text)),
          maxWidth: round(cellW - pad * 2),
          font: fitted.font,
          fill: cell.textColor || spec.cellTextColor || '#0f172a',
        });
      }
    }
  }

  // Angles overlaid on grid vertices or explicit coordinates
  for (const [idx, ang] of (spec.angles || []).entries()) {
    let vx; let vy;
    const cellRef = Array.isArray(ang.cell) ? ang.cell : (Array.isArray(ang.vertex) ? ang.vertex : null);
    if (cellRef) {
      const p = centerOf(Number(cellRef[0]) || 0, Number(cellRef[1]) || 0);
      vx = p.x; vy = p.y;
    } else if (Array.isArray(ang.corner)) {
      const [r, c] = ang.corner;
      vx = startX + Number(c) * (cellW + gap) - (c > 0 ? gap / 2 : 0);
      vy = startY + Number(r) * (cellH + gap) - (r > 0 ? gap / 2 : 0);
    } else {
      vx = Number(ang.x || startX); vy = Number(ang.y || startY);
    }
    let fromDeg = ang.fromDeg;
    let toDeg = ang.toDeg;
    if (fromDeg === undefined && Array.isArray(ang.from)) {
      const pf = centerOf(Number(ang.from[0]) || 0, Number(ang.from[1]) || 0);
      fromDeg = (Math.atan2(pf.y - vy, pf.x - vx) * 180) / Math.PI;
    }
    if (toDeg === undefined && Array.isArray(ang.to)) {
      const pt = centerOf(Number(ang.to[0]) || 0, Number(ang.to[1]) || 0);
      toDeg = (Math.atan2(pt.y - vy, pt.x - vx) * 180) / Math.PI;
    }
    const radius = Number(ang.radius) || Math.max(26, Math.min(cellW, cellH) * 0.44);
    if (ang.rays) {
      for (const deg of [fromDeg || 0, toDeg || 90]) {
        const rad = (Number(deg) * Math.PI) / 180;
        const rayLen = Number(ang.rayLength) || Math.min(cellW, cellH) * 0.9;
        objects.push({
          type: 'line',
          name: `${prefix}:angleRay:${idx}`,
          x1: round(vx), y1: round(vy),
          x2: round(vx + Math.cos(rad) * rayLen), y2: round(vy + Math.sin(rad) * rayLen),
          stroke: ang.color || '#0284c7',
          strokeWidth: 2,
          dash: ang.dashed ? [6, 4] : undefined,
        });
      }
    }
    objects.push(...angleArcObject(vx, vy, radius, fromDeg ?? 0, toDeg ?? 90, {
      prefix: `${prefix}:angle:${idx}`,
      color: ang.color || '#dc2626',
      label: ang.label,
      rightAngle: ang.rightAngle,
      labelOffset: cellRef ? Math.round(Math.max(cellW, cellH) * 0.26) : undefined,
      fontSize: Math.max(13, Math.round(Math.min(cellW, cellH) * 0.16)),
    }));
  }

  // Sequences / paths connecting grid cells without crossing cell numbers
  for (const [sIdx, seq] of (spec.sequences || []).entries()) {
    const pts = (seq.cells || seq.path || []).map(([r, c]) => centerOf(Number(r), Number(c)));
    const trim = Math.min(cellW, cellH) * 0.34;
    for (let k = 0; k < pts.length - 1; k += 1) {
      const seg = shortenSegment(pts[k].x, pts[k].y, pts[k + 1].x, pts[k + 1].y, trim, trim);
      objects.push({
        type: 'line',
        name: `${prefix}:seq:${sIdx}:${k}`,
        x1: seg.x1, y1: seg.y1, x2: seg.x2, y2: seg.y2,
        stroke: seq.color || '#2563eb',
        strokeWidth: seq.strokeWidth || 3,
        arrow: seq.arrow === false ? 'none' : 'end',
        arrowSize: seq.arrowSize || 11,
        dash: seq.dashed ? [8, 6] : undefined,
      });
    }
    if (seq.label && pts.length) {
      objects.push({
        type: 'text',
        name: `${prefix}:seqLabel:${sIdx}`,
        x: round(startX + gridW / 2),
        y: round(startY + gridH + 14 + sIdx * 26),
        text: String(seq.label),
        align: 'center',
        rtl: isRtlText(String(seq.label)),
        font: normalizeFont({ family: spec.fontFamily || 'Tajawal', size: 18, weight: 700 }),
        fill: seq.color || '#1d4ed8',
      });
    }
  }

  return objects;
}

function layoutCardsDiagram(measure, spec, box, prefix) {
  const objects = [];
  const items = Array.isArray(spec.items) ? spec.items : [];
  assert(items.length > 0, 'INVALID_DIAGRAM', 'cards diagram requires a non-empty items array');
  const cols = Math.max(1, Math.min(4, Number(spec.cols) || (items.length <= 4 ? 2 : 3)));
  const rows = Math.ceil(items.length / cols);
  const rtl = spec.rtl === undefined ? items.some((it) => isRtlText(`${it.title || ''} ${it.body || ''}`)) : Boolean(spec.rtl);
  const headerH = spec.title ? Math.round(Math.min(box.h * 0.13, 84)) : 0;

  if (spec.title) {
    const fitted = fitTextSize(measure, spec.title, { family: spec.headlineFont || 'Amiri', size: Math.round(headerH * 0.56), weight: 700, lineHeight: 1.2 }, box.w, headerH, 18);
    objects.push({
      type: 'text',
      name: `${prefix}:title`,
      x: round(box.x + box.w / 2),
      y: round(box.y),
      text: String(spec.title),
      align: 'center',
      rtl: isRtlText(String(spec.title)),
      maxWidth: round(box.w),
      font: fitted.font,
      fill: spec.titleColor || '#0f172a',
    });
  }

  const gutterX = Math.round(Math.max(16, box.w * 0.028));
  const gutterY = Math.round(Math.max(22, box.h * 0.036));
  const topY = box.y + headerH + (headerH ? 14 : 8);
  const availH = Math.max(120, box.h - (topY - box.y));
  const cardW = (box.w - gutterX * (cols - 1)) / cols;
  const pillH = Math.max(16, Math.min(28, Math.round(availH / rows * 0.1)));
  const cardH = (availH - gutterY * (rows - 1)) / rows - pillH * 0.5;

  items.forEach((item, idx) => {
    const r = Math.floor(idx / cols);
    const rawCol = idx % cols;
    const c = rtl ? (cols - 1 - rawCol) : rawCol;
    const cx = box.x + c * (cardW + gutterX);
    const cy = topY + r * (cardH + pillH * 0.5 + gutterY) + pillH * 0.5;
    const accent = item.color || DEFAULT_PILL_COLORS[idx % DEFAULT_PILL_COLORS.length];
    const padX = Math.max(14, Math.round(cardW * 0.085));
    const padY = Math.max(14, Math.round(cardH * 0.1));

    // Elevated card body
    objects.push({
      type: 'rect',
      name: `${prefix}:card:${idx}:bg`,
      x: round(cx),
      y: round(cy),
      w: round(cardW),
      h: round(cardH),
      radius: spec.cardRadius || 22,
      fill: spec.cardFill || '#f8fafc',
      stroke: 'rgba(148,163,184,0.28)',
      strokeWidth: 1.5,
      shadow: { color: 'rgba(15,23,42,0.12)', blur: 24, offsetX: 0, offsetY: 10 },
    });

    // Top centered colored capsule pill (inspired by واجهات شرح ودروس)
    const pillW = Math.round(cardW * 0.52);
    const pillX = cx + (cardW - pillW) / 2;
    const pillY = cy - pillH * 0.48;
    objects.push({
      type: 'rect',
      name: `${prefix}:card:${idx}:pill`,
      x: round(pillX),
      y: round(pillY),
      w: round(pillW),
      h: round(pillH),
      radius: Math.round(pillH / 2),
      fill: accent,
      shadow: { color: 'rgba(15,23,42,0.18)', blur: 8, offsetX: 0, offsetY: 3 },
    });

    if (item.pill) {
      const pf = fitTextSize(measure, item.pill, { family: 'Tajawal', size: Math.max(11, Math.round(pillH * 0.58)), weight: 700, lineHeight: 1.1 }, pillW - 12, pillH, 10);
      objects.push({
        type: 'text',
        name: `${prefix}:card:${idx}:pillText`,
        x: round(pillX + pillW / 2),
        y: round(pillY + (pillH - pf.height) / 2),
        text: String(item.pill),
        align: 'center',
        rtl: isRtlText(String(item.pill)),
        maxWidth: round(pillW - 10),
        font: pf.font,
        fill: '#ffffff',
      });
    }

    // Badge circle with number/symbol on opposite side of title
    const badgeR = Math.max(14, Math.min(22, Math.round(Math.min(cardW, cardH) * 0.095)));
    const headY = cy + pillH * 0.45 + padY * 0.55;
    const badgeCx = rtl ? (cx + padX + badgeR) : (cx + cardW - padX - badgeR);
    const badgeCy = headY + badgeR * 0.85;
    objects.push({
      type: 'ellipse',
      name: `${prefix}:card:${idx}:badge`,
      x: round(badgeCx - badgeR),
      y: round(badgeCy - badgeR),
      w: round(badgeR * 2),
      h: round(badgeR * 2),
      fill: null,
      stroke: accent,
      strokeWidth: 2,
    });
    const badgeText = item.badge !== undefined ? String(item.badge) : String(idx + 1).padStart(2, '0');
    objects.push({
      type: 'text',
      name: `${prefix}:card:${idx}:badgeText`,
      x: round(badgeCx),
      y: round(badgeCy - badgeR * 0.52),
      text: badgeText,
      align: 'center',
      font: normalizeFont({ family: 'Tajawal', size: Math.max(11, Math.round(badgeR * 0.92)), weight: 700, lineHeight: 1.1 }),
      fill: accent,
    });

    // Card Headline
    const titleMaxW = Math.max(40, cardW - padX * 2 - badgeR * 2.6);
    const titleHBudget = Math.max(24, cardH * 0.24);
    const tf = fitTextSize(measure, item.title || `#${idx + 1}`, { family: spec.fontFamily || 'Tajawal', size: Math.min(28, Math.max(15, Math.round(cardW * 0.085))), weight: 700, lineHeight: 1.22 }, titleMaxW, titleHBudget, 12);
    const titleX = rtl ? (cx + cardW - padX) : (cx + padX);
    objects.push({
      type: 'text',
      name: `${prefix}:card:${idx}:title`,
      x: round(titleX),
      y: round(headY),
      text: String(item.title || `#${idx + 1}`),
      align: rtl ? 'right' : 'left',
      rtl,
      maxWidth: round(titleMaxW),
      font: tf.font,
      fill: accent,
    });

    // Subtle divider line
    const divY = Math.max(headY + tf.height + 10, badgeCy + badgeR + 8);
    objects.push({
      type: 'line',
      name: `${prefix}:card:${idx}:divider`,
      x1: round(cx + padX),
      y1: round(divY),
      x2: round(cx + cardW - padX),
      y2: round(divY),
      stroke: 'rgba(100,116,139,0.28)',
      strokeWidth: 1.2,
    });

    // Card Body
    if (item.body) {
      const bodyY = divY + 10;
      const bodyMaxH = Math.max(24, (cy + cardH - padY * 0.8) - bodyY);
      const bodyMaxW = Math.max(40, cardW - padX * 2);
      const bf = fitTextSize(measure, item.body, { family: spec.fontFamily || 'Tajawal', size: Math.min(21, Math.max(13, Math.round(cardW * 0.062))), weight: 400, lineHeight: 1.42 }, bodyMaxW, bodyMaxH, 11);
      objects.push({
        type: 'text',
        name: `${prefix}:card:${idx}:body`,
        x: round(titleX),
        y: round(bodyY),
        text: String(item.body),
        align: rtl ? 'right' : 'left',
        rtl: isRtlText(String(item.body)) || rtl,
        maxWidth: round(bodyMaxW),
        font: bf.font,
        fill: spec.bodyColor || '#475569',
      });
    }
  });

  return objects;
}

function layoutFlowchartDiagram(measure, spec, box, prefix) {
  const objects = [];
  const nodes = Array.isArray(spec.nodes) ? spec.nodes : [];
  const edges = Array.isArray(spec.edges) ? spec.edges : [];
  assert(nodes.length > 0, 'INVALID_DIAGRAM', 'flowchart diagram requires a non-empty nodes array');

  const headerH = spec.title ? Math.round(Math.min(box.h * 0.12, 76)) : 0;
  if (spec.title) {
    const tf = fitTextSize(measure, spec.title, { family: 'Amiri', size: Math.round(headerH * 0.56), weight: 700, lineHeight: 1.2 }, box.w, headerH, 16);
    objects.push({
      type: 'text', name: `${prefix}:title`, x: round(box.x + box.w / 2), y: round(box.y),
      text: String(spec.title), align: 'center', rtl: isRtlText(String(spec.title)), maxWidth: round(box.w), font: tf.font, fill: spec.titleColor || '#0f172a',
    });
  }

  // Assign topological layers if row/col not explicitly set
  const byId = new Map();
  const indeg = new Map();
  const adj = new Map();
  nodes.forEach((n, idx) => {
    const id = String(n.id || `n${idx}`);
    byId.set(id, Object.assign({ id }, n));
    indeg.set(id, 0);
    adj.set(id, []);
  });
  for (const e of edges) {
    if (byId.has(String(e.from)) && byId.has(String(e.to))) {
      adj.get(String(e.from)).push(String(e.to));
      indeg.set(String(e.to), (indeg.get(String(e.to)) || 0) + 1);
    }
  }
  const depth = new Map();
  const queue = [...byId.keys()].filter((k) => indeg.get(k) === 0);
  if (!queue.length && byId.size) queue.push([...byId.keys()][0]);
  queue.forEach((k) => depth.set(k, 0));
  while (queue.length) {
    const u = queue.shift();
    for (const v of adj.get(u) || []) {
      const nextD = Math.min(nodes.length, (depth.get(u) || 0) + 1);
      if (!depth.has(v) || depth.get(v) < nextD) {
        depth.set(v, nextD);
        queue.push(v);
      }
    }
  }
  const layers = new Map();
  for (const [id, node] of byId.entries()) {
    const r = node.row !== undefined ? Number(node.row) : (depth.get(id) ?? 0);
    if (!layers.has(r)) layers.set(r, []);
    layers.get(r).push(node);
  }
  const sortedRows = [...layers.keys()].sort((a, b) => a - b);
  const rowCount = Math.max(1, sortedRows.length);
  const maxCols = Math.max(1, ...sortedRows.map((r) => layers.get(r).length));

  const topY = box.y + headerH + (headerH ? 16 : 0);
  const availH = Math.max(80, box.h - (topY - box.y));
  const horizontal = spec.direction === 'LR' || spec.direction === 'RL';
  const rtlFlow = spec.direction === 'RL';

  const slotW = horizontal ? availH / maxCols : box.w / maxCols;
  const slotH = horizontal ? box.w / rowCount : availH / rowCount;
  const nodeW = Math.min(horizontal ? slotH * 0.72 : slotW * 0.78, 320);
  const nodeH = Math.min(horizontal ? slotW * 0.68 : slotH * 0.62, 130);

  const placed = new Map();
  sortedRows.forEach((rKey, rIdx) => {
    const group = layers.get(rKey);
    group.forEach((node, cIdx) => {
      const colIndex = node.col !== undefined ? Number(node.col) : cIdx;
      const totalInLayer = node.col !== undefined ? maxCols : group.length;
      let cx; let cy;
      if (horizontal) {
        const layerIdx = rtlFlow ? (rowCount - 1 - rIdx) : rIdx;
        cx = box.x + (layerIdx + 0.5) * (box.w / rowCount);
        cy = topY + (colIndex + 0.5) * (availH / totalInLayer);
      } else {
        cx = box.x + (colIndex + 0.5) * (box.w / totalInLayer);
        cy = topY + (rIdx + 0.5) * (availH / rowCount);
      }
      const x = cx - nodeW / 2;
      const y = cy - nodeH / 2;
      placed.set(node.id, { x, y, w: nodeW, h: nodeH, cx, cy, node });

      const accent = node.color || DEFAULT_PILL_COLORS[(rIdx * 3 + cIdx) % DEFAULT_PILL_COLORS.length];
      if (node.kind === 'decision') {
        objects.push({
          type: 'polygon',
          name: `${prefix}:node:${node.id}`,
          points: [
            { x: round(cx), y: round(y) },
            { x: round(x + nodeW), y: round(cy) },
            { x: round(cx), y: round(y + nodeH) },
            { x: round(x), y: round(cy) },
          ],
          closed: true,
          fill: node.fill || '#fffbeb',
          stroke: accent,
          strokeWidth: 2.5,
        });
      } else {
        objects.push({
          type: 'rect',
          name: `${prefix}:node:${node.id}`,
          x: round(x),
          y: round(y),
          w: round(nodeW),
          h: round(nodeH),
          radius: node.kind === 'start' ? Math.round(nodeH / 2) : 16,
          fill: node.fill || '#ffffff',
          stroke: accent,
          strokeWidth: 2.5,
          shadow: { color: 'rgba(15,23,42,0.1)', blur: 16, offsetX: 0, offsetY: 6 },
        });
      }

      const labelText = node.sublabel ? `${node.label}\n${node.sublabel}` : String(node.label || node.id);
      const padX = node.kind === 'decision' ? nodeW * 0.24 : 16;
      const padY = node.kind === 'decision' ? nodeH * 0.24 : 12;
      const fitted = fitTextSize(measure, labelText, { family: 'Tajawal', size: Math.min(22, Math.max(13, Math.round(nodeH * 0.26))), weight: 700, lineHeight: 1.25 }, nodeW - padX * 2, nodeH - padY * 2, 11);
      objects.push({
        type: 'text',
        name: `${prefix}:nodeText:${node.id}`,
        x: round(cx),
        y: round(cy - fitted.height / 2),
        text: labelText,
        align: 'center',
        rtl: isRtlText(labelText),
        maxWidth: round(nodeW - padX * 2),
        font: fitted.font,
        fill: node.textColor || '#0f172a',
      });
    });
  });

  // Edges clipped accurately to node borders
  edges.forEach((edge, eIdx) => {
    const A = placed.get(String(edge.from));
    const B = placed.get(String(edge.to));
    if (!A || !B) return;
    const dx = B.cx - A.cx;
    const dy = B.cy - A.cy;
    let x1 = A.cx; let y1 = A.cy; let x2 = B.cx; let y2 = B.cy;
    if (Math.abs(dx) > Math.abs(dy)) {
      x1 = dx >= 0 ? A.x + A.w + 3 : A.x - 3;
      x2 = dx >= 0 ? B.x - 5 : B.x + B.w + 5;
    } else {
      y1 = dy >= 0 ? A.y + A.h + 3 : A.y - 3;
      y2 = dy >= 0 ? B.y - 5 : B.y + B.h + 5;
    }
    objects.push({
      type: 'line',
      name: `${prefix}:edge:${eIdx}`,
      x1: round(x1), y1: round(y1), x2: round(x2), y2: round(y2),
      stroke: edge.color || '#475569',
      strokeWidth: edge.strokeWidth || 2.5,
      arrow: 'end',
      arrowSize: 10,
      dash: edge.style === 'dashed' ? [7, 5] : undefined,
    });
    if (edge.label) {
      const mx = (x1 + x2) / 2;
      const my = (y1 + y2) / 2;
      objects.push({
        type: 'rect',
        name: `${prefix}:edgeBadge:${eIdx}`,
        x: round(mx - 34), y: round(my - 13), w: 68, h: 26, radius: 13,
        fill: '#f1f5f9', stroke: '#cbd5e1', strokeWidth: 1,
      });
      objects.push({
        type: 'text',
        name: `${prefix}:edgeLabel:${eIdx}`,
        x: round(mx), y: round(my - 8),
        text: String(edge.label), align: 'center', rtl: isRtlText(String(edge.label)),
        font: normalizeFont({ family: 'Tajawal', size: 13, weight: 700, lineHeight: 1.1 }),
        fill: '#334155',
      });
    }
  });

  return objects;
}

function layoutDiagram(measure, spec) {
  assert(spec && typeof spec === 'object', 'INVALID_DIAGRAM', 'diagram spec must be an object');
  const kind = String(spec.kind || (spec.items ? 'cards' : (spec.nodes ? 'flowchart' : 'grid'))).toLowerCase();
  assert(['grid', 'matrix', 'geometry', 'cards', 'flowchart', 'steps'].includes(kind), 'INVALID_DIAGRAM',
    'diagram.kind must be grid, matrix, geometry, cards, flowchart or steps', { received: spec.kind });
  const box = {
    x: Number(spec.x === undefined ? 60 : spec.x),
    y: Number(spec.y === undefined ? 60 : spec.y),
    w: Number(spec.width || spec.w || 960),
    h: Number(spec.height || spec.h || 960),
  };
  assert(box.w > 40 && box.h > 40, 'INVALID_DIAGRAM', 'diagram width and height must be > 40');
  const prefix = spec.name || 'diagram';

  let objects;
  if (kind === 'cards') objects = layoutCardsDiagram(measure, spec, box, prefix);
  else if (kind === 'flowchart' || kind === 'steps') objects = layoutFlowchartDiagram(measure, spec, box, prefix);
  else objects = layoutGridDiagram(measure, spec, box, prefix);

  return { kind, box, objects, warnings: [] };
}

module.exports = { layoutDiagram, angleArcObject, shortenSegment };
