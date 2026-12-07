'use strict';
const defaults = Object.freeze({
  anatomy: 'rig-v1',
  worldCamera: true,
  scene3d: true,
  diagramEngine: true,
  layoutSolver: true,
  ultraHd4k8k: true,
  artifactResources: true,
  projectBundle: true,
  generativeImages: false,
});
function status() {
  return {
    version: 2,
    defaults: { ...defaults },
    optIns: {
      anatomy: 'artDirection.anatomy=rig-v1 (or legacy)',
      worldCamera: 'artDirection.world=true or perspective=three-point',
      scene3d: 'designType="3d" or draw.scene3d',
      diagramEngine: 'designType="diagram" or layout.diagram',
      layoutSolver: 'layout.solve (auto-repair on QA defects)',
      ultraHd4k8k: 'resolution="4k"|"8k" or explicit width/height up to 8192',
    },
    realProviderRequestEnablement: false,
  };
}
module.exports = { status };
