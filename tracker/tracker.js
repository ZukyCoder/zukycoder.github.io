/* Private Project Tracker frontend.
 * Configure the public OAuth Client ID and Apps Script Web App URL below.
 * The server independently verifies every Google ID token.
 */
(() => {
  'use strict';

  const CONFIG = {
    API_URL: 'https://script.google.com/macros/s/AKfycby-SJd8K6nyQPu22iv2HmRSgwSa5o8vZPMuc-nCchkeBPVGW6cP1guR4H_aiilXjw5t/exec',
    GOOGLE_CLIENT_ID: '350481866064-n9op1a60bjifq2tbsm6jj67si9u1anl4.apps.googleusercontent.com',
    AUTHORIZED_EMAIL: 'zukydeveloper@gmail.com'
  };

  const $ = (id) => document.getElementById(id);
  const state = { idToken: null, email: null, tasks: [], projects: [], topTasks: [], mode: null };
  const frame = $('apiFrame');
  const form = $('apiForm');
  const messageNode = $('dashboardMessage');

  function setMessage(message, isError = false) {
    messageNode.textContent = message || '';
    messageNode.style.color = isError ? '#ff8c9a' : '';
    $('authMessage').textContent = message || 'Only the authorized account can access this workspace.';
  }

  function showSignedOut(message) {
    state.idToken = null;
    state.email = null;
    state.tasks = [];
    state.projects = [];
    state.topTasks = [];
    $('apiPayload').value = '';
    $('topTasks').replaceChildren();
    $('projectsList').replaceChildren();
    $('tasksList').replaceChildren();
    $('signedOut').hidden = false;
    $('dashboard').hidden = true;
    $('signOutButton').hidden = true;
    $('refreshButton').hidden = true;
    if (message) $('authMessage').textContent = message;
  }

  function showDashboard() {
    $('signedOut').hidden = true;
    $('dashboard').hidden = false;
    $('signOutButton').hidden = false;
    $('refreshButton').hidden = false;
    $('userEmail').textContent = state.email || '';
    $('userAvatar').textContent = (state.email || 'Z').charAt(0).toUpperCase();
  }

  function callApi(action, data = {}) {
    if (!state.idToken) return Promise.reject(new Error('Sign in is required.'));
    if (!CONFIG.API_URL.startsWith('https://script.google.com/macros/s/')) {
      return Promise.reject(new Error('Configure the Apps Script Web App URL in tracker.js.'));
    }

    const requestId = (window.crypto && crypto.randomUUID)
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const payload = JSON.stringify({ requestId, idToken: state.idToken, action, data });

    return new Promise((resolve, reject) => {
      let completed = false;
      const timeout = window.setTimeout(
        () => finish(new Error('Request timed out. Check the Apps Script deployment URL and access settings.')),
        30000
      );
      function finish(error, result) {
        if (completed) return;
        completed = true;
        window.clearTimeout(timeout);
        window.removeEventListener('message', onMessage);
        if (error) reject(error); else resolve(result);
      }
      function onMessage(event) {
        const trustedOrigin = event.origin === 'https://script.google.com' ||
          event.origin.endsWith('.googleusercontent.com');
        // Apps Script HTML Service may introduce a nested sandbox frame.
        // Match the request nonce and accept only Google-hosted response origins.
        if (!trustedOrigin) return;
        const response = event.data;
        if (!response || response.type !== 'tracker-api-response' || response.requestId !== requestId) return;
        if (response.ok) finish(null, response.data);
        else finish(new Error(response.error || 'The API request failed.'));
      }
      window.addEventListener('message', onMessage);
      form.action = CONFIG.API_URL;
      form.target = 'trackerApiFrame';
      $('apiPayload').value = payload;
      form.submit();
    });
  }

  async function handleCredentialResponse(response) {
    const token = response && response.credential;
    if (!token) {
      showSignedOut('Google did not return an ID token. Try signing in again.');
      return;
    }
    state.idToken = token;
    try {
      const data = await callApi('dashboard');
      // The API has independently verified the account before returning dashboard data.
      state.email = CONFIG.AUTHORIZED_EMAIL;
      applyDashboard(data);
      showDashboard();
    } catch (error) {
      showSignedOut(error.message);
      state.idToken = null;
      if (window.google && google.accounts && google.accounts.id) google.accounts.id.disableAutoSelect();
    }
  }

  function initializeGoogleIdentity() {
    if (!window.google || !google.accounts || !google.accounts.id) {
      window.setTimeout(initializeGoogleIdentity, 150);
      return;
    }
    if (!CONFIG.GOOGLE_CLIENT_ID.includes('.apps.googleusercontent.com')) {
      $('authMessage').textContent = 'Configure your Google OAuth Web Client ID in tracker.js to enable sign-in.';
      return;
    }
    google.accounts.id.initialize({
      client_id: CONFIG.GOOGLE_CLIENT_ID,
      callback: handleCredentialResponse,
      auto_select: false,
      cancel_on_tap_outside: true
    });
    google.accounts.id.renderButton($('googleButton'), {
      theme: 'filled_black', size: 'large', shape: 'rectangular',
      text: 'signin_with', logo_alignment: 'left', width: 250
    });
  }

  function applyDashboard(data) {
    state.tasks = Array.isArray(data.tasks) ? data.tasks : [];
    state.projects = Array.isArray(data.projects) ? data.projects : [];
    state.topTasks = Array.isArray(data.topTasks) ? data.topTasks : [];
    $('metricTotal').textContent = data.metrics?.total ?? state.tasks.length;
    $('metricHigh').textContent = data.metrics?.high ?? 0;
    $('metricProjects').textContent = data.metrics?.projects ?? state.projects.length;
    $('metricDone').textContent = data.metrics?.done ?? 0;
    renderTopTasks();
    renderProjects();
    renderTasks();
    populateProjectOptions();
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function addPill(text, kind) {
    return el('span', `priority-pill ${kind || ''}`, text);
  }

  function renderTopTasks() {
    const list = $('topTasks');
    list.replaceChildren();
    if (!state.topTasks.length) {
      list.append(el('div', 'empty-state', 'No open tasks to recommend. Add a task or update its status.'));
      return;
    }
    state.topTasks.forEach((task, index) => {
      const row = el('article', 'top-task');
      row.append(el('span', 'rank', `0${index + 1}`));
      const main = el('div');
      main.append(el('div', 'item-title', task.task));
      main.append(el('div', 'item-subtitle', `${task.project}  ·  ${task.reason || task.priority + ' priority'}`));
      row.append(main);
      const actions = el('div', 'item-actions');
      actions.append(addPill(task.priority, `priority-${String(task.priority).toLowerCase()}`));
      if (task.status !== 'In Progress') {
        const start = el('button', 'icon-button', 'Start');
        start.type = 'button';
        start.addEventListener('click', () => updateTask(task.id, { status: 'In Progress' }, 'Task moved to In Progress.'));
        actions.append(start);
      } else {
        actions.append(el('span', 'status-pill status-in-progress', 'In Progress'));
      }
      row.append(actions);
      list.append(row);
    });
  }

  function renderProjects() {
    const list = $('projectsList');
    list.replaceChildren();
    if (!state.projects.length) {
      list.append(el('div', 'empty-state', 'No projects found.'));
      return;
    }
    state.projects.forEach(project => {
      const row = el('article', 'project-row');
      const main = el('div');
      main.append(el('div', 'project-name', project.name));
      main.append(el('div', 'project-meta', [project.platform, project.notes].filter(Boolean).join(' · ') || 'No project notes'));
      row.append(main);
      const select = el('select', 'project-status-select');
      select.setAttribute('aria-label', `Status for ${project.name}`);
      ['Unspecified', 'Active', 'Standby', 'On Store Review', 'On Test'].forEach(status => {
        const option = el('option', '', status); option.value = status; option.selected = status === project.status; select.append(option);
      });
      select.addEventListener('change', () => updateProject(project.name, { status: select.value }));
      row.append(select);
      const edit = el('button', 'icon-button', 'Edit');
      edit.type = 'button'; edit.addEventListener('click', () => openProjectDialog(project));
      row.append(edit);
      list.append(row);
    });
  }

  function renderTasks() {
    const list = $('tasksList');
    list.replaceChildren();
    const query = $('taskSearch').value.trim().toLowerCase();
    const project = $('projectFilter').value;
    const priority = $('priorityFilter').value;
    const status = $('statusFilter').value;
    const filtered = state.tasks.filter(task => {
      const matchesQuery = !query || [task.task, task.project, task.sourceFile].some(v => String(v || '').toLowerCase().includes(query));
      return matchesQuery && (!project || task.project === project) && (!priority || task.priority === priority) && (!status || task.status === status);
    });
    if (!filtered.length) {
      list.append(el('div', 'empty-state', 'No tasks match the selected filters.'));
      return;
    }
    filtered.forEach(task => {
      const row = el('article', 'task-row');
      const main = el('div', 'task-row-main');
      main.append(el('div', 'item-title', task.task));
      main.append(el('div', 'item-subtitle', `${task.project} · ${task.deadline ? 'Due ' + task.deadline : 'No deadline'} · Seen ${task.occurrences} time(s)`));
      if (task.sourceUrl) {
        const source = el('a', 'item-subtitle', 'Open source report ↗');
        source.href = task.sourceUrl; source.target = '_blank'; source.rel = 'noopener noreferrer';
        main.append(source);
      }
      row.append(main);
      row.append(addPill(task.priority, `priority-${String(task.priority).toLowerCase()}`));
      const select = el('select', 'task-status-select');
      select.setAttribute('aria-label', `Status for ${task.task}`);
      ['Todo', 'In Progress', 'Done'].forEach(value => {
        const option = el('option', '', value); option.value = value; option.selected = value === task.status; select.append(option);
      });
      select.addEventListener('change', () => updateTask(task.id, { status: select.value }));
      row.append(select);
      const edit = el('button', 'icon-button', 'Edit');
      edit.type = 'button'; edit.addEventListener('click', () => openTaskDialog(task));
      row.append(edit);
      list.append(row);
    });
  }

  function populateProjectOptions() {
    const filter = $('projectFilter');
    const selected = filter.value;
    filter.replaceChildren(new Option('All projects', ''));
    state.projects.forEach(project => filter.add(new Option(project.name, project.name)));
    filter.value = selected;
    const edit = $('editProject');
    edit.replaceChildren();
    state.projects.forEach(project => edit.add(new Option(project.name, project.name)));
  }

  async function refreshDashboard(message) {
    try {
      const data = await callApi('dashboard');
      applyDashboard(data);
      if (message) setMessage(message);
    } catch (error) { setMessage(error.message, true); }
  }

  async function updateTask(id, changes, message) {
    try {
      await callApi('updateTask', { id, ...changes });
      await refreshDashboard(message || 'Task updated.');
    } catch (error) { setMessage(error.message, true); }
  }

  async function updateProject(name, changes) {
    try {
      await callApi('upsertProject', { name, ...changes });
      await refreshDashboard(`${name} status updated.`);
    } catch (error) { setMessage(error.message, true); await refreshDashboard(); }
  }

  function setFieldVisible(id, visible) { $(id).hidden = !visible; }
  function openTaskDialog(task = null) {
    state.mode = task ? 'editTask' : 'createTask';
    $('dialogTitle').textContent = task ? 'Edit task' : 'Add task';
    $('editId').value = task?.id || '';
    $('editName').value = task?.task || '';
    $('editName').placeholder = 'What needs to be done?';
    $('editName').disabled = false;
    $('editProject').value = task?.project || state.projects[0]?.name || '';
    $('editPriority').value = task?.priority || 'Medium';
    $('editStatus').value = task?.status || 'Todo';
    $('editDeadline').value = task?.deadline || '';
    ['projectLabel','priorityLabel','deadlineLabel'].forEach(id => setFieldVisible(id, true));
    setFieldVisible('statusLabel', !!task);
    ['projectStatusLabel','platformLabel','notesLabel'].forEach(id => setFieldVisible(id, false));
    $('nameLabel').hidden = false;
    $('editDialog').showModal();
  }

  function openProjectDialog(project = null) {
    state.mode = project ? 'editProject' : 'createProject';
    $('dialogTitle').textContent = project ? 'Edit project' : 'Add project';
    $('editId').value = project?.name || '';
    $('editName').value = project?.name || '';
    $('editName').placeholder = 'Project name';
    $('editName').disabled = !!project;
    $('editProjectStatus').value = project?.status || 'Active';
    $('editPlatform').value = project?.platform || '';
    $('editNotes').value = project?.notes || '';
    ['projectStatusLabel','platformLabel','notesLabel'].forEach(id => setFieldVisible(id, true));
    ['projectLabel','priorityLabel','statusLabel','deadlineLabel'].forEach(id => setFieldVisible(id, false));
    $('nameLabel').hidden = false;
    $('editDialog').showModal();
  }

  async function submitDialog(event) {
    event.preventDefault();
    const button = $('editForm').querySelector('[type="submit"]');
    button.disabled = true;
    try {
      const name = $('editName').value.trim();
      if (state.mode === 'createTask') {
        await callApi('createTask', { task: name, project: $('editProject').value, priority: $('editPriority').value, deadline: $('editDeadline').value });
      } else if (state.mode === 'editTask') {
        await callApi('updateTask', { id: $('editId').value, task: name, project: $('editProject').value, priority: $('editPriority').value, status: $('editStatus').value, deadline: $('editDeadline').value });
      } else if (state.mode === 'createProject') {
        await callApi('createProject', { name, status: $('editProjectStatus').value, platform: $('editPlatform').value, notes: $('editNotes').value });
      } else if (state.mode === 'editProject') {
        await callApi('upsertProject', { name: $('editId').value, status: $('editProjectStatus').value, platform: $('editPlatform').value, notes: $('editNotes').value });
      }
      $('editDialog').close();
      await refreshDashboard('Changes saved.');
    } catch (error) { setMessage(error.message, true); }
    finally { button.disabled = false; }
  }

  $('refreshButton').addEventListener('click', () => refreshDashboard('Dashboard refreshed.'));
  $('signOutButton').addEventListener('click', () => {
    if (window.google && google.accounts && google.accounts.id) google.accounts.id.disableAutoSelect();
    showSignedOut('You have signed out.');
  });
  $('addTaskButton').addEventListener('click', () => openTaskDialog());
  $('addProjectButton').addEventListener('click', () => openProjectDialog());
  $('editForm').addEventListener('submit', submitDialog);
  $('cancelEdit').addEventListener('click', () => $('editDialog').close());
  ['taskSearch','projectFilter','priorityFilter','statusFilter'].forEach(id => $(id).addEventListener(id === 'taskSearch' ? 'input' : 'change', renderTasks));
  window.addEventListener('load', initializeGoogleIdentity);
})();
