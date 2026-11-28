// Material classes, families and the exclusivity tables behind the material check.
// q: the phrase carries a strong qualifier (genuine, solid, stainless, pure, 100%).
const FIBRES = ['cotton', 'polyester', 'nylon', 'viscose', 'rayon', 'wool', 'acrylic', 'elastane', 'spandex', 'lycra', 'linen', 'silk', 'modal', 'bamboo', 'jute'];
const MAT = [
  { cls: 'leather_synthetic', family: 'leather', q: true, rx: String.raw`pu leather|p\.u\.? leather|polyurethane leather|faux leather|faux suede|synthetic leather|vegan leather|artificial leather|leatherette|pleather|pvc leather|rexine|imitation leather|leather[- ]look|man[- ]made leather|microfib(?:re|er) leather` },
  { cls: 'leather_genuine', family: 'leather', q: true, rx: String.raw`genuine leather|real leather|full[- ]grain(?: leather)?|top[- ]grain(?: leather)?|pure leather|cow ?leather|cowhide|buffalo leather|genuine suede|nubuck|suede` },
  { cls: 'leather_bare', family: 'leather', q: false, rx: 'leather' },
  { cls: 'wood_engineered', family: 'wood', q: true, rx: String.raw`engineered wood|mdf|particle ?board|hdhmr|mdp|pre[- ]laminated(?: board)?|laminated board|composite wood|processed wood|manufactured wood|plywood` },
  { cls: 'wood_solid', family: 'wood', q: true, rx: String.raw`solid wood|solid sheesham|sheesham|teak ?wood|mango ?wood|acacia ?wood|solid oak|rubber ?wood|rosewood` },
  { cls: 'wood_bare', family: 'wood', q: false, rx: 'wooden|wood' },
  { cls: 'steel_stainless', family: 'metal', q: true, rx: String.raw`stainless steel|ss ?304|ss ?202|inox` },
  { cls: 'steel_mild', family: 'metal', q: false, rx: String.raw`mild steel|carbon steel|powder[- ]coated steel` },
  { cls: 'steel_bare', family: 'metal', q: false, rx: 'steel' },
  { cls: 'aluminium', family: 'metal', q: false, rx: 'aluminium|aluminum' },
  { cls: 'iron', family: 'metal', q: false, rx: String.raw`cast iron|wrought iron|iron` },
  { cls: 'brass', family: 'metal', q: false, rx: 'brass' },
  { cls: 'copper', family: 'metal', q: false, rx: 'copper' },
  { cls: 'zinc', family: 'metal', q: false, rx: String.raw`zinc alloy|zinc` },
  { cls: 'metal_bare', family: 'metal', q: false, rx: 'metal' },
  { cls: 'abs', family: 'polymer', q: false, rx: 'abs' },
  { cls: 'polypropylene', family: 'polymer', q: false, rx: String.raw`polypropylene|pp` },
  { cls: 'polycarbonate', family: 'polymer', q: false, rx: 'polycarbonate' },
  { cls: 'pvc', family: 'polymer', q: false, rx: 'pvc' },
  { cls: 'pu', family: 'polymer', q: false, rx: String.raw`polyurethane|pu` },
  { cls: 'eva', family: 'polymer', q: false, rx: 'eva' },
  { cls: 'tpr', family: 'polymer', q: false, rx: 'tpr' },
  { cls: 'rubber', family: 'polymer', q: false, rx: 'rubber' },
  { cls: 'plastic_bare', family: 'polymer', q: false, rx: 'plastic' },
  { cls: 'glass', family: 'glass', q: false, rx: 'glass' },
  { cls: 'ceramic', family: 'ceramic', q: false, rx: 'ceramic|porcelain' },
  { cls: 'stone', family: 'stone', q: false, rx: 'marble|granite' },
  { cls: 'foam', family: 'foam', q: false, rx: String.raw`memory foam|foam` },
  ...FIBRES.map((f) => ({ cls: f, family: 'fibre', q: false, rx: f })),
  { cls: 'cotton', family: 'fibre', q: false, rx: 'denim' }
];
const BLEND_RX = new RegExp(String.raw`(?<![a-z])(?:poly[ -]?cotton|polycot|(?:${FIBRES.join('|')})[ -]blend|blended(?: fabric)?|blend of)(?![a-z])`, 'gi');
const RX = MAT.map((m) => ({ ...m, rx: new RegExp('(?<![a-z])(?:' + m.rx + ')(?![a-z])', 'gi') }));
export const MAT_FAMILY = Object.fromEntries(MAT.map((m) => [m.cls, m.family]));
export const MAT_STRONG = Object.fromEntries(MAT.map((m) => [m.cls, m.q]));
export const POLYMER_SOLE = new Set(['rubber', 'tpr', 'eva', 'pu', 'pvc', 'plastic_bare']);
export const METALS_STRICT = new Set(['steel_stainless', 'steel_mild', 'aluminium', 'iron', 'brass', 'copper', 'zinc']);
export const PART_NOUNS = [
  ['sole', /\b(?:out)?soles?\b/i], ['lining', /\b(?:lining|insole|inner)\b/i], ['upper', /\b(?:uppers?|outer)\b/i], ['frame', /\bframe\b/i],
  ['seat', /\b(?:seat|seating)\b/i], ['top', /\b(?:table ?top|tabletop|top)\b/i], ['base', /\b(?:base|legs?)\b/i], ['cover', /\b(?:cover|upholstery)\b/i],
  ['filling', /\b(?:filling|fill|padding)\b/i], ['body', /\bbody\b/i], ['handle', /\bhandles?\b/i], ['lid', /\blid\b/i], ['strap', /\bstraps?\b/i], ['blade', /\bblades?\b/i]
];
/** Material mentions in text: [{ cls, family, q, raw, index, end }] with the longest phrase winning an overlap. */
export function findMaterials(text) {
  const s = String(text || '').normalize('NFKC');
  const all = [];
  for (const m of RX) {
    m.rx.lastIndex = 0;
    for (const x of s.matchAll(m.rx)) all.push({ cls: m.cls, family: m.family, q: m.q, raw: x[0].slice(0, 60), index: x.index, end: x.index + x[0].length });
  }
  all.sort((a, b) => (b.end - b.index) - (a.end - a.index) || a.index - b.index);
  const kept = [];
  for (const r of all) if (!kept.some((k) => r.index < k.end && k.index < r.end)) kept.push(r);
  return kept.sort((a, b) => a.index - b.index);
}
/** True when the text names a blend without percentages ("cotton blend", "poly cotton"). */
export function blendMentions(text) {
  const s = String(text || '').normalize('NFKC');
  return [...s.matchAll(BLEND_RX)].map((m) => ({ raw: m[0], index: m.index }));
}
export const FIBRE_NAMES = FIBRES;
