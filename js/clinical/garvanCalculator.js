/**
 * Calculador Automático Garvan (Nguyen ND et al., Osteoporosis International 2008; 19:1431-1444)
 * Estima risco absoluto em 5 e 10 anos para qualquer fratura osteoporótica em mulheres (55-100 anos).
 * - Modelo 1: usa T-score do Colo do Fêmur (preferencial)
 * - Modelo 2: usa Peso em kg (fallback quando não há DMO do colo do fêmur)
 */

function fmtPct(num) {
  return `${num.toFixed(1).replace('.', ',')}%`;
}

export function getInferredPriorFractures(state) {
  const custom = state.garvan?.priorFracturesCount;
  if (custom !== null && custom !== undefined && custom !== '') {
    return Number(custom);
  }
  const q = state.questionnaire || {};
  return q.q1_hipOrVertFx === true || q.q2_adultLowTraumaFx === true ? 1 : 0;
}

export function calculateGarvan(state) {
  const age = state.patient.age;
  const sex = state.patient.sex;
  const neckTScore = state.hip.enabled ? state.hip.neck?.tScore : null;
  const weightKg = state.patient.weightKg;
  const priorFractures = getInferredPriorFractures(state);
  const falls = Math.max(0, Math.min(3, Number(state.garvan?.fallsLast12m ?? 0)));

  const manualAny5 = state.garvan?.manualAny5 ?? null;
  const manualAny10 = state.garvan?.manualAny10 ?? null;
  const manualHip5 = state.garvan?.manualHip5 ?? null;
  const manualHip10 = state.garvan?.manualHip10 ?? null;

  if (sex === 'male') {
    return {
      available: false,
      modelLabel: 'Manual (Masculino)',
      reason:
        'Cálculo automático local validado para mulheres (Nguyen et al. 2008). Para homens ou risco isolado de quadril, utilize o calculador oficial do Garvan Institute e registre os valores abaixo.',
      age,
      priorFractures,
      falls,
      points: null,
      risk5Text: manualAny5 !== null ? fmtPct(manualAny5) : '—',
      risk10Text: manualAny10 !== null ? fmtPct(manualAny10) : '—',
      manualAny5,
      manualAny10,
      manualHip5,
      manualHip10,
    };
  }

  if (age === null || age === undefined || age < 55) {
    return {
      available: false,
      modelLabel: 'Idade < 55 anos',
      reason: 'Nomograma de Garvan validado para idade ≥ 55 anos.',
      age,
      priorFractures,
      falls,
      points: null,
      risk5Text: manualAny5 !== null ? fmtPct(manualAny5) : '—',
      risk10Text: manualAny10 !== null ? fmtPct(manualAny10) : '—',
      manualAny5,
      manualAny10,
      manualHip5,
      manualHip10,
    };
  }

  // Modelo 1: com T-score do Colo do Fêmur
  if (neckTScore !== null && neckTScore !== undefined && !Number.isNaN(neckTScore)) {
    const pAge = 0.8 * age - 44.0;
    const pT = -10.0 * neckTScore + 40.0;
    const pFx = Math.min(42.0, priorFractures * 14.0);
    const pFalls = Math.min(15.0, falls * 5.0);
    const points = pAge + pT + pFx + pFalls;

    let risk5Num;
    let risk5Text;
    if (points < 17.5) {
      risk5Num = 0.5;
      risk5Text = '< 1%';
    } else if (points <= 58.1) {
      risk5Num = Math.max(1.0, 0.09852 * points - 0.724);
      risk5Text = fmtPct(risk5Num);
    } else if (points <= 152.9) {
      risk5Num = Math.max(5.0, 0.008 * points * points - 0.7475 * points + 20.54);
      risk5Text = fmtPct(risk5Num);
    } else {
      risk5Num = 91;
      risk5Text = '> 90%';
    }

    let risk10Num;
    let risk10Text;
    if (points < 39.5) {
      risk10Num = 4.0;
      risk10Text = '< 5%';
    } else if (points <= 103.7) {
      risk10Num = Math.max(5.0, 0.009526 * points * points - 0.6715 * points + 16.86);
      risk10Text = fmtPct(risk10Num);
    } else if (points <= 151.2) {
      risk10Num = Math.min(99.0, -0.01494 * points * points + 4.867 * points - 295.0);
      risk10Text = fmtPct(risk10Num);
    } else {
      risk10Num = 99;
      risk10Text = '> 99%';
    }

    return {
      available: true,
      modelLabel: 'Modelo 1: Colo do Fêmur (DMO/T-score)',
      reason: '',
      age,
      neckTScore,
      priorFractures,
      falls,
      points: Number(points.toFixed(1)),
      risk5Num,
      risk5Text: manualAny5 !== null ? fmtPct(manualAny5) : risk5Text,
      risk10Num,
      risk10Text: manualAny10 !== null ? fmtPct(manualAny10) : risk10Text,
      manualAny5,
      manualAny10,
      manualHip5,
      manualHip10,
    };
  }

  // Modelo 2: fallback com Peso (kg)
  if (weightKg !== null && weightKg !== undefined && weightKg > 0) {
    const pAge = 2.222 * age - 122.22;
    const pW = -0.43636 * weightKg + 61.0904;
    const pFx = Math.min(88.0, priorFractures * 29.333);
    const pFalls = Math.min(26.0, falls * 8.666);
    const points = pAge + pW + pFx + pFalls;

    let risk5Num;
    let risk5Text;
    if (points < 41.9) {
      risk5Num = 4.0;
      risk5Text = '< 5%';
    } else if (points <= 207.9) {
      risk5Num = Math.max(5.0, 0.002668 * points * points - 0.1305 * points + 5.038);
      risk5Text = fmtPct(risk5Num);
    } else {
      risk5Num = 91;
      risk5Text = '> 90%';
    }

    let risk10Num;
    let risk10Text;
    if (points < 41.2) {
      risk10Num = 9.0;
      risk10Text = '< 10%';
    } else if (points <= 123.5) {
      risk10Num = Math.max(10.0, 0.003732 * points * points - 0.1291 * points + 9.006);
      risk10Text = fmtPct(risk10Num);
    } else if (points <= 206.1) {
      risk10Num = Math.min(99.0, -0.005135 * points * points + 2.301 * points - 156.7);
      risk10Text = fmtPct(risk10Num);
    } else {
      risk10Num = 99;
      risk10Text = '> 99%';
    }

    return {
      available: true,
      modelLabel: 'Modelo 2: Peso corporal (sem DMO do colo)',
      reason: '',
      age,
      weightKg,
      priorFractures,
      falls,
      points: Number(points.toFixed(1)),
      risk5Num,
      risk5Text: manualAny5 !== null ? fmtPct(manualAny5) : risk5Text,
      risk10Num,
      risk10Text: manualAny10 !== null ? fmtPct(manualAny10) : risk10Text,
      manualAny5,
      manualAny10,
      manualHip5,
      manualHip10,
    };
  }

  return {
    available: false,
    modelLabel: 'Dados insuficientes',
    reason: 'Informe o T-score do Colo do Fêmur ou o Peso (kg) para calcular.',
    age,
    priorFractures,
    falls,
    points: null,
    risk5Text: manualAny5 !== null ? fmtPct(manualAny5) : '—',
    risk10Text: manualAny10 !== null ? fmtPct(manualAny10) : '—',
    manualAny5,
    manualAny10,
    manualHip5,
    manualHip10,
  };
}

export function buildGarvanReportText(state, res) {
  const hasAny = res.available || res.manualAny5 !== null || res.manualAny10 !== null || res.manualHip10 !== null;
  if (!hasAny) {
    return `Risco absoluto de fratura (Garvan): ${res.reason}`;
  }
  const factors = [];
  if (res.age) factors.push(`idade ${res.age} anos`);
  if (res.neckTScore !== undefined && res.neckTScore !== null) {
    factors.push(`T-score do colo do fêmur ${res.neckTScore.toFixed(1).replace('.', ',')}`);
  } else if (res.weightKg) {
    factors.push(`peso ${res.weightKg} kg`);
  }
  factors.push(`${res.priorFractures} fratura(s) prévia(s) após 50 anos`);
  factors.push(`${res.falls} queda(s) nos últimos 12 meses`);

  const hipPart =
    res.manualHip10 !== null
      ? ` | Quadril (10 anos): ${fmtPct(res.manualHip10)}`
      : '';

  return (
    `Estimativa de risco absoluto de fratura pelo modelo de Garvan (${res.modelLabel}, Nguyen et al., 2008): ` +
    `risco para qualquer fratura osteoporótica em 5 anos = ${res.risk5Text} e em 10 anos = ${res.risk10Text}${hipPart}. ` +
    `Parâmetros utilizados: ${factors.join(', ')}.`
  );
}
