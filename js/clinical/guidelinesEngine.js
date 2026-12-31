/**
 * Motor de Diretrizes Clínicas: ISCD 2023 + CBR/PADI 2026 + ROS/NOGG 2025 + ABRASSO.
 */

import { countVertebraeInRegion } from './mathAudit.js';

const CORTICOID_REGEX =
  /(prednison|prednisol|dexamet|betamet|hidrocort|metilpred|deflazacort|cortico)/i;

export function resolveScoreType(patient, questionnaire, scoreMode) {
  if (scoreMode === 'tscore') return { type: 'tscore', reason: 'Seleção manual (T-score)' };
  if (scoreMode === 'zscore') return { type: 'zscore', reason: 'Seleção manual (Z-score)' };

  const age = patient.age;
  if (patient.sex === 'male') {
    if (age !== null && age < 50) {
      return { type: 'zscore', reason: 'Homem < 50 anos (ISCD 2023)' };
    }
    return { type: 'tscore', reason: 'Homem ≥ 50 anos (ISCD 2023)' };
  }

  // Sexo feminino
  if (patient.menopauseStatus === 'post' || patient.menopauseStatus === 'transition') {
    return { type: 'tscore', reason: 'Mulher pós-menopausa / climatério (ISCD 2023)' };
  }
  if (patient.menopauseStatus === 'pre') {
    return { type: 'zscore', reason: 'Mulher pré-menopausa (ISCD 2023)' };
  }

  // Auto: verifica idade da menopausa e pergunta 17
  if (patient.menopauseAge && patient.menopauseAge > 0) {
    return { type: 'tscore', reason: `Pós-menopausa (início aos ${patient.menopauseAge} anos)` };
  }
  if (questionnaire?.q17_preMenopause === true) {
    return { type: 'zscore', reason: 'Pré-menopausa informada no questionário' };
  }
  if (questionnaire?.q17_preMenopause === false) {
    return { type: 'tscore', reason: 'Não está em pré-menopausa (questionário)' };
  }
  if (age !== null && age < 45) {
    return { type: 'zscore', reason: 'Mulher < 45 anos sem registro de menopausa' };
  }
  return { type: 'tscore', reason: 'Mulher ≥ 45 anos (padrão ISCD 2023)' };
}

export function getValidSitesSummary(state, activeScoreType) {
  const scoreKey = activeScoreType === 'zscore' ? 'zScore' : 'tScore';
  const sites = [];

  if (state.spine.enabled && countVertebraeInRegion(state.spine.selectedRegion) >= 2) {
    const row = state.spine.combinations[state.spine.selectedRegion];
    if (row && row.bmd !== null) {
      sites.push({
        key: 'spine',
        label: `Coluna lombar (${state.spine.selectedRegion})`,
        bmd: row.bmd,
        score: row[scoreKey],
        tScore: row.tScore,
        zScore: row.zScore,
      });
    }
  }

  if (state.hip.enabled) {
    const sideLabel = state.hip.side === 'right' ? 'direito' : 'esquerdo';
    if (state.hip.neck?.bmd !== null) {
      sites.push({
        key: 'hip_neck',
        label: `Colo do fêmur ${sideLabel}`,
        bmd: state.hip.neck.bmd,
        score: state.hip.neck[scoreKey],
        tScore: state.hip.neck.tScore,
        zScore: state.hip.neck.zScore,
      });
    }
    if (state.hip.total?.bmd !== null) {
      sites.push({
        key: 'hip_total',
        label: `Fêmur total ${sideLabel}`,
        bmd: state.hip.total.bmd,
        score: state.hip.total[scoreKey],
        tScore: state.hip.total.tScore,
        zScore: state.hip.total.zScore,
      });
    }
  }

  if (state.radius.enabled && state.radius.third?.bmd !== null) {
    const sideLabel = state.radius.side === 'right' ? 'direito' : 'esquerdo';
    sites.push({
      key: 'radius_33',
      label: `Rádio distal 1/3 ${sideLabel}`,
      bmd: state.radius.third.bmd,
      score: state.radius.third[scoreKey],
      tScore: state.radius.third.tScore,
      zScore: state.radius.third.zScore,
    });
  }

  return sites;
}

export function classifyDiagnosis(sites, activeScoreType, hasFragilityFracture = false) {
  const scored = sites.filter((s) => s.score !== null && s.score !== undefined);
  if (scored.length === 0) {
    return {
      code: 'incomplete',
      label: 'Dados insuficientes para classificação',
      lowestScore: null,
      worstSite: null,
    };
  }

  let worst = scored[0];
  for (const s of scored) {
    if (s.score < worst.score) worst = s;
  }

  if (activeScoreType === 'zscore') {
    if (worst.score <= -2.0) {
      return {
        code: 'below_expected',
        label: 'Massa óssea abaixo do esperado para a idade',
        lowestScore: worst.score,
        worstSite: worst,
      };
    }
    return {
      code: 'within_expected',
      label: 'Massa óssea dentro do esperado para a idade',
      lowestScore: worst.score,
      worstSite: worst,
    };
  }

  // T-score (OMS / ISCD 2023)
  if (worst.score <= -2.5) {
    return {
      code: 'osteoporosis',
      label: hasFragilityFracture ? 'Osteoporose estabelecida (grave)' : 'Osteoporose',
      lowestScore: worst.score,
      worstSite: worst,
    };
  }
  if (worst.score < -1.0) {
    return {
      code: 'osteopenia',
      label: 'Osteopenia (baixa densidade mineral óssea)',
      lowestScore: worst.score,
      worstSite: worst,
    };
  }
  return {
    code: 'normal',
    label: 'Massa óssea normal',
    lowestScore: worst.score,
    worstSite: worst,
  };
}

export function evaluateEvolution(state) {
  if (!state.evolution.enabled) return null;
  const cfg = state.clinicConfig;
  const items = [];

  const compareSite = (label, currentBmd, priorBmd, mvs) => {
    if (currentBmd === null || priorBmd === null || !priorBmd) return null;
    const diff = currentBmd - priorBmd;
    const pct = (diff / priorBmd) * 100;
    let status = 'stable';
    let text = 'sem variação estatisticamente significativa (estável)';
    if (Math.abs(diff) >= mvs) {
      if (diff > 0) {
        status = 'increase';
        text = `aumento estatisticamente significativo (${diff >= 0 ? '+' : ''}${diff.toFixed(3)} g/cm²; ${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%)`;
      } else {
        status = 'decrease';
        text = `redução estatisticamente significativa (${diff.toFixed(3)} g/cm²; ${pct.toFixed(1)}%)`;
      }
    }
    return { label, currentBmd, priorBmd, diff, pct, mvs, status, text };
  };

  const spineCurr = state.spine.enabled
    ? state.spine.combinations[state.spine.selectedRegion]?.bmd ?? null
    : null;
  const spineItem = compareSite(
    `Coluna lombar (${state.spine.selectedRegion})`,
    spineCurr,
    state.evolution.spinePriorBmd,
    cfg.mvsSpine
  );
  if (spineItem) items.push(spineItem);

  const hipCurr = state.hip.enabled ? state.hip.total?.bmd ?? null : null;
  const hipItem = compareSite(
    'Fêmur total',
    hipCurr,
    state.evolution.hipPriorBmd,
    cfg.mvsHip
  );
  if (hipItem) items.push(hipItem);

  const radCurr = state.radius.enabled ? state.radius.third?.bmd ?? null : null;
  const radItem = compareSite(
    'Rádio distal 33%',
    radCurr,
    state.evolution.radiusPriorBmd,
    cfg.mvsRadius
  );
  if (radItem) items.push(radItem);

  const wbCurr = state.wholeBody.enabled ? state.wholeBody.bmd ?? null : null;
  const wbItem = compareSite(
    'Corpo inteiro',
    wbCurr,
    state.evolution.wholeBodyPriorBmd,
    cfg.mvsWholeBody
  );
  if (wbItem) items.push(wbItem);

  return {
    sameScanner: state.evolution.sameScanner,
    priorDate: state.evolution.priorDate,
    priorScanner: state.evolution.priorScanner,
    items,
  };
}

export function evaluateBodyComp(state) {
  const bc = state.bodyComp;
  const weight = bc.weightKg ?? state.patient.weightKg;
  const heightCm = bc.heightCm ?? state.patient.heightCm;
  const hM = heightCm ? heightCm / 100 : null;
  const bmi = weight && hM ? weight / (hM * hM) : null;

  let bmiClass = '';
  if (bmi !== null) {
    if (bmi < 18.5) bmiClass = 'abaixo do peso (baixo peso)';
    else if (bmi < 25) bmiClass = 'eutrófico (peso normal)';
    else if (bmi < 30) bmiClass = 'com sobrepeso (pré-obesidade)';
    else if (bmi < 35) bmiClass = 'com obesidade grau I';
    else if (bmi < 40) bmiClass = 'com obesidade grau II';
    else bmiClass = 'com obesidade grau III';
  }

  let almKg = bc.almKg;
  if ((almKg === null || almKg === undefined) && bc.almiDirect !== null && hM) {
    almKg = Number((bc.almiDirect * hM * hM).toFixed(2));
  }

  const almi =
    bc.almiDirect !== null && bc.almiDirect !== undefined
      ? bc.almiDirect
      : almKg !== null && hM
      ? almKg / (hM * hM)
      : null;

  const fmi =
    bc.fmiDirect !== null && bc.fmiDirect !== undefined
      ? bc.fmiDirect
      : bc.fatTotalKg !== null && hM
      ? bc.fatTotalKg / (hM * hM)
      : null;

  const agRatio =
    bc.agRatioDirect !== null && bc.agRatioDirect !== undefined
      ? bc.agRatioDirect
      : bc.androidFatPercent !== null && bc.gynoidFatPercent > 0
      ? bc.androidFatPercent / bc.gynoidFatPercent
      : null;

  const almiCutoff = state.patient.sex === 'male' ? 7.26 : 5.5;
  const almiStatus =
    almi === null
      ? ''
      : almi >= almiCutoff
      ? 'dentro do esperado para o sexo'
      : 'abaixo do ponto de corte sugerido para o sexo (avaliar sarcopenia)';

  const agStatus =
    agRatio === null
      ? ''
      : agRatio < 1
      ? 'com predomínio ginóide (relação A/G < 1,0)'
      : 'com predomínio andróide (relação A/G ≥ 1,0)';

  const vatArea = bc.vatAreaCm2;
  const vatStatus =
    vatArea === null || vatArea === undefined
      ? ''
      : vatArea >= 100
      ? 'elevado (≥ 100 cm², associado a maior risco cardiometabólico)'
      : 'dentro do esperado (< 100 cm²)';

  const rmrAuto =
    (bc.rmrKcal === null || bc.rmrKcal === undefined) && bc.leanTotalKg
      ? Math.round(500 + 22 * bc.leanTotalKg)
      : null;
  const rmrEffective = bc.rmrKcal ?? rmrAuto;

  return {
    weight,
    heightCm,
    bmi,
    bmiClass,
    almKg,
    almi,
    almiCutoff,
    almiStatus,
    fmi,
    agRatio,
    agStatus,
    vatArea,
    vatStatus,
    rmrEffective,
    rmrIsAuto: bc.rmrKcal === null && rmrAuto !== null,
  };
}

export function evaluateBodyCompAlerts(state, bodyComp) {
  const alerts = [];
  const limbs = state.bodyComp?.limbs || {};

  // 1. Assimetria acentuada de DMO entre membros (possível prótese / artefato metálico)
  const checkLimbPair = (a, b, labelA, labelB, regionName) => {
    if (a?.bmd && b?.bmd && a.bmd > 0 && b.bmd > 0) {
      const ratio = Math.max(a.bmd, b.bmd) / Math.min(a.bmd, b.bmd);
      if (ratio > 1.3) {
        const highSide = a.bmd > b.bmd ? labelA : labelB;
        const highVal = Math.max(a.bmd, b.bmd);
        const lowVal = Math.min(a.bmd, b.bmd);
        const highBmc = a.bmd > b.bmd ? a.bmc : b.bmc;
        const lowBmc = a.bmd > b.bmd ? b.bmc : a.bmc;
        alerts.push({
          id: `bodycomp_prosthesis_${regionName}`,
          category: 'bodycomp',
          severity: 'warning',
          title: `Assimetria importante / possível prótese ou artefato metálico (${highSide})`,
          message: `Diferença acentuada de DMO entre os membros (${highSide}: ${highVal.toFixed(3)} vs contralateral: ${lowVal.toFixed(3)} g/cm²${
            highBmc && lowBmc ? `; CMO ${highBmc.toFixed(1)} vs ${lowBmc.toFixed(1)} g` : ''
          }). Prótese ortopédica ou material metálico eleva artificialmente a DMO/CMO corporal total.`,
          reportNote: `Nota técnica: assimetria densitométrica acentuada em ${highSide.toLowerCase()} (compatível com material metálico / prótese articular), elevando artificialmente a DMO e o CMO do compartimento ósseo total.`,
        });
      }
    }
  };

  checkLimbPair(limbs.leftLeg, limbs.rightLeg, 'Perna Esquerda', 'Perna Direita', 'legs');
  checkLimbPair(limbs.leftArm, limbs.rightArm, 'Braço Esquerdo', 'Braço Direito', 'arms');

  // 2. Gordura visceral (TAV/VAT) elevada
  if (bodyComp.vatArea !== null && bodyComp.vatArea !== undefined && bodyComp.vatArea >= 100) {
    alerts.push({
      id: 'bodycomp_high_vat',
      category: 'bodycomp',
      severity: 'warning',
      title: `Tecido Adiposo Visceral (TAV/VAT) elevado: ${bodyComp.vatArea} cm²`,
      message:
        'Área estimada de TAV ≥ 100 cm² (referência Hologic/ISCD), associada a maior risco cardiometabólico e resistência insulínica.',
      reportNote: `Área estimada de tecido adiposo visceral (TAV) elevada (${bodyComp.vatArea} cm²; referência < 100 cm²), associada a maior risco cardiometabólico.`,
    });
  }

  // 3. Baixa massa magra apendicular (sarcopenia / obesidade sarcopênica)
  if (bodyComp.almi !== null && bodyComp.almi < bodyComp.almiCutoff) {
    const isObese = bodyComp.bmi !== null && bodyComp.bmi >= 30;
    alerts.push({
      id: 'bodycomp_low_almi',
      category: 'bodycomp',
      severity: 'warning',
      title: isObese
        ? 'Alerta de possível obesidade sarcopênica (ALMI reduzido + IMC ≥ 30)'
        : 'Índice de massa magra apendicular (ALMI) abaixo do esperado',
      message: `ALMI de ${bodyComp.almi.toFixed(2)} kg/m² (abaixo do ponto de corte ${bodyComp.almiCutoff.toFixed(2)} kg/m²). Pelas diretrizes ISCD/EWGSOP, correlacionar com força muscular (preensão palmar) e desempenho físico.`,
      reportNote: null,
    });
  }

  return alerts;
}

export function evaluateClinicalRules(state, diagnosis, scoreResolution) {
  const alerts = [];
  const q = state.questionnaire;

  // 1. Confirmação de menopausa na faixa de transição (40-55 anos)
  if (
    state.patient.sex === 'female' &&
    state.patient.age >= 40 &&
    state.patient.age <= 55 &&
    !state.patient.menopauseAge &&
    state.patient.menopauseStatus === 'auto' &&
    q.q17_preMenopause === null
  ) {
    alerts.push({
      id: 'menopause_confirm',
      category: 'clinical',
      severity: 'warning',
      title: 'Confirmar estado menopausal (40–55 anos)',
      message:
        'A paciente tem entre 40 e 55 anos e não há confirmação de menopausa. Defina o estado menopausal para garantir a escolha correta entre T-score e Z-score (ISCD 2023).',
      reportNote: null,
    });
  }

  // 2. Corticoide oculto em texto livre (ex.: PREDNISOLONA no item 10)
  const freeTextMeds = `${q.medicationsOther || ''} ${q.conditionsOther || ''}`;
  const corticoidMatch = freeTextMeds.match(CORTICOID_REGEX);
  const usesGlucocorticoid = q.q5_glucocorticoids === true || Boolean(corticoidMatch);

  if (corticoidMatch && q.q5_glucocorticoids !== true) {
    alerts.push({
      id: 'hidden_glucocorticoid',
      category: 'clinical',
      severity: 'warning',
      title: `Conflito no questionário: corticosteroide detectado ("${q.medicationsOther.trim()}")`,
      message:
        'A pergunta 5 (uso de glicocorticoides) não foi marcada como "Sim", mas há corticosteroide listado nos medicamentos. Considere este fator no FRAX e na avaliação de risco vertebral.',
      action: {
        type: 'set_q5_true',
        label: 'Marcar Pergunta 5 = Sim',
      },
      reportNote: `Uso referido de corticosteroide (${q.medicationsOther.trim()}), fator de risco independente para perda de massa óssea e fratura vertebral.`,
    });
  }

  // 3. Fratura por fragilidade na vida adulta com T-score fora de osteoporose (ROS 2025 / ABRASSO)
  const hasFragilityFx = q.q1_hipOrVertFx === true || q.q2_adultLowTraumaFx === true;
  if (
    hasFragilityFx &&
    scoreResolution.type === 'tscore' &&
    (diagnosis.code === 'osteopenia' || diagnosis.code === 'normal')
  ) {
    alerts.push({
      id: 'fragility_fracture_clinical_op',
      category: 'clinical',
      severity: 'warning',
      title: 'Fratura por fragilidade prévia com DMO não osteoporótica',
      message:
        'O questionário indica fratura prévia por baixo impacto/fragilidade. Pelas diretrizes ROS/NOGG 2025 e ABRASSO, a densidade mineral óssea isolada não afasta risco elevado de fratura nem o diagnóstico clínico de osteoporose.',
      reportNote:
        'Observação clínica: paciente refere fratura prévia por fragilidade/baixo impacto; o risco absoluto de fratura pode ser elevado independentemente da classificação isolada pela DMO (recomenda-se correlação clínica e cálculo de FRAX).',
    });
  }

  // 4. Hiperparatireoidismo marcado sem Rádio 33%
  const hasHyperpara = q.conditions.some((c) => /hiperparatireoidismo/i.test(c));
  if (hasHyperpara && (!state.radius.enabled || state.radius.third?.bmd === null)) {
    alerts.push({
      id: 'hyperpara_radius_indication',
      category: 'clinical',
      severity: 'info',
      title: 'Hiperparatireoidismo: indicação de Rádio 33%',
      message:
        'Diretriz ISCD 2023 recomenda incluir avaliação do terço distal do rádio (33%) em pacientes com hiperparatireoidismo.',
      reportNote: null,
    });
  }

  // 5. Indicação de VFA / Radiografia de coluna (ROS / ISCD)
  const age = state.patient.age;
  const lowestT = diagnosis.lowestScore;
  const vfaByAge =
    scoreResolution.type === 'tscore' &&
    lowestT !== null &&
    lowestT <= -1.0 &&
    ((state.patient.sex === 'female' && age >= 70) || (state.patient.sex === 'male' && age >= 80));
  if (vfaByAge || usesGlucocorticoid) {
    alerts.push({
      id: 'vfa_consideration',
      category: 'clinical',
      severity: 'info',
      title: 'Avaliar necessidade de VFA / Radiografia de coluna',
      message:
        'Critério presente (uso de glicocorticoide e/ou faixa etária com T-score ≤ -1,0). Considere pesquisa de fraturas vertebrais subclínicas (VFA ou radiografia lateral) se não realizada recentemente.',
      reportNote: null,
    });
  }

  // 6. Comparação evolutiva em aparelhos diferentes
  if (state.evolution.enabled && !state.evolution.sameScanner) {
    alerts.push({
      id: 'evo_different_scanner',
      category: 'clinical',
      severity: 'danger',
      title: 'Comparação entre aparelhos diferentes bloqueada (ISCD/PADI)',
      message:
        'A comparação quantitativa direta de DMO entre equipamentos distintos não é recomendada sem calibração cruzada validada.',
      reportNote:
        'A comparação quantitativa direta com exame anterior realizado em equipamento distinto não é recomendada (ISCD 2023).',
    });
  }

  return alerts;
}
