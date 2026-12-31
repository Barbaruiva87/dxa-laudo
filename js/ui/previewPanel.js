import { buildClinicReportModel } from '../reports/reportClinic.js';
import { buildPadiReportModel } from '../reports/reportPadi.js';
import {
  copyRichText,
  downloadRtf,
  generateRtf,
  renderReportHtml,
  renderReportPlainText,
} from '../reports/exporters.js';

export function buildActiveReportModel(state, derived) {
  if (state.activeTab === 'dxa' && state.reportOptions.template === 'padi') {
    return buildPadiReportModel(state, derived);
  }
  return buildClinicReportModel(state, derived);
}

export function renderPreviewPanel({
  previewContainer,
  activeScoreBadge,
  state,
  derived,
}) {
  const { activeScoreType, scoreResolution } = derived;
  activeScoreBadge.textContent =
    activeScoreType === 'zscore' ? 'Z-score ativo' : 'T-score ativo';
  activeScoreBadge.title = scoreResolution.reason;

  const model = buildActiveReportModel(state, derived);
  previewContainer.innerHTML = renderReportHtml(model);
  return model;
}

export function setupExportButtons({
  btnCopy,
  btnRtf,
  btnPrint,
  copyFeedback,
  getCurrentModel,
  getState,
}) {
  let timer = null;
  const showFeedback = (msg) => {
    copyFeedback.textContent = msg;
    copyFeedback.hidden = false;
    clearTimeout(timer);
    timer = setTimeout(() => {
      copyFeedback.hidden = true;
    }, 3000);
  };

  btnCopy.addEventListener('click', async () => {
    const model = getCurrentModel();
    const html = renderReportHtml(model);
    const plain = renderReportPlainText(model);
    await copyRichText(html, plain);
    showFeedback('Laudo formatado copiado! Cole com Ctrl+V no sistema de laudos ou Word.');
  });

  btnRtf.addEventListener('click', () => {
    const model = getCurrentModel();
    const state = getState();
    const rtf = generateRtf(model);
    const idPart = (state.patient.id || state.patient.name || 'exame')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 24);
    downloadRtf(rtf, `laudo-dxa-${idPart}.rtf`);
    showFeedback('Arquivo .RTF gerado e baixado.');
  });

  btnPrint.addEventListener('click', () => {
    window.print();
  });
}
