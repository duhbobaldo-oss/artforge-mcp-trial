'use strict';

/**
 * Composers for structured Educational/Geometric Diagrams (`diagram`) and
 * 3D Isometric/Perspective Vector Scenes (`3d`).
 */

function composeDiagram(P, ctx) {
  const { input, roles, content, palette } = ctx;
  const W = P.width;
  const H = P.height;
  const bg = input.diagram && input.diagram.background ? input.diagram.background : (roles.darkTone ? '#f8fafc' : (palette.paper || '#f8fafc'));
  P.ops[0].params.background = { type: 'solid', color: bg };

  P.layer('backdrop', 'الخلفية');
  P.layer('diagram', 'المخطط الهندسي والتعليمي');

  const margin = Math.round(Math.min(W, H) * 0.06);
  const spec = Object.assign({
    kind: 'grid',
    x: margin,
    y: margin,
    width: W - margin * 2,
    height: H - margin * 2,
    title: content.headline || undefined,
  }, input.diagram || {});

  // When no explicit diagram object was passed, synthesize a clean educational/geometric board from prompt/content
  if (!input.diagram) {
    if (content.body && content.body.includes('\n')) {
      const lines = content.body.split('\n').map((s) => s.trim()).filter(Boolean);
      spec.kind = 'cards';
      spec.items = lines.map((line, idx) => {
        const parts = line.split(/[:：\-–—]/);
        return parts.length > 1
          ? { pill: `خطوة ${idx + 1}`, title: parts[0].trim(), body: parts.slice(1).join(' — ').trim() }
          : { pill: `بند ${idx + 1}`, title: `العنصر ${idx + 1}`, body: line };
      });
    } else {
      spec.kind = 'grid';
      spec.rows = 3;
      spec.cols = 3;
      spec.autoNumber = true;
      spec.angles = [{ corner: [1, 1], fromDeg: 0, toDeg: 90, rightAngle: true, label: '90°' }];
      spec.sequences = [{ cells: [[0, 0], [0, 1], [0, 2], [1, 2], [2, 2]], color: roles.accent || '#2563eb', arrow: true }];
    }
  }

  P.draw('layout.diagram', 'diagram', spec, 'diagram', `diagram (${spec.kind})`);
  return { mode: 'diagram-engine', kind: spec.kind };
}

function composeScene3D(P, ctx) {
  const { input, roles, content } = ctx;
  const W = P.width;
  const H = P.height;
  const dark = Boolean(roles.darkTone);
  P.ops[0].params.background = {
    type: 'gradient',
    gradient: {
      type: 'linear',
      angle: 135,
      stops: dark
        ? [{ offset: 0, color: '#0f172a' }, { offset: 1, color: '#1e293b' }]
        : [{ offset: 0, color: '#f1f5f9' }, { offset: 1, color: '#dbeafe' }],
    },
  };

  P.layer('scene3d', 'المشهد ثلاثي الأبعاد');
  P.layer('labels', 'العناوين والتسميات');

  const spec = Object.assign({
    camera: {
      projection: 'isometric',
      centerX: W * 0.5,
      centerY: content.headline ? H * 0.62 : H * 0.56,
      scale: Math.min(W, H) * 0.068,
    },
    light: { direction: [0.58, 0.78, 0.42] },
    grid: true,
    shadows: true,
    objects: [
      { id: 'platform', type: 'box', at: [0, 0, 0], size: [6.4, 0.45, 6.4], color: dark ? '#334155' : '#e2e8f0', topColor: dark ? '#475569' : '#f8fafc' },
      { id: 'towerA', type: 'box', at: [-1.6, 0.45, -1.2], size: [1.6, 3.4, 1.6], color: roles.accent || '#3b82f6', windows: true },
      { id: 'towerB', type: 'cylinder', at: [1.5, 0.45, -0.8], radius: 0.9, height: 2.6, color: roles.secondary || '#10b981' },
      { id: 'focalPin', type: 'pin', at: [0.1, 0.45, 1.2], scale: 1.35, color: '#e11d48' },
    ],
  }, input.scene3d || {});

  P.draw('draw.scene3d', 'scene3d', spec, 'scene3d', `3D ${spec.camera?.projection || 'isometric'} scene`);

  if (content.headline) {
    const margin = Math.round(Math.min(W, H) * 0.065);
    P.draw('draw.text', 'labels', {
      x: W - margin,
      y: margin,
      text: content.headline,
      align: 'right',
      maxWidth: W - margin * 2,
      font: { family: input.headlineFont || 'Amiri', size: Math.round(W * 0.048), weight: 700, lineHeight: 1.22 },
      fill: dark ? '#f8fafc' : '#0f172a',
    }, 'headline', '3D scene headline');
  }

  return { mode: 'scene3d-engine', projection: spec.camera?.projection || 'isometric' };
}

module.exports = { composeDiagram, composeScene3D };
