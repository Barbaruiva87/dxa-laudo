/**
 * Consolidador de parâmetros para o cálculo FRAX® Brasil (https://www.fraxplus.org/).
 */

const CORTICOID_REGEX =
  /(prednison|prednisol|dexamet|betamet|hidrocort|metilpred|deflazacort|cortico)/i;

export function buildFraxSummary(state) {
  const q = state.questionnaire;
  const corticoidFromText = CORTICOID_REGEX.test(
    `${q.medicationsOther || ''} ${q.conditionsOther || ''}`
  );

  const prevFracture =
    q.q1_hipOrVertFx === true || q.q2_adultLowTraumaFx === true ? 'Sim' : 'Não';
  const parentHip = q.q3_parentHipFx === true ? 'Sim' : 'Não';
  const smoking = q.q4_smoking === true ? 'Sim' : 'Não';
  const glucocorticoids =
    q.q5_glucocorticoids === true || corticoidFromText ? 'Sim' : 'Não';
  const rheumatoid = q.q6_rheumatoidArthritis === true ? 'Sim' : 'Não';
  const secondaryOp = q.q7_secondaryOsteoporosis === true ? 'Sim' : 'Não';
  const alcohol = q.q8_alcohol3Plus === true ? 'Sim' : 'Não';

  const neckBmd = state.hip.enabled && state.hip.neck?.bmd !== null
    ? `${state.hip.neck.bmd.toFixed(3)} g/cm²`
    : 'Não informado';
  const neckT = state.hip.enabled && state.hip.neck?.tScore !== null
    ? state.hip.neck.tScore.toFixed(1)
    : '—';

  const majorPct = state.frax?.majorPct;
  const hipPct = state.frax?.hipPct;
  const hasScores =
    (majorPct !== null && majorPct !== undefined) ||
    (hipPct !== null && hipPct !== undefined);
  const aboveThreshold =
    (majorPct !== null && majorPct >= 20) || (hipPct !== null && hipPct >= 3);

  const plainLines = [
    `FRAX® Brasil — Dados consolidados:`,
    `Idade: ${state.patient.age ?? '—'} anos | Sexo: ${state.patient.sex === 'male' ? 'Masculino' : 'Feminino'}`,
    `Peso: ${state.patient.weightKg ?? '—'} kg | Altura: ${state.patient.heightCm ?? '—'} cm`,
    `Fratura prévia: ${prevFracture} | Pais com fratura de quadril: ${parentHip}`,
    `Tabagismo atual: ${smoking} | Glicocorticoides: ${glucocorticoids}`,
    `Artrite reumatoide: ${rheumatoid} | Osteoporose secundária: ${secondaryOp}`,
    `Álcool ≥ 3 doses/dia: ${alcohol}`,
    `Colo do fêmur (Hologic): DMO ${neckBmd} (T-score ${neckT})`,
  ];

  if (hasScores) {
    plainLines.push(
      `Risco absoluto em 10 anos (FRAX®): Fratura osteoporótica maior = ${
        majorPct ?? '—'
      }% | Quadril = ${hipPct ?? '—'}% (${
        aboveThreshold
          ? 'acima do limiar usual de intervenção ≥20% / ≥3%'
          : 'abaixo do limiar fixo 20%/3% — correlacionar com limiar etário'
      }).`
    );
  }

  return {
    fields: {
      age: state.patient.age ?? '—',
      sex: state.patient.sex === 'male' ? 'Masculino' : 'Feminino',
      weightKg: state.patient.weightKg ?? '—',
      heightCm: state.patient.heightCm ?? '—',
      prevFracture,
      parentHip,
      smoking,
      glucocorticoids,
      rheumatoid,
      secondaryOp,
      alcohol,
      neckBmd,
      neckT,
      majorPct,
      hipPct,
      hasScores,
      aboveThreshold,
    },
    plainText: plainLines.join('\n'),
  };
}
