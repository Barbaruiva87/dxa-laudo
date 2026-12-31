import {
  CONDITION_OPTIONS,
  MEDICATION_OPTIONS,
  SPINE_COMBINATION_KEYS,
} from '../state.js';
import { buildFraxSummary } from '../clinical/fraxHelper.js';
import { calculateGarvan } from '../clinical/garvanCalculator.js';
import { fmtNum } from '../reports/reportClinic.js';

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function numVal(v) {
  return v === null || v === undefined || Number.isNaN(v) ? '' : String(v);
}

function renderEditableRow(label, pathPrefix, row, rowStatus = 'ok', highlight = false) {
  const cls =
    rowStatus === 'error'
      ? 'row-error'
      : rowStatus === 'warning'
      ? 'row-warning'
      : highlight
      ? 'row-selected'
      : '';
  return `
    <tr class="${cls}">
      <td>${esc(label)}</td>
      <td><input type="number" step="0.01" data-path="${pathPrefix}.area" value="${numVal(row?.area)}"></td>
      <td><input type="number" step="0.01" data-path="${pathPrefix}.bmc" value="${numVal(row?.bmc)}"></td>
      <td><input type="number" step="0.001" data-path="${pathPrefix}.bmd" value="${numVal(row?.bmd)}"></td>
      <td><input type="number" step="0.1" data-path="${pathPrefix}.tScore" value="${numVal(row?.tScore)}"></td>
      <td><input type="number" step="1" data-path="${pathPrefix}.pr" value="${numVal(row?.pr)}"></td>
      <td><input type="number" step="0.1" data-path="${pathPrefix}.zScore" value="${numVal(row?.zScore)}"></td>
      <td><input type="number" step="1" data-path="${pathPrefix}.am" value="${numVal(row?.am)}"></td>
    </tr>
  `;
}

function renderRadioQuestion(num, text, path, value) {
  return `
    <div class="q-item">
      <span><strong>${num}.</strong> ${esc(text)}</span>
      <div class="q-radios">
        <label><input type="radio" name="q_${esc(path)}" data-bool-path="${path}" value="true" ${value === true ? 'checked' : ''}> Sim</label>
        <label><input type="radio" name="q_${esc(path)}" data-bool-path="${path}" value="false" ${value === false ? 'checked' : ''}> Não</label>
      </div>
    </div>
  `;
}

export function renderReviewPanel({ container, state, derived, onMutate }) {
  if (state.activeTab === 'bodycomp') {
    const bc = state.bodyComp;
    const evalBc = derived.bodyComp;
    container.innerHTML = `
      <details class="review-section" open>
        <summary>Composição Corporal por DXA — Dados e Medidas</summary>
        <div class="review-section-body">
          <div class="form-grid-3">
            <label class="field">Sexo
              <select data-path="patient.sex">
                <option value="female" ${state.patient.sex === 'female' ? 'selected' : ''}>Feminino</option>
                <option value="male" ${state.patient.sex === 'male' ? 'selected' : ''}>Masculino</option>
              </select>
            </label>
            <label class="field">Peso (kg)
              <input type="number" step="0.1" data-path="bodyComp.weightKg" value="${numVal(bc.weightKg ?? state.patient.weightKg)}">
            </label>
            <label class="field">Altura (cm)
              <input type="number" step="0.1" data-path="bodyComp.heightCm" value="${numVal(bc.heightCm ?? state.patient.heightCm)}">
            </label>
            <label class="field">DMO Corpo Total (g/cm²)
              <input type="number" step="0.001" data-path="bodyComp.bmdTotal" value="${numVal(bc.bmdTotal)}">
            </label>
            <label class="field">CMO Corpo Total (g)
              <input type="number" step="0.1" data-path="bodyComp.bmcTotalG" value="${numVal(bc.bmcTotalG)}">
            </label>
            <label class="field">Taxa Metabólica Repouso (Cal/dia)
              <input type="number" step="1" data-path="bodyComp.rmrKcal" value="${numVal(bc.rmrKcal)}" placeholder="${evalBc.rmrIsAuto ? `Auto: ${evalBc.rmrEffective}` : ''}">
            </label>
            <label class="field">Massa Magra Total (kg)
              <input type="number" step="0.01" data-path="bodyComp.leanTotalKg" value="${numVal(bc.leanTotalKg)}">
            </label>
            <label class="field">Tecido Magro (%)
              <input type="number" step="0.1" data-path="bodyComp.leanPercent" value="${numVal(bc.leanPercent)}">
            </label>
            <label class="field">Massa Magra Apendicular (kg)
              <input type="number" step="0.01" data-path="bodyComp.almKg" value="${numVal(evalBc.almKg)}">
            </label>
            <label class="field">Gordura Total (kg)
              <input type="number" step="0.01" data-path="bodyComp.fatTotalKg" value="${numVal(bc.fatTotalKg)}">
            </label>
            <label class="field">Gordura Total (%)
              <input type="number" step="0.1" data-path="bodyComp.fatPercent" value="${numVal(bc.fatPercent)}">
            </label>
            <label class="field">Gordura Androide (%) / Ginóide (%)
              <div class="form-grid-2">
                <input type="number" step="0.1" placeholder="Andr." data-path="bodyComp.androidFatPercent" value="${numVal(bc.androidFatPercent)}">
                <input type="number" step="0.1" placeholder="Gin." data-path="bodyComp.gynoidFatPercent" value="${numVal(bc.gynoidFatPercent)}">
              </div>
            </label>
            <label class="field">FMI (kg/m²) / ALMI (kg/m²) / Rel. A/G
              <div class="form-grid-3">
                <input type="number" step="0.1" placeholder="FMI" data-path="bodyComp.fmiDirect" value="${numVal(bc.fmiDirect)}">
                <input type="number" step="0.01" placeholder="ALMI" data-path="bodyComp.almiDirect" value="${numVal(bc.almiDirect)}">
                <input type="number" step="0.01" placeholder="A/G" data-path="bodyComp.agRatioDirect" value="${numVal(bc.agRatioDirect)}">
              </div>
            </label>
            <label class="field">TAV / VAT: Massa (g) | Vol. (cm³) | Área (cm²)
              <div class="form-grid-3">
                <input type="number" step="1" placeholder="g" data-path="bodyComp.vatMassG" value="${numVal(bc.vatMassG)}">
                <input type="number" step="1" placeholder="cm³" data-path="bodyComp.vatVolumeCm3" value="${numVal(bc.vatVolumeCm3)}">
                <input type="number" step="1" placeholder="cm²" data-path="bodyComp.vatAreaCm2" value="${numVal(bc.vatAreaCm2)}">
              </div>
            </label>
          </div>
          <div class="frax-card">
            <strong>Índices calculados / extraídos:</strong>
            IMC: <strong>${fmtNum(evalBc.bmi, 1)} kg/m²</strong> (${esc(evalBc.bmiClass || '—')}) |
            Índice MMA/h²: <strong>${fmtNum(evalBc.almi, 2)} kg/m²</strong> |
            Índice Gordura (FMI): <strong>${fmtNum(evalBc.fmi, 1)} kg/m²</strong> |
            Relação A/G: <strong>${fmtNum(evalBc.agRatio, 2)}</strong> |
            TAV Área: <strong>${bc.vatAreaCm2 ?? '—'} cm²</strong>
            ${
              bc.limbs?.leftLeg?.bmd || bc.limbs?.rightLeg?.bmd
                ? `<div style="margin-top:4px; color:#475569;">Membros (DMO): Perna E <strong>${fmtNum(bc.limbs.leftLeg?.bmd, 3)}</strong> vs Perna D <strong>${fmtNum(bc.limbs.rightLeg?.bmd, 3)}</strong> g/cm² | Braço E <strong>${fmtNum(bc.limbs.leftArm?.bmd, 3)}</strong> vs Braço D <strong>${fmtNum(bc.limbs.rightArm?.bmd, 3)}</strong> g/cm²</div>`
                : ''
            }
          </div>
        </div>
      </details>
    `;
    bindPanelEvents(container, state, onMutate);
    return;
  }

  const rowStatuses = derived.rowStatuses || {};
  const availableCombos = SPINE_COMBINATION_KEYS.filter(
    (k) => k === state.spine.selectedRegion || state.spine.combinations[k]?.bmd !== null
  );
  const comboOptions = availableCombos.length ? availableCombos : SPINE_COMBINATION_KEYS;
  const activeCombo = state.spine.combinations[state.spine.selectedRegion];
  const frax = buildFraxSummary(state);
  const garvan = calculateGarvan(state);

  container.innerHTML = `
    <!-- DADOS DO PACIENTE E EQUIPAMENTO -->
    <details class="review-section" open>
      <summary>
        <span>Paciente, Menopausa &amp; Equipamento</span>
        <span class="badge badge-neutral">${esc(derived.scoreResolution.reason)}</span>
      </summary>
      <div class="review-section-body">
        <div class="form-grid-3">
          <label class="field">Nome (opcional / anonimizar)
            <input type="text" data-path="patient.name" value="${esc(state.patient.name)}" placeholder="Opcional">
          </label>
          <label class="field">Registro / ID
            <input type="text" data-path="patient.id" value="${esc(state.patient.id)}">
          </label>
          <label class="field">Data de nascimento
            <input type="text" data-path="patient.birthDate" value="${esc(state.patient.birthDate)}" placeholder="DD/MM/AAAA">
          </label>
          <label class="field">Sexo
            <select data-path="patient.sex">
              <option value="female" ${state.patient.sex === 'female' ? 'selected' : ''}>Feminino</option>
              <option value="male" ${state.patient.sex === 'male' ? 'selected' : ''}>Masculino</option>
            </select>
          </label>
          <label class="field">Idade (anos)
            <input type="number" step="1" data-path="patient.age" value="${numVal(state.patient.age)}">
          </label>
          <label class="field">Etnia
            <input type="text" data-path="patient.ethnicity" value="${esc(state.patient.ethnicity)}">
          </label>
          <label class="field">Estado Menopausal
            <select data-path="patient.menopauseStatus">
              <option value="auto" ${state.patient.menopauseStatus === 'auto' ? 'selected' : ''}>Automático</option>
              <option value="post" ${state.patient.menopauseStatus === 'post' ? 'selected' : ''}>Pós-menopausa</option>
              <option value="transition" ${state.patient.menopauseStatus === 'transition' ? 'selected' : ''}>Climatério (transição)</option>
              <option value="pre" ${state.patient.menopauseStatus === 'pre' ? 'selected' : ''}>Pré-menopausa</option>
            </select>
          </label>
          <label class="field">Idade da menopausa
            <input type="number" step="1" data-path="patient.menopauseAge" value="${numVal(state.patient.menopauseAge)}">
          </label>
          <label class="field">Altura (cm) / Peso (kg)
            <div class="form-grid-2">
              <input type="number" step="0.1" placeholder="cm" data-path="patient.heightCm" value="${numVal(state.patient.heightCm)}">
              <input type="number" step="0.1" placeholder="kg" data-path="patient.weightKg" value="${numVal(state.patient.weightKg)}">
            </div>
          </label>
          <label class="field">Data do exame
            <input type="text" data-path="scanMeta.scanDate" value="${esc(state.scanMeta.scanDate)}">
          </label>
          <label class="field">Equipamento
            <input type="text" data-path="scanMeta.equipment" value="${esc(state.scanMeta.equipment)}">
          </label>
          <label class="field">Versão Software
            <input type="text" data-path="scanMeta.softwareVersion" value="${esc(state.scanMeta.softwareVersion)}">
          </label>
        </div>
        <div class="form-grid-2" style="margin-top:8px;">
          <label class="field">Banco de referência (Coluna / Fêmur)
            <input type="text" data-path="scanMeta.spineDb" value="${esc(state.scanMeta.spineDb || state.scanMeta.hipDb)}" placeholder="Ex.: 2012 BMDCS/Hologic">
          </label>
          <label class="field">Indicação clínica (deixe vazio para gerar do questionário)
            <input type="text" data-path="patient.clinicalIndication" value="${esc(state.patient.clinicalIndication)}" placeholder="Automático pelo questionário">
          </label>
        </div>
      </div>
    </details>

    <!-- COLUNA LOMBAR -->
    <details class="review-section" open>
      <summary>
        <span>Coluna Lombar (${esc(state.spine.selectedRegion)})</span>
        <label class="inline-check" onclick="event.stopPropagation()">
          <input type="checkbox" data-check-path="spine.enabled" ${state.spine.enabled ? 'checked' : ''}> Incluir no laudo
        </label>
      </summary>
      <div class="review-section-body">
        <div class="form-grid-2" style="margin-bottom:10px;">
          <label class="field">Segmento / Combinação selecionada (ISCD)
            <select data-path="spine.selectedRegion">
              ${comboOptions
                .map(
                  (k) =>
                    `<option value="${esc(k)}" ${state.spine.selectedRegion === k ? 'selected' : ''}>${esc(k)}${
                      state.spine.combinations[k]?.bmd !== null
                        ? ` — DMO ${state.spine.combinations[k].bmd.toFixed(3)} | T ${numVal(
                            state.spine.combinations[k].tScore
                          )} | Z ${numVal(state.spine.combinations[k].zScore)}`
                        : ''
                    }</option>`
                )
                .join('')}
            </select>
          </label>
          <label class="field">Motivo de exclusão de vértebra (se houver)
            <input type="text" data-path="spine.excludedReason" value="${esc(state.spine.excludedReason)}" placeholder="Ex.: Artefato degenerativo em L3">
          </label>
        </div>

        <div class="data-table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Região</th><th>Área</th><th>CMO</th><th>DMO</th><th>T-score</th><th>PR%</th><th>Z-score</th><th>AM%</th>
              </tr>
            </thead>
            <tbody>
              ${renderEditableRow('L1', 'spine.vertebrae.L1', state.spine.vertebrae.L1, rowStatuses.spine_L1)}
              ${renderEditableRow('L2', 'spine.vertebrae.L2', state.spine.vertebrae.L2, rowStatuses.spine_L2)}
              ${renderEditableRow('L3', 'spine.vertebrae.L3', state.spine.vertebrae.L3, rowStatuses.spine_L3)}
              ${renderEditableRow('L4', 'spine.vertebrae.L4', state.spine.vertebrae.L4, rowStatuses.spine_L4)}
              ${renderEditableRow(
                `Ativo (${state.spine.selectedRegion})`,
                `spine.combinations.${state.spine.selectedRegion}`,
                activeCombo,
                rowStatuses[`spine_${state.spine.selectedRegion}`],
                true
              )}
            </tbody>
          </table>
        </div>
      </div>
    </details>

    <!-- FÊMUR PROXIMAL -->
    <details class="review-section" open>
      <summary>
        <span>Fêmur Proximal (${state.hip.side === 'right' ? 'Direito' : 'Esquerdo'})</span>
        <label class="inline-check" onclick="event.stopPropagation()">
          <input type="checkbox" data-check-path="hip.enabled" ${state.hip.enabled ? 'checked' : ''}> Incluir no laudo
        </label>
      </summary>
      <div class="review-section-body">
        <div class="form-grid-2" style="margin-bottom:8px;">
          <label class="field">Lado examinado
            <select data-path="hip.side">
              <option value="left" ${state.hip.side === 'left' ? 'selected' : ''}>Esquerdo (Left Hip)</option>
              <option value="right" ${state.hip.side === 'right' ? 'selected' : ''}>Direito (Right Hip)</option>
            </select>
          </label>
          <label class="field">Base de referência Fêmur
            <input type="text" data-path="scanMeta.hipDb" value="${esc(state.scanMeta.hipDb)}" placeholder="2012 BMDCS/NHANES">
          </label>
        </div>
        <div class="data-table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Região</th><th>Área</th><th>CMO</th><th>DMO</th><th>T-score</th><th>PR%</th><th>Z-score</th><th>AM%</th>
              </tr>
            </thead>
            <tbody>
              ${renderEditableRow('Colo (Neck)', 'hip.neck', state.hip.neck, rowStatuses.hip_neck, true)}
              ${renderEditableRow('Fêmur Total', 'hip.total', state.hip.total, rowStatuses.hip_total, true)}
              ${renderEditableRow('Trocânter', 'hip.troch', state.hip.troch, rowStatuses.hip_troch)}
              ${renderEditableRow('Intertroc.', 'hip.inter', state.hip.inter, rowStatuses.hip_inter)}
              ${renderEditableRow('Ward (não diagn.)', 'hip.ward', state.hip.ward, rowStatuses.hip_ward)}
            </tbody>
          </table>
        </div>
      </div>
    </details>

    <!-- RÁDIO DISTAL 33% -->
    <details class="review-section" ${state.radius.enabled ? 'open' : ''}>
      <summary>
        <span>Rádio Distal 1/3 (33%)</span>
        <label class="inline-check" onclick="event.stopPropagation()">
          <input type="checkbox" data-check-path="radius.enabled" ${state.radius.enabled ? 'checked' : ''}> Incluir no laudo
        </label>
      </summary>
      <div class="review-section-body">
        <div class="form-grid-2" style="margin-bottom:8px;">
          <label class="field">Lado examinado
            <select data-path="radius.side">
              <option value="left" ${state.radius.side === 'left' ? 'selected' : ''}>Esquerdo</option>
              <option value="right" ${state.radius.side === 'right' ? 'selected' : ''}>Direito</option>
            </select>
          </label>
          <label class="field">Base de referência Rádio
            <input type="text" data-path="scanMeta.radiusDb" value="${esc(state.scanMeta.radiusDb)}">
          </label>
        </div>
        <div class="data-table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Região</th><th>Área</th><th>CMO</th><th>DMO</th><th>T-score</th><th>PR%</th><th>Z-score</th><th>AM%</th>
              </tr>
            </thead>
            <tbody>
              ${renderEditableRow('1/3 (33%)', 'radius.third', state.radius.third, rowStatuses.radius_third, true)}
              ${renderEditableRow('UD', 'radius.ud', state.radius.ud, rowStatuses.radius_ud)}
              ${renderEditableRow('MÉD', 'radius.mid', state.radius.mid, rowStatuses.radius_mid)}
              ${renderEditableRow('Total', 'radius.total', state.radius.total, rowStatuses.radius_total)}
            </tbody>
          </table>
        </div>
      </div>
    </details>

    <!-- ESTUDO EVOLUTIVO E CORPO INTEIRO -->
    <details class="review-section" ${state.evolution.enabled || state.wholeBody.enabled ? 'open' : ''}>
      <summary>
        <span>Estudo Evolutivo (MVS) &amp; Corpo Inteiro</span>
        <span class="badge badge-neutral">${state.evolution.enabled ? 'Evolutivo ativo' : 'Opcional'}</span>
      </summary>
      <div class="review-section-body">
        <div style="display:flex; gap:16px; margin-bottom:10px; flex-wrap:wrap;">
          <label class="inline-check">
            <input type="checkbox" data-check-path="evolution.enabled" ${state.evolution.enabled ? 'checked' : ''}>
            Habilitar comparação evolutiva
          </label>
          <label class="inline-check">
            <input type="checkbox" data-check-path="evolution.sameScanner" ${state.evolution.sameScanner ? 'checked' : ''}>
            Mesmo equipamento / calibrado
          </label>
          <label class="inline-check">
            <input type="checkbox" data-check-path="wholeBody.enabled" ${state.wholeBody.enabled ? 'checked' : ''}>
            Incluir Corpo Inteiro
          </label>
        </div>

        ${
          state.evolution.enabled
            ? `<div class="form-grid-3" style="margin-bottom:10px;">
                 <label class="field">Data exame anterior
                   <input type="text" data-path="evolution.priorDate" value="${esc(state.evolution.priorDate)}" placeholder="DD/MM/AAAA">
                 </label>
                 <label class="field">DMO anterior Coluna (g/cm²)
                   <input type="number" step="0.001" data-path="evolution.spinePriorBmd" value="${numVal(state.evolution.spinePriorBmd)}">
                 </label>
                 <label class="field">DMO anterior Fêmur Total (g/cm²)
                   <input type="number" step="0.001" data-path="evolution.hipPriorBmd" value="${numVal(state.evolution.hipPriorBmd)}">
                 </label>
               </div>`
            : ''
        }

        ${
          state.wholeBody.enabled
            ? `<div class="form-grid-4">
                 <label class="field">DMO Corpo Int.
                   <input type="number" step="0.001" data-path="wholeBody.bmd" value="${numVal(state.wholeBody.bmd)}">
                 </label>
                 <label class="field">T-score
                   <input type="number" step="0.1" data-path="wholeBody.tScore" value="${numVal(state.wholeBody.tScore)}">
                 </label>
                 <label class="field">Z-score
                   <input type="number" step="0.1" data-path="wholeBody.zScore" value="${numVal(state.wholeBody.zScore)}">
                 </label>
                 <label class="field">% Gordura
                   <input type="number" step="0.1" data-path="wholeBody.fatPercent" value="${numVal(state.wholeBody.fatPercent)}">
                 </label>
               </div>`
            : ''
        }
      </div>
    </details>

    <!-- QUESTIONÁRIO & FRAX -->
    <details class="review-section" ${state.questionnaire.loaded ? 'open' : ''}>
      <summary>
        <span>Questionário de Histórico &amp; FRAX® Brasil</span>
        <span class="badge ${state.questionnaire.loaded ? 'badge-success' : 'badge-neutral'}">
          ${state.questionnaire.loaded ? 'Lido do questionário' : 'Manual / Opcional'}
        </span>
      </summary>
      <div class="review-section-body">
        <div class="q-list">
          ${renderRadioQuestion(1, 'Fratura de bacia ou vertebral anterior?', 'questionnaire.q1_hipOrVertFx', state.questionnaire.q1_hipOrVertFx)}
          ${renderRadioQuestion(2, 'Fratura na vida adulta sem trauma significativo?', 'questionnaire.q2_adultLowTraumaFx', state.questionnaire.q2_adultLowTraumaFx)}
          ${renderRadioQuestion(3, 'Pais com fratura de bacia?', 'questionnaire.q3_parentHipFx', state.questionnaire.q3_parentHipFx)}
          ${renderRadioQuestion(4, 'Fuma atualmente?', 'questionnaire.q4_smoking', state.questionnaire.q4_smoking)}
          ${renderRadioQuestion(5, 'Já tomou glicocorticoides?', 'questionnaire.q5_glucocorticoids', state.questionnaire.q5_glucocorticoids)}
          ${renderRadioQuestion(6, 'Tem artrite reumatoide?', 'questionnaire.q6_rheumatoidArthritis', state.questionnaire.q6_rheumatoidArthritis)}
          ${renderRadioQuestion(7, 'Tem osteoporose secundária?', 'questionnaire.q7_secondaryOsteoporosis', state.questionnaire.q7_secondaryOsteoporosis)}
          ${renderRadioQuestion(8, 'Consome ≥ 3 doses de álcool/dia?', 'questionnaire.q8_alcohol3Plus', state.questionnaire.q8_alcohol3Plus)}
          ${renderRadioQuestion(9, 'Está em tratamento contra osteoporose?', 'questionnaire.q9_osteoporosisTreatment', state.questionnaire.q9_osteoporosisTreatment)}
          ${renderRadioQuestion(17, 'Está em pré-menopausa?', 'questionnaire.q17_preMenopause', state.questionnaire.q17_preMenopause)}
        </div>

        <h4 style="margin:10px 0 4px; font-size:12.5px;">10. Medicamentos referidos:</h4>
        <div class="chip-grid">
          ${MEDICATION_OPTIONS.map(
            (m) => `
              <label class="chip-check">
                <input type="checkbox" data-array-path="questionnaire.medications" value="${esc(m)}" ${
              state.questionnaire.medications.includes(m) ? 'checked' : ''
            }>
                ${esc(m)}
              </label>
            `
          ).join('')}
        </div>
        <label class="field" style="margin-top:6px;">Outros medicamentos (Other):
          <input type="text" data-path="questionnaire.medicationsOther" value="${esc(state.questionnaire.medicationsOther)}">
        </label>

        <h4 style="margin:10px 0 4px; font-size:12.5px;">11. Condições médicas referidas:</h4>
        <div class="chip-grid">
          ${CONDITION_OPTIONS.map(
            (c) => `
              <label class="chip-check">
                <input type="checkbox" data-array-path="questionnaire.conditions" value="${esc(c)}" ${
              state.questionnaire.conditions.includes(c) ? 'checked' : ''
            }>
                ${esc(c)}
              </label>
            `
          ).join('')}
        </div>
        <label class="field" style="margin-top:6px;">Outras condições (Other):
          <input type="text" data-path="questionnaire.conditionsOther" value="${esc(state.questionnaire.conditionsOther)}">
        </label>

        <div class="frax-card">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
            <strong>Resumo pronto para FRAX® Brasil</strong>
            <div style="display:flex; gap:6px;">
              <button type="button" id="btnCopyFrax" class="btn btn-sm btn-secondary">Copiar dados FRAX</button>
              <a href="https://www.fraxplus.org/" target="_blank" rel="noopener noreferrer" class="btn btn-sm btn-ghost">Abrir FRAX®</a>
            </div>
          </div>
          <div class="frax-grid">
            <span>Idade: <strong>${esc(frax.fields.age)}</strong></span>
            <span>Sexo: <strong>${esc(frax.fields.sex)}</strong></span>
            <span>Fratura prévia: <strong>${esc(frax.fields.prevFracture)}</strong></span>
            <span>Glicocorticoide: <strong>${esc(frax.fields.glucocorticoids)}</strong></span>
            <span>Colo Fêmur DMO: <strong>${esc(frax.fields.neckBmd)}</strong></span>
            <span>T-score Colo: <strong>${esc(frax.fields.neckT)}</strong></span>
          </div>
          <div class="form-grid-2" style="margin-top:8px;">
            <label class="field">FRAX 10 anos — Fratura Maior (%)
              <input type="number" step="0.1" min="0" max="100" data-path="frax.majorPct" value="${numVal(state.frax?.majorPct)}" placeholder="Ex.: 14.5">
            </label>
            <label class="field">FRAX 10 anos — Quadril (%)
              <input type="number" step="0.1" min="0" max="100" data-path="frax.hipPct" value="${numVal(state.frax?.hipPct)}" placeholder="Ex.: 3.2">
            </label>
          </div>
          ${
            frax.fields.hasScores
              ? `<div style="margin-top:8px;">
                   <span class="badge ${frax.fields.aboveThreshold ? 'badge-warning' : 'badge-success'}">
                     ${
                       frax.fields.aboveThreshold
                         ? 'Acima do limiar usual de intervenção (≥ 20% Maior ou ≥ 3% Quadril)'
                         : 'Abaixo do limiar fixo 20% / 3% — correlacionar com limiar etário (NOGG/ABRASSO)'
                     }
                   </span>
                 </div>`
              : ''
          }
        </div>

        <div class="frax-card" style="background:#f0fdf4; border-color:#bbf7d0;">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
            <strong>Calculador Automático Garvan (Risco em 5 e 10 anos)</strong>
            <div style="display:flex; gap:6px; align-items:center;">
              <span class="badge badge-neutral">${esc(garvan.modelLabel)}</span>
              <a href="https://www.garvan.org.au/bone-fracture-risk" target="_blank" rel="noopener noreferrer" class="btn btn-sm btn-ghost">Garvan Oficial</a>
            </div>
          </div>

          <div class="form-grid-2" style="margin-top:8px;">
            <label class="field">Fraturas prévias (após 50 anos)
              <select data-path="garvan.priorFracturesCount">
                <option value="" ${state.garvan?.priorFracturesCount === null ? 'selected' : ''}>Automático (${garvan.priorFractures} pelo questionário)</option>
                <option value="0" ${String(state.garvan?.priorFracturesCount) === '0' ? 'selected' : ''}>0 fraturas</option>
                <option value="1" ${String(state.garvan?.priorFracturesCount) === '1' ? 'selected' : ''}>1 fratura</option>
                <option value="2" ${String(state.garvan?.priorFracturesCount) === '2' ? 'selected' : ''}>2 fraturas</option>
                <option value="3" ${String(state.garvan?.priorFracturesCount) === '3' ? 'selected' : ''}>3 ou mais fraturas</option>
              </select>
            </label>
            <label class="field">Quedas nos últimos 12 meses
              <select data-path="garvan.fallsLast12m">
                <option value="0" ${Number(state.garvan?.fallsLast12m ?? 0) === 0 ? 'selected' : ''}>0 quedas</option>
                <option value="1" ${Number(state.garvan?.fallsLast12m) === 1 ? 'selected' : ''}>1 queda</option>
                <option value="2" ${Number(state.garvan?.fallsLast12m) === 2 ? 'selected' : ''}>2 quedas</option>
                <option value="3" ${Number(state.garvan?.fallsLast12m) >= 3 ? 'selected' : ''}>3 ou mais quedas</option>
              </select>
            </label>
          </div>

          <div id="garvanResultBox" style="margin-top:8px;">
            ${renderGarvanResultHtml(garvan)}
          </div>

          <div class="form-grid-2" style="margin-top:8px;">
            <label class="field">Opcional — Garvan 10a Qualquer (%)
              <input type="number" step="0.1" min="0" max="100" data-path="garvan.manualAny10" value="${numVal(state.garvan?.manualAny10)}" placeholder="Sobrescrever / Masculino">
            </label>
            <label class="field">Opcional — Garvan 10a Quadril (%)
              <input type="number" step="0.1" min="0" max="100" data-path="garvan.manualHip10" value="${numVal(state.garvan?.manualHip10)}" placeholder="Do site oficial">
            </label>
          </div>
        </div>
      </div>
    </details>
  `;

  bindPanelEvents(container, state, onMutate);
}

function renderGarvanResultHtml(garvan) {
  if (!garvan.available) {
    return `<p class="empty-state" style="color:#78350f;">${esc(garvan.reason)}</p>`;
  }
  return `
    <div class="frax-grid" style="margin:0;">
      <span>Qualquer Fratura (5 anos): <strong>${esc(garvan.risk5Text)}</strong></span>
      <span>Qualquer Fratura (10 anos): <strong>${esc(garvan.risk10Text)}</strong></span>
      <span>Pontuação do nomograma: <strong>${esc(garvan.points)} pts</strong></span>
      <span>Base: <strong>Nguyen et al. (2008)</strong></span>
    </div>
  `;
}

function setByPath(obj, path, val) {
  const parts = path.split('.');
  let curr = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    if (!curr[parts[i]]) curr[parts[i]] = {};
    curr = curr[parts[i]];
  }
  curr[parts[parts.length - 1]] = val;
}

function bindPanelEvents(container, state, onMutate) {
  container.querySelectorAll('[data-path]').forEach((el) => {
    const evt = el.tagName === 'SELECT' ? 'change' : 'input';
    el.addEventListener(evt, () => {
      const path = el.getAttribute('data-path');
      let val = el.value;
      if (el.type === 'number') {
        val = val === '' ? null : Number(val);
      } else if (path === 'garvan.priorFracturesCount' || path === 'garvan.fallsLast12m') {
        val = val === '' ? null : Number(val);
      }
      setByPath(state, path, val);
      const garvanBox = container.querySelector('#garvanResultBox');
      if (garvanBox) {
        garvanBox.innerHTML = renderGarvanResultHtml(calculateGarvan(state));
      }
      const needsStructureRebuild =
        path === 'spine.selectedRegion' ||
        path === 'patient.sex' ||
        path === 'hip.side' ||
        path === 'radius.side' ||
        path === 'garvan.priorFracturesCount' ||
        path === 'garvan.fallsLast12m';
      onMutate({ rebuildReview: needsStructureRebuild });
    });
  });

  container.querySelectorAll('[data-check-path]').forEach((el) => {
    el.addEventListener('change', () => {
      setByPath(state, el.getAttribute('data-check-path'), el.checked);
      onMutate({ rebuildReview: true });
    });
  });

  container.querySelectorAll('[data-bool-path]').forEach((el) => {
    el.addEventListener('change', () => {
      setByPath(state, el.getAttribute('data-bool-path'), el.value === 'true');
      const garvanBox = container.querySelector('#garvanResultBox');
      if (garvanBox) {
        garvanBox.innerHTML = renderGarvanResultHtml(calculateGarvan(state));
      }
      onMutate({ rebuildReview: false });
    });
  });

  container.querySelectorAll('[data-array-path]').forEach((el) => {
    el.addEventListener('change', () => {
      const path = el.getAttribute('data-array-path');
      const parts = path.split('.');
      const arr = parts.reduce((acc, p) => acc[p], state);
      const v = el.value;
      if (el.checked && !arr.includes(v)) arr.push(v);
      else if (!el.checked) {
        const idx = arr.indexOf(v);
        if (idx >= 0) arr.splice(idx, 1);
      }
      onMutate({ rebuildReview: false });
    });
  });

  const btnCopyFrax = container.querySelector('#btnCopyFrax');
  if (btnCopyFrax) {
    btnCopyFrax.addEventListener('click', async () => {
      const frax = buildFraxSummary(state);
      await navigator.clipboard.writeText(frax.plainText);
      btnCopyFrax.textContent = 'Copiado!';
      setTimeout(() => {
        btnCopyFrax.textContent = 'Copiar dados FRAX';
      }, 2000);
    });
  }
}
