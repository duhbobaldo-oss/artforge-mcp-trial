'use strict';

const fs = require('node:fs');
const path = require('node:path');

const INSPIRATIONS_PATH = path.join(__dirname, '..', '..', 'data', 'design-inspirations.json');

let cachedCatalog = null;

function loadInspirations() {
  if (cachedCatalog) return cachedCatalog;
  try {
    cachedCatalog = JSON.parse(fs.readFileSync(INSPIRATIONS_PATH, 'utf8'));
  } catch {
    cachedCatalog = { schema: 'artforge.design-inspirations', version: 1, gradientPresets: [], pillAccentSeries: [], archetypes: [] };
  }
  return cachedCatalog;
}

/**
 * Semantic classification of the 21 preserved Design_System styleguides so every sheet
 * has distinct domain tags, layout tokens, and spacing/radius rules instead of raw edgeDensity alone.
 */
const DESIGN_SYSTEM_PROFILES = {
  'design-system-Design_System1': { archetype: 'soft-morphed-ui', domains: ['ui', 'app', 'card', 'pastel', 'soft'], gridColumns: 12, spacingUnit: 8, cardRadius: 24, shadowElevation: 'soft', surfaceOverlay: 0.72 },
  'design-system-Design_System2': { archetype: 'minimal-product-ui', domains: ['ui', 'web', 'dashboard', 'clean'], gridColumns: 12, spacingUnit: 8, cardRadius: 16, shadowElevation: 'lifted', surfaceOverlay: 0.8 },
  'design-system-Design_System3': { archetype: 'editorial-brand', domains: ['editorial', 'magazine', 'poster', 'luxury'], gridColumns: 6, spacingUnit: 8, cardRadius: 12, shadowElevation: 'subtle', surfaceOverlay: 0.65 },
  'design-system-Design_System4': { archetype: 'clean-saas-card', domains: ['card', 'table', 'ui', 'minimal'], gridColumns: 12, spacingUnit: 8, cardRadius: 18, shadowElevation: 'soft', surfaceOverlay: 0.82 },
  'design-system-Design_System5': { archetype: 'vivid-marketing', domains: ['poster', 'banner', 'promotion', 'social'], gridColumns: 8, spacingUnit: 8, cardRadius: 28, shadowElevation: 'float', surfaceOverlay: 0.58 },
  'design-system-Design_System6': { archetype: 'dark-dashboard-hud', domains: ['dashboard', 'game', 'hud', 'dark', 'tech'], gridColumns: 12, spacingUnit: 8, cardRadius: 14, shadowElevation: 'glow', surfaceOverlay: 0.68 },
  'design-system-Design_System7': { archetype: 'corporate-bento-guide', domains: ['corporate', 'brand', 'table', 'infographic'], gridColumns: 8, spacingUnit: 8, cardRadius: 12, shadowElevation: 'crisp', surfaceOverlay: 0.88 },
  'design-system-Design_System8': { archetype: 'warm-editorial-system', domains: ['editorial', 'cover', 'invitation', 'warm'], gridColumns: 6, spacingUnit: 8, cardRadius: 20, shadowElevation: 'soft', surfaceOverlay: 0.7 },
  'design-system-Design_System9': { archetype: 'geometric-swiss-grid', domains: ['poster', 'logo', 'diagram', 'geometry', 'swiss'], gridColumns: 12, spacingUnit: 8, cardRadius: 8, shadowElevation: 'none', surfaceOverlay: 0.9 },
  'design-system-Design_System10': { archetype: 'luxury-realty-gold', domains: ['real-estate', 'luxury', 'brochure', 'architecture'], gridColumns: 6, spacingUnit: 8, cardRadius: 16, shadowElevation: 'lifted', surfaceOverlay: 0.62 },
  'design-system-Design_System11': { archetype: 'educational-modular', domains: ['education', 'ruled', 'lesson', 'infographic', 'diagram'], gridColumns: 9, spacingUnit: 8, cardRadius: 22, shadowElevation: 'soft', surfaceOverlay: 0.85 },
  'design-system-Design_System12': { archetype: 'compact-mobile-kit', domains: ['story', 'app', 'mobile', 'ui'], gridColumns: 4, spacingUnit: 8, cardRadius: 26, shadowElevation: 'lifted', surfaceOverlay: 0.74 },
  'design-system-Design_System13': { archetype: 'fintech-analytics', domains: ['table', 'dashboard', 'data', 'infographic'], gridColumns: 12, spacingUnit: 8, cardRadius: 16, shadowElevation: 'subtle', surfaceOverlay: 0.84 },
  'design-system-Design_System14': { archetype: 'creative-studio-bold', domains: ['poster', 'cover', 'abstract', 'vivid'], gridColumns: 8, spacingUnit: 8, cardRadius: 32, shadowElevation: 'float', surfaceOverlay: 0.52 },
  'design-system-Design_System15': { archetype: 'monochrome-architectural', domains: ['architecture', 'report', 'cover', 'minimal'], gridColumns: 6, spacingUnit: 8, cardRadius: 6, shadowElevation: 'crisp', surfaceOverlay: 0.86 },
  'design-system-Design_System16': { archetype: 'game-ui-inventory', domains: ['game', 'character', 'hud', 'fantasy'], gridColumns: 8, spacingUnit: 8, cardRadius: 14, shadowElevation: 'glow', surfaceOverlay: 0.64 },
  'design-system-Design_System17': { archetype: 'nature-organic-brand', domains: ['landscape', 'nature', 'earthy', 'invitation'], gridColumns: 6, spacingUnit: 8, cardRadius: 24, shadowElevation: 'soft', surfaceOverlay: 0.72 },
  'design-system-Design_System18': { archetype: 'high-density-portal', domains: ['dashboard', 'editorial', 'magazine', 'web'], gridColumns: 12, spacingUnit: 8, cardRadius: 14, shadowElevation: 'lifted', surfaceOverlay: 0.78 },
  'design-system-Design_System19': { archetype: 'zen-minimal-card', domains: ['card', 'invitation', 'text', 'calm'], gridColumns: 4, spacingUnit: 8, cardRadius: 20, shadowElevation: 'subtle', surfaceOverlay: 0.92 },
  'design-system-Design_System20': { archetype: 'modern-bilingual-RTL', domains: ['arabic', 'poster', 'editorial', 'education'], gridColumns: 12, spacingUnit: 8, cardRadius: 22, shadowElevation: 'soft', surfaceOverlay: 0.76 },
  'design-system-Design_System21': { archetype: 'enterprise-design-tokens', domains: ['ui', 'brand', 'system', '3d', 'product'], gridColumns: 12, spacingUnit: 8, cardRadius: 18, shadowElevation: 'float', surfaceOverlay: 0.75 },
};

const DOMAIN_CUES = [
  { domain: 'real-estate', re: /(عقار|عقاري|عقارية|فيلا|فلل|شقة|شقق|إسكان|اسكان|وسيط|مكتب عقار|real\s*estate|property|realty|villa|broker)/i },
  { domain: 'brochure', re: /(بروشور|بروشر|مطوية|كتيب|دعاي[ةه]|إعلاني|اعلاني|brochure|flyer|leaflet|pamphlet)/i },
  { domain: 'education', re: /(درس|دروس|تعليم|تعليمي|تعليمية|شرح|منهج|طالب|معلم|خطوات|مقارنة|lesson|educational|tutorial|course)/i },
  { domain: 'diagram', re: /(مخطط|هندسي|هندسية|زوايا|زاوية|مربعات|متسلسلة|خوارزمية|شجرة|تدفق|معادلة|برهان|diagram|geometry|geometric|flowchart|sequence|matrix|proof|graph)/i },
  { domain: 'infographic', re: /(إنفوجرافيك|انفوجرافيك|إنفوغرافيك|انفوغرافيك|افوجرافيك|إحصاء|احصائيات|بيانات|infographic|metrics|kpi)/i },
  { domain: 'editorial', re: /(مجلة|مجله|غلاف مجلة|مقال|تحريري|تقرير|غلاف تقرير|نشرة|magazine|editorial|report\s*cover|journal|issue)/i },
  { domain: 'game', re: /(لعبة|ألعاب|العاب|شاشة لعبة|واجهة لعبة|بطاقة لاعب|مهارة|مستوى|مرحلة|game|gaming|hud|rpg|inventory|level\s*design|boss)/i },
  { domain: '3d', re: /(ثلاثي الأبعاد|ثلاثية الأبعاد|مجسم|مجسمة|أيزومترك|ايزومترك|منظور ثلاثي|3d|isometric|extrude|voxel|pbr|render\s*3d)/i },
  { domain: 'ui', re: /(واجهة|تطبيق|داشبورد|لوحة تحكم|أزرار|ازرار|أيقونة|ايقونات|بطاقة منتج|ui|ux|dashboard|app\s*screen|widget|component|button)/i },
  { domain: 'luxury', re: /(فاخر|فخم|ملكي|ذهبي|راقي|أثرياء|نخبة|luxury|premium|royal|gold|prestigious|elite)/i },
  { domain: 'poster', re: /(بوستر|ملصق|إعلان|اعلان|بانر|بنر|poster|banner|billboard)/i },
  { domain: 'architecture', re: /(معماري|عمارة|مبنى|برج|واجهة مبنى|architecture|architectural|facade|building)/i },
];

function detectDomains(prompt, intent) {
  const text = String(prompt || '');
  const matched = [];
  for (const entry of DOMAIN_CUES) {
    if (entry.re.test(text)) matched.push(entry.domain);
  }
  if (intent && intent.type && !matched.includes(intent.type)) matched.push(intent.type);
  return matched;
}

function profileForDesignSystem(id) {
  const normalized = String(id || '').replace(/DesignSystem(\d+)$/, 'Design_System$1');
  return DESIGN_SYSTEM_PROFILES[id] || DESIGN_SYSTEM_PROFILES[normalized] || {
    archetype: 'balanced-grid',
    domains: ['general'],
    gridColumns: 12,
    spacingUnit: 8,
    cardRadius: 18,
    shadowElevation: 'soft',
    surfaceOverlay: 0.75,
  };
}

function selectArchetype(prompt, intent) {
  const catalog = loadInspirations();
  const domains = detectDomains(prompt, intent);
  let best = null;
  let bestScore = -1;
  for (const arch of catalog.archetypes || []) {
    const hits = (arch.domains || []).filter((d) => domains.includes(d)).length;
    if (hits > bestScore) {
      bestScore = hits;
      best = arch;
    }
  }
  return {
    domains,
    archetype: bestScore > 0 ? best : (catalog.archetypes[0] || null),
    matchedDomains: bestScore > 0 && best ? best.domains.filter((d) => domains.includes(d)) : [],
    pillColors: catalog.pillAccentSeries || [],
    gradients: catalog.gradientPresets || [],
  };
}

function selectGradientPreset(prompt, moodTags) {
  const catalog = loadInspirations();
  const tags = new Set(moodTags || []);
  const domains = detectDomains(prompt);
  for (const d of domains) tags.add(d);
  let best = catalog.gradientPresets[0] || null;
  let bestScore = -1;
  for (const g of catalog.gradientPresets || []) {
    const score = (g.mood || []).filter((m) => tags.has(m)).length;
    if (score > bestScore) {
      bestScore = score;
      best = g;
    }
  }
  return best;
}

module.exports = {
  loadInspirations,
  DESIGN_SYSTEM_PROFILES,
  detectDomains,
  profileForDesignSystem,
  selectArchetype,
  selectGradientPreset,
};
