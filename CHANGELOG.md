# Changelog — ArtForge AI MCP

## [2.0.0] — 2026-12-08 (`artforge-v2.0.0-ultra-20261208`)

### Root-Cause Fixes (All 8 Audit Defects Resolved)
1. **Execution Reliability (`DNG-DZLE-geometry` & malformed payload crashes)**:
   - `normalizeFont` now parses CSS font-weight keywords (`bold`, `normal`, `semibold`, `medium`, `light`, `black`, etc.) and rounds numeric weights cleanly into `100..900`.
   - `normalizeColor` & `normalizeGradient` now accept CSS named colors (`white`, `black`, `gold`, `navy`, `none`, etc.), case-insensitive hex/rgb/hsl, `gradientType` aliases, percentage stop offsets (`"50%"`), and minor float-drift clamping (`-0.01..1.01`).
   - `document.js` now accepts `[x, y]` tuples for polygons and SVG `d` path strings alongside structured segments.
   - `Pipeline` automatically deletes orphan partial documents if execution fails before completion, and `composer/index.js` no longer injects interior room props into caller-supplied `sceneSpec` designs.
2. **Delivery & Chat Preview Experience**:
   - Upgraded `WIDGET_HTML` in `mcp.js` with a dark studio frame, click-to-zoom, dimensions/format/SHA-256 metadata bar, and one-click PNG preview download.
   - Expanded `ArtifactStore` defaults to `64 MiB`, `256` entries, and `14 days` TTL.
3. **Zero-Overlap Educational & Diagram Layouts**:
   - Added `layout.solve` constraint solver (`drawing-tool/src/core/layout-solver.js`): container auto-fit, canvas clamping, pairwise text anti-collision, and WCAG contrast repair.
   - Added `layout.diagram` (`drawing-tool/src/core/diagram.js`): collision-free `grid`/`matrix`/`geometry` (with angle arcs & edge-clipped sequence arrows), modular top-pill `cards`, and layered `flowchart` DAGs.
   - Wired automatic `layout.solve` post-render repair loop into `Pipeline`.
4. **Image Generator Automation & Persistent Queue**:
   - Enabled configurable retries (`retries: 2`), `maxReceipts: 512`, `automaticRouting: true`, and `8192×8192` bounds in `GenerativeImageAdapter` via `owner-generation-config.js`.
   - Added stale-PID lock recovery (`recoverStaleLock`) in `GenerationJobs` and wired automatic owner-configured persistent SQLite queue startup in `createMcpEngine`.
5. **100% Operations Documentation Parity**:
   - Updated `ToolDocs` parser to support digits and single-word ops (`draw.scene3d`, `batch`).
   - Documented all 33 previously undocumented / new v2 operations in `docs/04-operations.md` (`undocumentedSupported: []`, 141/141 supported ops documented).
6. **SceneSpec v2, 3D Engine & 4K/8K Ultra-HD**:
   - Added `draw.scene3d` (`drawing-tool/src/core/scene3d.js`): isometric and perspective cameras, 8 3D primitives (`box`, `tower`, `pyramid`, `cylinder`, `sphere`, `pin`, `stairs`, `terrain`), Lambertian + hemisphere + Blinn-Phong lighting, ground cast shadows, and Painter's Algorithm depth sorting.
   - Added `SceneSpec v2` (`400` elements, `64` layers, `5000` ops, `4 MB`, v2 ops including `draw.scene3d`, `layout.diagram`, `draw.shape`, `draw.network`, `draw.form`) while keeping `version: 1` backward-compatible.
   - Enabled `rig-v1`, `worldCamera`, `scene3d`, `diagramEngine`, `layoutSolver`, and `ultraHd4k8k` in `features.js`, plus `2K`, `4K`, and `8K` resolution presets in `intent.js`.
7. **Semantic Versioning & Dual-Tree Integrity Hashes**:
   - Bumped `artforge-ai-mcp` and `artforge-drawing-tool` to `2.0.0` with `sourceSha256` and `drawingToolSha256` in `build-info.js`.
8. **Resilient PDF Export**:
   - Added `--no-sandbox`, `--disable-setuid-sandbox`, `--disable-dev-shm-usage` for headless Chromium stability and a pure-JS PDF 1.7 fallback (`native-pdf-fallback`) when Chromium is unavailable.

### Knowledge, References & Specialist Personas
- Replaced stale Phase-1 `TOOL_CAPABILITY_MAP` in `knowledge.js` with accurate v2 capability mappings.
- Expanded `knowledge-rules.js` from 25 to **42 page-grounded rules** covering **all 9 reference books** (`0` ungrounded).
- Upgraded `references.index.json` to `INDEX_VERSION = 3` with `subPalettes` extraction and semantic domain profiles for all 21 `Design_System` guides.
- Added `design-inspirations.json`, `design-archetypes.js`, 7 new templates (14 total), and **8 specialist persona skills** (`31`–`38`, 39 skills total).
