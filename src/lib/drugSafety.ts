/**
 * Simple client-side drug safety checks shared by prescribing and dispensing.
 * Name-based only: they catch the common cases, they are not a full drug database.
 */

/** An allergen word → drug names that belong to the same family. */
export const ALLERGY_FAMILIES: Record<string, string[]> = {
  penicillin: ['amoxicillin', 'ampicillin', 'penicillin', 'augmentin', 'cloxacillin', 'flucloxacillin', 'benzathine', 'piperacillin'],
  sulfa: ['sulfamethoxazole', 'trimethoprim', 'bactrim', 'sulfa', 'septrin', 'cotrimoxazole', 'co-trimoxazole', 'sulfadoxine', 'fansidar'],
  aspirin: ['aspirin', 'acetylsalicylic'],
  nsaid: ['ibuprofen', 'diclofenac', 'naproxen', 'ketoprofen', 'piroxicam', 'indomethacin', 'mefenamic', 'aspirin'],
  cephalosporin: ['cef', 'ceph'],
  quinine: ['quinine'],
  artemisinin: ['artemether', 'artesunate', 'arteether', 'coartem', 'lumefantrine'],
};

/** Returns the patient allergy that the drug matches, if any. */
export function allergyMatch(allergies: string[], drugText: string): string | undefined {
  const text = (drugText || '').toLowerCase();
  if (!text.trim()) return undefined;
  return allergies.find((a) => {
    const allergen = (a || '').toLowerCase().trim();
    if (!allergen) return false;
    if (text.includes(allergen)) return true;
    return Object.entries(ALLERGY_FAMILIES).some(
      ([root, related]) => allergen.includes(root) && related.some((r) => text.includes(r)),
    );
  });
}

/** Drug classes used by the interaction table: class → name fragments. */
const DRUG_CLASSES: Record<string, string[]> = {
  warfarin: ['warfarin'],
  aspirin: ['aspirin', 'acetylsalicylic'],
  nsaid: ['ibuprofen', 'diclofenac', 'naproxen', 'ketoprofen', 'piroxicam', 'indomethacin', 'mefenamic'],
  metformin: ['metformin'],
  contrast: ['contrast', 'iohexol', 'iopamidol', 'omnipaque'],
  acei: ['lisinopril', 'enalapril', 'captopril', 'ramipril', 'perindopril'],
  potassium: ['potassium', 'kcl', 'spironolactone'],
  simvastatin: ['simvastatin', 'atorvastatin'],
  macrolide: ['erythromycin', 'clarithromycin'],
  ciprofloxacin: ['ciprofloxacin'],
  theophylline: ['theophylline', 'aminophylline'],
  methotrexate: ['methotrexate'],
  digoxin: ['digoxin'],
  amiodarone: ['amiodarone'],
  lithium: ['lithium'],
  ssri: ['fluoxetine', 'sertraline', 'paroxetine', 'citalopram', 'escitalopram'],
  maoi: ['phenelzine', 'tranylcypromine', 'selegiline', 'moclobemide'],
  tramadol: ['tramadol'],
  metronidazole: ['metronidazole', 'tinidazole'],
  sildenafil: ['sildenafil', 'tadalafil'],
  nitrate: ['nitroglycerin', 'glyceryl trinitrate', 'isosorbide'],
  quinine: ['quinine'],
  artemether: ['artemether', 'lumefantrine', 'coartem'],
  rifampicin: ['rifampicin', 'rifampin'],
  hormonalContraceptive: ['ethinylestradiol', 'levonorgestrel', 'norethisterone', 'microgynon', 'oral contraceptive'],
};

const INTERACTIONS: Array<[string, string, string]> = [
  ['warfarin', 'aspirin', 'Increased bleeding risk — monitor INR closely'],
  ['warfarin', 'nsaid', 'Increased bleeding risk — avoid NSAIDs'],
  ['warfarin', 'metronidazole', 'Raised INR / bleeding risk — monitor INR'],
  ['warfarin', 'ciprofloxacin', 'Raised INR / bleeding risk — monitor INR'],
  ['aspirin', 'nsaid', 'GI bleeding risk — avoid combining NSAIDs'],
  ['metformin', 'contrast', 'Risk of lactic acidosis — hold metformin 48h'],
  ['acei', 'potassium', 'Hyperkalaemia risk — monitor K+ levels'],
  ['acei', 'nsaid', 'Reduced kidney function / hyperkalaemia — monitor'],
  ['simvastatin', 'macrolide', 'Rhabdomyolysis risk — avoid combination'],
  ['ciprofloxacin', 'theophylline', 'Increased theophylline levels — reduce dose'],
  ['methotrexate', 'nsaid', 'Methotrexate toxicity — avoid NSAIDs'],
  ['digoxin', 'amiodarone', 'Digoxin toxicity — reduce digoxin by 50%'],
  ['lithium', 'nsaid', 'Lithium toxicity — avoid NSAIDs'],
  ['ssri', 'maoi', 'Serotonin syndrome — contraindicated'],
  ['ssri', 'tramadol', 'Serotonin syndrome / seizure risk — avoid or monitor'],
  ['sildenafil', 'nitrate', 'Severe hypotension — contraindicated'],
  ['quinine', 'artemether', 'QT prolongation — avoid giving together'],
  ['rifampicin', 'hormonalContraceptive', 'Contraceptive failure — use another method'],
];

function classesOf(name: string): Set<string> {
  const text = (name || '').toLowerCase();
  const found = new Set<string>();
  for (const [cls, fragments] of Object.entries(DRUG_CLASSES)) {
    if (fragments.some((f) => text.includes(f))) found.add(cls);
  }
  return found;
}

/** Interaction warnings for a list of drug names (brand/strength text is fine). */
export function checkInteractions(drugNames: string[]): string[] {
  const classes = drugNames.map(classesOf);
  const warnings = new Set<string>();
  for (let i = 0; i < classes.length; i++) {
    for (let j = i + 1; j < classes.length; j++) {
      for (const [a, b, warning] of INTERACTIONS) {
        if ((classes[i].has(a) && classes[j].has(b)) || (classes[i].has(b) && classes[j].has(a))) {
          warnings.add(warning);
        }
      }
    }
  }
  return [...warnings];
}

/** Free-text `allergies` plus structured `allergyDetails[].allergen`, de-duplicated. */
export function patientAllergyList(patient: unknown): string[] {
  const p = (patient ?? {}) as { allergies?: unknown; allergyDetails?: unknown };
  const names = [
    ...(Array.isArray(p.allergies) ? p.allergies : []),
    ...(Array.isArray(p.allergyDetails) ? p.allergyDetails.map((a: any) => a?.allergen) : []),
  ]
    .map((a) => (typeof a === 'string' ? a.trim() : ''))
    .filter(Boolean);
  const seen = new Set<string>();
  return names.filter((a) => {
    const key = a.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
