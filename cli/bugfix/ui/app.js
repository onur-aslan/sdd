const token = new URLSearchParams(window.location.search).get('token');

const DEFAULT_TOKEN_ENVS = {
  github: 'GITHUB_TOKEN',
  gitlab: 'GITLAB_TOKEN',
  jira: 'JIRA_TOKEN'
};

const DEFAULT_STATE_OPTIONS = {
  github: ['open', 'closed', 'all'],
  gitlab: ['opened', 'closed', 'all'],
  jira: []
};

const DEFAULT_STATES = {
  github: 'open',
  gitlab: 'opened',
  jira: ''
};

const elements = {
  source: document.getElementById('source'),
  sourceTabs: document.querySelectorAll('.source-tab'),
  target: document.getElementById('target'),
  targetLabel: document.getElementById('target-label'),
  targetHelp: document.getElementById('target-help'),
  tokenEnv: document.getElementById('token-env'),
  githubRepo: document.getElementById('github-repo'),
  githubBaseUrl: document.getElementById('github-base-url'),
  gitlabProject: document.getElementById('gitlab-project'),
  gitlabBaseUrl: document.getElementById('gitlab-base-url'),
  jiraBaseUrl: document.getElementById('jira-base-url'),
  jiraEmail: document.getElementById('jira-email'),
  jiraAuth: document.getElementById('jira-auth'),
  jiraApiVersion: document.getElementById('jira-api-version'),
  labels: document.getElementById('labels'),
  labelsDropdown: document.getElementById('labels-dropdown'),
  labelsSummary: document.getElementById('labels-summary'),
  labelsOptions: document.getElementById('labels-options'),
  loadFilterOptions: document.getElementById('load-filter-options'),
  filterOptionsStatus: document.getElementById('filter-options-status'),
  state: document.getElementById('state'),
  limit: document.getElementById('limit'),
  issues: document.getElementById('issues'),
  jql: document.getElementById('jql'),
  base: document.getElementById('base'),
  baseInput: document.getElementById('base-input'),
  agent: document.getElementById('agent'),
  output: document.getElementById('output'),
  maxTurns: document.getElementById('max-turns'),
  timeout: document.getElementById('timeout'),
  stash: document.getElementById('stash'),
  push: document.getElementById('push'),
  failFast: document.getElementById('fail-fast'),
  status: document.getElementById('status'),
  configPath: document.getElementById('config-path'),
  repoPill: document.getElementById('repo-pill'),
  branchPill: document.getElementById('branch-pill'),
  authPill: document.getElementById('auth-pill'),
  envStrip: document.getElementById('env-strip'),
  issueSearch: document.getElementById('issue-search'),
  issueCount: document.getElementById('issue-count'),
  issueList: document.getElementById('issue-list'),
  selectAll: document.getElementById('select-all'),
  clearSelection: document.getElementById('clear-selection'),
  selectedSummary: document.getElementById('selected-summary'),
  outputTitle: document.getElementById('output-title'),
  outputBadge: document.getElementById('output-badge'),
  outputLog: document.getElementById('output-log'),
  runMeta: document.getElementById('run-meta'),
  runWarnings: document.getElementById('run-warnings'),
  jumpLatest: document.getElementById('jump-latest'),
  loadIssues: document.getElementById('load-issues'),
  save: document.getElementById('save'),
  dryRun: document.getElementById('dry-run'),
  run: document.getElementById('run'),
  stop: document.getElementById('stop'),
  scheduleAt: document.getElementById('schedule-at'),
  scheduleRepeat: document.getElementById('schedule-repeat'),
  scheduleRun: document.getElementById('schedule-run'),
  scheduleCancel: document.getElementById('schedule-cancel'),
  scheduleStatus: document.getElementById('schedule-status'),
  scheduleViewLog: document.getElementById('schedule-view-log')
};

const runtime = {
  busy: false,
  formTouched: false,
  autoLoaded: false,
  hasRepo: false,
  dirty: false,
  activeJobId: null,
  pollTimer: null,
  lastState: null,
  cliAuth: {},
  issues: [],
  base: 'origin/HEAD',
  selected: new Set(),
  selectedLabels: new Set(),
  filterOptions: { github: null, gitlab: null, jira: null },
  filterOptionsRequest: 0,
  filterOptionsTimer: null,
  issueFilter: '',
  tokenEnvs: { ...DEFAULT_TOKEN_ENVS },
  schedule: null,
  scheduleExists: false,
  daemon: null,
  scheduleLog: null,
  scheduleTouched: false,
  scheduleTimer: null,
  runStartedAt: null,
  lastOutputAt: null,
  lastOutputText: '',
  runMetaTimer: null,
  stopping: false,
  viewingScheduleLog: false,
  scheduleRunSeen: null
};

function setStatus(message, kind = '') {
  elements.status.textContent = message;
  elements.status.className = `status${kind ? ` ${kind}` : ''}`;
}

function setBadge(element, message, kind = '') {
  element.textContent = message;
  element.className = `badge${kind ? ` ${kind}` : ''}`;
}

function setOutputTitle(title) {
  elements.outputTitle.textContent = title;
}

function isOutputNearBottom() {
  const element = elements.outputLog;
  return element.scrollHeight - element.scrollTop - element.clientHeight <= 48;
}

function scrollOutputToBottom() {
  elements.outputLog.scrollTop = elements.outputLog.scrollHeight;
  elements.jumpLatest.hidden = true;
}

function updateJumpLatest() {
  const element = elements.outputLog;
  const overflow = element.scrollHeight > element.clientHeight + 4;
  elements.jumpLatest.hidden = !overflow || isOutputNearBottom();
}

function setOutput(value, { empty = false, log = false, stick = true } = {}) {
  const wasNearBottom = isOutputNearBottom();
  elements.outputLog.textContent = value;
  elements.outputLog.className = `output${empty ? ' empty' : ''}${log ? ' log' : ''}`;

  if (stick && wasNearBottom) {
    scrollOutputToBottom();
  } else {
    updateJumpLatest();
  }
}

function formatDuration(milliseconds) {
  const total = Math.max(0, Math.floor(milliseconds / 1_000));
  const hours = Math.floor(total / 3_600);
  const minutes = Math.floor((total % 3_600) / 60);
  const seconds = total % 60;

  return hours > 0 ? `${hours}h ${pad2(minutes)}m ${pad2(seconds)}s` : `${minutes}m ${pad2(seconds)}s`;
}

function setRunMeta(text) {
  elements.runMeta.textContent = text;
  elements.runMeta.hidden = !text;
}

function stopRunMeta(finalText = '') {
  if (runtime.runMetaTimer) {
    clearInterval(runtime.runMetaTimer);
    runtime.runMetaTimer = null;
  }

  runtime.runStartedAt = null;
  runtime.lastOutputAt = null;
  setRunMeta(finalText);
}

function startRunMeta(startedAt) {
  stopRunMeta();
  runtime.runStartedAt = startedAt ? new Date(startedAt).getTime() : Date.now();
  runtime.lastOutputAt = Date.now();

  const tick = () => {
    if (!runtime.runStartedAt) {
      return;
    }

    const elapsed = formatDuration(Date.now() - runtime.runStartedAt);
    const idle = runtime.lastOutputAt ? formatDuration(Date.now() - runtime.lastOutputAt) : '—';
    setRunMeta(`Running · ${elapsed} · last output ${idle} ago`);
  };

  tick();
  runtime.runMetaTimer = setInterval(tick, 1_000);
}

function renderWarnings(warnings = []) {
  const unique = [...new Set(
    warnings
      .map((entry) => String(entry ?? '').trim())
      .filter(Boolean)
  )];
  elements.runWarnings.replaceChildren();

  if (unique.length === 0) {
    elements.runWarnings.hidden = true;
    return;
  }

  const title = document.createElement('strong');
  title.textContent = `⚠ ${unique.length} warning${unique.length === 1 ? '' : 's'}`;
  const list = document.createElement('ul');

  for (const entry of unique) {
    const item = document.createElement('li');
    item.textContent = entry;
    list.append(item);
  }

  elements.runWarnings.append(title, list);
  elements.runWarnings.hidden = false;
}

function warningsFromLog(text) {
  const patterns = [
    /^Push failed:/i,
    /could not close #/i,
    /not closed because/i,
    /timed out after/i,
    /Agent failed:/i,
    /parseable bug-fix JSON/i,
    /invalid bug-fix result/i,
    /Agent run was cancelled/i,
    /Stopped early because of --fail-fast/i,
    /Stopped by the user/i,
    /Run cancelled/i
  ];

  return String(text || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && patterns.some((pattern) => pattern.test(line)));
}

function setFavicon(color) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><circle cx="16" cy="16" r="13" fill="${color}"/></svg>`;
  let link = document.querySelector('link[rel="icon"]');

  if (!link) {
    link = document.createElement('link');
    link.rel = 'icon';
    document.head.append(link);
  }

  link.href = `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

function resetRunChrome() {
  document.title = 'SDD fix-bugs';
  setFavicon('#38bdf8');
}

function notifyFinished(exitCode) {
  const ok = exitCode === 0;
  document.title = `${ok ? '✓' : '✕'} fix-bugs ${ok ? 'finished' : `failed (${exitCode})`}`;
  setFavicon(ok ? '#4ade80' : '#f87171');

  if (typeof Notification !== 'undefined'
    && Notification.permission === 'granted'
    && document.hidden) {
    try {
      new Notification('sdd fix-bugs', {
        body: ok ? 'Run finished successfully.' : `Run finished with exit code ${exitCode}.`,
        tag: 'sdd-fix-bugs'
      });
    } catch {
      // Notifications are best-effort.
    }
  }
}

async function request(pathname, method = 'GET', body = null) {
  const response = await fetch(pathname, {
    method,
    headers: {
      'Content-Type': 'application/json',
      'X-SDD-Token': token || ''
    },
    body: body === null ? undefined : JSON.stringify(body)
  });
  let payload = {};

  try {
    payload = await response.json();
  } catch {
    payload = {};
  }

  if (!response.ok) {
    throw new Error(payload.error || `Request failed with HTTP ${response.status}.`);
  }

  return payload;
}

function splitList(value) {
  return String(value || '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function setFilterOptionsStatus(message, kind = '') {
  elements.filterOptionsStatus.textContent = message;
  elements.filterOptionsStatus.className = `filter-options-status${kind ? ` ${kind}` : ''}`;
}

function updateFilterOptionsButton() {
  elements.loadFilterOptions.textContent = runtime.filterOptions[elements.source.value]
    ? 'Refresh provider options'
    : 'Load provider options';
}

function showFilterOptionsAvailability() {
  const source = elements.source.value;
  const cached = runtime.filterOptions[source];
  updateFilterOptionsButton();

  if (cached) {
    setFilterOptionsStatus(
      `${cached.labels.length} label${cached.labels.length === 1 ? '' : 's'} and ${cached.states.length} state${cached.states.length === 1 ? '' : 's'} loaded.`
    );
  } else {
    setFilterOptionsStatus(
      source === 'jira' ? 'Load labels and statuses from Jira.' : `Load labels from ${source === 'github' ? 'GitHub' : 'GitLab'}.`
    );
  }
}

function syncLabelsValue() {
  const selected = [...runtime.selectedLabels].sort((left, right) => left.localeCompare(right));
  elements.labels.value = selected.join(', ');
  elements.labelsSummary.textContent = selected.length === 0
    ? 'No label filter'
    : (selected.length === 1 ? selected[0] : `${selected.length} labels selected`);
  elements.labelsSummary.title = selected.join(', ');
}

function renderLabelOptions() {
  const cached = runtime.filterOptions[elements.source.value];
  const available = new Set(cached?.labels || []);
  const values = [...new Set([...available, ...runtime.selectedLabels])]
    .sort((left, right) => left.localeCompare(right));
  elements.labelsOptions.replaceChildren();

  if (values.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'multi-select-empty';
    empty.textContent = cached
      ? 'No labels were found for this source.'
      : 'Load provider options to choose labels.';
    elements.labelsOptions.append(empty);
    syncLabelsValue();
    return;
  }

  for (const value of values) {
    const row = document.createElement('label');
    row.className = 'multi-select-option';

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.value = value;
    checkbox.checked = runtime.selectedLabels.has(value);
    checkbox.addEventListener('change', () => {
      if (checkbox.checked) {
        runtime.selectedLabels.add(value);
      } else {
        runtime.selectedLabels.delete(value);
      }

      syncLabelsValue();
      markFiltersChanged();
    });

    const text = document.createElement('span');
    text.textContent = available.has(value) ? value : `${value} (saved)`;
    text.title = available.has(value) ? value : 'Saved value not returned by this provider.';
    row.append(checkbox, text);
    elements.labelsOptions.append(row);
  }

  syncLabelsValue();
}

function stateOptionLabel(value) {
  if (value === 'open') {
    return 'Open';
  }

  if (value === 'opened') {
    return 'Opened';
  }

  if (value === 'closed') {
    return 'Closed';
  }

  if (value === 'all') {
    return 'All states';
  }

  return value;
}

function renderStateOptions(preferredValue = elements.state.value) {
  const source = elements.source.value;
  const cached = runtime.filterOptions[source];
  const choices = [...new Set(cached?.states || DEFAULT_STATE_OPTIONS[source])];
  let preferred = String(preferredValue || '').trim();

  if (source === 'github' && preferred === 'opened') {
    preferred = 'open';
  } else if (source === 'gitlab' && preferred === 'open') {
    preferred = 'opened';
  }

  if (source === 'jira' && preferred && !choices.includes(preferred)) {
    choices.push(preferred);
  } else if (source !== 'jira' && !choices.includes(preferred)) {
    preferred = DEFAULT_STATES[source];
  }

  elements.state.replaceChildren();

  if (source === 'jira') {
    const empty = document.createElement('option');
    empty.value = '';
    empty.textContent = 'No status filter';
    elements.state.append(empty);
  }

  for (const value of choices) {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = stateOptionLabel(value);
    elements.state.append(option);
  }

  elements.state.value = preferred || DEFAULT_STATES[source];

  if (elements.state.value !== (preferred || DEFAULT_STATES[source])) {
    elements.state.value = '';
  }
}

function renderLimitOptions(preferredValue = elements.limit.value) {
  const preferred = String(preferredValue ?? '').trim();
  const choices = ['', '10', '25', '50', '100'];

  if (/^[1-9]\d*$/.test(preferred) && !choices.includes(preferred)) {
    choices.push(preferred);
    choices.sort((left, right) => {
      if (left === '') return -1;
      if (right === '') return 1;
      return Number(left) - Number(right);
    });
  }

  elements.limit.replaceChildren();

  for (const value of choices) {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = value ? `${value} issues` : 'All issues';
    elements.limit.append(option);
  }

  elements.limit.value = choices.includes(preferred) ? preferred : '';
}

function cancelAutoLoadFilterOptions() {
  if (runtime.filterOptionsTimer) {
    clearTimeout(runtime.filterOptionsTimer);
    runtime.filterOptionsTimer = null;
  }
}

function invalidateFilterOptions(message = 'Target changed. Load provider options again.') {
  const source = elements.source.value;
  cancelAutoLoadFilterOptions();
  runtime.filterOptionsRequest += 1;
  runtime.filterOptions[source] = null;
  renderLabelOptions();
  renderStateOptions();
  updateFilterOptionsButton();
  setFilterOptionsStatus(message);
}

function safeUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}

function pad2(value) {
  return String(value).padStart(2, '0');
}

function toDateTimeLocal(value) {
  const date = value instanceof Date ? value : new Date(value);

  if (Number.isNaN(date.getTime())) {
    return '';
  }

  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}T${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

function defaultScheduleValue() {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  date.setHours(2, 0, 0, 0);
  return toDateTimeLocal(date);
}

function setScheduleStatus(message, kind = '') {
  elements.scheduleStatus.textContent = message;
  elements.scheduleStatus.className = `schedule-status${kind ? ` ${kind}` : ''}`;
}

function renderSchedule(data) {
  runtime.schedule = data.schedule || null;
  runtime.scheduleExists = Boolean(data.scheduleExists);
  runtime.daemon = data.daemon || null;
  runtime.scheduleLog = data.log || null;
  elements.scheduleRun.textContent = runtime.schedule ? 'Reschedule' : 'Schedule';

  if (data.scheduleInvalid) {
    setScheduleStatus('The saved schedule is invalid. Cancel it and create a new one.', 'bad');
  } else if (runtime.schedule) {
    const when = new Date(runtime.schedule.runAt);
    const repeat = runtime.schedule.repeat === 'daily' ? 'Daily' : 'Once';
    const daemon = runtime.daemon;
    const daemonText = daemon?.jobRunning
      ? 'running now'
      : (daemon?.running ? 'daemon running' : 'daemon stopped');
    const lastText = daemon?.lastRun
      ? ` · last exit ${daemon.lastRun.exitCode ?? '?'}`
      : '';
    setScheduleStatus(
      `${repeat} · ${when.toLocaleString()} · ${daemonText}${lastText}`,
      daemon?.jobRunning ? 'warn' : (daemon?.running ? 'ready' : 'warn')
    );

    if (!runtime.scheduleTouched) {
      elements.scheduleAt.value = toDateTimeLocal(runtime.schedule.runAt);
      elements.scheduleRepeat.checked = runtime.schedule.repeat === 'daily';
    }
  } else {
    setScheduleStatus(
      runtime.daemon?.running ? 'Daemon running; no scheduled run.' : 'No scheduled run.',
      runtime.daemon?.running ? 'ready' : ''
    );

    if (!elements.scheduleAt.value && !runtime.scheduleTouched) {
      elements.scheduleAt.value = defaultScheduleValue();
    }
  }

  if (!elements.scheduleAt.value && !runtime.scheduleTouched) {
    elements.scheduleAt.value = defaultScheduleValue();
  }

  elements.scheduleViewLog.hidden = !runtime.scheduleLog?.text;
  elements.scheduleViewLog.textContent = runtime.daemon?.jobRunning
    ? 'View live log'
    : (runtime.daemon?.lastRun ? 'View last log' : 'View daemon log');

  const finishedAt = runtime.daemon?.lastRun?.finishedAt || null;

  if (!runtime.daemon?.jobRunning && finishedAt && runtime.scheduleRunSeen && finishedAt !== runtime.scheduleRunSeen) {
    notifyFinished(runtime.daemon.lastRun.exitCode ?? 1);
  }

  if (!runtime.daemon?.jobRunning && finishedAt) {
    runtime.scheduleRunSeen = finishedAt;
  }

  if (runtime.viewingScheduleLog) {
    renderScheduleOutput();
  }

  updateButtons();
}

function renderScheduleOutput() {
  const running = Boolean(runtime.daemon?.jobRunning);
  const logText = runtime.scheduleLog?.text || '';
  const prefix = runtime.scheduleLog?.truncated ? '… (log tail)\n' : '';
  setOutputTitle(running ? 'Scheduled run (live)' : 'Scheduled run log');
  setBadge(
    elements.outputBadge,
    running ? 'running' : (runtime.daemon?.lastRun ? `exit ${runtime.daemon.lastRun.exitCode ?? '?'}` : 'daemon'),
    running ? 'warn' : (runtime.daemon?.lastRun?.exitCode === 0 ? 'good' : (runtime.daemon?.lastRun ? 'bad' : ''))
  );
  setOutput(logText ? `${prefix}${logText}` : 'Waiting for scheduled output…', { log: true, empty: !logText });

  if (running) {
    const since = runtime.daemon?.runningSince
      ? formatDuration(Date.now() - new Date(runtime.daemon.runningSince).getTime())
      : '';
    setRunMeta(`Live scheduled run${since ? ` · ${since}` : ''}`);
  } else if (runtime.daemon?.lastRun) {
    const finished = runtime.daemon.lastRun.finishedAt
      ? new Date(runtime.daemon.lastRun.finishedAt).toLocaleString()
      : '';
    setRunMeta(`Last run · exit ${runtime.daemon.lastRun.exitCode ?? '?'}${finished ? ` · ${finished}` : ''}`);
  } else {
    setRunMeta('');
  }

  renderWarnings(warningsFromLog(logText));
}

async function refreshSchedule({ quiet = false } = {}) {
  try {
    const data = await request('/api/schedule');
    renderSchedule(data);
  } catch (error) {
    if (!quiet) {
      setScheduleStatus(error.message, 'bad');
    }
  }
}

function startSchedulePolling() {
  if (runtime.scheduleTimer) {
    return;
  }

  runtime.scheduleTimer = setInterval(() => {
    refreshSchedule({ quiet: true });
  }, 3_000);
}

async function scheduleRunNow() {
  const value = elements.scheduleAt.value;

  if (!value) {
    setStatus('Choose a date and time for the schedule.', 'warn');
    setScheduleStatus('Choose a date and time.', 'warn');
    return;
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    setStatus('Schedule date and time is invalid.', 'bad');
    setScheduleStatus('Invalid date and time.', 'bad');
    return;
  }

  const daily = elements.scheduleRepeat.checked;

  await withBusy(async () => {
    try {
      const data = await request('/api/schedule', 'POST', {
        ...collectForm({ selection: false }),
        runAt: date.toISOString(),
        repeat: daily ? 'daily' : 'once'
      });

      runtime.scheduleTouched = false;
      setStatus(
        daily
          ? `Daily schedule saved for ${new Date(data.schedule.runAt).toLocaleString()}.`
          : `One-time schedule saved for ${new Date(data.schedule.runAt).toLocaleString()}.`,
        'good'
      );
      await refreshSchedule();
    } catch (error) {
      setStatus(error.message, 'bad');
      setScheduleStatus(error.message, 'bad');
    }
  });
}

async function cancelSchedule() {
  await withBusy(async () => {
    try {
      await request('/api/schedule', 'DELETE');
      runtime.scheduleTouched = false;
      setStatus('Schedule cancelled.', 'good');
      await refreshSchedule();
    } catch (error) {
      setStatus(error.message, 'bad');
      setScheduleStatus(error.message, 'bad');
    }
  });
}

async function viewScheduleLog() {
  try {
    const data = await request('/api/schedule');
    runtime.viewingScheduleLog = true;
    renderSchedule(data);
    renderScheduleOutput();

    if (!data.log?.text) {
      setScheduleStatus('No scheduled run log yet.', '');
      return;
    }

    scrollOutputToBottom();
  } catch (error) {
    setScheduleStatus(error.message, 'bad');
    setStatus(error.message, 'bad');
  }
}

function updateButtons() {
  const unavailable = !token || runtime.busy;
  const running = Boolean(runtime.activeJobId);
  const hasSelection = runtime.selected.size > 0;
  const dirtyBlocked = runtime.dirty && !elements.stash.checked;

  elements.save.disabled = unavailable || running;
  elements.loadIssues.disabled = unavailable || running;
  elements.loadFilterOptions.disabled = unavailable || running;
  elements.dryRun.disabled = unavailable || running || !runtime.hasRepo || !hasSelection;
  elements.run.disabled = unavailable || running || !runtime.hasRepo || !hasSelection || dirtyBlocked;
  elements.selectAll.disabled = unavailable || running || runtime.issues.length === 0;
  elements.clearSelection.disabled = unavailable || running || runtime.issues.length === 0;
  elements.scheduleRun.disabled = unavailable || running || Boolean(runtime.daemon?.jobRunning);
  elements.scheduleCancel.disabled = unavailable
    || (!runtime.schedule && !runtime.scheduleExists && !runtime.daemon?.running);
  elements.stop.hidden = !running;
  elements.stop.disabled = !running || runtime.stopping;
}

async function withBusy(action) {
  runtime.busy = true;
  updateButtons();

  try {
    return await action();
  } finally {
    runtime.busy = false;
    updateButtons();
  }
}

function syncTargetToSource() {
  const source = elements.source.value;

  if (source === 'github') {
    elements.githubRepo.value = elements.target.value.trim();
  } else if (source === 'gitlab') {
    elements.gitlabProject.value = elements.target.value.trim();
  } else {
    elements.jiraBaseUrl.value = elements.target.value.trim();
  }
}

function syncSourceToTarget() {
  const source = elements.source.value;

  if (source === 'github') {
    elements.target.value = elements.githubRepo.value;
  } else if (source === 'gitlab') {
    elements.target.value = elements.gitlabProject.value;
  } else {
    elements.target.value = elements.jiraBaseUrl.value;
  }
}

function targetHelpText(source) {
  if (source === 'github') {
    return 'The repository is loaded with gh or a fallback token.';
  }

  if (source === 'gitlab') {
    return 'The project is loaded with glab or a fallback token.';
  }

  return 'JQL, labels, and state from Advanced settings are used to find issues.';
}

function updateSourceVisibility() {
  const source = elements.source.value;

  for (const tab of elements.sourceTabs) {
    const active = tab.dataset.source === source;
    tab.classList.toggle('active', active);
    tab.setAttribute('aria-selected', active ? 'true' : 'false');
  }

  for (const panel of document.querySelectorAll('[data-source-panel]')) {
    panel.hidden = panel.dataset.sourcePanel !== source;
  }

  if (source === 'github') {
    elements.targetLabel.textContent = 'Repository';
    elements.target.placeholder = 'owner/repo';
  } else if (source === 'gitlab') {
    elements.targetLabel.textContent = 'Project';
    elements.target.placeholder = 'group/project or numeric id';
  } else {
    elements.targetLabel.textContent = 'Jira base URL';
    elements.target.placeholder = 'https://your-domain.atlassian.net';
  }

  elements.targetHelp.textContent = targetHelpText(source);
  elements.tokenEnv.placeholder = DEFAULT_TOKEN_ENVS[source];
  elements.tokenEnv.value = runtime.tokenEnvs[source] || DEFAULT_TOKEN_ENVS[source];
  const selectedAuth = runtime.cliAuth[source];
  elements.authPill.className = `pill auth${selectedAuth?.authenticated ? ' good' : ''}`;
  syncSourceToTarget();
  renderLabelOptions();
  renderStateOptions();
  renderLimitOptions();
  showFilterOptionsAvailability();
  updateButtons();
}

function selectSource(source) {
  if (!['github', 'gitlab', 'jira'].includes(source)) {
    source = 'github';
  }

  if (elements.source.value !== source) {
    const previousSource = elements.source.value;
    const previousState = elements.state.value;
    elements.source.value = source;
    cancelAutoLoadFilterOptions();
    runtime.filterOptionsRequest += 1;

    if (source === 'jira' && DEFAULT_STATE_OPTIONS[previousSource]?.includes(previousState)) {
      elements.state.value = '';
    } else if (source === 'github' && previousState === 'opened') {
      elements.state.value = 'open';
    } else if (source === 'gitlab' && previousState === 'open') {
      elements.state.value = 'opened';
    }

    clearIssues();
  }

  updateSourceVisibility();
  updateRunStatus();
  scheduleAutoLoadFilterOptions();
}

function fillForm(form = {}) {
  const source = ['github', 'gitlab', 'jira'].includes(form.source) ? form.source : 'github';

  runtime.tokenEnvs = {
    github: form.github?.tokenEnv || DEFAULT_TOKEN_ENVS.github,
    gitlab: form.gitlab?.tokenEnv || DEFAULT_TOKEN_ENVS.gitlab,
    jira: form.jira?.tokenEnv || DEFAULT_TOKEN_ENVS.jira
  };

  elements.source.value = source;
  elements.githubRepo.value = form.github?.repo || '';
  elements.githubBaseUrl.value = form.github?.baseUrl || 'https://github.com';
  elements.gitlabProject.value = form.gitlab?.project || '';
  elements.gitlabBaseUrl.value = form.gitlab?.baseUrl || 'https://gitlab.com';
  elements.jiraBaseUrl.value = form.jira?.baseUrl || '';
  elements.jiraEmail.value = form.jira?.email || '';
  elements.jiraAuth.value = form.jira?.auth || 'basic';
  elements.jiraApiVersion.value = String(form.jira?.apiVersion || '3');
  runtime.selectedLabels = new Set(splitList(form.labels));
  elements.labels.value = [...runtime.selectedLabels].join(', ');
  elements.state.value = form.state || '';
  elements.limit.value = form.limit ?? '';
  elements.issues.value = Array.isArray(form.issues) ? form.issues.join(', ') : (form.issues || '');
  elements.jql.value = form.jql || '';
  setBaseValue(form.base || 'origin/HEAD');
  elements.agent.value = form.agent || 'auto';
  elements.output.value = form.output || 'text';
  elements.maxTurns.value = form.maxTurns ?? 10;
  elements.timeout.value = form.timeout || '2h';
  elements.stash.checked = false;
  elements.push.checked = true;
  elements.failFast.checked = false;

  clearIssues();
  updateSourceVisibility();
}

function applyInference(data) {
  const inferred = data.inferred;

  if (!inferred?.target) {
    return;
  }

  const inferredSource = ['github', 'gitlab'].includes(inferred.source) ? inferred.source : null;
  let source = elements.source.value;

  if (!data.configExists && inferredSource && inferredSource !== source) {
    elements.source.value = inferredSource;
    updateSourceVisibility();
    source = inferredSource;
  }

  const canUse = !inferredSource || inferredSource === source;
  const existing = elements.target.value.trim();

  if (!canUse) {
    elements.targetHelp.textContent = `${targetHelpText(source)} origin looks like ${inferredSource}: ${inferred.target}.`;
    return;
  }

  if (!existing) {
    elements.target.value = inferred.target;
    syncTargetToSource();
    elements.targetHelp.textContent = `${targetHelpText(source)} Detected from origin: ${inferred.target}.`;
  } else {
    elements.targetHelp.textContent = `${targetHelpText(source)} origin: ${inferred.target}.`;
  }
}

function providerReady(source, data) {
  if (source === 'jira') {
    return false;
  }

  const tokenName = runtime.tokenEnvs[source] || data.form?.[source]?.tokenEnv;
  const fallbackNames = source === 'github'
    ? ['GITHUB_TOKEN', 'GH_TOKEN']
    : ['GITLAB_TOKEN', 'GLAB_TOKEN'];
  const tokenSet = [tokenName, ...fallbackNames].some((name) => name && data.envPresence?.[name]);

  return Boolean(runtime.cliAuth[source]?.authenticated || tokenSet);
}

function filterOptionsReady(source, data = runtime.lastState) {
  if (!data || !elements.target.value.trim()) {
    return false;
  }

  if (source === 'jira') {
    const tokenName = runtime.tokenEnvs.jira || data.form?.jira?.tokenEnv;
    const tokenSet = [tokenName, 'JIRA_TOKEN'].some((name) => name && data.envPresence?.[name]);
    const emailReady = elements.jiraAuth.value !== 'basic' || Boolean(elements.jiraEmail.value.trim());

    return Boolean(tokenSet && emailReady);
  }

  return providerReady(source, data);
}

async function autoLoadFilterOptions() {
  const source = elements.source.value;

  if (runtime.filterOptions[source] || !filterOptionsReady(source)) {
    return;
  }

  if (runtime.activeJobId) {
    return;
  }

  if (runtime.busy) {
    scheduleAutoLoadFilterOptions(600);
    return;
  }

  await loadFilterOptions({ auto: true });
}

function scheduleAutoLoadFilterOptions(delay = 350) {
  cancelAutoLoadFilterOptions();

  const source = elements.source.value;

  if (runtime.filterOptions[source] || !filterOptionsReady(source)) {
    return;
  }

  runtime.filterOptionsTimer = setTimeout(() => {
    runtime.filterOptionsTimer = null;
    autoLoadFilterOptions();
  }, delay);
}

async function autoLoadInferredIssues(data) {
  if (runtime.autoLoaded || runtime.formTouched) {
    return;
  }

  if (!data.inferred?.target || !runtime.hasRepo) {
    return;
  }

  if (elements.source.value === 'jira' || !elements.target.value.trim()) {
    return;
  }

  if (!providerReady(elements.source.value, data)) {
    return;
  }

  runtime.autoLoaded = true;
  await loadIssues();
}

function collectForm({ selection = true } = {}) {
  syncTargetToSource();

  const source = elements.source.value;
  runtime.tokenEnvs[source] = elements.tokenEnv.value.trim()
    || runtime.tokenEnvs[source]
    || DEFAULT_TOKEN_ENVS[source];

  return {
    source,
    github: {
      repo: elements.githubRepo.value.trim(),
      baseUrl: elements.githubBaseUrl.value.trim(),
      tokenEnv: runtime.tokenEnvs.github
    },
    gitlab: {
      project: elements.gitlabProject.value.trim(),
      baseUrl: elements.gitlabBaseUrl.value.trim(),
      tokenEnv: runtime.tokenEnvs.gitlab
    },
    jira: {
      baseUrl: elements.jiraBaseUrl.value.trim(),
      email: elements.jiraEmail.value.trim(),
      auth: elements.jiraAuth.value,
      apiVersion: elements.jiraApiVersion.value,
      tokenEnv: runtime.tokenEnvs.jira,
      jql: elements.jql.value.trim()
    },
    labels: [...runtime.selectedLabels].join(', '),
    state: elements.state.value.trim(),
    limit: elements.limit.value.trim(),
    issues: selection ? [...runtime.selected].join(', ') : elements.issues.value.trim(),
    jql: elements.jql.value.trim(),
    base: runtime.base,
    agent: elements.agent.value,
    output: elements.output.value,
    maxTurns: elements.maxTurns.value.trim(),
    timeout: elements.timeout.value.trim(),
    stash: elements.stash.checked,
    push: elements.push.checked,
    failFast: elements.failFast.checked
  };
}

function markFiltersChanged() {
  if (runtime.issues.length > 0) {
    setStatus('Filters changed. Load issues again to refresh the list.', 'warn');
  }
}

function filteredIssues() {
  const query = runtime.issueFilter.trim().toLowerCase();

  if (!query) {
    return runtime.issues;
  }

  return runtime.issues.filter((issue) => {
    const haystack = [
      issue.id,
      issue.title,
      ...(Array.isArray(issue.labels) ? issue.labels : [])
    ].join(' ').toLowerCase();

    return haystack.includes(query);
  });
}

function renderIssues() {
  const visible = filteredIssues();
  elements.issueList.replaceChildren();

  if (runtime.issues.length === 0) {
    elements.issueCount.textContent = 'No issues loaded';
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.textContent = 'Load issues to start.';
    elements.issueList.append(empty);
    return;
  }

  elements.issueCount.textContent = visible.length === runtime.issues.length
    ? `${runtime.issues.length} issue${runtime.issues.length === 1 ? '' : 's'}`
    : `${visible.length} of ${runtime.issues.length} shown`;

  if (visible.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.textContent = 'No loaded issues match this filter.';
    elements.issueList.append(empty);
    return;
  }

  for (const issue of visible) {
    const id = String(issue.id);
    const row = document.createElement('div');
    row.className = 'issue-row';

    const label = document.createElement('label');
    label.className = 'issue-check';
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = runtime.selected.has(id);
    checkbox.addEventListener('change', () => {
      if (checkbox.checked) {
        runtime.selected.add(id);
      } else {
        runtime.selected.delete(id);
      }

      row.classList.toggle('selected', checkbox.checked);
      updateSelectionSummary();
      updateRunStatus();
    });

    const text = document.createElement('span');
    text.className = 'issue-text';
    const number = document.createElement('strong');
    number.textContent = `#${id}`;
    const title = document.createElement('span');
    title.textContent = issue.title || '(untitled)';
    text.append(number, title);
    label.append(checkbox, text);
    row.append(label);

    if (Array.isArray(issue.labels) && issue.labels.length > 0) {
      const labels = document.createElement('span');
      labels.className = 'issue-labels';
      labels.textContent = issue.labels.join(' · ');
      row.append(labels);
    }

    const href = safeUrl(issue.url);

    if (href) {
      const link = document.createElement('a');
      link.className = 'issue-link';
      link.href = href;
      link.target = '_blank';
      link.rel = 'noreferrer';
      link.textContent = 'open';
      row.append(link);
    }

    row.classList.toggle('selected', checkbox.checked);
    elements.issueList.append(row);
  }
}

function updateSelectionSummary() {
  const count = runtime.selected.size;
  elements.selectedSummary.textContent = count
    ? `${count} selected`
    : 'No issues selected';
  elements.selectedSummary.classList.toggle('ready', count > 0);
  updateButtons();
}

function clearIssues() {
  runtime.issues = [];
  runtime.selected.clear();
  runtime.issueFilter = '';
  elements.issueSearch.value = '';
  renderIssues();
  updateSelectionSummary();
}

function selectAllIssues() {
  for (const issue of runtime.issues) {
    runtime.selected.add(String(issue.id));
  }

  renderIssues();
  updateSelectionSummary();
  updateRunStatus();
}

function clearSelection() {
  runtime.selected.clear();
  renderIssues();
  updateSelectionSummary();
  updateRunStatus();
}

function renderEnvStrip(presence = {}, data = {}) {
  elements.envStrip.replaceChildren();
  const owners = new Map([
    [data.form?.github?.tokenEnv, 'github'],
    [data.form?.gitlab?.tokenEnv, 'gitlab']
  ]);

  for (const [name, isSet] of Object.entries(presence)) {
    const owner = owners.get(name);
    const cliReady = Boolean(owner && runtime.cliAuth[owner]?.authenticated);
    const optional = !isSet && cliReady;
    const chip = document.createElement('span');
    chip.className = `env${isSet ? ' set' : ''}${optional ? ' optional' : ''}`;
    chip.textContent = `${name} ${isSet ? 'set' : (optional ? 'fallback optional' : 'missing')}`;
    elements.envStrip.append(chip);
  }
}

function cliText(auth) {
  if (!auth) {
    return 'unknown';
  }

  if (!auth.supported) {
    return 'not used';
  }

  if (!auth.installed) {
    return `${auth.command || 'CLI'} not installed`;
  }

  if (auth.authenticated) {
    return `${auth.host || 'provider'} authenticated`;
  }

  return `${auth.host || 'provider'} not authenticated`;
}

function authShort(source, auth) {
  const command = source === 'github' ? 'gh' : 'glab';

  if (!auth) {
    return `${command} ?`;
  }

  if (!auth.supported) {
    return `${command} n/a`;
  }

  if (!auth.installed) {
    return `${command} missing`;
  }

  return `${command} ${auth.authenticated ? '✓' : '!'}`;
}

function updateRunStatus(data = runtime.lastState) {
  if (!data) {
    updateButtons();
    return;
  }

  const form = data.form || {};
  const source = elements.source.value || form.source || 'github';
  const tokenName = runtime.tokenEnvs[source] || form[source]?.tokenEnv;
  const fallbackNames = source === 'github'
    ? ['GITHUB_TOKEN', 'GH_TOKEN']
    : (source === 'gitlab' ? ['GITLAB_TOKEN', 'GLAB_TOKEN'] : ['JIRA_TOKEN']);
  const tokenSet = [tokenName, ...fallbackNames].some((name) => name && data.envPresence?.[name]);
  const cliReady = Boolean(runtime.cliAuth[source]?.authenticated);

  if (data.configInvalid) {
    setStatus('The saved .sdd/bugfix.json could not be parsed. Save the settings again to repair it.', 'warn');
  } else if (!runtime.hasRepo) {
    setStatus('Settings and issue loading work here, but preview and run need a Git repository.', 'warn');
  } else if (runtime.dirty && !elements.stash.checked) {
    setStatus('The working tree is dirty. Check “Stash a dirty working tree” or clean it before running.', 'warn');
  } else if (source !== 'jira' && !tokenSet && !cliReady) {
    setStatus(`The ${source} CLI is not authenticated. Run the CLI login command or set a fallback token environment variable.`, 'warn');
  } else if (source === 'jira' && (!tokenSet || (elements.jiraAuth.value === 'basic' && !data.envPresence?.JIRA_EMAIL))) {
    setStatus('Jira needs JIRA_TOKEN and, for basic auth, JIRA_EMAIL in the environment.', 'warn');
  } else if (runtime.issues.length === 0) {
    setStatus('Load issues to start.', '');
  } else if (runtime.selected.size === 0) {
    setStatus('Select at least one issue.', 'warn');
  } else {
    setStatus(`${runtime.selected.size} selected. Ready to preview or run.`, 'good');
  }

  updateButtons();
}

function setBaseValue(value) {
  runtime.base = String(value || 'origin/HEAD').trim() || 'origin/HEAD';
}

function renderBaseOptions(branches = []) {
  const current = runtime.base || 'origin/HEAD';
  const values = [...new Set(['origin/HEAD', ...branches])];

  if (!values.includes(current)) {
    values.unshift(current);
  }

  elements.base.replaceChildren(...values.map((value) => {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = value;
    return option;
  }));

  // A dropdown is clearer when remote branches are known; otherwise keep free text.
  const useSelect = branches.length > 0;
  elements.base.hidden = !useSelect;
  elements.baseInput.hidden = useSelect;
  elements.base.value = current;
  elements.baseInput.value = current;
}

function renderState(data) {
  runtime.hasRepo = Boolean(data.git?.repo);
  runtime.dirty = Boolean(data.git?.dirty);
  runtime.cliAuth = data.cliAuth || {};
  runtime.lastState = data;
  renderBaseOptions(Array.isArray(data.git?.branches) ? data.git.branches : []);

  elements.configPath.textContent = data.configPath || '.sdd/bugfix.json';
  elements.repoPill.textContent = data.git?.repo || 'not a git repository';
  elements.repoPill.title = data.git?.repo || '';
  elements.branchPill.textContent = data.git?.branch
    ? `branch ${data.git.branch}${data.git.dirty ? ' · dirty' : ''}`
    : 'branch —';
  elements.branchPill.className = `pill${data.git?.dirty ? ' warn' : ''}`;

  const github = data.cliAuth?.github;
  const gitlab = data.cliAuth?.gitlab;
  elements.authPill.textContent = `${authShort('github', github)} · ${authShort('gitlab', gitlab)}`;
  elements.authPill.title = `GitHub: ${cliText(github)}; GitLab: ${cliText(gitlab)}`;
  const selectedAuth = data.cliAuth?.[elements.source.value];
  elements.authPill.className = `pill auth${selectedAuth?.authenticated ? ' good' : ''}`;

  renderEnvStrip(data.envPresence, data);
  updateRunStatus(data);
}

async function loadState() {
  if (!token) {
    setStatus('Missing session token. Open the URL printed in the terminal.', 'bad');
    updateButtons();
    return;
  }

  try {
    const data = await request('/api/state');

    if (!runtime.formTouched) {
      fillForm(data.form || {});
      applyInference(data);
    }

    renderState(data);
    await refreshSchedule();
    startSchedulePolling();
    await autoLoadFilterOptions();
    await autoLoadInferredIssues(data);
  } catch (error) {
    setStatus(error.message, 'bad');
  }
}

async function saveSettings() {
  setBadge(elements.outputBadge, 'saving…', 'warn');

  await withBusy(async () => {
    try {
      const data = await request('/api/config', 'POST', collectForm({ selection: false }));
      elements.configPath.textContent = data.path;
      setBadge(elements.outputBadge, 'saved', 'good');
      setStatus(`Saved settings to ${data.path}.`, 'good');
    } catch (error) {
      setBadge(elements.outputBadge, 'failed', 'bad');
      setStatus(error.message, 'bad');
    }
  });
}

async function loadFilterOptions({ auto = false } = {}) {
  const source = elements.source.value;
  const requestId = ++runtime.filterOptionsRequest;
  cancelAutoLoadFilterOptions();
  setFilterOptionsStatus('Loading provider options…', 'warn');

  await withBusy(async () => {
    try {
      const data = await request('/api/filter-options', 'POST', collectForm({ selection: false }));

      if (requestId !== runtime.filterOptionsRequest || source !== elements.source.value) {
        return;
      }

      const labels = Array.isArray(data.labels) ? data.labels : [];
      const states = Array.isArray(data.states) ? data.states : [];
      runtime.filterOptions[source] = { labels, states };
      renderLabelOptions();
      renderStateOptions();
      updateFilterOptionsButton();

      const summary = `${labels.length} label${labels.length === 1 ? '' : 's'} and ${states.length} state${states.length === 1 ? '' : 's'} loaded.`;
      setFilterOptionsStatus(summary, 'good');

      if (!auto) {
        setStatus(`Provider options loaded: ${summary}`, 'good');
      }
    } catch (error) {
      if (requestId !== runtime.filterOptionsRequest) {
        return;
      }

      setFilterOptionsStatus(error.message, 'bad');

      if (!auto) {
        setStatus(error.message, 'bad');
      }
    }
  });
}

async function loadIssues() {
  runtime.viewingScheduleLog = false;
  renderWarnings([]);
  stopRunMeta();
  setOutputTitle('Provider response');
  setBadge(elements.outputBadge, 'loading…', 'warn');
  setOutput('Loading issues…', { empty: true });

  await withBusy(async () => {
    try {
      const data = await request('/api/test-connection', 'POST', collectForm({ selection: false }));
      runtime.issues = Array.isArray(data.issues) ? data.issues : [];
      runtime.selected.clear();

      const explicit = splitList(elements.issues.value);

      if (explicit.length > 0) {
        const wanted = new Set(explicit.map(String));

        for (const issue of runtime.issues) {
          if (wanted.has(String(issue.id))) {
            runtime.selected.add(String(issue.id));
          }
        }
      }

      renderIssues();
      updateSelectionSummary();

      const count = runtime.issues.length;
      const warning = data.warning ? `\n\n${data.warning}` : '';

      if (count === 0) {
        setBadge(elements.outputBadge, 'no issues', 'warn');
        setOutput(`Connection OK. No issues matched the current filters.${warning}`);
        setStatus('Connection OK, but no issues matched.', 'warn');
      } else {
        setBadge(elements.outputBadge, `${count} issue${count === 1 ? '' : 's'}`, 'good');
        setOutput(`Loaded ${count} issue${count === 1 ? '' : 's'}. Select issues above, then preview or run.${warning}`);
        setStatus(`Loaded ${count} issue${count === 1 ? '' : 's'}.`, 'good');
      }
    } catch (error) {
      setBadge(elements.outputBadge, 'failed', 'bad');
      setOutput(error.message);
      setStatus(error.message, 'bad');
    }
  });
}

async function dryRun() {
  if (runtime.selected.size === 0) {
    setStatus('Select at least one issue first.', 'warn');
    return;
  }

  runtime.viewingScheduleLog = false;
  renderWarnings([]);
  stopRunMeta();
  setOutputTitle('Dry-run preview');
  setBadge(elements.outputBadge, 'running…', 'warn');
  setOutput('Resolving the base branch and issue selection…', { empty: true });

  await withBusy(async () => {
    try {
      const data = await request('/api/dry-run', 'POST', collectForm());
      setOutput(data.output || '(no output)');
      setBadge(
        elements.outputBadge,
        `exit ${data.exitCode}`,
        data.exitCode === 0 ? 'good' : 'bad'
      );
      setStatus(
        data.exitCode === 0 ? 'Dry-run preview complete.' : `Dry-run exited with code ${data.exitCode}.`,
        data.exitCode === 0 ? 'good' : 'warn'
      );
    } catch (error) {
      setBadge(elements.outputBadge, 'failed', 'bad');
      setOutput(error.message);
      setStatus(error.message, 'bad');
    }
  });
}

function stopPolling() {
  if (runtime.pollTimer) {
    clearTimeout(runtime.pollTimer);
    runtime.pollTimer = null;
  }
}

function pollJob(id) {
  stopPolling();

  const tick = async () => {
    if (runtime.activeJobId !== id) {
      return;
    }

    try {
      const data = await request(`/api/jobs/${id}`);
      const outputText = data.output || '';

      if (outputText !== runtime.lastOutputText) {
        runtime.lastOutputText = outputText;
        runtime.lastOutputAt = Date.now();
      }

      setOutput(outputText || 'Waiting for output…', { log: true, empty: !outputText });

      if (Array.isArray(data.warnings) && data.warnings.length > 0) {
        renderWarnings(data.warnings);
      }

      if (data.done) {
        const elapsed = runtime.runStartedAt ? formatDuration(Date.now() - runtime.runStartedAt) : '';
        runtime.activeJobId = null;
        runtime.stopping = false;
        stopRunMeta(`${elapsed ? `Finished in ${elapsed}` : 'Finished'} · exit ${data.exitCode}`);
        updateButtons();
        setBadge(
          elements.outputBadge,
          `exit ${data.exitCode}`,
          data.exitCode === 0 ? 'good' : 'bad'
        );
        setStatus(
          data.exitCode === 0 ? 'Run finished successfully.' : `Run finished with exit code ${data.exitCode}.`,
          data.exitCode === 0 ? 'good' : 'warn'
        );
        notifyFinished(data.exitCode);
        return;
      }

      setBadge(elements.outputBadge, runtime.stopping ? 'stopping…' : 'running', 'warn');
      runtime.pollTimer = setTimeout(tick, 750);
    } catch (error) {
      runtime.activeJobId = null;
      runtime.stopping = false;
      stopRunMeta();
      updateButtons();
      setBadge(elements.outputBadge, 'failed', 'bad');
      setStatus(error.message, 'bad');
    }
  };

  tick();
}

async function startRun() {
  if (runtime.selected.size === 0) {
    setStatus('Select at least one issue first.', 'warn');
    return;
  }

  const count = runtime.selected.size;

  if (!window.confirm(`Run ${count} selected issue${count === 1 ? '' : 's'}? This creates a batch branch, runs the selected agent, and writes .sdd/bugfix-runs artifacts. Continue?`)) {
    return;
  }

  await withBusy(async () => {
    try {
      const data = await request('/api/run', 'POST', collectForm());
      runtime.activeJobId = data.jobId;
      runtime.stopping = false;
      runtime.viewingScheduleLog = false;
      runtime.lastOutputText = '';
      renderWarnings([]);
      resetRunChrome();
      setOutputTitle('Run log');
      setOutput('Run started…', { empty: true, log: true });
      setBadge(elements.outputBadge, 'running', 'warn');
      setStatus('Run started. The agent may take a while.', 'warn');
      startRunMeta(data.startedAt);
      updateButtons();
      pollJob(data.jobId);
    } catch (error) {
      setBadge(elements.outputBadge, 'failed', 'bad');
      setStatus(error.message, 'bad');
    }
  });
}

async function stopRun() {
  if (!runtime.activeJobId || runtime.stopping) {
    return;
  }

  if (!window.confirm('Stop the run? The current agent will be cancelled and the batch will end.')) {
    return;
  }

  const id = runtime.activeJobId;
  runtime.stopping = true;
  setBadge(elements.outputBadge, 'stopping…', 'warn');
  setStatus('Stopping the run…', 'warn');
  updateButtons();

  try {
    await request(`/api/jobs/${id}/stop`, 'POST', {});
    setStatus('Stop requested. Waiting for the agent to exit…', 'warn');
  } catch (error) {
    runtime.stopping = false;
    updateButtons();
    setBadge(elements.outputBadge, 'running', 'warn');
    setStatus(error.message, 'bad');
  }
}

document.addEventListener('input', () => {
  runtime.formTouched = true;
}, true);
document.addEventListener('change', () => {
  runtime.formTouched = true;
}, true);
document.addEventListener('click', (event) => {
  if (event.target instanceof Element && event.target.closest('.source-tab')) {
    runtime.formTouched = true;
  }

  if (
    elements.labelsDropdown.open
    && event.target instanceof Element
    && !elements.labelsDropdown.contains(event.target)
  ) {
    elements.labelsDropdown.open = false;
  }
}, true);
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && elements.labelsDropdown.open) {
    event.preventDefault();
    elements.labelsDropdown.open = false;
    elements.labelsSummary.focus();
  }
});

for (const tab of elements.sourceTabs) {
  tab.addEventListener('click', () => selectSource(tab.dataset.source));
}

elements.target.addEventListener('input', () => {
  syncTargetToSource();
  clearIssues();
  invalidateFilterOptions();
  updateRunStatus();
  scheduleAutoLoadFilterOptions(500);
});
elements.tokenEnv.addEventListener('input', () => {
  runtime.tokenEnvs[elements.source.value] = elements.tokenEnv.value;
});
for (const field of [
  elements.tokenEnv,
  elements.jiraEmail,
  elements.jiraAuth,
  elements.jiraApiVersion
]) {
  field.addEventListener('change', () => scheduleAutoLoadFilterOptions());
}
for (const field of [elements.githubBaseUrl, elements.gitlabBaseUrl]) {
  field.addEventListener('change', () => {
    invalidateFilterOptions('Provider URL changed. Load provider options again.');
    scheduleAutoLoadFilterOptions();
  });
}
elements.issueSearch.addEventListener('input', () => {
  runtime.issueFilter = elements.issueSearch.value;
  renderIssues();
});
elements.selectAll.addEventListener('click', selectAllIssues);
elements.clearSelection.addEventListener('click', clearSelection);
elements.base.addEventListener('change', () => {
  runtime.base = elements.base.value;
});
elements.baseInput.addEventListener('input', () => {
  runtime.base = elements.baseInput.value;
});
elements.stash.addEventListener('change', () => updateRunStatus());
elements.save.addEventListener('click', saveSettings);
elements.loadFilterOptions.addEventListener('click', () => loadFilterOptions());
elements.loadIssues.addEventListener('click', loadIssues);
elements.dryRun.addEventListener('click', dryRun);
elements.run.addEventListener('click', startRun);
elements.stop.addEventListener('click', stopRun);
elements.scheduleAt.addEventListener('input', () => {
  runtime.scheduleTouched = true;
});
elements.scheduleRepeat.addEventListener('change', () => {
  runtime.scheduleTouched = true;
});
elements.scheduleRun.addEventListener('click', scheduleRunNow);
elements.scheduleCancel.addEventListener('click', cancelSchedule);
elements.scheduleViewLog.addEventListener('click', viewScheduleLog);
elements.outputLog.addEventListener('scroll', updateJumpLatest);
elements.jumpLatest.addEventListener('click', scrollOutputToBottom);

for (const input of [elements.state, elements.limit, elements.jql, elements.issues]) {
  input.addEventListener('input', markFiltersChanged);
}

resetRunChrome();
updateSourceVisibility();
loadState();
