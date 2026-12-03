const token = new URLSearchParams(window.location.search).get('token');

const elements = {
  source: document.getElementById('source'),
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
  state: document.getElementById('state'),
  limit: document.getElementById('limit'),
  issues: document.getElementById('issues'),
  jql: document.getElementById('jql'),
  base: document.getElementById('base'),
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
  envStrip: document.getElementById('env-strip'),
  readiness: document.getElementById('readiness'),
  connectionBadge: document.getElementById('connection-badge'),
  connectionOutput: document.getElementById('connection-output'),
  dryRunBadge: document.getElementById('dry-run-badge'),
  dryRunOutput: document.getElementById('dry-run-output'),
  runBadge: document.getElementById('run-badge'),
  runOutput: document.getElementById('run-output'),
  save: document.getElementById('save'),
  test: document.getElementById('test'),
  dryRun: document.getElementById('dry-run'),
  run: document.getElementById('run'),
  stop: document.getElementById('stop')
};

const runtime = {
  busy: false,
  hasRepo: false,
  dirty: false,
  activeJobId: null,
  pollTimer: null,
  lastState: null,
  cliAuth: {},
  tokenEnvs: {
    github: 'GITHUB_TOKEN',
    gitlab: 'GITLAB_TOKEN',
    jira: 'JIRA_TOKEN'
  }
};

function setStatus(message, kind = '') {
  elements.status.textContent = message;
  elements.status.className = `status${kind ? ` ${kind}` : ''}`;
}

function setBadge(element, message, kind = '') {
  element.textContent = message;
  element.className = `badge${kind ? ` ${kind}` : ''}`;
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

function updateButtons() {
  const unavailable = !token || runtime.busy;
  const running = Boolean(runtime.activeJobId);
  const dirtyBlocked = runtime.dirty && !elements.stash.checked;

  elements.save.disabled = unavailable;
  elements.test.disabled = unavailable;
  elements.dryRun.disabled = unavailable || !runtime.hasRepo;
  elements.run.disabled = unavailable || !runtime.hasRepo || running || dirtyBlocked;
  elements.stop.hidden = !running;
  elements.stop.disabled = !running;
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

function updateSourceVisibility() {
  const source = elements.source.value;

  for (const panel of document.querySelectorAll('[data-source-panel]')) {
    panel.hidden = panel.dataset.sourcePanel !== source;
  }

  elements.tokenEnv.placeholder = runtime.tokenEnvs[source] || 'GITHUB_TOKEN';
  elements.tokenEnv.value = runtime.tokenEnvs[source] || '';
}

function fillForm(form) {
  const source = form.source || 'github';
  runtime.tokenEnvs = {
    github: form.github?.tokenEnv || 'GITHUB_TOKEN',
    gitlab: form.gitlab?.tokenEnv || 'GITLAB_TOKEN',
    jira: form.jira?.tokenEnv || 'JIRA_TOKEN'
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
  elements.labels.value = form.labels || '';
  elements.state.value = form.state || '';
  elements.limit.value = form.limit ?? '';
  elements.issues.value = form.issues || '';
  elements.jql.value = form.jql || '';
  elements.base.value = form.base || 'origin/HEAD';
  elements.agent.value = form.agent || 'auto';
  elements.output.value = form.output || 'text';
  elements.maxTurns.value = form.maxTurns ?? 10;
  elements.timeout.value = form.timeout || '30m';
  elements.stash.checked = false;
  elements.push.checked = false;
  elements.failFast.checked = false;

  runtime.tokenEnvs[source] = form[source]?.tokenEnv || runtime.tokenEnvs[source];
  updateSourceVisibility();
}

function collectForm() {
  const source = elements.source.value;

  runtime.tokenEnvs[source] = elements.tokenEnv.value.trim() || runtime.tokenEnvs[source];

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
    labels: elements.labels.value.trim(),
    state: elements.state.value.trim(),
    limit: elements.limit.value.trim(),
    issues: elements.issues.value.trim(),
    jql: elements.jql.value.trim(),
    base: elements.base.value.trim(),
    agent: elements.agent.value,
    output: elements.output.value,
    maxTurns: elements.maxTurns.value.trim(),
    timeout: elements.timeout.value.trim(),
    stash: elements.stash.checked,
    push: elements.push.checked,
    failFast: elements.failFast.checked
  };
}

function row(label, value) {
  const wrapper = document.createElement('div');
  wrapper.className = 'readiness-row';
  const key = document.createElement('span');
  key.textContent = label;
  const content = document.createElement('strong');
  content.textContent = value;
  wrapper.append(key, content);
  return wrapper;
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

function updateRunStatus(data = runtime.lastState) {
  if (!data) {
    return;
  }

  const form = data.form || {};
  const source = elements.source.value || form.source || 'github';
  const tokenName = runtime.tokenEnvs[source] || (form[source] && form[source].tokenEnv);
  const fallbackNames = source === 'github'
    ? ['GITHUB_TOKEN', 'GH_TOKEN']
    : (source === 'gitlab' ? ['GITLAB_TOKEN', 'GLAB_TOKEN'] : ['JIRA_TOKEN']);
  const tokenSet = [tokenName, ...fallbackNames].some((name) => name && data.envPresence?.[name]);
  const cliReady = Boolean(runtime.cliAuth[source]?.authenticated);

  if (data.configInvalid) {
    setStatus('The saved .sdd/bugfix.json could not be parsed. Save the settings again to repair it.', 'warn');
  } else if (!runtime.hasRepo) {
    setStatus('Settings and connection tests work here, but dry-run and run need a Git repository.', 'warn');
  } else if (runtime.dirty && !elements.stash.checked) {
    setStatus('The working tree is dirty. Check “Stash a dirty working tree” or clean it before running.', 'warn');
  } else if (source !== 'jira' && !tokenSet && !cliReady) {
    setStatus(`The ${source} CLI is not authenticated. Run the CLI login command or set a fallback token environment variable.`, 'warn');
  } else if (source === 'jira' && (!tokenSet || (form.jira?.auth === 'basic' && !data.envPresence?.JIRA_EMAIL))) {
    setStatus('Jira needs JIRA_TOKEN and, for basic auth, JIRA_EMAIL in the environment.', 'warn');
  } else {
    setStatus('Settings loaded.', 'good');
  }

  updateButtons();
}

function renderReadiness(data) {
  const form = data.form || {};
  const detected = data.agents?.detected;
  const agentText = detected
    ? `${detected.id}${detected.detected ? ' (auto)' : ''}`
    : (data.agents?.error || 'not detected');
  const configText = data.configExists
    ? (data.configInvalid ? 'invalid JSON' : 'found')
    : 'not created yet';

  elements.readiness.replaceChildren(
    row('Source', form.source || 'github'),
    row('Config', configText),
    row('Repository', data.git?.repo || 'not inside a git repo'),
    row('Branch', data.git?.branch || '—'),
    row('Working tree', data.git?.repo ? (data.git?.dirty ? 'dirty' : 'clean') : '—'),
    row('GitHub CLI', cliText(data.cliAuth?.github)),
    row('GitLab CLI', cliText(data.cliAuth?.gitlab)),
    row('Agent', agentText),
    row('Agent installs', data.agents?.installed?.length ? data.agents.installed.join(', ') : 'none found')
  );

  elements.configPath.textContent = data.configPath || '.sdd/bugfix.json';
  elements.repoPill.textContent = data.git?.repo ? data.git.repo : 'not a git repository';
  elements.branchPill.textContent = data.git?.branch
    ? `branch ${data.git.branch}${data.git.dirty ? ' · dirty' : ''}`
    : 'branch —';
  runtime.hasRepo = Boolean(data.git?.repo);
  runtime.dirty = Boolean(data.git?.dirty);
  runtime.cliAuth = data.cliAuth || {};
  runtime.lastState = data;
  renderEnvStrip(data.envPresence, data);
  updateRunStatus(data);
}

function safeUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}

function renderConnection(data) {
  elements.connectionOutput.replaceChildren();

  if (!data.ok) {
    setBadge(elements.connectionBadge, 'failed', 'bad');
    elements.connectionOutput.className = 'output';
    elements.connectionOutput.textContent = data.error || 'Connection failed.';
    setStatus(data.error || 'Connection failed.', 'bad');
    return;
  }

  setBadge(elements.connectionBadge, `${data.count} issue${data.count === 1 ? '' : 's'}`, data.count > 0 ? 'good' : 'warn');
  elements.connectionOutput.className = 'output';
  elements.connectionOutput.textContent = '';

  if (data.count === 0) {
    elements.connectionOutput.textContent = 'Connection OK. No issues matched the current filters.';
  } else {
    const list = document.createElement('div');
    list.className = 'issue-list';

    for (const issue of data.issues) {
      const card = document.createElement('div');
      card.className = 'issue';
      const link = document.createElement('a');
      const href = safeUrl(issue.url);
      link.textContent = `#${issue.id} ${issue.title || ''}`.trim();

      if (href) {
        link.href = href;
        link.target = '_blank';
        link.rel = 'noreferrer';
      }

      const meta = document.createElement('small');
      meta.textContent = issue.labels?.length ? issue.labels.join(', ') : 'no labels';
      card.append(link, meta);
      list.append(card);
    }

    elements.connectionOutput.append(list);
  }

  if (data.warning) {
    const warning = document.createElement('p');
    warning.className = 'status warn';
    warning.textContent = data.warning;
    elements.connectionOutput.append(warning);
  }

  setStatus(`Connection OK: ${data.count} issue${data.count === 1 ? '' : 's'} matched.`, 'good');
}

async function loadState() {
  if (!token) {
    setStatus('Missing session token. Open the URL printed in the terminal.', 'bad');
    updateButtons();
    return;
  }

  try {
    const data = await request('/api/state');
    fillForm(data.form || {});
    renderReadiness(data);
  } catch (error) {
    setStatus(error.message, 'bad');
  }
}

async function saveSettings() {
  await withBusy(async () => {
    try {
      const data = await request('/api/config', 'POST', collectForm());
      elements.configPath.textContent = data.path;
      setStatus(`Saved settings to ${data.path}.`, 'good');
    } catch (error) {
      setStatus(error.message, 'bad');
    }
  });
}

async function testConnection() {
  setBadge(elements.connectionBadge, 'testing…');
  elements.connectionOutput.className = 'output empty';
  elements.connectionOutput.textContent = 'Listing issues…';

  await withBusy(async () => {
    try {
      const data = await request('/api/test-connection', 'POST', collectForm());
      renderConnection(data);
    } catch (error) {
      setBadge(elements.connectionBadge, 'failed', 'bad');
      elements.connectionOutput.className = 'output';
      elements.connectionOutput.textContent = error.message;
      setStatus(error.message, 'bad');
    }
  });
}

async function dryRun() {
  setBadge(elements.dryRunBadge, 'running…');
  elements.dryRunOutput.className = 'output empty';
  elements.dryRunOutput.textContent = 'Resolving the base branch and issue selection…';

  await withBusy(async () => {
    try {
      const data = await request('/api/dry-run', 'POST', collectForm());
      elements.dryRunOutput.className = 'output';
      elements.dryRunOutput.textContent = data.output || '(no output)';
      setBadge(
        elements.dryRunBadge,
        `exit ${data.exitCode}`,
        data.exitCode === 0 ? 'good' : 'bad'
      );
      setStatus(
        data.exitCode === 0 ? 'Dry-run preview complete.' : `Dry-run exited with code ${data.exitCode}.`,
        data.exitCode === 0 ? 'good' : 'warn'
      );
    } catch (error) {
      setBadge(elements.dryRunBadge, 'failed', 'bad');
      elements.dryRunOutput.className = 'output';
      elements.dryRunOutput.textContent = error.message;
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
      elements.runOutput.className = 'output log';
      elements.runOutput.textContent = data.output || 'Waiting for output…';
      elements.runOutput.scrollTop = elements.runOutput.scrollHeight;

      if (data.done) {
        runtime.activeJobId = null;
        updateButtons();
        setBadge(
          elements.runBadge,
          `exit ${data.exitCode}`,
          data.exitCode === 0 ? 'good' : 'bad'
        );
        setStatus(
          data.exitCode === 0 ? 'Run finished successfully.' : `Run finished with exit code ${data.exitCode}.`,
          data.exitCode === 0 ? 'good' : 'warn'
        );
        return;
      }

      setBadge(elements.runBadge, 'running', 'warn');
      runtime.pollTimer = setTimeout(tick, 750);
    } catch (error) {
      runtime.activeJobId = null;
      updateButtons();
      setBadge(elements.runBadge, 'failed', 'bad');
      setStatus(error.message, 'bad');
    }
  };

  tick();
}

async function startRun() {
  if (!window.confirm('This creates a batch branch, runs the selected agent, and writes .sdd/bugfix-runs artifacts. Continue?')) {
    return;
  }

  await withBusy(async () => {
    try {
      const data = await request('/api/run', 'POST', collectForm());
      runtime.activeJobId = data.jobId;
      elements.runOutput.className = 'output log';
      elements.runOutput.textContent = 'Run started…';
      setBadge(elements.runBadge, 'running', 'warn');
      setStatus('Run started. The agent may take a while.', 'warn');
      updateButtons();
      pollJob(data.jobId);
    } catch (error) {
      setBadge(elements.runBadge, 'failed', 'bad');
      setStatus(error.message, 'bad');
    }
  });
}

async function stopRun() {
  if (!runtime.activeJobId) {
    return;
  }

  const id = runtime.activeJobId;
  setStatus('Stopping the run…', 'warn');

  try {
    await request(`/api/jobs/${id}/stop`, 'POST', {});
    setStatus('Stop requested. Waiting for the agent to exit…', 'warn');
  } catch (error) {
    setStatus(error.message, 'bad');
  }
}

elements.source.addEventListener('change', () => {
  updateSourceVisibility();
  updateRunStatus();
});
elements.tokenEnv.addEventListener('input', () => {
  runtime.tokenEnvs[elements.source.value] = elements.tokenEnv.value;
});
elements.stash.addEventListener('change', () => updateRunStatus());
elements.save.addEventListener('click', saveSettings);
elements.test.addEventListener('click', testConnection);
elements.dryRun.addEventListener('click', dryRun);
elements.run.addEventListener('click', startRun);
elements.stop.addEventListener('click', stopRun);

updateButtons();
loadState();
