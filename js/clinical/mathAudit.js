/**
 * Auditoria Matemática Determinística:
 * 1. Prova real contra erros de OCR (CMO / Área ≈ DMO, consistência PR%/AM% vs sinal do escore, soma L1-L4)
 * 2. Regras matemáticas clínicas ISCD 2023 (regra > 1,0 DP entre vértebras, mínimo 2 vértebras, gradiente e discordância)
 */

export function countVertebraeInRegion(regionKey) {
  if (!regionKey) return 0;
  const k = regionKey.toUpperCase();
  let count = 0;
  for (const v of ['L1', 'L2', 'L3', 'L4']) {
    if (k.includes(v)) count++;
  }
  if (k === 'L1-L4') return 4;
  if (k === 'L1-L3' || k === 'L2-L4') return 3;
  return count;
}

export function getActiveVertebraeList(regionKey) {
  const k = (regionKey || 'L1-L4').toUpperCase();
  if (k === 'L1-L4') return ['L1', 'L2', 'L3', 'L4'];
  if (k === 'L1-L3') return ['L1', 'L2', 'L3'];
  if (k === 'L2-L4') return ['L2', 'L3', 'L4'];
  if (k === 'L1-L2,L4') return ['L1', 'L2', 'L4'];
  if (k === 'L1,L3-L4') return ['L1', 'L3', 'L4'];
  return ['L1', 'L2', 'L3', 'L4'].filter((v) => k.includes(v));
}

export function auditRowMath(row, rowId, rowLabel) {
  const alerts = [];
  let status = 'ok';

  if (row && row.area > 0 && row.bmc !== null && row.bmd !== null) {
    const expectedBmd = row.bmc / row.area;
    const diff = Math.abs(expectedBmd - row.bmd);
    if (diff > 0.015) {
      status = 'error';
      alerts.push({
        id: `ocr_bmd_${rowId}`,
        category: 'math_ocr',
        severity: 'danger',
        title: `Divergência matemática em ${rowLabel}`,
        message: `CMO (${row.bmc.toFixed(2)}) ÷ Área (${row.area.toFixed(2)}) = ${expectedBmd.toFixed(3)} g/cm², mas DMO lida foi ${row.bmd.toFixed(3)} g/cm². Confira possível erro de OCR.`,
        reportNote: null,
      });
    }
  }

  if (row && row.pr !== null && row.tScore !== null) {
    if ((row.pr < 100 && row.tScore > 0) || (row.pr > 100 && row.tScore < 0)) {
      status = 'error';
      alerts.push({
        id: `ocr_sign_t_${rowId}`,
        category: 'math_ocr',
        severity: 'danger',
        title: `Sinal do T-score incompatível com PR% em ${rowLabel}`,
        message: `PR é ${row.pr}% (esperado T-score ${row.pr < 100 ? 'negativo' : 'positivo'}), mas T-score está ${row.tScore}.`,
        reportNote: null,
      });
    }
  }

  if (row && row.am !== null && row.zScore !== null) {
    if ((row.am < 100 && row.zScore > 0) || (row.am > 100 && row.zScore < 0)) {
      status = 'error';
      alerts.push({
        id: `ocr_sign_z_${rowId}`,
        category: 'math_ocr',
        severity: 'danger',
        title: `Sinal do Z-score incompatível com AM% em ${rowLabel}`,
        message: `AM é ${row.am}% (esperado Z-score ${row.am < 100 ? 'negativo' : 'positivo'}), mas Z-score está ${row.zScore}.`,
        reportNote: null,
      });
    }
  }

  if (row?.signAutoFixed && status === 'ok') {
    status = 'warning';
  }

  return { status, alerts };
}

export function runMathAudit(state, activeScoreType) {
  const alerts = [];
  const rowStatuses = {};

  // 1. Auditoria linha a linha da Coluna Lombar
  if (state.spine.enabled) {
    for (const v of ['L1', 'L2', 'L3', 'L4']) {
      const res = auditRowMath(state.spine.vertebrae[v], `spine_${v}`, `Coluna ${v}`);
      rowStatuses[`spine_${v}`] = res.status;
      alerts.push(...res.alerts);
    }

    const activeCombo = state.spine.combinations[state.spine.selectedRegion];
    if (activeCombo) {
      const res = auditRowMath(activeCombo, `spine_${state.spine.selectedRegion}`, `Coluna ${state.spine.selectedRegion}`);
      rowStatuses[`spine_${state.spine.selectedRegion}`] = res.status;
      alerts.push(...res.alerts);
    }

    // Soma das 4 vértebras vs L1-L4
    const l14 = state.spine.combinations['L1-L4'];
    const verts = ['L1', 'L2', 'L3', 'L4'].map((v) => state.spine.vertebrae[v]);
    if (l14?.area && verts.every((v) => v?.area)) {
      const sumArea = verts.reduce((acc, v) => acc + v.area, 0);
      if (Math.abs(sumArea - l14.area) > 0.35) {
        alerts.push({
          id: 'spine_area_sum_mismatch',
          category: 'math_ocr',
          severity: 'danger',
          title: 'Soma das áreas L1–L4 diverge do Total',
          message: `Soma L1+L2+L3+L4 = ${sumArea.toFixed(2)} cm², diferente de L1-L4 (${l14.area.toFixed(2)} cm²). Verifique os dígitos.`,
          reportNote: null,
        });
      }
    }

    // 2. Regra ISCD 2023: diferença > 1,0 DP entre vértebras adjacentes
    const scoreKey = activeScoreType === 'zscore' ? 'zScore' : 'tScore';
    const activeVerts = getActiveVertebraeList(state.spine.selectedRegion);
    const pairs = [
      ['L1', 'L2'],
      ['L2', 'L3'],
      ['L3', 'L4'],
    ];

    const flaggedPairs = [];
    for (const [a, b] of pairs) {
      if (!activeVerts.includes(a) || !activeVerts.includes(b)) continue;
      const sa = state.spine.vertebrae[a]?.[scoreKey];
      const sb = state.spine.vertebrae[b]?.[scoreKey];
      if (sa !== null && sb !== null) {
        const diff = Math.abs(sa - sb);
        if (diff > 1.0 + 1e-6) {
          flaggedPairs.push({ a, b, sa, sb, diff });
        }
      }
    }

    if (flaggedPairs.length > 0) {
      // Determina qual vértebra é mais provável de ser outlier
      const scoresMap = {};
      for (const v of activeVerts) {
        const val = state.spine.vertebrae[v]?.[scoreKey];
        if (val !== null) scoresMap[v] = val;
      }
      const vals = Object.values(scoresMap);
      const sorted = [...vals].sort((x, y) => x - y);
      const median = sorted[Math.floor(sorted.length / 2)];

      let outlierV = null;
      let maxDev = -1;
      for (const [v, val] of Object.entries(scoresMap)) {
        const dev = Math.abs(val - median);
        if (dev > maxDev) {
          maxDev = dev;
          outlierV = v;
        }
      }

      const exclusionMap = {
        L1: 'L2-L4',
        L2: 'L1,L3-L4',
        L3: 'L1-L2,L4',
        L4: 'L1-L3',
      };
      const suggestedRegion = outlierV && activeVerts.length === 4 ? exclusionMap[outlierV] : null;
      const hasPrecalc = suggestedRegion && state.spine.combinations[suggestedRegion]?.bmd !== null;
      const pairText = flaggedPairs
        .map((p) => `${p.a} (${p.sa.toFixed(1)}) vs ${p.b} (${p.sb.toFixed(1)}): Δ = ${p.diff.toFixed(1)} DP`)
        .join('; ');

      const noteText = outlierV
        ? `Nota técnica (ISCD 2023): observada diferença superior a 1,0 DP entre vértebras adjacentes (${pairText}), sugerindo possível alteração estrutural/artefato em ${outlierV}. Avaliar exclusão de ${outlierV} na análise definitiva.`
        : `Nota técnica (ISCD 2023): observada diferença superior a 1,0 DP entre vértebras adjacentes (${pairText}).`;

      alerts.push({
        id: 'spine_vertebra_discrepancy',
        category: 'vertebral',
        severity: 'warning',
        title: `Regra ISCD (> 1,0 DP): vértebra discrepante na coluna (${outlierV || 'verificar'})`,
        message: `${pairText}. Diferença > 1,0 DP entre vértebras adjacentes indica possível osteófito, espondiloartrose, calcificação aórtica ou fratura.${
          suggestedRegion
            ? hasPrecalc
              ? ` O Hologic já pré-calculou ${suggestedRegion} (DMO ${state.spine.combinations[suggestedRegion].bmd.toFixed(3)} g/cm²).`
              : ` Considere excluir ${outlierV} (${suggestedRegion}).`
            : ''
        }`,
        action:
          suggestedRegion && state.spine.selectedRegion !== suggestedRegion
            ? {
                type: 'select_spine_region',
                region: suggestedRegion,
                excludedReason: `Excluída ${outlierV} por discrepância > 1,0 DP (ISCD 2023)`,
                label: `Selecionar ${suggestedRegion}`,
              }
            : null,
        reportNote: noteText,
      });
    }

    // 3. Mínimo de 2 vértebras válidas (ISCD 2023)
    if (countVertebraeInRegion(state.spine.selectedRegion) < 2) {
      alerts.push({
        id: 'spine_min_vertebrae',
        category: 'vertebral',
        severity: 'danger',
        title: 'Menos de 2 vértebras selecionadas na coluna',
        message:
          'Pelas Posições Oficiais da ISCD 2023, não se deve realizar diagnóstico com apenas 1 vértebra. Se não houver 2 vértebras avaliáveis, invalide a coluna e utilize fêmur ou rádio 33%.',
        reportNote: 'Coluna lombar não utilizada para classificação diagnóstica por apresentar menos de duas vértebras avaliáveis (ISCD 2023).',
      });
    }

    // 4. Gradiente anatômico de Área (queda abrupta > 15% sugere achatamento)
    for (const [a, b] of pairs) {
      const areaA = state.spine.vertebrae[a]?.area;
      const areaB = state.spine.vertebrae[b]?.area;
      if (areaA && areaB && areaB < areaA * 0.85) {
        alerts.push({
          id: `spine_area_drop_${b}`,
          category: 'vertebral',
          severity: 'info',
          title: `Redução abrupta de área em ${b}`,
          message: `A área projetada de ${b} (${areaB.toFixed(2)} cm²) está > 15% menor que ${a} (${areaA.toFixed(2)} cm²), o que pode sugerir fratura/achatamento vertebral.`,
          reportNote: `Observada redução da área projetada em ${b}; recomenda-se correlação com imagem radiográfica/VFA se clinicamente indicado.`,
        });
      }
    }
  }

  // 5. Auditoria Fêmur
  if (state.hip.enabled) {
    for (const k of ['neck', 'total', 'troch', 'inter', 'ward']) {
      const res = auditRowMath(state.hip[k], `hip_${k}`, `Fêmur (${k})`);
      rowStatuses[`hip_${k}`] = res.status;
      alerts.push(...res.alerts);
    }
  }

  // 6. Auditoria Rádio
  if (state.radius.enabled) {
    for (const k of ['ud', 'mid', 'third', 'total']) {
      const res = auditRowMath(state.radius[k], `radius_${k}`, `Rádio (${k})`);
      rowStatuses[`radius_${k}`] = res.status;
      alerts.push(...res.alerts);
    }
  }

  // 7. Discordância importante entre Coluna e Fêmur (>= 1,5 DP)
  if (state.spine.enabled && state.hip.enabled) {
    const scoreKey = activeScoreType === 'zscore' ? 'zScore' : 'tScore';
    const spineScore = state.spine.combinations[state.spine.selectedRegion]?.[scoreKey];
    const hipScores = [state.hip.neck?.[scoreKey], state.hip.total?.[scoreKey]].filter(
      (v) => v !== null && v !== undefined
    );
    if (spineScore !== null && spineScore !== undefined && hipScores.length > 0) {
      const minHip = Math.min(...hipScores);
      const diff = spineScore - minHip;
      if (Math.abs(diff) >= 1.5) {
        const direction =
          diff > 0
            ? 'Coluna significativamente maior que o Fêmur (investigar artefatos degenerativos/calcificações em coluna)'
            : 'Coluna significativamente menor que o Fêmur (padrão compatível com perda trabecular preferencial, ex.: corticoide/menopausa recente)';
        alerts.push({
          id: 'site_discordance',
          category: 'clinical',
          severity: 'info',
          title: `Discordância entre sítios (Δ = ${Math.abs(diff).toFixed(1)} DP)`,
          message: direction + '.',
          reportNote: null,
        });
      }
    }
  }

  return { alerts, rowStatuses };
}
