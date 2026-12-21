import type { Coverage, RegistryTrial } from "./coverage-types";
import type { PublicCompany, PublicDrug } from "./public-types";
import type { ModeledProduct } from "./valuation";

export type ProductModeler = (
  company: PublicCompany,
  asOf: string,
) => ModeledProduct[];

export type TherapeuticArea =
  | "Cardiometabolic"
  | "Oncology"
  | "Immunology"
  | "Neurology / CNS"
  | "Rare / Genetic"
  | "Respiratory"
  | "Infectious"
  | "Specialty Medicine";

export type TreatmentDirectionId =
  | "glp1-incretin"
  | "adc-bispecific"
  | "biologic-mab"
  | "small-molecule"
  | "cell-gene-rna"
  | "vaccine-immuno"
  | "specialty-modulator";

export type TreatmentDirectionMeta = {
  id: TreatmentDirectionId;
  label: string;
  shortLabel: string;
  description: string;
};

export const TREATMENT_DIRECTIONS: Record<
  TreatmentDirectionId,
  TreatmentDirectionMeta
> = {
  "glp1-incretin": {
    id: "glp1-incretin",
    label: "GLP-1 / Incretin & Metabolic Hormones",
    shortLabel: "GLP-1 / Incretins",
    description:
      "Hormone-mimicking peptides and oral agonists that regulate appetite, insulin secretion, and energy balance.",
  },
  "adc-bispecific": {
    id: "adc-bispecific",
    label: "ADCs & Bispecific Antibodies",
    shortLabel: "ADCs / Bispecifics",
    description:
      "Precision-guided antibodies carrying chemotherapy payloads or bridging immune cells directly to disease targets.",
  },
  "biologic-mab": {
    id: "biologic-mab",
    label: "Monoclonal Antibodies & Biologics",
    shortLabel: "Biologics / mAbs",
    description:
      "Engineered proteins that block specific inflammatory cytokines, tumor checkpoints, or disease-driving receptors.",
  },
  "small-molecule": {
    id: "small-molecule",
    label: "Targeted Oral Small Molecules",
    shortLabel: "Small Molecules",
    description:
      "Convenient pill-based kinase, enzyme, and receptor inhibitors designed for systemic or brain-penetrant activity.",
  },
  "cell-gene-rna": {
    id: "cell-gene-rna",
    label: "Cell, Gene & RNA Therapies",
    shortLabel: "Cell / Gene / RNA",
    description:
      "Genetic, siRNA/ASO, mRNA, or engineered cell therapies aiming to silence, edit, or durably replace faulty pathways.",
  },
  "vaccine-immuno": {
    id: "vaccine-immuno",
    label: "Vaccines & Cancer Immunotherapies",
    shortLabel: "Vaccines / IO",
    description:
      "Active immunization or immune-priming platforms training the body's T-cells and antibodies against pathogens or tumors.",
  },
  "specialty-modulator": {
    id: "specialty-modulator",
    label: "Receptor & Specialty Modulators",
    shortLabel: "Specialty Therapies",
    description:
      "Established or combination therapeutics targeting symptom control, organ protection, or supportive standard of care.",
  },
};

type CuratedDiseaseSpec = {
  slug: string;
  name: string;
  aliases: string[];
  area: TherapeuticArea;
  whatItIs: string;
  unmetNeed: string;
  usPrevalence: number;
  annualGrowthPct: number;
  diagnosedTreatedPct: number;
  typicalAnnualPriceUsd: number;
  flagshipIngredients: string[];
};

const CURATED_SPECS: CuratedDiseaseSpec[] = [
  {
    slug: "obesity",
    name: "Obesity & Weight Management",
    aliases: ["obesity", "overweight", "weight loss", "chronic weight management"],
    area: "Cardiometabolic",
    whatItIs:
      "A chronic metabolic disease marked by excess adipose tissue that elevates cardiovascular, diabetic, sleep-apnea, and liver-disease risks.",
    unmetNeed:
      "Oral next-gen GLP-1/GIP/amylin pills with fewer GI side effects, muscle preservation, and convenient monthly dosing.",
    usPrevalence: 108_000_000,
    annualGrowthPct: 2.2,
    diagnosedTreatedPct: 6.5,
    typicalAnnualPriceUsd: 6_800,
    flagshipIngredients: [
      "tirzepatide",
      "semaglutide",
      "liraglutide",
      "orforglipron",
      "retatrutide",
      "cagrilintide",
      "maridebart",
      "phentermine",
      "setmelanotide",
    ],
  },
  {
    slug: "type-2-diabetes",
    name: "Type 2 Diabetes",
    aliases: [
      "diabetes mellitus, type 2",
      "type 2 diabetes",
      "type 2 diabetes mellitus",
      "diabetes",
    ],
    area: "Cardiometabolic",
    whatItIs:
      "A progressive disorder of insulin resistance and impaired beta-cell function leading to chronic hyperglycemia and vascular complications.",
    unmetNeed:
      "Cardio-renal protective incretins, once-weekly insulins, and accessible oral combinations that delay disease progression.",
    usPrevalence: 36_200_000,
    annualGrowthPct: 1.9,
    diagnosedTreatedPct: 58,
    typicalAnnualPriceUsd: 4_200,
    flagshipIngredients: [
      "tirzepatide",
      "semaglutide",
      "dulaglutide",
      "empagliflozin",
      "dapagliflozin",
      "sitagliptin",
      "insulin",
      "metformin",
      "liraglutide",
    ],
  },
  {
    slug: "non-small-cell-lung-cancer",
    name: "Non-Small Cell Lung Cancer (NSCLC)",
    aliases: [
      "non-small cell lung cancer",
      "nsclc",
      "non small cell lung cancer",
      "non-small cell lung cancer (nsclc)",
      "lung carcinoma",
      "lung cancer",
    ],
    area: "Oncology",
    whatItIs:
      "The most common form of lung cancer (~85% of cases), increasingly subdivided by genetic drivers such as EGFR, KRAS, ALK, and MET.",
    unmetNeed:
      "Overcoming checkpoint-inhibitor resistance and CNS metastases using targeted ADCs, bispecifics, and mutation-selective oral inhibitors.",
    usPrevalence: 560_000,
    annualGrowthPct: 1.8,
    diagnosedTreatedPct: 72,
    typicalAnnualPriceUsd: 145_000,
    flagshipIngredients: [
      "pembrolizumab",
      "osimertinib",
      "amivantamab",
      "lazertinib",
      "nivolumab",
      "atezolizumab",
      "durvalumab",
      "sotorasib",
      "adagrasib",
      "lorlatinib",
      "datopotamab",
    ],
  },
  {
    slug: "colorectal-cancer",
    name: "Colorectal Cancer",
    aliases: ["colorectal cancer", "colon cancer", "rectal cancer", "mcrc"],
    area: "Oncology",
    whatItIs:
      "Malignancies arising from the colon or rectum, managed by surgical resection, chemo-biologics, and biomarker-guided therapies.",
    unmetNeed:
      "Effective immunotherapy and precision ADCs for microsatellite-stable (MSS) tumors and rising early-onset cases.",
    usPrevalence: 1_420_000,
    annualGrowthPct: 1.6,
    diagnosedTreatedPct: 48,
    typicalAnnualPriceUsd: 112_000,
    flagshipIngredients: [
      "bevacizumab",
      "cetuximab",
      "panitumumab",
      "fruquintinib",
      "regorafenib",
      "trifluridine",
      "encorafenib",
    ],
  },
  {
    slug: "breast-cancer",
    name: "Breast Cancer",
    aliases: ["breast cancer", "triple negative breast cancer", "her2 positive breast cancer"],
    area: "Oncology",
    whatItIs:
      "Cancers of the breast tissue segmented clinically into HR+/HER2-, HER2-positive/low, and triple-negative (TNBC) subtypes.",
    unmetNeed:
      "Next-gen TROP2/HER2 ADCs, oral SERDs, and selective CDK4/2 inhibitors that overcome endocrine resistance.",
    usPrevalence: 4_100_000,
    annualGrowthPct: 1.7,
    diagnosedTreatedPct: 42,
    typicalAnnualPriceUsd: 118_000,
    flagshipIngredients: [
      "abemaciclib",
      "palbociclib",
      "ribociclib",
      "trastuzumab",
      "sacituzumab",
      "elacestrant",
      "capivasertib",
      "pertuzumab",
      "inavolisib",
    ],
  },
  {
    slug: "ovarian-cancer",
    name: "Ovarian Cancer",
    aliases: ["ovarian cancer", "epithelial ovarian cancer"],
    area: "Oncology",
    whatItIs:
      "A high-mortality gynecologic malignancy frequently diagnosed at advanced stages, sensitive initially to platinum and PARP regimens.",
    unmetNeed:
      "Folate-receptor and B7-H4 ADCs plus targeted combinations for platinum-resistant recurrent patients.",
    usPrevalence: 245_000,
    annualGrowthPct: 1.4,
    diagnosedTreatedPct: 68,
    typicalAnnualPriceUsd: 128_000,
    flagshipIngredients: [
      "olaparib",
      "niraparib",
      "mirvetuximab",
      "bevacizumab",
      "rucaparib",
    ],
  },
  {
    slug: "endometrial-cancer",
    name: "Endometrial Cancer",
    aliases: ["endometrial cancer", "uterine cancer"],
    area: "Oncology",
    whatItIs:
      "Cancer of the uterine lining whose incidence and mortality have climbed steadily in older and metabolically at-risk populations.",
    unmetNeed:
      "Checkpoint + ADC regimens extending survival in mismatch-repair-proficient (pMMR) tumors.",
    usPrevalence: 890_000,
    annualGrowthPct: 1.9,
    diagnosedTreatedPct: 40,
    typicalAnnualPriceUsd: 120_000,
    flagshipIngredients: ["dostarlimab", "pembrolizumab", "lenvatinib"],
  },
  {
    slug: "prostate-cancer",
    name: "Prostate Cancer",
    aliases: ["prostate cancer", "mcrpc", "metastatic castration-resistant prostate cancer"],
    area: "Oncology",
    whatItIs:
      "Androgen-driven malignancy of the prostate gland treated via androgen-receptor pathway inhibitors, radioligands, and PARP combos.",
    unmetNeed:
      "Radioligand (PSMA/Ac-225) therapies, AR degraders, and bispecific T-cell engagers post-ARPI progression.",
    usPrevalence: 3_450_000,
    annualGrowthPct: 1.8,
    diagnosedTreatedPct: 38,
    typicalAnnualPriceUsd: 108_000,
    flagshipIngredients: [
      "enzalutamide",
      "apalutamide",
      "darolutamide",
      "abiraterone",
      "olaparib",
      "lutetium",
    ],
  },
  {
    slug: "pancreatic-cancer",
    name: "Pancreatic Cancer",
    aliases: [
      "pancreatic cancer",
      "pancreatic ductal adenocarcinoma (pdac)",
      "pancreatic ductal adenocarcinoma",
    ],
    area: "Oncology",
    whatItIs:
      "An aggressive exocrine or endocrine malignancy (>90% KRAS-mutated PDAC) with dense tumor stroma limiting drug penetration.",
    unmetNeed:
      "Direct pan-KRAS / KRAS-G12D inhibitors and stroma-modulating biologics that move 5-year survival above ~13%.",
    usPrevalence: 112_000,
    annualGrowthPct: 2.1,
    diagnosedTreatedPct: 78,
    typicalAnnualPriceUsd: 140_000,
    flagshipIngredients: ["irinotecan", "paclitaxel", "olaparib", "gemcitabine"],
  },
  {
    slug: "multiple-myeloma",
    name: "Multiple Myeloma",
    aliases: ["multiple myeloma", "relapsed/refractory multiple myeloma"],
    area: "Oncology",
    whatItIs:
      "A clonal plasma-cell blood cancer causing bone lesions, anemia, and kidney injury, characterized by repeated remission-relapse cycles.",
    unmetNeed:
      "Off-the-shelf BCMA & GPRC5D bispecifics and earlier-line CAR-T regimens aiming for functional cure.",
    usPrevalence: 176_000,
    annualGrowthPct: 2.4,
    diagnosedTreatedPct: 82,
    typicalAnnualPriceUsd: 165_000,
    flagshipIngredients: [
      "daratumumab",
      "teclistamab",
      "talquetamab",
      "ciltacabtagene",
      "elranatamab",
      "lenalidomide",
      "pomalidomide",
      "bortezomib",
      "carfilzomib",
      "isatuximab",
    ],
  },
  {
    slug: "chronic-lymphocytic-leukemia",
    name: "Chronic Lymphocytic Leukemia (CLL)",
    aliases: ["chronic lymphocytic leukemia", "cll", "small lymphocytic lymphoma"],
    area: "Oncology",
    whatItIs:
      "An indolent B-cell blood malignancy managed predominantly with chronic covalent BTK inhibitors and fixed-duration BCL2 regimens.",
    unmetNeed:
      "Non-covalent BTK inhibitors, BTK degraders, and next-gen BCL2 combinations overcoming C481 mutations.",
    usPrevalence: 215_000,
    annualGrowthPct: 1.5,
    diagnosedTreatedPct: 54,
    typicalAnnualPriceUsd: 132_000,
    flagshipIngredients: [
      "ibrutinib",
      "acalabrutinib",
      "zanubrutinib",
      "pirtobrutinib",
      "venetoclax",
      "sonrotoclax",
    ],
  },
  {
    slug: "gastric-cancer",
    name: "Gastric Cancer",
    aliases: ["gastric cancer", "stomach cancer", "gastroesophageal junction cancer"],
    area: "Oncology",
    whatItIs:
      "Adenocarcinomas of the stomach and gastroesophageal junction stratified by HER2, PD-L1, and Claudin 18.2 expression.",
    unmetNeed:
      "Claudin 18.2 targeted antibodies/ADCs and bispecifics extending survival in first- and second-line metastatic disease.",
    usPrevalence: 148_000,
    annualGrowthPct: 1.3,
    diagnosedTreatedPct: 68,
    typicalAnnualPriceUsd: 122_000,
    flagshipIngredients: ["trastuzumab", "nivolumab", "zolbetuximab", "pembrolizumab"],
  },
  {
    slug: "bladder-cancer",
    name: "Bladder & Urothelial Cancer",
    aliases: ["bladder cancer", "urothelial carcinoma", "urothelial cancer"],
    area: "Oncology",
    whatItIs:
      "Tumors of the urinary tract epithelium ranging from non-muscle-invasive (NMIBC) disease to metastatic urothelial carcinoma.",
    unmetNeed:
      "Nectin-4 ADCs, intravesical targeted delivery systems (TAR-200), and FGFR inhibitors preserving bladders.",
    usPrevalence: 745_000,
    annualGrowthPct: 1.5,
    diagnosedTreatedPct: 44,
    typicalAnnualPriceUsd: 126_000,
    flagshipIngredients: ["erdafitinib", "enfortumab", "pembrolizumab", "nivolumab", "avelumab"],
  },
  {
    slug: "advanced-solid-tumors",
    name: "Advanced Solid Tumors",
    aliases: [
      "advanced solid tumor",
      "advanced solid tumors",
      "solid tumor",
      "solid tumors",
    ],
    area: "Oncology",
    whatItIs:
      "Basket Phase 1/2 oncology programs evaluating pan-tumor biomarkers (KRAS, HER2, PRMT5, B7-H3) across multiple organ sites.",
    unmetNeed:
      "Translating novel synthetic-lethality oral targets and tumor-agnostic ADCs into pivotal single-indication Phase 3 trials.",
    usPrevalence: 1_900_000,
    annualGrowthPct: 1.6,
    diagnosedTreatedPct: 50,
    typicalAnnualPriceUsd: 138_000,
    flagshipIngredients: ["pembrolizumab", "nivolumab", "trastuzumab"],
  },
  {
    slug: "asthma",
    name: "Asthma",
    aliases: ["asthma", "severe asthma", "eosinophilic asthma"],
    area: "Respiratory",
    whatItIs:
      "Chronic airway inflammation causing bronchospasm, wheezing, and recurrent exacerbations in allergic and eosinophilic phenotypes.",
    unmetNeed:
      "Ultra-long-acting biologics (every 6 months) and non-type-2 therapies for severe steroid-dependent patients.",
    usPrevalence: 25_400_000,
    annualGrowthPct: 1.2,
    diagnosedTreatedPct: 56,
    typicalAnnualPriceUsd: 4_800,
    flagshipIngredients: [
      "dupilumab",
      "tezepelumab",
      "mepolizumab",
      "benralizumab",
      "omalizumab",
      "budesonide",
      "fluticasone",
      "albuterol",
    ],
  },
  {
    slug: "pulmonary-arterial-hypertension",
    name: "Pulmonary Arterial Hypertension (PAH)",
    aliases: ["pulmonary arterial hypertension", "pulmonary hypertension", "pah"],
    area: "Respiratory",
    whatItIs:
      "Rare progressive remodeling of lung arteries causing elevated pulmonary pressures and eventual right-heart failure.",
    unmetNeed:
      "Disease-modifying activin-signaling biologics and inhaled/oral prostacyclins that reverse vascular remodeling.",
    usPrevalence: 48_000,
    annualGrowthPct: 2.3,
    diagnosedTreatedPct: 76,
    typicalAnnualPriceUsd: 165_000,
    flagshipIngredients: [
      "macitentan",
      "selexipag",
      "bosentan",
      "ambrisentan",
      "tadalafil",
      "treprostinil",
      "sotatercept",
    ],
  },
  {
    slug: "duchenne-muscular-dystrophy",
    name: "Duchenne Muscular Dystrophy (DMD)",
    aliases: ["duchenne muscular dystrophy", "dmd"],
    area: "Rare / Genetic",
    whatItIs:
      "An X-linked pediatric genetic disorder caused by dystrophin gene mutations leading to progressive skeletal and cardiac muscle loss.",
    unmetNeed:
      "Safer next-gen AAV gene therapies and exon-skipping peptide conjugates that halt loss of ambulation across age groups.",
    usPrevalence: 16_500,
    annualGrowthPct: 1.1,
    diagnosedTreatedPct: 72,
    typicalAnnualPriceUsd: 380_000,
    flagshipIngredients: ["eteplirsen", "golodirsen", "casimersen", "deflazacort", "givinostat"],
  },
  {
    slug: "hereditary-angioedema",
    name: "Hereditary Angioedema (HAE)",
    aliases: ["hereditary angioedema", "hae"],
    area: "Rare / Genetic",
    whatItIs:
      "A rare genetic deficiency of C1-esterase inhibitor triggering unpredictable, potentially life-threatening bradykinin swelling attacks.",
    unmetNeed:
      "Once-daily oral prophylaxis, 3–6 month RNA knockdowns, and CRISPR one-time cures replacing frequent injections.",
    usPrevalence: 9_200,
    annualGrowthPct: 1.4,
    diagnosedTreatedPct: 78,
    typicalAnnualPriceUsd: 295_000,
    flagshipIngredients: ["lanadelumab", "berotralstat", "icatibant", "garadacimab"],
  },
  {
    slug: "schizophrenia",
    name: "Schizophrenia",
    aliases: ["schizophrenia"],
    area: "Neurology / CNS",
    whatItIs:
      "A severe psychiatric disorder presenting with positive (hallucinations), negative (apathy), and cognitive symptoms.",
    unmetNeed:
      "Muscarinic M1/M4 agonists and PDE/glycine agents that control psychosis without weight gain or movement side effects.",
    usPrevalence: 2_850_000,
    annualGrowthPct: 1.0,
    diagnosedTreatedPct: 62,
    typicalAnnualPriceUsd: 14_500,
    flagshipIngredients: [
      "paliperidone",
      "risperidone",
      "aripiprazole",
      "olanzapine",
      "cariprazine",
      "lumateperone",
      "xanomeline",
      "brexpiprazole",
    ],
  },
  {
    slug: "major-depressive-disorder",
    name: "Major Depressive Disorder (MDD)",
    aliases: [
      "major depressive disorder",
      "depressive disorder, major",
      "depressive disorder, treatment-resistant",
      "depression",
      "mdd",
    ],
    area: "Neurology / CNS",
    whatItIs:
      "Persistent depressive episodes impairing mood, sleep, and executive function, with ~30% failing multiple first-line SSRIs (TRD).",
    unmetNeed:
      "Rapid-acting NMDA, orexin, and neuroactive steroid mechanisms plus precision adjunctive therapies for TRD and anhedonia.",
    usPrevalence: 21_500_000,
    annualGrowthPct: 1.5,
    diagnosedTreatedPct: 48,
    typicalAnnualPriceUsd: 4_600,
    flagshipIngredients: ["esketamine", "seltorexant", "vortioxetine", "brexpiprazole", "zuranolone"],
  },
  {
    slug: "alzheimers-disease",
    name: "Alzheimer's Disease",
    aliases: ["alzheimer disease", "alzheimer's disease", "alzheimers disease"],
    area: "Neurology / CNS",
    whatItIs:
      "Progressive neurodegenerative dementia marked by amyloid-beta plaques, tau tangles, neuroinflammation, and synaptic loss.",
    unmetNeed:
      "Subcutaneous amyloid/tau therapies, blood-brain-barrier shuttles, and oral anti-inflammatory pills with minimal ARIA risk.",
    usPrevalence: 6_900_000,
    annualGrowthPct: 2.8,
    diagnosedTreatedPct: 32,
    typicalAnnualPriceUsd: 26_500,
    flagshipIngredients: ["donanemab", "lecanemab", "donepezil", "memantine", "brexpiprazole"],
  },
  {
    slug: "ulcerative-colitis",
    name: "Ulcerative Colitis",
    aliases: ["ulcerative colitis", "uc"],
    area: "Immunology",
    whatItIs:
      "Chronic relapsing immune-mediated inflammation of the colonic mucosa causing bleeding, urgency, and hospitalization risk.",
    unmetNeed:
      "IL-23 oral peptides (icotrokinra), TL1A antibodies, and dual-pathway regimens pushing clinical remission above current ~25% ceilings.",
    usPrevalence: 1_280_000,
    annualGrowthPct: 1.9,
    diagnosedTreatedPct: 68,
    typicalAnnualPriceUsd: 54_000,
    flagshipIngredients: [
      "guselkumab",
      "ustekinumab",
      "risankizumab",
      "upadacitinib",
      "tofacitinib",
      "vedolizumab",
      "ozanimod",
      "etrasimod",
      "infliximab",
      "adalimumab",
      "golimumab",
    ],
  },
  {
    slug: "crohns-disease",
    name: "Crohn's Disease",
    aliases: ["crohn disease", "crohn's disease", "crohns disease"],
    area: "Immunology",
    whatItIs:
      "Transmural inflammatory bowel disease affecting any segment of the GI tract, frequently leading to strictures and fistulas.",
    unmetNeed:
      "Anti-TL1A, IL-23, and oral integrin/peptide regimens achieving durable mucosal healing and anti-fibrotic benefit.",
    usPrevalence: 1_050_000,
    annualGrowthPct: 1.8,
    diagnosedTreatedPct: 70,
    typicalAnnualPriceUsd: 58_000,
    flagshipIngredients: [
      "risankizumab",
      "guselkumab",
      "ustekinumab",
      "upadacitinib",
      "vedolizumab",
      "infliximab",
      "adalimumab",
      "icotrokinra",
    ],
  },
  {
    slug: "psoriasis",
    name: "Plaque Psoriasis",
    aliases: ["psoriasis", "plaque psoriasis", "psoriatic arthritis"],
    area: "Immunology",
    whatItIs:
      "Autoimmune IL-23/IL-17 skin and joint inflammation driving thick scaly plaques and systemic cardiometabolic risk.",
    unmetNeed:
      "Biologic-grade oral peptides (icotrokinra) and next-gen TYK2 inhibitors delivering PASI-90 efficacy without injections.",
    usPrevalence: 7_800_000,
    annualGrowthPct: 1.4,
    diagnosedTreatedPct: 38,
    typicalAnnualPriceUsd: 48_000,
    flagshipIngredients: [
      "guselkumab",
      "risankizumab",
      "ixekizumab",
      "secukinumab",
      "ustekinumab",
      "deucravacitinib",
      "apremilast",
      "adalimumab",
      "icotrokinra",
    ],
  },
  {
    slug: "atopic-dermatitis",
    name: "Atopic Dermatitis (Eczema)",
    aliases: ["atopic dermatitis", "eczema"],
    area: "Immunology",
    whatItIs:
      "Chronic Type-2 skin barrier inflammation causing severe itch, sleep disruption, and recurrent skin infections.",
    unmetNeed:
      "OX40/OX40L remittive biologics, IL-13 upgrades with less frequent dosing, and safer topical/oral options.",
    usPrevalence: 16_500_000,
    annualGrowthPct: 1.4,
    diagnosedTreatedPct: 34,
    typicalAnnualPriceUsd: 32_000,
    flagshipIngredients: [
      "dupilumab",
      "lebrikizumab",
      "tralokinumab",
      "upadacitinib",
      "abrocitinib",
      "ruxolitinib",
    ],
  },
  {
    slug: "rheumatoid-arthritis",
    name: "Rheumatoid Arthritis",
    aliases: ["rheumatoid arthritis", "arthritis, rheumatoid"],
    area: "Immunology",
    whatItIs:
      "Systemic autoimmune synovitis destroying joint cartilage and bone, predominantly affecting middle-aged adults.",
    unmetNeed:
      "Precision FcRn/B-cell/BTK immunomodulators and safer targeted orals after TNF and JAK cycling.",
    usPrevalence: 1_550_000,
    annualGrowthPct: 1.2,
    diagnosedTreatedPct: 74,
    typicalAnnualPriceUsd: 44_000,
    flagshipIngredients: [
      "adalimumab",
      "etanercept",
      "upadacitinib",
      "tofacitinib",
      "baricitinib",
      "abatacept",
      "tocilizumab",
      "golimumab",
    ],
  },
  {
    slug: "systemic-lupus-erythematosus",
    name: "Systemic Lupus Erythematosus (SLE)",
    aliases: ["systemic lupus erythematosus", "lupus erythematosus, systemic", "lupus nephritis", "sle"],
    area: "Immunology",
    whatItIs:
      "A complex multi-organ autoimmune disease driven by autoantibodies against nuclear antigens, causing kidney, skin, and CNS flares.",
    unmetNeed:
      "FcRn blockers (nipocalimab), CD19 CAR-T/TCE reset, and oral TYK2/TLR7 inhibitors reducing chronic steroid damage.",
    usPrevalence: 320_000,
    annualGrowthPct: 1.6,
    diagnosedTreatedPct: 64,
    typicalAnnualPriceUsd: 62_000,
    flagshipIngredients: ["belimumab", "anifrolumab", "voclosporin", "nipocalimab"],
  },
  {
    slug: "heart-failure",
    name: "Heart Failure",
    aliases: ["heart failure", "chronic heart failure", "hfpef", "hfref"],
    area: "Cardiometabolic",
    whatItIs:
      "Impaired ventricular filling or pumping (HFrEF and HFpEF), representing a top cause of hospitalization in adults over 65.",
    unmetNeed:
      "Incretin/cardiac myosin therapies and RNA Lp(a)/angiotensinogen agents reducing HFpEF hospitalizations.",
    usPrevalence: 6_700_000,
    annualGrowthPct: 2.1,
    diagnosedTreatedPct: 72,
    typicalAnnualPriceUsd: 6_400,
    flagshipIngredients: ["empagliflozin", "dapagliflozin", "sacubitril", "tirzepatide", "semaglutide", "mavacamten"],
  },
  {
    slug: "chronic-kidney-disease",
    name: "Chronic Kidney Disease (CKD)",
    aliases: ["chronic kidney disease", "diabetic kidney disease", "iga nephropathy"],
    area: "Cardiometabolic",
    whatItIs:
      "Progressive decline in glomerular filtration leading toward dialysis/transplant and amplified cardiovascular mortality.",
    unmetNeed:
      "Targeted IgA nephropathy (APRIL/complement) blockers and GLP-1 + SGLT2 + nsMRA triple-pillar preservation.",
    usPrevalence: 35_500_000,
    annualGrowthPct: 1.7,
    diagnosedTreatedPct: 28,
    typicalAnnualPriceUsd: 9_800,
    flagshipIngredients: ["dapagliflozin", "empagliflozin", "finerenone", "semaglutide", "iptacopan"],
  },
  {
    slug: "parkinsons-disease",
    name: "Parkinson's Disease",
    aliases: ["parkinson disease", "parkinson's disease", "parkinsons disease"],
    area: "Neurology / CNS",
    whatItIs:
      "Progressive loss of dopaminergic neurons producing tremor, rigidity, bradykinesia, and non-motor decline.",
    unmetNeed:
      "Alpha-synuclein antibodies, LRRK2/GBA inhibitors, and continuous subcutaneous levodopa pumps preventing off-episodes.",
    usPrevalence: 1_120_000,
    annualGrowthPct: 2.4,
    diagnosedTreatedPct: 76,
    typicalAnnualPriceUsd: 16_000,
    flagshipIngredients: ["levodopa", "carbidopa", "pimavanserin", "istradefylline"],
  },
];

const NON_DISEASE_RE =
  /^(healthy(\s+volunteers|\s+subjects|\s+adults|\s+participants)?|pharmacokinetics|bioequivalence|drug\s+interaction|normal\s+volunteers)$/i;

const CURATED_BY_ALIAS = new Map<string, CuratedDiseaseSpec>();
for (const spec of CURATED_SPECS) {
  CURATED_BY_ALIAS.set(spec.name.toLowerCase(), spec);
  CURATED_BY_ALIAS.set(spec.slug.toLowerCase(), spec);
  for (const a of spec.aliases) CURATED_BY_ALIAS.set(a.toLowerCase(), spec);
}

export function slugifyDisease(name: string): string {
  return name
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 72);
}

export function inferTherapeuticArea(text: string): TherapeuticArea {
  const s = text.toLowerCase();
  if (
    /cancer|carcinoma|leukemia|lymphoma|myeloma|sarcoma|melanoma|tumor|oncolog|neoplasm|glioma|glioblastoma|mesothelioma/.test(
      s,
    )
  )
    return "Oncology";
  if (
    /obesity|overweight|diabetes|weight|cardio|heart|hypertension|lipid|cholesterol|thromb|stroke|renal|kidney|nephro|mash|nash|metabolic|atherosclerosis/.test(
      s,
    )
  )
    return "Cardiometabolic";
  if (
    /arthritis|psoriasis|colitis|crohn|lupus|autoimmune|eczema|atopic|dermatitis|inflammatory|vasculitis|uveitis|hidradenitis|myasthenia|sjogren/.test(
      s,
    )
  )
    return "Immunology";
  if (
    /alzheimer|parkinson|schizo|depress|epilep|seizure|migraine|neuro|brain|dementia|multiple sclerosis|bipolar|pain|insomnia|anxiety|autism|als/.test(
      s,
    )
  )
    return "Neurology / CNS";
  if (
    /asthma|copd|pulmonary|respiratory|bronch|sinus|rhinitis|sleep apnea/.test(
      s,
    )
  )
    return "Respiratory";
  if (
    /dystrophy|fibrosis|cystic|amyloid|hemophilia|sickle|sma|gaucher|fabry|pompe|huntington|angioedema|orphan|rare|genetic|thalassemia|ataxia/.test(
      s,
    )
  )
    return "Rare / Genetic";
  if (
    /hiv|covid|sars|influenza|rsv|hepatitis|viral|bacteria|infect|malaria|tuberculosis|sepsis|fungal|pneumonia/.test(
      s,
    )
  )
    return "Infectious";
  return "Specialty Medicine";
}

function areaFallbackProfile(
  area: TherapeuticArea,
  rawName: string,
): {
  usPrevalence: number;
  annualGrowthPct: number;
  diagnosedTreatedPct: number;
  typicalAnnualPriceUsd: number;
  whatItIs: string;
  unmetNeed: string;
} {
  switch (area) {
    case "Oncology":
      return {
        usPrevalence: 185_000,
        annualGrowthPct: 1.7,
        diagnosedTreatedPct: 62,
        typicalAnnualPriceUsd: 130_000,
        whatItIs: `${rawName} is an oncologic indication actively targeted across biomarker-selected and late-stage clinical development programs.`,
        unmetNeed:
          "Higher durable response rates, resistance-overcoming ADCs/bispecifics, and tolerable combination regimens.",
      };
    case "Cardiometabolic":
      return {
        usPrevalence: 4_800_000,
        annualGrowthPct: 1.9,
        diagnosedTreatedPct: 44,
        typicalAnnualPriceUsd: 7_200,
        whatItIs: `${rawName} is a chronic cardiometabolic condition driven by metabolic, vascular, or organ-stress pathways requiring long-term management.`,
        unmetNeed:
          "Outcomes-proven therapies that cut hospitalization, preserve organ function, and improve patient adherence.",
      };
    case "Immunology":
      return {
        usPrevalence: 920_000,
        annualGrowthPct: 1.6,
        diagnosedTreatedPct: 54,
        typicalAnnualPriceUsd: 48_000,
        whatItIs: `${rawName} is an immune-mediated inflammatory disorder marked by dysregulated cytokine or autoantibody signaling.`,
        unmetNeed:
          "Oral biologic-like efficacy, steroid-sparing remission, and targeted pathway reset for refractory patients.",
      };
    case "Neurology / CNS":
      return {
        usPrevalence: 1_450_000,
        annualGrowthPct: 1.8,
        diagnosedTreatedPct: 52,
        typicalAnnualPriceUsd: 22_000,
        whatItIs: `${rawName} affects central or peripheral nervous system function, impacting cognition, mood, sleep, or motor control.`,
        unmetNeed:
          "Disease-modifying mechanisms and CNS-penetrant agents with cleaner tolerability than older symptomatic standards.",
      };
    case "Rare / Genetic":
      return {
        usPrevalence: 28_000,
        annualGrowthPct: 1.3,
        diagnosedTreatedPct: 68,
        typicalAnnualPriceUsd: 245_000,
        whatItIs: `${rawName} is a specialized or genetic disorder with concentrated specialist care and high per-patient medical burden.`,
        unmetNeed:
          "Durable genetic/RNA correction or targeted enzyme/protein modulators where few approved options exist.",
      };
    case "Respiratory":
      return {
        usPrevalence: 3_600_000,
        annualGrowthPct: 1.3,
        diagnosedTreatedPct: 50,
        typicalAnnualPriceUsd: 11_000,
        whatItIs: `${rawName} impacts airway, parenchymal, or pulmonary vascular function, limiting breathing capacity and exercise tolerance.`,
        unmetNeed:
          "Targeted biologics and long-acting inhaled/oral therapies that reduce exacerbations and disease progression.",
      };
    case "Infectious":
      return {
        usPrevalence: 2_400_000,
        annualGrowthPct: 1.1,
        diagnosedTreatedPct: 46,
        typicalAnnualPriceUsd: 2_400,
        whatItIs: `${rawName} is an infectious condition addressed by preventive vaccines, antivirals, or antimicrobial therapeutics.`,
        unmetNeed:
          "Broader strain protection, single-dose convenience, and resistance-proof antimicrobial agents.",
      };
    default:
      return {
        usPrevalence: 640_000,
        annualGrowthPct: 1.4,
        diagnosedTreatedPct: 48,
        typicalAnnualPriceUsd: 16_500,
        whatItIs: `${rawName} is a medical indication with active biopharmaceutical clinical evaluation tracked in ClinicalTrials.gov.`,
        unmetNeed:
          "More effective targeted treatments with improved safety and real-world patient convenience.",
      };
  }
}

export function classifyTreatmentDirection(
  text: string,
  applType?: string | null,
): TreatmentDirectionId {
  const s = text.toLowerCase();
  if (
    /glp-1|gip|incretin|tirzepatide|semaglutide|liraglutide|dulaglutide|orforglipron|retatrutide|cagrilintide|amylin|glucagon|metabolic hormone|maridebart/.test(
      s,
    )
  ) {
    return "glp1-incretin";
  }
  if (
    /antibody-drug conjugate|\badc\b|vedotin|deruxtecan|govitecan|ozogamicin|soravtansine|tansine|mafodotin|bispecific|t-cell engager|\btce\b|amivantamab|teclistamab|talquetamab|mosunetuzumab|epcoritamab|glofitamab|tarlatamab/.test(
      s,
    )
  ) {
    return "adc-bispecific";
  }
  if (
    /gene therapy|car-t|\bcar t\b|crispr|cas9|sirna|antisense|\baso\b|\bmrna\b|lipid nanoparticle|oligonucleotide|aav|viral vector|cell therapy|ciltacabtagene|eteplirsen|golodirsen|siran\b|sen\b|gen\b/.test(
      s,
    )
  ) {
    return "cell-gene-rna";
  }
  if (
    /vaccine|immuniz|neoantigen|oncolytic|mrna-\d{4}|adjuvant|checkpoint|pembrolizumab|nivolumab|atezolizumab|durvalumab|dostarlimab|ipilimumab/.test(
      s,
    )
  ) {
    return "vaccine-immuno";
  }
  if (
    applType?.toUpperCase() === "BLA" ||
    /monoclonal|biologic|\bmab\b|zumab|ximab|tumab|lumab|mumab|subcutaneous injection|fusion protein/.test(
      s,
    )
  ) {
    return "biologic-mab";
  }
  if (
    /inhibitor|antagonist|agonist|degrader|tablet|capsule|oral|tinib\b|ciclib\b|parib\b|glutide|glitazone|statin|flozin\b|sartan\b|prazole\b|pril\b|entan\b|sertib\b|metformin|lenalidomide|pomalidomide|venetoclax|sonrotoclax|seltorexant|icotrokinra/.test(
      s,
    )
  ) {
    return "small-molecule";
  }
  return "specialty-modulator";
}

function phaseRank(phase: string): number {
  const s = phase.toUpperCase();
  if (s.includes("4")) return 4;
  if (s.includes("3")) return 3;
  if (s.includes("2")) return 2;
  if (s.includes("1")) return 1;
  return 0;
}

const NOISE_INTERVENTIONS = new Set([
  "placebo",
  "saline",
  "normal saline",
  "standard of care",
  "best supportive care",
  "matched placebo",
  "vehicle",
  "diet and exercise",
  "counseling",
  "observation",
  "sham",
]);

function extractDrugTokens(interventions: string[], flagship: string[]): string[] {
  const out = new Set<string>(flagship.map((x) => x.toLowerCase()));
  for (const iv of interventions) {
    const clean = iv.toLowerCase().trim();
    if (!clean || NOISE_INTERVENTIONS.has(clean)) continue;
    for (const part of clean.split(/[;,+/()]+/)) {
      const tok = part.trim();
      if (tok.length >= 5 && !NOISE_INTERVENTIONS.has(tok) && !/^(tablet|capsule|mg|injection|oral|solution|cream|intravenous|subcutaneous)$/.test(tok)) {
        out.add(tok);
      }
    }
  }
  return [...out];
}

export type CanonicalDiseaseGroup = {
  slug: string;
  name: string;
  rawNames: string[];
  area: TherapeuticArea;
  whatItIs: string;
  unmetNeed: string;
  usPrevalence: number;
  annualGrowthPct: number;
  diagnosedTreatedPct: number;
  typicalAnnualPriceUsd: number;
  epiBasis: "Published US epidemiology benchmark" | "Therapeutic category estimate";
  flagshipIngredients: string[];
  trials: RegistryTrial[];
  tickerSet: Set<string>;
};

export type DiseaseDirectoryItem = {
  slug: string;
  name: string;
  area: TherapeuticArea;
  usPrevalence: number;
  annualGrowthPct: number;
  projected10YPatients: number;
  estAnnualMarketUsd: number;
  epiBasis: CanonicalDiseaseGroup["epiBasis"];
  trialCount: number;
  phase3Count: number;
  companyCount: number;
  approvedDrugCount: number;
  directions: TreatmentDirectionId[];
  topTickers: string[];
};

export type DiseaseDirectionSummary = TreatmentDirectionMeta & {
  trialCount: number;
  approvedCount: number;
  furthestPhase: string;
  sampleMolecules: string[];
};

export type DiseaseMatchedProduct = {
  company: PublicCompany;
  modeled: ModeledProduct;
  direction: TreatmentDirectionId;
  matchReason: "Flagship indication match" | "Active trial match";
};

export type DiseaseCompetitorRow = {
  company: PublicCompany;
  latestPrice: number | null;
  dayChangePct: number | null;
  totalSecRevenueUsd: number | null;
  totalSecRdUsd: number | null;
  matchedProductsCount: number;
  matchedProductsEstSalesUsd: number;
  trialCount: number;
  phase3Count: number;
  phase2Count: number;
  phase1Count: number;
  directions: TreatmentDirectionId[];
  nextCatalystDate: string | null;
};

export type DiseaseDetail = {
  group: CanonicalDiseaseGroup;
  projected5YPatients: number;
  projected10YPatients: number;
  estAnnualMarketUsd: number;
  directions: DiseaseDirectionSummary[];
  competitors: DiseaseCompetitorRow[];
  matchedProducts: DiseaseMatchedProduct[];
  trials: (RegistryTrial & { direction: TreatmentDirectionId })[];
};

function resolveCanonicalSpec(rawName: string): CuratedDiseaseSpec | null {
  const lower = rawName.trim().toLowerCase();
  const direct = CURATED_BY_ALIAS.get(lower);
  if (direct) return direct;
  if (/non[- ]small[- ]cell lung|nsclc/i.test(rawName)) {
    return CURATED_SPECS.find((s) => s.slug === "non-small-cell-lung-cancer") || null;
  }
  if (/type\s*2\s*diabetes|diabetes mellitus,\s*type\s*2/i.test(rawName)) {
    return CURATED_SPECS.find((s) => s.slug === "type-2-diabetes")!;
  }
  if (/alzheimer/i.test(rawName)) {
    return CURATED_SPECS.find((s) => s.slug === "alzheimers-disease")!;
  }
  if (/pancreatic/i.test(rawName) && /cancer|adenocarcinoma|pdac/i.test(rawName)) {
    return CURATED_SPECS.find((s) => s.slug === "pancreatic-cancer")!;
  }
  if (/multiple myeloma/i.test(rawName)) {
    return CURATED_SPECS.find((s) => s.slug === "multiple-myeloma")!;
  }
  if (/chronic lymphocytic leukemia/i.test(rawName)) {
    return CURATED_SPECS.find((s) => s.slug === "chronic-lymphocytic-leukemia")!;
  }
  if (/hereditary angioedema/i.test(rawName)) {
    return CURATED_SPECS.find((s) => s.slug === "hereditary-angioedema")!;
  }
  if (/duchenne muscular dystrophy/i.test(rawName)) {
    return CURATED_SPECS.find((s) => s.slug === "duchenne-muscular-dystrophy")!;
  }
  if (/pulmonary.*hypertension/i.test(rawName)) {
    return CURATED_SPECS.find((s) => s.slug === "pulmonary-arterial-hypertension")!;
  }
  if (/major depressive|treatment-resistant depression/i.test(rawName)) {
    return CURATED_SPECS.find((s) => s.slug === "major-depressive-disorder")!;
  }
  if (/ulcerative colitis/i.test(rawName)) {
    return CURATED_SPECS.find((s) => s.slug === "ulcerative-colitis")!;
  }
  if (/crohn/i.test(rawName)) {
    return CURATED_SPECS.find((s) => s.slug === "crohns-disease")!;
  }
  return null;
}

export function groupCanonicalDiseases(data: Coverage): CanonicalDiseaseGroup[] {
  const groups = new Map<
    string,
    {
      spec: CuratedDiseaseSpec | null;
      displayName: string;
      rawNames: Set<string>;
      trials: Map<string, RegistryTrial>;
      tickerSet: Set<string>;
    }
  >();

  for (const trial of data.trials) {
    for (const rawCondition of trial.conditions) {
      const trimmed = rawCondition.trim();
      if (!trimmed || NON_DISEASE_RE.test(trimmed)) continue;
      const spec = resolveCanonicalSpec(trimmed);
      const slug = spec ? spec.slug : slugifyDisease(trimmed);
      if (!slug) continue;

      let entry = groups.get(slug);
      if (!entry) {
        entry = {
          spec,
          displayName: spec ? spec.name : trimmed,
          rawNames: new Set(),
          trials: new Map(),
          tickerSet: new Set(),
        };
        groups.set(slug, entry);
      }
      entry.rawNames.add(trimmed);
      entry.trials.set(trial.id, trial);
      entry.tickerSet.add(trial.ticker);
    }
  }

  const out: CanonicalDiseaseGroup[] = [];
  for (const [slug, g] of groups) {
    const trials = [...g.trials.values()].sort(
      (a, b) => phaseRank(b.phase) - phaseRank(a.phase) || b.date.localeCompare(a.date),
    );
    if (g.spec) {
      out.push({
        slug,
        name: g.spec.name,
        rawNames: [...g.rawNames],
        area: g.spec.area,
        whatItIs: g.spec.whatItIs,
        unmetNeed: g.spec.unmetNeed,
        usPrevalence: g.spec.usPrevalence,
        annualGrowthPct: g.spec.annualGrowthPct,
        diagnosedTreatedPct: g.spec.diagnosedTreatedPct,
        typicalAnnualPriceUsd: g.spec.typicalAnnualPriceUsd,
        epiBasis: "Published US epidemiology benchmark",
        flagshipIngredients: g.spec.flagshipIngredients,
        trials,
        tickerSet: g.tickerSet,
      });
    } else {
      const area = inferTherapeuticArea([g.displayName, ...g.rawNames].join(" "));
      const fb = areaFallbackProfile(area, g.displayName);
      out.push({
        slug,
        name: g.displayName,
        rawNames: [...g.rawNames],
        area,
        whatItIs: fb.whatItIs,
        unmetNeed: fb.unmetNeed,
        usPrevalence: fb.usPrevalence,
        annualGrowthPct: fb.annualGrowthPct,
        diagnosedTreatedPct: fb.diagnosedTreatedPct,
        typicalAnnualPriceUsd: fb.typicalAnnualPriceUsd,
        epiBasis: "Therapeutic category estimate",
        flagshipIngredients: [],
        trials,
        tickerSet: g.tickerSet,
      });
    }
  }
  return out.sort(
    (a, b) =>
      b.trials.length - a.trials.length ||
      b.tickerSet.size - a.tickerSet.size ||
      a.name.localeCompare(b.name),
  );
}

function matchProductToDisease(
  drug: PublicDrug,
  flagshipSet: string[],
  trialTokens: string[],
): "Flagship indication match" | "Active trial match" | null {
  if (drug.status === "Discontinued") return null;
  const hay = `${drug.name} ${drug.ingredient || ""}`.toLowerCase();
  for (const ing of flagshipSet) {
    if (ing.length >= 4 && hay.includes(ing)) {
      return "Flagship indication match";
    }
  }
  for (const tok of trialTokens) {
    if (tok.length >= 6 && hay.includes(tok)) {
      return "Active trial match";
    }
  }
  return null;
}

export function projectPatients(
  baseline: number,
  annualGrowthPct: number,
  yearsAhead: number,
  scenarioMultiplier = 1,
): number {
  const rate = (annualGrowthPct / 100) * scenarioMultiplier;
  return Math.round(baseline * Math.pow(1 + rate, yearsAhead));
}

export function buildDiseaseDirectory(data: Coverage): DiseaseDirectoryItem[] {
  const groups = groupCanonicalDiseases(data);

  return groups.map((g) => {
    const dirSet = new Set<TreatmentDirectionId>();
    let phase3Count = 0;
    const allInterventions: string[] = [];
    for (const t of g.trials) {
      if (phaseRank(t.phase) >= 3) phase3Count++;
      const nonNoise = t.interventions.filter(
        (iv) => !NOISE_INTERVENTIONS.has(iv.toLowerCase().trim()),
      );
      for (const iv of nonNoise) allInterventions.push(iv);
      dirSet.add(
        classifyTreatmentDirection([t.title, ...nonNoise].join(" "), null),
      );
    }

    const trialTokens = extractDrugTokens(allInterventions, []);
    const matchedCompanies = new Set<string>(g.tickerSet);
    let approvedDrugCount = 0;
    const seenDrugKeys = new Set<string>();

    // Scan flagship companies + trial sponsors for matched FDA drugs
    for (const company of data.companies) {
      if (!company.drugs.length) continue;
      let companyHasMatch = false;
      for (const drug of company.drugs) {
        const hit = matchProductToDisease(
          drug,
          g.flagshipIngredients,
          trialTokens,
        );
        if (hit) {
          companyHasMatch = true;
          const dk = `${company.id}:${drug.name}`;
          if (!seenDrugKeys.has(dk)) {
            seenDrugKeys.add(dk);
            approvedDrugCount++;
          }
          dirSet.add(
            classifyTreatmentDirection(
              `${drug.name} ${drug.ingredient || ""}`,
              drug.applType,
            ),
          );
        }
      }
      if (companyHasMatch) matchedCompanies.add(company.id);
    }

    const projected10YPatients = projectPatients(
      g.usPrevalence,
      g.annualGrowthPct,
      10,
      1,
    );
    const estAnnualMarketUsd =
      g.usPrevalence *
      (g.diagnosedTreatedPct / 100) *
      g.typicalAnnualPriceUsd;

    const companyCounts = new Map<string, number>();
    for (const t of g.trials) {
      companyCounts.set(t.ticker, (companyCounts.get(t.ticker) || 0) + 1);
    }
    for (const cid of matchedCompanies) {
      if (!companyCounts.has(cid)) companyCounts.set(cid, 0);
    }
    const topTickers = [...companyCounts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 6)
      .map(([cid]) => cid.toUpperCase());

    return {
      slug: g.slug,
      name: g.name,
      area: g.area,
      usPrevalence: g.usPrevalence,
      annualGrowthPct: g.annualGrowthPct,
      projected10YPatients,
      estAnnualMarketUsd,
      epiBasis: g.epiBasis,
      trialCount: g.trials.length,
      phase3Count,
      companyCount: matchedCompanies.size,
      approvedDrugCount,
      directions: [...dirSet],
      topTickers,
    };
  });
}

export function findDiseaseGroup(
  data: Coverage,
  idOrSlug: string,
): CanonicalDiseaseGroup | null {
  const groups = groupCanonicalDiseases(data);
  const target = decodeURIComponent(idOrSlug).trim().toLowerCase();
  const spec = resolveCanonicalSpec(target);
  if (spec) {
    const bySpec = groups.find((g) => g.slug === spec.slug);
    if (bySpec) return bySpec;
  }
  return (
    groups.find(
      (g) =>
        g.slug.toLowerCase() === target ||
        g.name.toLowerCase() === target ||
        g.rawNames.some((r) => r.toLowerCase() === target),
    ) || null
  );
}

export function buildDiseaseDetail(
  data: Coverage,
  idOrSlug: string,
  modelProducts?: ProductModeler,
): DiseaseDetail | null {
  const group = findDiseaseGroup(data, idOrSlug);
  if (!group) return null;

  const allInterventions = group.trials.flatMap((t) =>
    t.interventions.filter(
      (iv) => !NOISE_INTERVENTIONS.has(iv.toLowerCase().trim()),
    ),
  );
  const trialTokens = extractDrugTokens(allInterventions, []);

  const enrichedTrials = group.trials.map((t) => {
    const nonNoise = t.interventions.filter(
      (iv) => !NOISE_INTERVENTIONS.has(iv.toLowerCase().trim()),
    );
    return {
      ...t,
      direction: classifyTreatmentDirection(
        [t.title, ...nonNoise].join(" "),
        null,
      ),
    };
  });

  // Match FDA products across covered companies and pull SEC-anchored modeled sales
  const matchedProducts: DiseaseMatchedProduct[] = [];
  const dirBuckets = new Map<
    TreatmentDirectionId,
    {
      trials: number;
      approved: number;
      maxPhase: number;
      molecules: Set<string>;
    }
  >();

  const ensureBucket = (id: TreatmentDirectionId) => {
    let b = dirBuckets.get(id);
    if (!b) {
      b = { trials: 0, approved: 0, maxPhase: 0, molecules: new Set() };
      dirBuckets.set(id, b);
    }
    return b;
  };

  for (const t of enrichedTrials) {
    const b = ensureBucket(t.direction);
    b.trials++;
    b.maxPhase = Math.max(b.maxPhase, phaseRank(t.phase));
    for (const iv of t.interventions) {
      const clean = iv.trim();
      if (clean && !NOISE_INTERVENTIONS.has(clean.toLowerCase()) && b.molecules.size < 4) {
        b.molecules.add(clean);
      }
    }
  }

  const companyMatchedProducts = new Map<string, DiseaseMatchedProduct[]>();
  const companyMap = new Map(data.companies.map((c) => [c.id, c]));

  for (const company of data.companies) {
    if (!company.drugs.length) continue;
    const rawHits: {
      drug: PublicDrug;
      reason: "Flagship indication match" | "Active trial match";
    }[] = [];
    const seenBrand = new Set<string>();
    for (const drug of company.drugs) {
      const reason = matchProductToDisease(
        drug,
        group.flagshipIngredients,
        trialTokens,
      );
      if (reason && !seenBrand.has(drug.name)) {
        seenBrand.add(drug.name);
        rawHits.push({ drug, reason });
      }
    }
    if (!rawHits.length) continue;

    const modeledAll: ModeledProduct[] = modelProducts
      ? modelProducts(company, data.asOf)
      : rawHits.map((hit) => ({
          key: `${hit.drug.application}:${hit.drug.name}`,
          drug: hit.drug,
          archetype: {
            name: "Specialty Pharma",
            eligiblePatients: 320_000,
            treatedSharePct: 11,
            annualPriceUsd: group.typicalAnnualPriceUsd,
            marginPct: 29,
            decayAfterCliff: 0.4,
            stagePos: [0.65, 0.36, 0.6, 0.88],
            stageCostUsd: [22e6, 58e6, 160e6, 22e6],
            stageDurationQ: [4, 6, 8, 4],
          },
          remainingProtectionYears: null,
          estSalesUsd: 0,
          estMarginPct: 0,
          estDcfUsd: 0,
          salesRangeLowUsd: null,
          salesRangeHighUsd: null,
          dcfRangeLowUsd: null,
          dcfRangeHighUsd: null,
          qualityGrade: "E" as const,
          qualityLabel: "Grade E · N/A",
          qualityReason: "Insufficient data without SEC revenue model.",
          isBiosimilar: Boolean(hit.drug.regulatoryPathway?.includes("351(k)")),
          launchAgeYears: null,
          eligiblePatients: 320_000,
          treatedSharePct: 11,
          annualPriceUsd: group.typicalAnnualPriceUsd,
          decayAfterCliff: 0.4,
          basis: "Insufficient data" as const,
        }));
    const modeledByKey = new Map(
      modeledAll.map((m) => [`${m.drug.application}:${m.drug.name}`, m]),
    );
    const modeledByName = new Map(modeledAll.map((m) => [m.drug.name, m]));

    for (const hit of rawHits) {
      const modeled =
        modeledByKey.get(`${hit.drug.application}:${hit.drug.name}`) ||
        modeledByName.get(hit.drug.name);
      if (!modeled) continue;
      const direction = classifyTreatmentDirection(
        `${hit.drug.name} ${hit.drug.ingredient || ""}`,
        hit.drug.applType,
      );
      const item: DiseaseMatchedProduct = {
        company,
        modeled,
        direction,
        matchReason: hit.reason,
      };
      matchedProducts.push(item);
      const list = companyMatchedProducts.get(company.id) || [];
      list.push(item);
      companyMatchedProducts.set(company.id, list);

      const b = ensureBucket(direction);
      b.approved++;
      b.maxPhase = Math.max(b.maxPhase, 4);
      if (b.molecules.size < 4) b.molecules.add(hit.drug.name);
    }
  }

  matchedProducts.sort(
    (a, b) =>
      b.modeled.estSalesUsd - a.modeled.estSalesUsd ||
      (a.matchReason === "Flagship indication match" ? -1 : 1) -
        (b.matchReason === "Flagship indication match" ? -1 : 1),
  );

  // Build competitor leaderboard combining trial sponsors and product holders
  const involvedCompanyIds = new Set<string>([
    ...group.tickerSet,
    ...companyMatchedProducts.keys(),
  ]);
  const competitors: DiseaseCompetitorRow[] = [];

  for (const cid of involvedCompanyIds) {
    const company = companyMap.get(cid);
    if (!company) continue;
    const cTrials = enrichedTrials.filter((t) => t.ticker === cid);
    const cProds = companyMatchedProducts.get(cid) || [];
    const dirSet = new Set<TreatmentDirectionId>([
      ...cTrials.map((t) => t.direction),
      ...cProds.map((p) => p.direction),
    ]);
    const hist = data.prices[cid] || [];
    const latest = hist.at(-1);
    const prev = hist.at(-2);
    const dayChangePct =
      latest && prev && prev.close > 0
        ? (latest.close / prev.close - 1) * 100
        : null;
    const nextCatalystDate =
      cTrials
        .filter((t) => t.completion && t.completion >= data.asOf)
        .map((t) => t.completion!)
        .sort()[0] || null;

    competitors.push({
      company,
      latestPrice: latest?.close ?? null,
      dayChangePct,
      totalSecRevenueUsd: company.financials?.revenueUsd ?? null,
      totalSecRdUsd: company.financials?.rdUsd ?? null,
      matchedProductsCount: cProds.length,
      matchedProductsEstSalesUsd: cProds.reduce(
        (s, p) => s + p.modeled.estSalesUsd,
        0,
      ),
      trialCount: cTrials.length,
      phase3Count: cTrials.filter((t) => phaseRank(t.phase) === 3).length,
      phase2Count: cTrials.filter((t) => phaseRank(t.phase) === 2).length,
      phase1Count: cTrials.filter((t) => phaseRank(t.phase) === 1).length,
      directions: [...dirSet],
      nextCatalystDate,
    });
  }

  competitors.sort(
    (a, b) =>
      b.matchedProductsEstSalesUsd - a.matchedProductsEstSalesUsd ||
      b.phase3Count - a.phase3Count ||
      b.trialCount - a.trialCount ||
      (b.totalSecRevenueUsd ?? 0) - (a.totalSecRevenueUsd ?? 0),
  );

  const phaseLabels = ["Early / N/A", "Phase 1", "Phase 2", "Phase 3", "FDA Approved"];
  const directions: DiseaseDirectionSummary[] = [...dirBuckets.entries()]
    .map(([id, b]) => ({
      ...TREATMENT_DIRECTIONS[id],
      trialCount: b.trials,
      approvedCount: b.approved,
      furthestPhase: phaseLabels[Math.min(4, b.maxPhase)] || "Active",
      sampleMolecules: [...b.molecules],
    }))
    .sort((a, b) => b.trialCount + b.approvedCount * 2 - (a.trialCount + a.approvedCount * 2));

  return {
    group,
    projected5YPatients: projectPatients(group.usPrevalence, group.annualGrowthPct, 5, 1),
    projected10YPatients: projectPatients(group.usPrevalence, group.annualGrowthPct, 10, 1),
    estAnnualMarketUsd:
      group.usPrevalence *
      (group.diagnosedTreatedPct / 100) *
      group.typicalAnnualPriceUsd,
    directions,
    competitors,
    matchedProducts: matchedProducts.slice(0, 60),
    trials: enrichedTrials,
  };
}
