(() => {
  const warningList = document.getElementById('warningList');
  const warningSearch = document.getElementById('warningSearch');
  const codeSearch = document.getElementById('codeSearch');
  const codeList = document.getElementById('codeList');
  const causeList = document.getElementById('causeList');
  const emptyState = document.getElementById('emptyState');
  const warningDetail = document.getElementById('warningDetail');
  const loadError = document.getElementById('loadError');
  let data;
  let selectedWarning = null;
  let selectedCode = null;

  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const unique = values => [...new Set(values)];

  function renderWarnings() {
    const query = warningSearch.value.trim().toLowerCase();
    const matches = data.dashboard_errors.filter(item => (item.name + ' ' + item.exact_text_variants.join(' ') + ' ' + item.cluster_icons.join(' ')).toLowerCase().includes(query));
    warningList.innerHTML = matches.length ? matches.map(item => `<button type="button" class="warning-option" role="option" aria-selected="${item.id === selectedWarning?.id}" data-id="${esc(item.id)}"><strong>${esc(item.name)}</strong><small>${esc(item.exact_text_variants.slice(0,2).join(' · '))}</small></button>`).join('') : '<p class="hint">No warnings match that search.</p>';
    warningList.querySelectorAll('.warning-option').forEach(button => button.addEventListener('click', () => selectWarning(data.dashboard_errors.find(item => item.id === button.dataset.id))));
  }

  function selectWarning(item) {
    selectedWarning = item;
    selectedCode = null;
    codeSearch.value = '';
    emptyState.hidden = true;
    warningDetail.hidden = false;
    document.getElementById('warningName').textContent = item.name;
    const badge = document.getElementById('severityBadge');
    badge.textContent = item.severity.replace('_', ' ');
    badge.className = `severity ${item.severity}`;
    document.getElementById('warningIcons').innerHTML = item.cluster_icons.map(icon => `<span>${esc(icon)}</span>`).join('');
    document.getElementById('warningImpact').textContent = item.drivability_impact;
    renderWarnings();
    renderCodes();
  }

  function linkedCodes() {
    const query = codeSearch.value.trim().toLowerCase();
    return selectedWarning.linked_dtc_ids.map(id => data.diagnostic_codes.find(code => code.id === id)).filter(code => code && (!query || `${code.id} ${code.title} ${code.system}`.toLowerCase().includes(query)));
  }

  function renderCodes() {
    const codes = linkedCodes();
    codeList.innerHTML = `<button class="code-chip all-codes" type="button" aria-pressed="${selectedCode === null}"><b>All codes</b><span>show combined causes</span></button>` + (codes.length ? codes.map(code => `<button class="code-chip" type="button" data-code="${esc(code.id)}" aria-pressed="${selectedCode === code.id}"><b>${esc(code.code_standard)}</b><span>${esc(code.title)}</span></button>`).join('') : '<span class="hint">No linked codes match that search.</span>');
    codeList.querySelector('.all-codes').addEventListener('click', () => { selectedCode = null; renderCodes(); renderCauses(); });
    codeList.querySelectorAll('[data-code]').forEach(button => button.addEventListener('click', () => { selectedCode = button.dataset.code; renderCodes(); renderCauses(); }));
    renderCauses();
  }

  function causesForSelection() {
    const selectedCodes = selectedCode ? selectedWarning.linked_dtc_ids.filter(id => id === selectedCode).map(id => data.diagnostic_codes.find(code => code.id === id)).filter(Boolean) : selectedWarning.linked_dtc_ids.map(id => data.diagnostic_codes.find(code => code.id === id)).filter(Boolean);
    const causeIds = unique(selectedCodes.flatMap(code => code.linked_cause_ids));
    return causeIds.map(id => data.root_causes.find(cause => cause.id === id)).filter(Boolean).sort((a,b) => a.likelihood_rank - b.likelihood_rank || a.title.localeCompare(b.title));
  }

  function renderCauses() {
    const causes = causesForSelection();
    document.getElementById('causeCount').textContent = `${causes.length} ${causes.length === 1 ? 'cause' : 'causes'}`;
    causeList.innerHTML = causes.length ? causes.map(cause => `<details class="cause-card"><summary><span class="rank">${cause.likelihood_rank}</span><span class="cause-title">${esc(cause.title)}</span><span class="cause-meta"><span>${esc(cause.estimated_difficulty)}</span><span>${esc(cause.estimated_cost_tier)} cost</span></span><span class="chevron" aria-hidden="true">⌄</span></summary><div class="cause-body"><h4>Symptoms</h4><ul>${cause.symptoms.map(value => `<li>${esc(value)}</li>`).join('')}</ul><h4>Distinguishing clues</h4><p>${esc(cause.distinguishing_clues)}</p><h4>Quick checks</h4><ul>${cause.quick_checks.map(value => `<li>${esc(value)}</li>`).join('')}</ul><h4>Common misdiagnosis trap</h4><p class="trap">${esc(cause.common_misdiagnosis_trap)}</p></div></details>`).join('') : '<p class="hint">No cause entries are linked to this selection.</p>';
  }

  warningSearch.addEventListener('input', renderWarnings);
  codeSearch.addEventListener('input', renderCodes);
  fetch('vivaro_b_diagnostics.json').then(response => { if (!response.ok) throw new Error('data request failed'); return response.json(); }).then(json => {
    data = json;
    document.getElementById('disclaimer').textContent = data.metadata.disclaimer;
    renderWarnings();
    selectWarning(data.dashboard_errors[0]);
  }).catch(() => { loadError.hidden = false; });
})();
