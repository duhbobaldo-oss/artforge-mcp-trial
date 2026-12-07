'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createEngine } = require('../src/index');

test('v2.0: CSS font weights, named colors, SVG path d, and tuple polygons work seamlessly', async () => {
  const engine = createEngine();
  const created = await engine.run('document.create', { name: 'v2-flex-inputs', width: 800, height: 600, background: 'white' });
  const docId = created.data.documentId;

  const textRes = await engine.run('draw.text', {
    documentId: docId,
    text: 'DNG-DZLE Geometry',
    x: 40,
    y: 40,
    font: { family: 'Inter', size: 28, weight: 'bold' },
    fill: 'navy',
  });
  assert.equal(textRes.ok, true);

  const gradRes = await engine.run('draw.rect', {
    documentId: docId,
    x: 40,
    y: 120,
    w: 300,
    h: 120,
    fill: {
      type: 'gradient',
      gradientType: 'linear',
      angle: 135,
      stops: [
        { offset: '0%', color: 'royalblue' },
        { offset: '100%', color: 'gold' },
      ],
    },
  });
  assert.equal(gradRes.ok, true);

  const polyRes = await engine.run('draw.polygon', {
    documentId: docId,
    points: [[400, 120], [520, 180], [460, 280], [380, 240]],
    fill: 'emerald',
  });
  assert.equal(polyRes.ok, true);

  const pathRes = await engine.run('draw.path', {
    documentId: docId,
    d: 'M 40 300 L 220 300 Q 260 300 260 340 L 260 420 Z',
    fill: 'coral',
    stroke: 'black',
    strokeWidth: 2,
  });
  assert.equal(pathRes.ok, true);

  const exported = await engine.run('export.image', { documentId: docId, format: 'png' });
  assert.equal(exported.ok, true);
  assert.ok(exported.data.bytes > 1000);
});

test('v2.0: layout.diagram builds collision-free geometry grid with angles & sequences', async () => {
  const engine = createEngine();
  const created = await engine.run('document.create', { name: 'dng-dzle-v2', width: 1400, height: 900, background: '#f8fafc' });
  const docId = created.data.documentId;

  const diag = await engine.run('layout.diagram', {
    documentId: docId,
    kind: 'grid',
    x: 80,
    y: 110,
    w: 1240,
    h: 680,
    rows: 3,
    cols: 4,
    gap: 18,
    cells: [
      { row: 0, col: 0, label: '1', sublabel: 'DNG', fill: '#e0f2fe', stroke: '#0284c7' },
      { row: 0, col: 1, label: '2', sublabel: 'DZLE', fill: '#dbeafe', stroke: '#2563eb' },
      { row: 0, col: 2, label: '3', sublabel: 'Angle 45°', fill: '#ede9fe', stroke: '#7c3aed' },
      { row: 0, col: 3, label: '4', sublabel: 'Vector', fill: '#fce7f3', stroke: '#db2777' },
      { row: 1, col: 0, label: '5', sublabel: 'Sum = 15', fill: '#dcfce7', stroke: '#16a34a' },
      { row: 1, col: 1, label: '6', sublabel: 'Center', fill: '#fef3c7', stroke: '#d97706' },
      { row: 1, col: 2, label: '7', sublabel: 'Node', fill: '#ffedd5', stroke: '#ea580c' },
      { row: 1, col: 3, label: '8', sublabel: 'Edge', fill: '#fee2e2', stroke: '#dc2626' },
    ],
    angles: [{ from: [0, 0], vertex: [1, 1], to: [0, 2], label: '90°', color: '#7c3aed' }],
    sequences: [{ path: [[0, 0], [0, 1], [1, 1], [1, 2]], color: '#0f172a', label: 'Seq A' }],
  });
  assert.equal(diag.ok, true);
  assert.ok(diag.data.objectIds.length > 15);

  const qa = await engine.run('qa.check', { documentId: docId });
  assert.equal(qa.ok, true);
  assert.equal(qa.data.issues.length, 0);
});

test('v2.0: layout.solve repairs overlapping texts, canvas overflow, and low contrast', async () => {
  const engine = createEngine();
  const created = await engine.run('document.create', { name: 'overlap-repair', width: 600, height: 400, background: '#ffffff' });
  const docId = created.data.documentId;

  await engine.run('draw.text', { documentId: docId, text: 'First overlapping heading', x: 100, y: 100, font: { family: 'Inter', size: 28, weight: 'bold' }, fill: '#111827' });
  await engine.run('draw.text', { documentId: docId, text: 'Second overlapping heading', x: 105, y: 106, font: { family: 'Inter', size: 28, weight: 'bold' }, fill: '#e5e7eb' });

  const solved = await engine.run('layout.solve', { documentId: docId, minContrast: 4.5 });
  assert.equal(solved.ok, true);
  assert.ok(solved.data.fixedCount >= 2);
});

test('v2.0: draw.scene3d renders isometric and perspective 3D solids with shadows', async () => {
  const engine = createEngine();
  const created = await engine.run('document.create', { name: 'scene3d-test', width: 1200, height: 800, background: '#0f172a' });
  const docId = created.data.documentId;

  const s3d = await engine.run('draw.scene3d', {
    documentId: docId,
    projection: 'isometric',
    origin: { x: 600, y: 520 },
    scale: 48,
    objects: [
      { type: 'terrain', x: -4, y: -4, z: 0, w: 8, d: 8, h: 0.4, color: '#1e293b' },
      { type: 'tower', x: -2, y: -2, z: 0.4, w: 1.6, d: 1.6, h: 4.5, color: '#38bdf8' },
      { type: 'cylinder', x: 1.5, y: -1.5, z: 0.4, r: 0.9, h: 2.8, color: '#a855f7' },
      { type: 'sphere', x: 0, y: 1.8, z: 1.4, r: 1.0, color: '#f43f5e' },
      { type: 'pin', x: 2.2, y: 1.8, z: 0.4, r: 0.7, h: 2.2, color: '#f59e0b' },
    ],
  });
  assert.equal(s3d.ok, true);
  assert.ok(s3d.data.objectIds.length >= 10);

  const exported = await engine.run('export.image', { documentId: docId, format: 'png' });
  assert.equal(exported.ok, true);
  assert.ok(exported.data.bytes > 5000);
});

test('v2.0: 4K Ultra-HD (3840x2160) export succeeds cleanly', async () => {
  const engine = createEngine();
  const created = await engine.run('document.create', { name: 'uhd-4k', width: 3840, height: 2160, background: '#0b1020' });
  const docId = created.data.documentId;
  await engine.run('draw.rect', { documentId: docId, x: 160, y: 160, w: 3520, h: 1840, rx: 48, fill: '#1e293b', stroke: '#38bdf8', strokeWidth: 4 });
  await engine.run('draw.text', { documentId: docId, text: 'ArtForge AI 4K Ultra-HD', x: 300, y: 400, font: { family: 'Inter', size: 112, weight: 'bold' }, fill: '#f8fafc' });
  const exported = await engine.run('export.image', { documentId: docId, format: 'png' });
  assert.equal(exported.ok, true);
  assert.equal(exported.data.width, 3840);
  assert.equal(exported.data.height, 2160);
});
