/**
 * Gerador de Laudo — Modelo Estruturado CBR / PADI 2026 (Anexo I C: Modelos 1, 2 e 3).
 */

import { buildClinicalHistorySentence, fmtNum } from './reportClinic.js';
import { buildFraxSummary } from '../clinical/fraxHelper.js';
import { buildGarvanReportText, calculateGarvan } from '../clinical/garvanCalculator.js';

export function buildPadiReportModel(state, derived) {
  const { activeScoreType, diagnosis, evolution, allAlerts } = derived;
  const cfg = state.clinicConfig;
  const isZ = activeScoreType === 'zscore';
  const scoreColTitle = isZ ? 'Z-score' : 'T-score';
  const scoreKey = isZ ? 'zScore' : 'tScore';

  const modelTitle = isZ
    ? 'DENSITOMETRIA ÓSSEA - COLUNA LOMBAR E FÊMUR PROXIMAL (Z-SCORE)'
    : 'DENSITOMETRIA ÓSSEA - COLUNA LOMBAR E FÊMUR PROXIMAL (T-SCORE)';

  const blocks = [{ type: 'h3', text: modelTitle }];

  if (state.reportOptions.includePatientHeader) {
    const idFields = [];
    if (state.patient.name?.trim()) idFields.push(`Nome: ${state.patient.name.trim()}`);
    if (state.patient.id?.trim()) idFields.push(`Registro: ${state.patient.id.trim()}`);
    if (state.patient.birthDate) idFields.push(`DN: ${state.patient.birthDate}`);
    idFields.push(`Idade: ${state.patient.age ?? '—'} anos`);
    idFields.push(`Sexo: ${state.patient.sex === 'male' ? 'Masculino' : 'Feminino'}`);
    if (state.patient.weightKg) idFields.push(`Peso: ${fmtNum(state.patient.weightKg, 1)} kg`);
    if (state.patient.heightCm) idFields.push(`Altura: ${fmtNum(state.patient.heightCm, 1)} cm`);
    blocks.push({ type: 'p', text: `Dados de identificação: ${idFields.join(' | ')}.` });
  }

  blocks.push({
    type: 'p',
    text: `Indicação clínica: ${buildClinicalHistorySentence(state)}`,
  });

  const dbs = [state.scanMeta.spineDb, state.scanMeta.hipDb, state.scanMeta.radiusDb]
    .filter(Boolean)
    .filter((v, i, a) => a.indexOf(v) === i)
    .join(' / ');

  blocks.push({
    type: 'p',
    text: `Exame realizado em ${state.scanMeta.scanDate || '___/___/_____'}, pelo método DXA, em equipamento ${
      state.scanMeta.equipment || cfg.equipmentName
    }, software versão ${state.scanMeta.softwareVersion || '—'}. Base de referência: ${dbs || '—'}.`,
  });

  // Tabela principal PADI
  const tableRows = [];
  if (state.spine.enabled) {
    const row = state.spine.combinations[state.spine.selectedRegion];
    tableRows.push([
      `Coluna lombar (${state.spine.selectedRegion})*`,
      fmtNum(row?.bmd, 3),
      fmtNum(row?.[scoreKey], 1),
    ]);
  }
  if (state.hip.enabled) {
    const side = state.hip.side === 'right' ? 'direito' : 'esquerdo';
    tableRows.push([
      `Colo do fêmur (${side})`,
      fmtNum(state.hip.neck?.bmd, 3),
      fmtNum(state.hip.neck?.[scoreKey], 1),
    ]);
    tableRows.push([
      `Fêmur total (${side})`,
      fmtNum(state.hip.total?.bmd, 3),
      fmtNum(state.hip.total?.[scoreKey], 1),
    ]);
  }
  if (state.radius.enabled) {
    const side = state.radius.side === 'right' ? 'direito' : 'esquerdo';
    tableRows.push([
      `Rádio distal 33% (${side})`,
      fmtNum(state.radius.third?.bmd, 3),
      fmtNum(state.radius.third?.[scoreKey], 1),
    ]);
  }

  blocks.push({
    type: 'table',
    headers: ['Região', 'DMO (g/cm²)', scoreColTitle],
    rows: tableRows,
  });

  if (state.spine.enabled) {
    blocks.push({
      type: 'footnote',
      text: `* Vértebras efetivamente utilizadas na análise: ${state.spine.selectedRegion}.${
        state.spine.excludedReason ? ` (${state.spine.excludedReason})` : ''
      }`,
    });
  }

  blocks.push({
    type: 'p',
    text: `CONCLUSÃO: ${diagnosis.label}${
      diagnosis.worstSite ? ` (menor ${scoreColTitle}: ${fmtNum(diagnosis.lowestScore, 1)} em ${diagnosis.worstSite.label})` : ''
    }.`,
    bold: true,
  });

  // Modelo 3 - Estudo Evolutivo
  if (evolution) {
    blocks.push({ type: 'h4', text: 'ESTUDO EVOLUTIVO' });
    blocks.push({
      type: 'p',
      text: `Exame atual realizado em ${state.scanMeta.scanDate || '___/___/_____'}, comparado ao exame anterior de ${
        evolution.priorDate || '___/___/_____'
      }, realizado no equipamento ${evolution.priorScanner || state.scanMeta.equipment || cfg.equipmentName}.`,
    });

    if (evolution.items.length > 0) {
      blocks.push({
        type: 'table',
        headers: ['Região', 'DMO anterior (g/cm²)', 'DMO atual (g/cm²)', 'Variação'],
        rows: evolution.items.map((it) => [
          it.label,
          fmtNum(it.priorBmd, 3),
          fmtNum(it.currentBmd, 3),
          `${it.diff >= 0 ? '+' : ''}${fmtNum(it.diff, 3)} g/cm² (${it.pct >= 0 ? '+' : ''}${fmtNum(it.pct, 1)}%)`,
        ]),
      });
    }

    blocks.push({
      type: 'p',
      text: `MVS do serviço (IC 95%): Coluna L1-L4: ${fmtNum(cfg.mvsSpine, 3)} g/cm² | Fêmur total: ${fmtNum(cfg.mvsHip, 3)} g/cm²`,
    });

    if (!evolution.sameScanner) {
      blocks.push({
        type: 'p',
        text: 'CONCLUSÃO EVOLUTIVA: Comparação quantitativa não recomendada por diferença de equipamento.',
        bold: true,
      });
    } else if (evolution.items.length > 0) {
      const sig = evolution.items.filter((i) => i.status !== 'stable');
      blocks.push({
        type: 'p',
        text:
          sig.length > 0
            ? `CONCLUSÃO EVOLUTIVA: Variação significativa da DMO em ${sig.map((s) => `${s.label} (${s.text})`).join('; ')}.`
            : 'CONCLUSÃO EVOLUTIVA: Não houve variação estatisticamente significativa da DMO nos sítios avaliados.',
        bold: true,
      });
    }
  }

  if (state.reportOptions.includeFraxSummary) {
    blocks.push({ type: 'note', text: buildFraxSummary(state).plainText });
  }

  if (state.reportOptions.includeGarvan) {
    const garvanRes = calculateGarvan(state);
    blocks.push({ type: 'note', text: buildGarvanReportText(state, garvanRes) });
  }

  const selectedIds = new Set(state.reportOptions.includedAlertIds || []);
  for (const a of allAlerts) {
    if (a.reportNote && selectedIds.has(a.id)) {
      blocks.push({ type: 'note', text: a.reportNote });
    }
  }

  if (state.reportOptions.customNotes?.trim()) {
    blocks.push({ type: 'note', text: state.reportOptions.customNotes.trim() });
  }

  if (cfg.physicianName?.trim()) {
    blocks.push({ type: 'p', text: cfg.physicianName.trim() });
  }

  return { title: modelTitle, blocks };
}
