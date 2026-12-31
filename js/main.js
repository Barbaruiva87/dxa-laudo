import {
  DEFAULT_CLINIC_CONFIG,
  SPINE_COMBINATION_KEYS,
  createInitialState,
  loadClinicConfig,
  saveClinicConfig,
} from './state.js';
import {
  canvasToThumbUrl,
  extractTextFromPdf,
  fileToCanvas,
  setupCapture,
} from './capture.js';
import { detectColorBodyMap, getImageStats } from './imagePreprocess.js';
import { parseHologicScreen, parseMetadataText, parseTableText } from './parsers/hologicParser.js';
import { parseQuestionnaireScreen } from './parsers/questionnaireParser.js';
import { parseBodyCompIndicesScreen, parseWholeBodyScreen } from './parsers/bodyCompParser.js';
import { runMathAudit } from './clinical/mathAudit.js';
import {
  classifyDiagnosis,
  evaluateBodyComp,
  evaluateBodyCompAlerts,
  evaluateClinicalRules,
  evaluateEvolution,
  getValidSitesSummary,
  resolveScoreType,
} from './clinical/guidelinesEngine.js';
import { renderAlertsPanel } from './ui/alertsPanel.js';
import { renderReviewPanel } from './ui/reviewPanel.js';
import { renderPreviewPanel, setupExportButtons } from './ui/previewPanel.js';

let state = createInitialState();
let currentModel = null;

// Elements
const els = {
  dropZone: document.getElementById('dropZone'),
  fileInput: document.getElementById('fileInput'),
  btnStartCapture: document.getElementById('btnStartCapture'),
  btnSnapCapture: document.getElementById('btnSnapCapture'),
  btnStopCapture: document.getElementById('btnStopCapture'),
  captureStatus: document.getElementById('captureStatus'),
  captureVideo: document.getElementById('captureVideo'),
  ocrProgressContainer: document.getElementById('ocrProgressContainer'),
  ocrProgressLabel: document.getElementById('ocrProgressLabel'),
  ocrProgressBar: document.getElementById('ocrProgressBar'),
  ocrProgressPct: document.getElementById('ocrProgressPct'),
  imageQueue: document.getElementById('imageQueue'),
  alertsPanel: document.getElementById('alertsPanel'),
  alertSummaryBadges: document.getElementById('alertSummaryBadges'),
  reviewPanel: document.getElementById('reviewPanel'),
  reportPreview: document.getElementById('reportPreview'),
  activeScoreBadge: document.getElementById('activeScoreBadge'),
  chkIncludeHeader: document.getElementById('chkIncludeHeader'),
  chkIncludeFrax: document.getElementById('chkIncludeFrax'),
  chkIncludeGarvan: document.getElementById('chkIncludeGarvan'),
  customNotesInput: document.getElementById('customNotesInput'),
  btnCopyReport: document.getElementById('btnCopyReport'),
  btnDownloadRtf: document.getElementById('btnDownloadRtf'),
  btnPrintReport: document.getElementById('btnPrintReport'),
  copyFeedback: document.getElementById('copyFeedback'),
  btnClinicConfig: document.getElementById('btnClinicConfig'),
  btnResetAll: document.getElementById('btnResetAll'),
  workspaceMain: document.getElementById('workspaceMain'),
  instructionsView: document.getElementById('instructionsView'),
  clinicConfigDialog: document.getElementById('clinicConfigDialog'),
  clinicConfigForm: document.getElementById('clinicConfigForm'),
  btnRestoreDefaults: document.getElementById('btnRestoreDefaults'),
};

function setProgress(visible, label = '', pct = 0) {
  els.ocrProgressContainer.hidden = !visible;
  if (visible) {
    els.ocrProgressLabel.textContent = label;
    els.ocrProgressBar.style.width = `${pct}%`;
    els.ocrProgressPct.textContent = `${pct}%`;
  }
}

function computeDerived() {
  const scoreResolution = resolveScoreType(
    state.patient,
    state.questionnaire,
    state.reportOptions.scoreMode
  );
  const activeScoreType = scoreResolution.type;
  const mathAudit = runMathAudit(state, activeScoreType);
  const validSites = getValidSitesSummary(state, activeScoreType);
  const hasFragilityFx =
    state.questionnaire.q1_hipOrVertFx === true ||
    state.questionnaire.q2_adultLowTraumaFx === true;
  const diagnosis = classifyDiagnosis(validSites, activeScoreType, hasFragilityFx);
  const evolution = evaluateEvolution(state);
  const bodyComp = evaluateBodyComp(state);

  const allAlerts =
    state.activeTab === 'bodycomp'
      ? evaluateBodyCompAlerts(state, bodyComp)
      : [...mathAudit.alerts, ...evaluateClinicalRules(state, diagnosis, scoreResolution)];

  return {
    scoreResolution,
    activeScoreType,
    rowStatuses: mathAudit.rowStatuses,
    validSites,
    diagnosis,
    evolution,
    bodyComp,
    allAlerts,
  };
}

function renderQueue() {
  els.imageQueue.innerHTML = state.images
    .map(
      (img) => `
      <div class="queue-item">
        ${img.thumbUrl ? `<img class="queue-thumb" src="${img.thumbUrl}" alt="${img.name}">` : ''}
        <div class="queue-meta">
          <span class="queue-name" title="${img.name}">${img.name}</span>
          <span class="badge ${
            img.status === 'done'
              ? 'badge-success'
              : img.status === 'error'
              ? 'badge-danger'
              : 'badge-info'
          }">${img.detectedType || img.status}</span>
        </div>
      </div>
    `
    )
    .join('');
}

function renderAll({ rebuildReview = true } = {}) {
  const derived = computeDerived();

  renderAlertsPanel({
    container: els.alertsPanel,
    summaryContainer: els.alertSummaryBadges,
    alerts: derived.allAlerts,
    includedAlertIds: state.reportOptions.includedAlertIds,
    onAction: handleAlertAction,
    onToggleReportNote: (alertId, checked) => {
      const set = new Set(state.reportOptions.includedAlertIds);
      if (checked) set.add(alertId);
      else set.delete(alertId);
      state.reportOptions.includedAlertIds = [...set];
      currentModel = renderPreviewPanel({
        previewContainer: els.reportPreview,
        activeScoreBadge: els.activeScoreBadge,
        state,
        derived: computeDerived(),
      });
    },
  });

  if (rebuildReview) {
    renderReviewPanel({
      container: els.reviewPanel,
      state,
      derived,
      onMutate: ({ rebuildReview: rr }) => renderAll({ rebuildReview: rr }),
    });
  }

  currentModel = renderPreviewPanel({
    previewContainer: els.reportPreview,
    activeScoreBadge: els.activeScoreBadge,
    state,
    derived,
  });
}

function handleAlertAction(action) {
  if (action.type === 'select_spine_region') {
    state.spine.selectedRegion = action.region;
    if (action.excludedReason) state.spine.excludedReason = action.excludedReason;
    renderAll({ rebuildReview: true });
  } else if (action.type === 'set_q5_true') {
    state.questionnaire.q5_glucocorticoids = true;
    renderAll({ rebuildReview: true });
  }
}

function mergeMetadata(meta) {
  if (!meta) return;
  if (meta.sex) state.patient.sex = meta.sex;
  if (meta.ethnicity) state.patient.ethnicity = meta.ethnicity;
  if (meta.heightCm) state.patient.heightCm = meta.heightCm;
  if (meta.weightKg) state.patient.weightKg = meta.weightKg;
  if (meta.birthDate) state.patient.birthDate = meta.birthDate;
  if (meta.age) state.patient.age = meta.age;
  if (meta.menopauseAge) state.patient.menopauseAge = meta.menopauseAge;
  if (meta.scanDate) state.scanMeta.scanDate = meta.scanDate;
  if (meta.equipment) state.scanMeta.equipment = meta.equipment;
  if (meta.softwareVersion) state.scanMeta.softwareVersion = meta.softwareVersion;
}

function mergeHologicResult(res) {
  mergeMetadata(res.meta);
  if (res.site === 'spine') {
    state.spine.enabled = true;
    if (res.referenceDb) state.scanMeta.spineDb = res.referenceDb;
    for (const v of ['L1', 'L2', 'L3', 'L4']) {
      if (res.rows[v]) state.spine.vertebrae[v] = res.rows[v];
    }
    for (const k of SPINE_COMBINATION_KEYS) {
      if (res.rows[k]) state.spine.combinations[k] = res.rows[k];
    }
    if (res.rows.Total && !res.rows['L1-L4']) {
      state.spine.combinations['L1-L4'] = res.rows.Total;
    }
  } else if (res.site === 'hip') {
    state.hip.enabled = true;
    if (res.side) state.hip.side = res.side;
    if (res.referenceDb) state.scanMeta.hipDb = res.referenceDb;
    for (const k of ['neck', 'total', 'troch', 'inter', 'ward']) {
      if (res.rows[k]) state.hip[k] = res.rows[k];
    }
  } else if (res.site === 'radius') {
    state.radius.enabled = true;
    if (res.side) state.radius.side = res.side;
    if (res.referenceDb) state.scanMeta.radiusDb = res.referenceDb;
    for (const k of ['ud', 'mid', 'third', 'total']) {
      if (res.rows[k]) state.radius[k] = res.rows[k];
    }
  }
}

function mergeQuestionnaireResult(qRes) {
  state.questionnaire.loaded = true;
  if (qRes.patientFields.heightCm && !state.patient.heightCm) {
    state.patient.heightCm = qRes.patientFields.heightCm;
  }
  if (qRes.patientFields.weightKg && !state.patient.weightKg) {
    state.patient.weightKg = qRes.patientFields.weightKg;
  }
  if (qRes.patientFields.menopauseAge && !state.patient.menopauseAge) {
    state.patient.menopauseAge = qRes.patientFields.menopauseAge;
  }
  if (qRes.patientFields.ethnicity && !state.patient.ethnicity) {
    state.patient.ethnicity = qRes.patientFields.ethnicity;
  }
  Object.assign(state.questionnaire, qRes.answers);
  if (qRes.medications?.length) {
    const merged = new Set([...state.questionnaire.medications, ...qRes.medications]);
    state.questionnaire.medications = [...merged];
  }
  if (qRes.medicationsOther) {
    state.questionnaire.medicationsOther = qRes.medicationsOther;
  }
  if (qRes.conditions?.length) {
    const merged = new Set([...state.questionnaire.conditions, ...qRes.conditions]);
    state.questionnaire.conditions = [...merged];
  }
  if (qRes.conditionsOther) {
    state.questionnaire.conditionsOther = qRes.conditionsOther;
  }
  if (qRes.menarcheAge) state.questionnaire.menarcheAge = qRes.menarcheAge;
  if (qRes.pregnancies !== null) state.questionnaire.pregnancies = qRes.pregnancies;
}

function mergeBodyCompResult(bcRes) {
  if (!bcRes) return;
  if (bcRes.meta) mergeMetadata(bcRes.meta);
  const bc = bcRes.bodyComp || {};
  for (const [k, v] of Object.entries(bc)) {
    if (k === 'limbs' && v) {
      for (const limbKey of Object.keys(v)) {
        if (v[limbKey]?.bmd !== null || v[limbKey]?.leanG !== null) {
          state.bodyComp.limbs[limbKey] = v[limbKey];
        }
      }
    } else if (v !== null && v !== undefined) {
      state.bodyComp[k] = v;
    }
  }
  if (state.patient.weightKg && !state.bodyComp.weightKg) {
    state.bodyComp.weightKg = state.patient.weightKg;
  }
  if (state.patient.heightCm && !state.bodyComp.heightCm) {
    state.bodyComp.heightCm = state.patient.heightCm;
  }
}

function switchTab(tab) {
  document.querySelectorAll('[data-tab]').forEach((b) => {
    const isTarget = b.getAttribute('data-tab') === tab;
    b.classList.toggle('active', isTarget);
    b.setAttribute('aria-selected', isTarget ? 'true' : 'false');
  });
  if (tab === 'instructions') {
    els.workspaceMain.hidden = true;
    els.instructionsView.hidden = false;
    return;
  }
  els.instructionsView.hidden = true;
  els.workspaceMain.hidden = false;
  state.activeTab = tab;
}

async function processCanvasItem(canvas, filename) {
  const item = {
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name: filename,
    thumbUrl: canvasToThumbUrl(canvas),
    status: 'processing',
    detectedType: 'Lendo...',
  };
  state.images.push(item);
  renderQueue();

  try {
    const stats = getImageStats(canvas);
    const hasSpineOrHipData =
      state.spine.combinations['L1-L4']?.bmd !== null ||
      state.hip.neck?.bmd !== null ||
      state.hip.total?.bmd !== null;

    if (stats.isWhiteBackground) {
      const qRes = await parseQuestionnaireScreen(canvas, (msg, pct) =>
        setProgress(true, `${filename}: ${msg}`, pct)
      );
      mergeQuestionnaireResult(qRes);
      item.detectedType = 'Questionário';
    } else if (detectColorBodyMap(canvas)) {
      const bcRes = await parseBodyCompIndicesScreen(canvas, (msg, pct) =>
        setProgress(true, `${filename}: ${msg}`, pct)
      );
      mergeBodyCompResult(bcRes);
      item.detectedType = 'Comp. Corporal';
      if (!hasSpineOrHipData) switchTab('bodycomp');
    } else {
      const hRes = await parseHologicScreen(canvas, (msg, pct) =>
        setProgress(true, `${filename}: ${msg}`, pct)
      );
      const scanInfo = `${hRes.meta?.scanType || ''} ${hRes.meta?.protocol || ''}`.toLowerCase();
      if (scanInfo.includes('whole body')) {
        const wbRes = await parseWholeBodyScreen(canvas, hRes.meta, (msg, pct) =>
          setProgress(true, `${filename}: ${msg}`, pct)
        );
        mergeBodyCompResult(wbRes);
        item.detectedType = 'Corpo Inteiro';
        if (!hasSpineOrHipData) switchTab('bodycomp');
      } else {
        mergeHologicResult(hRes);
        const siteNames = { spine: 'Coluna', hip: 'Fêmur', radius: 'Rádio' };
        item.detectedType = siteNames[hRes.site] || 'Hologic';
      }
    }
    item.status = 'done';
  } catch (err) {
    console.error(err);
    item.status = 'error';
    item.detectedType = 'Erro OCR';
  } finally {
    setProgress(false);
    renderQueue();
    renderAll({ rebuildReview: true });
  }
}

async function handleFiles(files) {
  for (const file of files) {
    if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
      const item = {
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        name: file.name,
        thumbUrl: '',
        status: 'processing',
        detectedType: 'PDF nativo...',
      };
      state.images.push(item);
      renderQueue();
      try {
        setProgress(true, `Lendo PDF ${file.name}...`, 50);
        const text = await extractTextFromPdf(file);
        mergeMetadata(parseMetadataText(text));
        const spineParsed = parseTableText(text, 'spine');
        if (Object.keys(spineParsed.rows).length) {
          mergeHologicResult({ site: 'spine', rows: spineParsed.rows, meta: {} });
        }
        const hipParsed = parseTableText(text, 'hip');
        if (Object.keys(hipParsed.rows).length) {
          mergeHologicResult({ site: 'hip', rows: hipParsed.rows, meta: {} });
        }
        const radParsed = parseTableText(text, 'radius');
        if (Object.keys(radParsed.rows).length) {
          mergeHologicResult({ site: 'radius', rows: radParsed.rows, meta: {} });
        }
        item.status = 'done';
        item.detectedType = 'PDF Hologic';
      } catch (err) {
        console.error(err);
        item.status = 'error';
        item.detectedType = 'Erro PDF';
      } finally {
        setProgress(false);
        renderQueue();
        renderAll({ rebuildReview: true });
      }
    } else if (file.type.startsWith('image/')) {
      const canvas = await fileToCanvas(file);
      await processCanvasItem(canvas, file.name);
    }
  }
}

function init() {
  setupCapture({
    ...els,
    onFilesReceived: handleFiles,
    onCanvasCaptured: processCanvasItem,
  });

  setupExportButtons({
    btnCopy: els.btnCopyReport,
    btnRtf: els.btnDownloadRtf,
    btnPrint: els.btnPrintReport,
    copyFeedback: els.copyFeedback,
    getCurrentModel: () => currentModel,
    getState: () => state,
  });

  // Tabs
  document.querySelectorAll('[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tab = btn.getAttribute('data-tab');
      switchTab(tab);
      if (tab !== 'instructions') renderAll({ rebuildReview: true });
    });
  });

  // Template toggle
  document.querySelectorAll('[data-template]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-template]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.reportOptions.template = btn.getAttribute('data-template');
      renderAll({ rebuildReview: false });
    });
  });

  // Score mode toggle
  document.querySelectorAll('[data-scoremode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-scoremode]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.reportOptions.scoreMode = btn.getAttribute('data-scoremode');
      renderAll({ rebuildReview: false });
    });
  });

  els.chkIncludeHeader.addEventListener('change', () => {
    state.reportOptions.includePatientHeader = els.chkIncludeHeader.checked;
    renderAll({ rebuildReview: false });
  });

  els.chkIncludeFrax.addEventListener('change', () => {
    state.reportOptions.includeFraxSummary = els.chkIncludeFrax.checked;
    renderAll({ rebuildReview: false });
  });

  els.chkIncludeGarvan.addEventListener('change', () => {
    state.reportOptions.includeGarvan = els.chkIncludeGarvan.checked;
    renderAll({ rebuildReview: false });
  });

  els.customNotesInput.addEventListener('input', () => {
    state.reportOptions.customNotes = els.customNotesInput.value;
    renderAll({ rebuildReview: false });
  });

  // Reset
  els.btnResetAll.addEventListener('click', () => {
    state = createInitialState(loadClinicConfig());
    els.customNotesInput.value = '';
    els.chkIncludeHeader.checked = true;
    els.chkIncludeFrax.checked = false;
    els.chkIncludeGarvan.checked = false;
    renderQueue();
    renderAll({ rebuildReview: true });
  });

  // Dialogs
  function populateConfigForm(cfg) {
    const f = els.clinicConfigForm;
    f.equipmentName.value = cfg.equipmentName;
    f.physicianName.value = cfg.physicianName || '';
    f.mvsSpine.value = cfg.mvsSpine;
    f.mvsSpinePct.value = cfg.mvsSpinePct;
    f.mvsHip.value = cfg.mvsHip;
    f.mvsHipPct.value = cfg.mvsHipPct;
    f.mvsRadius.value = cfg.mvsRadius;
    f.mvsRadiusPct.value = cfg.mvsRadiusPct;
    f.mvsWholeBody.value = cfg.mvsWholeBody;
    f.mvsWholeBodyPct.value = cfg.mvsWholeBodyPct;
  }

  els.btnClinicConfig.addEventListener('click', () => {
    populateConfigForm(state.clinicConfig);
    els.clinicConfigDialog.showModal();
  });

  document.querySelectorAll('[data-close-dialog]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.getElementById(btn.getAttribute('data-close-dialog'))?.close();
    });
  });

  els.btnRestoreDefaults.addEventListener('click', () => {
    populateConfigForm(DEFAULT_CLINIC_CONFIG);
  });

  els.clinicConfigForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(els.clinicConfigForm);
    const saved = saveClinicConfig({
      equipmentName: String(fd.get('equipmentName') || '').trim(),
      physicianName: String(fd.get('physicianName') || '').trim(),
      mvsSpine: Number(fd.get('mvsSpine')),
      mvsSpinePct: Number(fd.get('mvsSpinePct')),
      mvsHip: Number(fd.get('mvsHip')),
      mvsHipPct: Number(fd.get('mvsHipPct')),
      mvsRadius: Number(fd.get('mvsRadius')),
      mvsRadiusPct: Number(fd.get('mvsRadiusPct')),
      mvsWholeBody: Number(fd.get('mvsWholeBody')),
      mvsWholeBodyPct: Number(fd.get('mvsWholeBodyPct')),
    });
    state.clinicConfig = saved;
    if (!state.scanMeta.equipment) state.scanMeta.equipment = saved.equipmentName;
    els.clinicConfigDialog.close();
    renderAll({ rebuildReview: false });
  });

  renderAll({ rebuildReview: true });
}

document.addEventListener('DOMContentLoaded', init);
