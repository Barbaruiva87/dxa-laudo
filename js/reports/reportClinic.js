/**
 * Gerador de Laudo — Modelo Clínica (baseado nos RTFs da clínica,
 * atualizado para CBR/PADI 2026 e ISCD 2023).
 */

import { buildFraxSummary } from '../clinical/fraxHelper.js';
import { buildGarvanReportText, calculateGarvan } from '../clinical/garvanCalculator.js';

export function fmtNum(val, decimals = 3) {
  if (val === null || val === undefined || Number.isNaN(val)) return '—';
  return val.toFixed(decimals).replace('.', ',');
}

export function buildClinicalHistorySentence(state) {
  if (state.patient.clinicalIndication?.trim()) {
    return state.patient.clinicalIndication.trim();
  }
  const q = state.questionnaire;
  const parts = [];
  if (state.patient.sex === 'female' && state.patient.menopauseAge) {
    parts.push(`menopausa aos ${state.patient.menopauseAge} anos`);
  }
  if (q.q1_hipOrVertFx === true || q.q2_adultLowTraumaFx === true) {
    parts.push('história de fratura prévia por baixo impacto');
  }
  const meds = [...(q.medications || [])];
  if (q.medicationsOther?.trim()) meds.push(q.medicationsOther.trim());
  if (meds.length) parts.push(`em uso de ${meds.join(', ')}`);

  const conds = [...(q.conditions || [])];
  if (q.conditionsOther?.trim()) conds.push(q.conditionsOther.trim());
  if (conds.length) parts.push(`antecedentes de ${conds.join(', ')}`);

  return parts.length ? parts.join('; ') + '.' : 'Avaliação densitométrica de rotina.';
}

function getSelectedNotes(state, allAlerts) {
  const selectedIds = new Set(state.reportOptions.includedAlertIds || []);
  return allAlerts
    .filter((a) => a.reportNote && selectedIds.has(a.id))
    .map((a) => a.reportNote);
}

export function buildClinicReportModel(state, derived) {
  const { activeScoreType, diagnosis, evolution, bodyComp, allAlerts } = derived;
  const cfg = state.clinicConfig;
  const scoreLabel = activeScoreType === 'zscore' ? 'Z-Score' : 'T-Score';
  const scoreKey = activeScoreType === 'zscore' ? 'zScore' : 'tScore';
  const patientArticle = state.patient.sex === 'male' ? 'o paciente' : 'a paciente';
  const extraNotes = getSelectedNotes(state, allAlerts);

  if (state.activeTab === 'bodycomp') {
    const bc = state.bodyComp;
    const blocks = [{ type: 'h3', text: 'COMPOSIÇÃO CORPORAL POR DXA' }];

    if (state.reportOptions.includePatientHeader) {
      const idParts = [];
      if (state.patient.name?.trim()) idParts.push(`Paciente: ${state.patient.name.trim()}`);
      if (state.patient.id?.trim()) idParts.push(`Registro: ${state.patient.id.trim()}`);
      if (state.patient.age) idParts.push(`Idade: ${state.patient.age} anos`);
      idParts.push(`Sexo: ${state.patient.sex === 'male' ? 'Masculino' : 'Feminino'}`);
      blocks.push({ type: 'p', text: idParts.join(' | ') });
    }

    blocks.push({
      type: 'p',
      text: `Aparelho: ${state.scanMeta.equipment || cfg.equipmentName}${
        state.scanMeta.softwareVersion ? ` (Software ${state.scanMeta.softwareVersion})` : ''
      }.`,
    });

    blocks.push(
      { type: 'h4', text: 'Dados Antropométricos:' },
      { type: 'p', text: `Peso: ${fmtNum(bodyComp.weight, 1)} kg` },
      { type: 'p', text: `Altura: ${fmtNum(bodyComp.heightCm, 1)} cm` },
      { type: 'p', text: `IMC: ${fmtNum(bodyComp.bmi, 1)} kg/m²` },
      {
        type: 'p',
        text: `Conclusão: De acordo com a classificação da OMS pelo IMC, ${patientArticle} encontra-se ${bodyComp.bmiClass || '—'}.`,
      },
      { type: 'h4', text: 'Compartimento Ósseo:' },
      { type: 'p', text: `Densidade mineral óssea: ${fmtNum(bc.bmdTotal, 3)} g/cm²` },
      { type: 'p', text: `Conteúdo mineral ósseo: ${fmtNum(bc.bmcTotalG, 1)} g` },
      {
        type: 'p',
        text: 'OBS.: A aquisição densitométrica de corpo inteiro em adultos destina-se à avaliação da composição corporal e não substitui as aquisições convencionais de coluna, fêmur e antebraço.',
      },
      { type: 'h4', text: 'Compartimento Magro:' },
      { type: 'p', text: `Massa Magra Total: ${fmtNum(bc.leanTotalKg, 2)} kg` },
      { type: 'p', text: `Tecido magro corporal Total: ${fmtNum(bc.leanPercent, 1)}%` },
      { type: 'p', text: `Massa Magra Apendicular (MMA): ${fmtNum(bodyComp.almKg, 2)} kg` },
      {
        type: 'p',
        text: `Índice de MMA ajustado pela estatura: ${fmtNum(bodyComp.almi, 2)} kg/m² (Referência: Homens ≥ 7,26 kg/m² | Mulheres ≥ 5,50 kg/m²)`,
      },
      {
        type: 'p',
        text: `Conclusão: os valores de massa magra encontram-se ${bodyComp.almiStatus || '—'}.`,
      },
      { type: 'h4', text: 'Compartimento Gordo:' },
      { type: 'p', text: `Gordura corporal total: ${fmtNum(bc.fatTotalKg, 2)} kg (${fmtNum(bc.fatPercent, 1)}%)` },
      { type: 'p', text: `Gordura Androide: ${fmtNum(bc.androidFatPercent, 1)}% | Gordura Ginóide: ${fmtNum(bc.gynoidFatPercent, 1)}%` },
      {
        type: 'p',
        text: `Índice de gordura corporal (FMI): ${fmtNum(bodyComp.fmi, 1)} kg/m² (Referência: Homens 3–6 kg/m² | Mulheres 5–9 kg/m²)`,
      },
      {
        type: 'p',
        text: `Relação A/G: ${fmtNum(bodyComp.agRatio, 2)} (Referência: < 1,0)`,
      }
    );

    if (bc.vatAreaCm2 !== null && bc.vatAreaCm2 !== undefined) {
      blocks.push({
        type: 'p',
        text: `Tecido Adiposo Visceral (TAV/VAT): Área estimada ${bc.vatAreaCm2} cm²${
          bc.vatMassG !== null ? ` | Massa ${bc.vatMassG} g` : ''
        }${bc.vatVolumeCm3 !== null ? ` | Volume ${bc.vatVolumeCm3} cm³` : ''} — ${bodyComp.vatStatus}.`,
      });
    }

    blocks.push(
      {
        type: 'p',
        text: `Conclusão: os valores de massa gorda encontram-se ${bodyComp.agStatus || '—'}.`,
      },
      {
        type: 'p',
        text: `Taxa metabólica em repouso: ${bodyComp.rmrEffective ?? '—'} Cal/dia${
          bodyComp.rmrIsAuto ? ' (estimada pela equação de Cunningham)' : ''
        }`,
      }
    );

    for (const note of extraNotes) {
      blocks.push({ type: 'note', text: note });
    }
    if (state.reportOptions.customNotes?.trim()) {
      blocks.push({ type: 'note', text: state.reportOptions.customNotes.trim() });
    }
    if (cfg.physicianName?.trim()) {
      blocks.push({ type: 'p', text: cfg.physicianName.trim() });
    }
    return { title: 'Composição Corporal por DXA', blocks };
  }

  // DENSITOMETRIA ÓSSEA
  const blocks = [{ type: 'h3', text: 'DENSITOMETRIA ÓSSEA' }];

  if (state.reportOptions.includePatientHeader) {
    const idParts = [];
    if (state.patient.name?.trim()) idParts.push(`Paciente: ${state.patient.name.trim()}`);
    if (state.patient.id?.trim()) idParts.push(`Registro: ${state.patient.id.trim()}`);
    idParts.push(`Idade: ${state.patient.age ?? '—'} anos`);
    idParts.push(`Sexo: ${state.patient.sex === 'male' ? 'Masculino' : 'Feminino'}`);
    if (state.patient.weightKg) idParts.push(`Peso: ${fmtNum(state.patient.weightKg, 1)} kg`);
    if (state.patient.heightCm) idParts.push(`Altura: ${fmtNum(state.patient.heightCm, 1)} cm`);
    if (state.scanMeta.scanDate) idParts.push(`Data do exame: ${state.scanMeta.scanDate}`);
    blocks.push({ type: 'p', text: idParts.join(' | ') });
  }

  blocks.push({
    type: 'p',
    text: `Indicação / Informações clínicas: ${buildClinicalHistorySentence(state)}`,
  });

  const dbs = [state.scanMeta.spineDb, state.scanMeta.hipDb, state.scanMeta.radiusDb]
    .filter(Boolean)
    .filter((v, i, a) => a.indexOf(v) === i)
    .join(' / ');
  blocks.push({
    type: 'p',
    text: `Aparelho: ${state.scanMeta.equipment || cfg.equipmentName}${
      state.scanMeta.softwareVersion ? ` (Software ${state.scanMeta.softwareVersion})` : ''
    }${dbs ? ` | Base de referência: ${dbs}` : ''}.`,
  });

  // Coluna Lombar
  if (state.spine.enabled) {
    const spineRow = state.spine.combinations[state.spine.selectedRegion];
    blocks.push({ type: 'h4', text: `Coluna Lombar (${state.spine.selectedRegion}):` });
    blocks.push({
      type: 'p',
      text: `${state.spine.selectedRegion} DMO: ${fmtNum(spineRow?.bmd, 3)} g/cm²`,
    });
    blocks.push({
      type: 'p',
      text: `${scoreLabel}: ${fmtNum(spineRow?.[scoreKey], 1)}`,
    });
    if (state.spine.excludedReason?.trim()) {
      blocks.push({ type: 'p', text: `Observação técnica: ${state.spine.excludedReason.trim()}.` });
    }
    const evoSpine = evolution?.items?.find((i) => i.label.startsWith('Coluna'));
    if (evoSpine) {
      blocks.push({
        type: 'p',
        text: `Variação em relação ao exame anterior (${evolution.priorDate || '//'}): ${
          evoSpine.diff >= 0 ? '+' : ''
        }${fmtNum(evoSpine.diff, 3)} g/cm² (${evoSpine.pct >= 0 ? '+' : ''}${fmtNum(evoSpine.pct, 1)}%).`,
      });
    }
    blocks.push({
      type: 'p',
      text: `Mínima Variação Significativa do serviço (MVS – in vivo): ${fmtNum(cfg.mvsSpine, 3)} g/cm² (${fmtNum(cfg.mvsSpinePct, 1)}%)`,
    });
  }

  // Fêmur Proximal
  if (state.hip.enabled) {
    const sideTxt = state.hip.side === 'right' ? 'Direito' : 'Esquerdo';
    blocks.push({ type: 'h4', text: `Fêmur Proximal (${sideTxt}):` });
    blocks.push({
      type: 'p',
      text: `Colo do Fêmur DMO: ${fmtNum(state.hip.neck?.bmd, 3)} g/cm² | ${scoreLabel}: ${fmtNum(state.hip.neck?.[scoreKey], 1)}`,
    });
    blocks.push({
      type: 'p',
      text: `Fêmur Total DMO: ${fmtNum(state.hip.total?.bmd, 3)} g/cm² | ${scoreLabel}: ${fmtNum(state.hip.total?.[scoreKey], 1)}`,
    });
    const evoHip = evolution?.items?.find((i) => i.label.startsWith('Fêmur'));
    if (evoHip) {
      blocks.push({
        type: 'p',
        text: `Variação em relação ao exame anterior (${evolution.priorDate || '//'}): ${
          evoHip.diff >= 0 ? '+' : ''
        }${fmtNum(evoHip.diff, 3)} g/cm² (${evoHip.pct >= 0 ? '+' : ''}${fmtNum(evoHip.pct, 1)}%).`,
      });
    }
    blocks.push({
      type: 'p',
      text: `Mínima Variação Significativa do serviço (MVS – in vivo): ${fmtNum(cfg.mvsHip, 3)} g/cm² (${fmtNum(cfg.mvsHipPct, 1)}%)`,
    });
  }

  // Rádio Distal 33%
  if (state.radius.enabled) {
    const sideTxt = state.radius.side === 'right' ? 'Direito' : 'Esquerdo';
    blocks.push({ type: 'h4', text: `Rádio Distal 33% (${sideTxt}):` });
    blocks.push({
      type: 'p',
      text: `Rádio 33% DMO: ${fmtNum(state.radius.third?.bmd, 3)} g/cm² | ${scoreLabel}: ${fmtNum(state.radius.third?.[scoreKey], 1)}`,
    });
    blocks.push({
      type: 'p',
      text: `Mínima Variação Significativa do serviço (MVS – in vivo): ${fmtNum(cfg.mvsRadius, 3)} g/cm² (${fmtNum(cfg.mvsRadiusPct, 1)}%)`,
    });
  }

  // Corpo Inteiro opcional
  if (state.wholeBody.enabled) {
    const wbScore = activeScoreType === 'zscore' ? state.wholeBody.zScore : state.wholeBody.tScore;
    blocks.push({ type: 'h4', text: 'CORPO INTEIRO:' });
    blocks.push({
      type: 'p',
      text: `Também foi realizado exame de corpo inteiro${
        state.wholeBody.isTBLH ? ' ("corpo inteiro menos a cabeça" / TBLH)' : ''
      }, resultando em DMO de ${fmtNum(state.wholeBody.bmd, 3)} g/cm² (${scoreLabel}: ${fmtNum(wbScore, 1)}).${
        state.wholeBody.fatPercent !== null
          ? ` Porcentagem estimada de tecido adiposo: ${fmtNum(state.wholeBody.fatPercent, 1)}%.`
          : ''
      }`,
    });
  }

  // Critérios
  if (activeScoreType === 'zscore') {
    blocks.push({ type: 'h4', text: 'Critérios Densitométricos (ISCD 2023) para o Z-Score:' });
    blocks.push({ type: 'p', text: 'MASSA ÓSSEA ABAIXO DO ESPERADO PARA A IDADE: Z-score igual ou inferior a -2,0.' });
    blocks.push({ type: 'p', text: 'MASSA ÓSSEA DENTRO DO ESPERADO PARA A IDADE: Z-score superior a -2,0.' });
  } else {
    blocks.push({ type: 'h4', text: 'Critérios Densitométricos da Organização Mundial da Saúde (OMS) para o T-Score:' });
    blocks.push({ type: 'p', text: 'NORMAL: T-score igual ou superior a -1,0 DP em relação à média do adulto jovem.' });
    blocks.push({ type: 'p', text: 'OSTEOPENIA (baixa densidade mineral óssea): T-score entre -1,0 e -2,5 DP.' });
    blocks.push({ type: 'p', text: 'OSTEOPOROSE: T-score igual ou inferior a -2,5 DP.' });
  }

  // Impressão
  blocks.push({ type: 'h4', text: 'IMPRESSÃO:' });
  if (activeScoreType === 'zscore') {
    blocks.push({
      type: 'p',
      text: 'Segundo as Posições Oficiais da Sociedade Internacional de Densitometria Clínica (ISCD 2023), o Z-Score é o parâmetro preconizado para mulheres antes da menopausa, homens com menos de 50 anos e população pediátrica.',
    });
  } else {
    blocks.push({
      type: 'p',
      text: 'Segundo as Posições Oficiais da Sociedade Internacional de Densitometria Clínica (ISCD 2023), mulheres na pós-menopausa (ou climatério) e homens com idade igual ou superior a 50 anos devem ser classificados pelo menor valor de T-Score encontrado nos sítios esqueléticos válidos analisados.',
    });
  }

  blocks.push({
    type: 'p',
    text: `Portanto, ${patientArticle} apresenta ${diagnosis.label.toLowerCase()}${
      diagnosis.worstSite ? ` (menor ${scoreLabel}: ${fmtNum(diagnosis.lowestScore, 1)} em ${diagnosis.worstSite.label})` : ''
    }.`,
    bold: true,
  });

  if (evolution) {
    if (!evolution.sameScanner) {
      blocks.push({
        type: 'p',
        text: 'A comparação quantitativa entre exames efetuados em diferentes aparelhos de densitometria não é recomendada sem calibração cruzada.',
      });
    } else if (evolution.items.length > 0) {
      const evoDesc = evolution.items.map((i) => `${i.label}: ${i.text}`).join('; ');
      blocks.push({
        type: 'p',
        text: `Comparativamente ao exame anterior efetuado em ${evolution.priorDate || '—'}: ${evoDesc}.`,
      });
    }
  }

  if (state.reportOptions.includeFraxSummary) {
    const frax = buildFraxSummary(state);
    blocks.push({ type: 'note', text: frax.plainText });
  }

  if (state.reportOptions.includeGarvan) {
    const garvanRes = calculateGarvan(state);
    blocks.push({ type: 'note', text: buildGarvanReportText(state, garvanRes) });
  }

  for (const note of extraNotes) {
    blocks.push({ type: 'note', text: note });
  }

  if (state.reportOptions.customNotes?.trim()) {
    blocks.push({ type: 'note', text: state.reportOptions.customNotes.trim() });
  }

  if (cfg.physicianName?.trim()) {
    blocks.push({ type: 'p', text: cfg.physicianName.trim() });
  }

  return { title: 'Densitometria Óssea', blocks };
}
