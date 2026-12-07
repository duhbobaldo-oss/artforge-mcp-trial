'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const sourceRoot = path.resolve(__dirname, '..');
function hashTree(rootDir, extraFiles = []) {
  const hash = crypto.createHash('sha256');
  function visit(directory) {
    if (!fs.existsSync(directory)) return;
    for (const entry of fs.readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) visit(file);
      else if (entry.name.endsWith('.js') || entry.name.endsWith('.json')) {
        hash.update(path.relative(rootDir, file).replace(/\\/g, '/')).update('\0').update(fs.readFileSync(file)).update('\0');
      }
    }
  }
  visit(rootDir);
  for (const f of extraFiles) {
    if (fs.existsSync(f)) hash.update(fs.readFileSync(f));
  }
  return hash.digest('hex');
}
const packageFile = path.resolve(sourceRoot, '..', 'package.json');
const drawingToolRoot = path.resolve(sourceRoot, '..', '..', 'drawing-tool', 'src');
const drawingToolPkg = path.resolve(sourceRoot, '..', '..', 'drawing-tool', 'package.json');
const version = JSON.parse(fs.readFileSync(packageFile, 'utf8')).version;
const sourceSha256 = hashTree(sourceRoot, [packageFile]);
const drawingToolSha256 = hashTree(drawingToolRoot, [drawingToolPkg]);
module.exports = Object.freeze({
  version,
  build: `artforge-v${version}-ultra-20261208`,
  sourceSha256,
  drawingToolSha256,
});
