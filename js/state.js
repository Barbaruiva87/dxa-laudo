const CONFIG_STORAGE_KEY = 'dxa_clinic_config_v1';

export const DEFAULT_CLINIC_CONFIG = {
  equipmentName: 'Hologic Horizon Wi',
  physicianName: '',
  mvsSpine: 0.032,
  mvsSpinePct: 3.2,
  mvsHip: 0.030,
  mvsHipPct: 3.0,
  mvsRadius: 0.021,
  mvsRadiusPct: 2.1,
  mvsWholeBody: 0.038,
  mvsWholeBodyPct: 3.8,
};

export function loadClinicConfig() {
  try {
    const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CLINIC_CONFIG };
    return { ...DEFAULT_CLINIC_CONFIG, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_CLINIC_CONFIG };
  }
}

export function saveClinicConfig(config) {
  const merged = { ...DEFAULT_CLINIC_CONFIG, ...config };
  try {
    localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(merged));
  } catch {
    // Ignore storage quota errors in restricted environments
  }
  return merged;
}

export function emptyRow() {
  return {
    area: null,
    bmc: null,
    bmd: null,
    tScore: null,
    pr: null,
    zScore: null,
    am: null,
    signAutoFixed: false,
  };
}

export const SPINE_COMBINATION_KEYS = [
  'L1-L4',
  'L1-L3',
  'L1-L2,L4',
  'L1,L3-L4',
  'L2-L4',
  'L1-L2',
  'L1,L3',
  'L1,L4',
  'L2-L3',
  'L2,L4',
  'L3-L4',
];

export const MEDICATION_OPTIONS = [
  'Actonel (risedronato)',
  'Boniva (ibandronato)',
  'Evista (raloxifeno)',
  'Forteo (teriparatida)',
  'Fosamax (alendronato)',
  'TRH (terapia hormonal)',
  'Miacalcin (calcitonina)',
  'Protelos (ranelato de estrôncio)',
  'Reclast (ácido zoledrônico)',
  'Prolia (denosumab)',
  'Vitamina D',
  'Cálcio',
];

export const CONDITION_OPTIONS = [
  'Anorexia ou bulimia',
  'Qualquer distúrbio convulsivo',
  'Asma ou enfisema',
  'Câncer',
  'Doença renal em estado terminal',
  'Doenças inflamatórias do intestino',
  'Hiperparatireoidismo',
  'Histerectomia',
];

export function createInitialState(clinicConfig = loadClinicConfig()) {
  const combinations = {};
  for (const key of SPINE_COMBINATION_KEYS) {
    combinations[key] = emptyRow();
  }

  return {
    activeTab: 'dxa', // 'dxa' | 'bodycomp'
    clinicConfig,
    patient: {
      name: '',
      id: '',
      sex: 'female', // 'female' | 'male'
      ethnicity: 'White',
      birthDate: '',
      age: null,
      menopauseAge: null,
      menopauseStatus: 'auto', // 'auto' | 'post' | 'transition' | 'pre'
      heightCm: null,
      weightKg: null,
      referringPhysician: '',
      clinicalIndication: '',
    },
    scanMeta: {
      scanDate: '',
      equipment: clinicConfig.equipmentName || 'Hologic Horizon Wi',
      softwareVersion: '',
      spineDb: '',
      hipDb: '',
      radiusDb: '',
    },
    spine: {
      enabled: true,
      vertebrae: {
        L1: emptyRow(),
        L2: emptyRow(),
        L3: emptyRow(),
        L4: emptyRow(),
      },
      combinations,
      selectedRegion: 'L1-L4',
      excludedReason: '',
    },
    hip: {
      enabled: true,
      side: 'left', // 'left' | 'right'
      neck: emptyRow(),
      total: emptyRow(),
      troch: emptyRow(),
      inter: emptyRow(),
      ward: emptyRow(),
    },
    radius: {
      enabled: false,
      side: 'left',
      third: emptyRow(),
      ud: emptyRow(),
      mid: emptyRow(),
      total: emptyRow(),
    },
    wholeBody: {
      enabled: false,
      isTBLH: false,
      bmd: null,
      tScore: null,
      zScore: null,
      fatPercent: null,
    },
    evolution: {
      enabled: false,
      sameScanner: true,
      priorDate: '',
      priorScanner: '',
      spinePriorBmd: null,
      hipPriorBmd: null,
      radiusPriorBmd: null,
      wholeBodyPriorBmd: null,
    },
    questionnaire: {
      loaded: false,
      q1_hipOrVertFx: null, // true | false | null
      q2_adultLowTraumaFx: null,
      q3_parentHipFx: null,
      q4_smoking: null,
      q5_glucocorticoids: null,
      q6_rheumatoidArthritis: null,
      q7_secondaryOsteoporosis: null,
      q8_alcohol3Plus: null,
      q9_osteoporosisTreatment: null,
      medications: [],
      medicationsOther: '',
      conditions: [],
      conditionsOther: '',
      maxHeightCm: null,
      menarcheAge: null,
      pregnancies: null,
      q17_preMenopause: null,
      q19_amenorrhea6m: null,
    },
    bodyComp: {
      weightKg: null,
      heightCm: null,
      bmdTotal: null,
      bmcTotalG: null,
      subtotalBmd: null,
      tScoreTotal: null,
      zScoreTotal: null,
      leanTotalKg: null,
      leanPercent: null,
      almKg: null,
      fatTotalKg: null,
      fatPercent: null,
      androidFatPercent: null,
      gynoidFatPercent: null,
      fmiDirect: null,
      lmiDirect: null,
      almiDirect: null,
      agRatioDirect: null,
      vatMassG: null,
      vatVolumeCm3: null,
      vatAreaCm2: null,
      rmrKcal: null,
      limbs: {
        leftArm: { bmd: null, bmc: null, leanG: null },
        rightArm: { bmd: null, bmc: null, leanG: null },
        leftLeg: { bmd: null, bmc: null, leanG: null },
        rightLeg: { bmd: null, bmc: null, leanG: null },
      },
    },
    reportOptions: {
      template: 'clinic', // 'clinic' | 'padi'
      scoreMode: 'auto', // 'auto' | 'tscore' | 'zscore'
      includePatientHeader: true,
      includeFraxSummary: false,
      includeGarvan: false,
      includedAlertIds: [],
      customNotes: '',
    },
    frax: {
      majorPct: null,
      hipPct: null,
    },
    garvan: {
      priorFracturesCount: null,
      fallsLast12m: 0,
      manualAny5: null,
      manualAny10: null,
      manualHip5: null,
      manualHip10: null,
    },
    images: [],
  };
}
