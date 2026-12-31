function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function renderAlertsPanel({
  container,
  summaryContainer,
  alerts,
  includedAlertIds,
  onAction,
  onToggleReportNote,
}) {
  const counts = { danger: 0, warning: 0, info: 0 };
  for (const a of alerts) {
    if (counts[a.severity] !== undefined) counts[a.severity]++;
  }

  summaryContainer.innerHTML = `
    <span class="badge ${counts.danger ? 'badge-danger' : 'badge-success'}">
      ${counts.danger ? `${counts.danger} Erro(s) OCR/Regra` : 'Prova Real OK'}
    </span>
    ${counts.warning ? `<span class="badge badge-warning">${counts.warning} Alerta(s) Clínico(s)</span>` : ''}
    ${counts.info ? `<span class="badge badge-info">${counts.info} Sugestão(ões)</span>` : ''}
  `;

  if (!alerts.length) {
    container.innerHTML =
      '<p class="empty-state">Nenhuma inconsistência matemática ou alerta pendente nos dados atuais.</p>';
    return;
  }

  const includedSet = new Set(includedAlertIds || []);
  container.innerHTML = alerts
    .map((a) => {
      const actionHtml = a.action
        ? `<button type="button" class="btn btn-sm btn-primary" data-alert-action="${esc(a.id)}">${esc(
            a.action.label
          )}</button>`
        : '';
      const noteCheckHtml = a.reportNote
        ? `<label class="alert-include-label">
             <input type="checkbox" data-alert-note="${esc(a.id)}" ${
            includedSet.has(a.id) ? 'checked' : ''
          }>
             Inserir nota ao final do laudo
           </label>`
        : '';

      return `
        <div class="alert-box severity-${esc(a.severity)}">
          <div class="alert-top">
            <span class="alert-title">${esc(a.title)}</span>
          </div>
          <p class="alert-desc">${esc(a.message)}</p>
          ${
            actionHtml || noteCheckHtml
              ? `<div class="alert-actions">${actionHtml}${noteCheckHtml}</div>`
              : ''
          }
        </div>
      `;
    })
    .join('');

  container.querySelectorAll('[data-alert-action]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-alert-action');
      const alertObj = alerts.find((a) => a.id === id);
      if (alertObj?.action) onAction(alertObj.action);
    });
  });

  container.querySelectorAll('[data-alert-note]').forEach((chk) => {
    chk.addEventListener('change', () => {
      const id = chk.getAttribute('data-alert-note');
      onToggleReportNote(id, chk.checked);
    });
  });
}
