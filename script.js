/* =====================================================
   TASKFLOW — COMPLETE APPLICATION LOGIC
   ===================================================== */

'use strict';

// ---- STATE ----
let currentUser = null;
let tasks = [];
let activeFilter = 'all';
let activeSort = 'newest';
let activeView = 'grid';
let selectedCategory = 'general';
let deleteTargetId = null;
let notifications = [];
let searchQuery = '';
let wsSimInterval = null;

// ---- DOM REFS ----
const authOverlay    = document.getElementById('auth-overlay');
const app            = document.getElementById('app');
const loginPanel     = document.getElementById('login-panel');
const registerPanel  = document.getElementById('register-panel');
const taskBoard      = document.getElementById('task-board');
const emptyState     = document.getElementById('empty-state');
const taskModalOverlay  = document.getElementById('task-modal-overlay');
const deleteModalOverlay= document.getElementById('delete-modal-overlay');
const notifPanel     = document.getElementById('notif-panel');
const notifDot       = document.getElementById('notif-dot');
const notifList      = document.getElementById('notif-list');
const notifEmpty     = document.getElementById('notif-empty');
const toastContainer = document.getElementById('toast-container');
const progressFill   = document.getElementById('progress-bar-fill');
const progressPct    = document.getElementById('progress-pct');
const sidebar        = document.getElementById('sidebar');

// =====================================================
//  AUTH
// =====================================================
function getUsers() {
  return JSON.parse(localStorage.getItem('tf_users') || '[]');
}
function saveUsers(users) {
  localStorage.setItem('tf_users', JSON.stringify(users));
}
function getUserTasks(email) {
  return JSON.parse(localStorage.getItem(`tf_tasks_${email}`) || '[]');
}
function saveUserTasks(email, t) {
  localStorage.setItem(`tf_tasks_${email}`, JSON.stringify(t));
}

function handleLogin(e) {
  e.preventDefault();
  const email    = document.getElementById('login-email').value.trim();
  const password = document.getElementById('login-password').value;
  const errEl    = document.getElementById('login-error');
  const users    = getUsers();
  const user     = users.find(u => u.email === email && u.password === btoa(password));
  if (!user) {
    showAuthError(errEl, 'Invalid email or password.');
    return;
  }
  errEl.classList.add('hidden');
  loginSuccess(user);
}

function handleRegister(e) {
  e.preventDefault();
  const name     = document.getElementById('reg-name').value.trim();
  const email    = document.getElementById('reg-email').value.trim();
  const password = document.getElementById('reg-password').value;
  const errEl    = document.getElementById('reg-error');

  if (password.length < 6) { showAuthError(errEl, 'Password must be at least 6 characters.'); return; }
  const users = getUsers();
  if (users.find(u => u.email === email)) { showAuthError(errEl, 'An account with this email already exists.'); return; }

  const newUser = { name, email, password: btoa(password), createdAt: new Date().toISOString() };
  users.push(newUser);
  saveUsers(users);

  // Seed sample tasks for new users
  seedSampleTasks(email);

  errEl.classList.add('hidden');
  loginSuccess(newUser);
  showToast('Account created successfully! Welcome to TaskFlow 🎉', 'success');
}

function showAuthError(el, msg) {
  el.textContent = msg;
  el.classList.remove('hidden');
  el.style.animation = 'none';
  el.offsetHeight;
  el.style.animation = '';
}

function loginSuccess(user) {
  currentUser = user;
  localStorage.setItem('tf_session', JSON.stringify({ email: user.email }));
  tasks = getUserTasks(user.email);
  bootApp();
}

function handleLogout() {
  localStorage.removeItem('tf_session');
  currentUser = null;
  tasks = [];
  notifications = [];
  clearInterval(wsSimInterval);
  app.classList.add('hidden');
  authOverlay.classList.add('active');
  switchPanel('login');
  showToast('Signed out successfully', 'info');
}

function checkSession() {
  const sess = JSON.parse(localStorage.getItem('tf_session') || 'null');
  if (!sess) return;
  const users = getUsers();
  const user  = users.find(u => u.email === sess.email);
  if (user) { currentUser = user; tasks = getUserTasks(user.email); bootApp(); }
}

function switchPanel(panel) {
  loginPanel.classList.remove('active');
  registerPanel.classList.remove('active');
  document.getElementById('login-error').classList.add('hidden');
  document.getElementById('reg-error').classList.add('hidden');
  (panel === 'login' ? loginPanel : registerPanel).classList.add('active');
}

function togglePassword(inputId, btn) {
  const input = document.getElementById(inputId);
  const isText = input.type === 'text';
  input.type = isText ? 'password' : 'text';
  btn.innerHTML = isText
    ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>'
    : '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';
}

// =====================================================
//  BOOT
// =====================================================
function bootApp() {
  authOverlay.classList.remove('active');
  app.classList.remove('hidden');
  setGreeting();
  renderUserInfo();
  renderTasks();
  updateStats();
  startRealtimeSimulator();
}

function setGreeting() {
  const h    = new Date().getHours();
  const greet= h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  const name = currentUser.name.split(' ')[0];
  document.getElementById('dashboard-greeting').textContent = `${greet}, ${name}! 👋`;
}

function renderUserInfo() {
  const initials = currentUser.name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);
  document.getElementById('sidebar-user-name').textContent = currentUser.name;
  document.getElementById('sidebar-user-email').textContent = currentUser.email;
  document.getElementById('user-avatar-sidebar').textContent = initials;
  document.getElementById('topbar-avatar').textContent = initials;
}

// =====================================================
//  TASK CRUD
// =====================================================
function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

function openTaskModal(taskId = null) {
  const modalTitle   = document.getElementById('modal-title');
  const editIdInput  = document.getElementById('edit-task-id');
  const titleInput   = document.getElementById('task-title-input');
  const descInput    = document.getElementById('task-desc-input');
  const priorityInput= document.getElementById('task-priority-input');
  const statusInput  = document.getElementById('task-status-input');
  const dueInput     = document.getElementById('task-due-input');
  const saveBtn      = document.getElementById('save-task-btn');

  if (taskId) {
    const t = tasks.find(x => x.id === taskId);
    if (!t) return;
    modalTitle.textContent    = 'Edit Task';
    saveBtn.innerHTML         = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17,21 17,13 7,13"/><polyline points="7,3 7,8 15,8"/></svg> Update Task';
    editIdInput.value         = taskId;
    titleInput.value          = t.title;
    descInput.value           = t.description || '';
    priorityInput.value       = t.priority;
    statusInput.value         = t.status;
    dueInput.value            = t.dueDate || '';
    selectCategory(t.category || 'general');
  } else {
    modalTitle.textContent    = 'Create New Task';
    saveBtn.innerHTML         = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17,21 17,13 7,13"/><polyline points="7,3 7,8 15,8"/></svg> Save Task';
    editIdInput.value         = '';
    document.getElementById('task-form').reset();
    selectCategory('general');
  }

  taskModalOverlay.classList.remove('hidden');
  setTimeout(() => titleInput.focus(), 50);
}

function closeTaskModal() {
  taskModalOverlay.classList.add('hidden');
}

function closeModalOnOverlay(e) {
  if (e.target === taskModalOverlay) closeTaskModal();
}

function handleTaskSubmit(e) {
  e.preventDefault();
  const editId  = document.getElementById('edit-task-id').value;
  const title   = document.getElementById('task-title-input').value.trim();
  const desc    = document.getElementById('task-desc-input').value.trim();
  const priority= document.getElementById('task-priority-input').value;
  const status  = document.getElementById('task-status-input').value;
  const dueDate = document.getElementById('task-due-input').value;

  if (!title) return;

  if (editId) {
    const idx = tasks.findIndex(t => t.id === editId);
    if (idx !== -1) {
      tasks[idx] = { ...tasks[idx], title, description: desc, priority, status, dueDate, category: selectedCategory, updatedAt: new Date().toISOString() };
      saveUserTasks(currentUser.email, tasks);
      addNotification('✏️', `Task updated: "${title}"`);
      showToast(`Task updated successfully!`, 'success');
    }
  } else {
    const newTask = {
      id: generateId(), title, description: desc, priority, status,
      dueDate, category: selectedCategory,
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()
    };
    tasks.unshift(newTask);
    saveUserTasks(currentUser.email, tasks);
    addNotification('✅', `New task added: "${title}"`);
    showToast('Task created!', 'success');
  }

  closeTaskModal();
  renderTasks();
  updateStats();
}

function openDeleteModal(taskId) {
  deleteTargetId = taskId;
  deleteModalOverlay.classList.remove('hidden');
}

function closeDeleteModal() {
  deleteTargetId = null;
  deleteModalOverlay.classList.add('hidden');
}

function confirmDelete() {
  if (!deleteTargetId) return;
  const t = tasks.find(x => x.id === deleteTargetId);
  tasks = tasks.filter(x => x.id !== deleteTargetId);
  saveUserTasks(currentUser.email, tasks);
  addNotification('🗑️', `Task deleted: "${t?.title || 'Task'}"`);
  showToast('Task deleted.', 'warning');
  closeDeleteModal();
  renderTasks();
  updateStats();
}

function toggleTaskComplete(taskId) {
  const t = tasks.find(x => x.id === taskId);
  if (!t) return;
  t.status = t.status === 'done' ? 'todo' : 'done';
  t.updatedAt = new Date().toISOString();
  saveUserTasks(currentUser.email, tasks);
  if (t.status === 'done') {
    addNotification('🎉', `Task completed: "${t.title}"`);
    showToast('Great job! Task completed! 🎉', 'success');
  }
  renderTasks();
  updateStats();
}

// =====================================================
//  RENDER
// =====================================================
function getFilteredSortedTasks() {
  let filtered = [...tasks];

  // Search
  if (searchQuery) {
    const q = searchQuery.toLowerCase();
    filtered = filtered.filter(t =>
      t.title.toLowerCase().includes(q) ||
      (t.description || '').toLowerCase().includes(q) ||
      (t.category || '').toLowerCase().includes(q)
    );
  }

  // Filter by status/priority
  if (activeFilter === 'todo')       filtered = filtered.filter(t => t.status === 'todo');
  else if (activeFilter === 'inprogress') filtered = filtered.filter(t => t.status === 'inprogress');
  else if (activeFilter === 'done')  filtered = filtered.filter(t => t.status === 'done');
  else if (activeFilter === 'high')  filtered = filtered.filter(t => t.priority === 'high');

  // Sort
  const priorityOrder = { high: 0, medium: 1, low: 2 };
  switch (activeSort) {
    case 'newest':   filtered.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)); break;
    case 'oldest':   filtered.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt)); break;
    case 'priority': filtered.sort((a, b) => priorityOrder[a.priority] - priorityOrder[b.priority]); break;
    case 'duedate':  filtered.sort((a, b) => {
      if (!a.dueDate && !b.dueDate) return 0;
      if (!a.dueDate) return 1; if (!b.dueDate) return -1;
      return new Date(a.dueDate) - new Date(b.dueDate);
    }); break;
    case 'alpha':    filtered.sort((a, b) => a.title.localeCompare(b.title)); break;
  }

  return filtered;
}

function renderTasks() {
  const filtered = getFilteredSortedTasks();
  taskBoard.innerHTML = '';

  if (filtered.length === 0) {
    emptyState.classList.remove('hidden');
    taskBoard.style.display = 'none';
    return;
  }

  emptyState.classList.add('hidden');
  taskBoard.style.display = '';

  // Apply view class
  taskBoard.className = `task-board ${activeView === 'grid' ? 'grid-view' : 'list-view'}`;

  filtered.forEach(task => {
    taskBoard.appendChild(createTaskCard(task));
  });

  updateNavCounts();
}

function formatDate(dateStr) {
  if (!dateStr) return null;
  const d = new Date(dateStr + 'T00:00:00');
  const today = new Date(); today.setHours(0,0,0,0);
  const diff = Math.ceil((d - today) / 864e5);
  if (diff === 0) return { text: 'Today', overdue: false };
  if (diff === 1) return { text: 'Tomorrow', overdue: false };
  if (diff === -1) return { text: 'Yesterday', overdue: true };
  if (diff < 0) return { text: `${Math.abs(diff)}d overdue`, overdue: true };
  if (diff <= 7) return { text: `In ${diff} days`, overdue: false };
  return { text: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }), overdue: false };
}

function createTaskCard(task) {
  const card = document.createElement('div');
  card.className = `task-card priority-${task.priority} status-${task.status}`;
  card.dataset.id = task.id;

  const statusLabel = { todo: 'To Do', inprogress: 'In Progress', done: 'Done' }[task.status] || task.status;
  const priorityLabel = { high: '🔴 High', medium: '🟡 Medium', low: '🟢 Low' }[task.priority] || task.priority;
  const catEmoji = { general: '📋', work: '💼', personal: '👤', learning: '📚', health: '❤️' }[task.category] || '📋';

  const dateInfo = formatDate(task.dueDate);
  const isDone = task.status === 'done';

  card.innerHTML = `
    <div class="task-card-top">
      <div class="task-badges">
        <span class="badge badge-status-${task.status}">${statusLabel}</span>
        <span class="badge badge-priority-${task.priority}">${priorityLabel}</span>
        ${task.category && task.category !== 'general' ? `<span class="badge badge-cat">${catEmoji} ${task.category}</span>` : ''}
      </div>
      <div class="task-actions">
        <button class="action-btn complete" onclick="event.stopPropagation(); toggleTaskComplete('${task.id}')" title="${isDone ? 'Mark incomplete' : 'Mark complete'}">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20,6 9,17 4,12"/></svg>
        </button>
        <button class="action-btn" onclick="event.stopPropagation(); openTaskModal('${task.id}')" title="Edit task">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
        </button>
        <button class="action-btn delete" onclick="event.stopPropagation(); openDeleteModal('${task.id}')" title="Delete task">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3,6 5,6 21,6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>
        </button>
      </div>
    </div>
    <h3 class="task-title">${escapeHtml(task.title)}</h3>
    ${task.description ? `<p class="task-desc">${escapeHtml(task.description)}</p>` : ''}
    <div class="task-meta">
      ${dateInfo ? `<span class="task-due ${dateInfo.overdue ? 'overdue' : ''}">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
        ${dateInfo.text}
      </span>` : ''}
      <button class="task-check-btn ${isDone ? 'checked' : ''}" onclick="event.stopPropagation(); toggleTaskComplete('${task.id}')" title="Toggle complete">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20,6 9,17 4,12"/></svg>
      </button>
    </div>
  `;

  // Click card to edit (but not on buttons)
  card.addEventListener('click', () => openTaskModal(task.id));

  return card;
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

// =====================================================
//  STATS
// =====================================================
function updateStats() {
  const total    = tasks.length;
  const inprog   = tasks.filter(t => t.status === 'inprogress').length;
  const done     = tasks.filter(t => t.status === 'done').length;
  const highPrio = tasks.filter(t => t.priority === 'high').length;
  const pct      = total > 0 ? Math.round((done / total) * 100) : 0;

  animateCount('stat-total-val', total);
  animateCount('stat-progress-val', inprog);
  animateCount('stat-completed-val', done);
  animateCount('stat-overdue-val', highPrio);

  progressFill.style.width = pct + '%';
  progressPct.textContent  = pct + '%';

  updateNavCounts();
}

function animateCount(id, target) {
  const el  = document.getElementById(id);
  if (!el) return;
  const cur = parseInt(el.textContent) || 0;
  const diff = target - cur;
  if (diff === 0) return;
  const steps = 20;
  let step = 0;
  const timer = setInterval(() => {
    step++;
    el.textContent = Math.round(cur + (diff * step / steps));
    if (step >= steps) clearInterval(timer);
  }, 20);
}

function updateNavCounts() {
  document.getElementById('count-all').textContent        = tasks.length;
  document.getElementById('count-todo').textContent       = tasks.filter(t => t.status === 'todo').length;
  document.getElementById('count-inprogress').textContent = tasks.filter(t => t.status === 'inprogress').length;
  document.getElementById('count-done').textContent       = tasks.filter(t => t.status === 'done').length;
  document.getElementById('count-high').textContent       = tasks.filter(t => t.priority === 'high').length;
}

// =====================================================
//  FILTERS, SORT, VIEW, SEARCH
// =====================================================
function filterTasks(filter, navEl) {
  activeFilter = filter;
  if (navEl) {
    document.querySelectorAll('.nav-item').forEach(el => el.classList.remove('active'));
    navEl.classList.add('active');
  }
  // Sync tab bar
  document.querySelectorAll('.filter-tab').forEach(el => el.classList.remove('active'));
  const tabMap = { all: 'ftab-all', todo: 'ftab-todo', inprogress: 'ftab-inprogress', done: 'ftab-done' };
  if (tabMap[filter]) document.getElementById(tabMap[filter])?.classList.add('active');

  renderTasks();
  if (window.innerWidth <= 900) closeSidebar();
}

function filterByTab(filter, tabEl) {
  activeFilter = filter;
  document.querySelectorAll('.filter-tab').forEach(el => el.classList.remove('active'));
  tabEl.classList.add('active');
  // Sync sidebar
  document.querySelectorAll('.nav-item').forEach(el => el.classList.remove('active'));
  const navMap = { all: 'nav-all', todo: 'nav-todo', inprogress: 'nav-inprogress', done: 'nav-done', high: 'nav-high' };
  if (navMap[filter]) document.getElementById(navMap[filter])?.classList.add('active');
  renderTasks();
}

function handleSort(val) {
  activeSort = val;
  renderTasks();
}

function setView(view) {
  activeView = view;
  document.getElementById('view-list-btn').classList.toggle('active', view === 'list');
  document.getElementById('view-grid-btn').classList.toggle('active', view === 'grid');
  renderTasks();
}

function handleSearch(val) {
  searchQuery = val.trim();
  renderTasks();
}

function selectCategory(cat, el = null) {
  selectedCategory = cat;
  document.querySelectorAll('#category-chips .chip').forEach(c => {
    c.classList.toggle('active', c.dataset.cat === cat);
  });
}

// =====================================================
//  NOTIFICATIONS
// =====================================================
function addNotification(icon, text) {
  notifications.unshift({ icon, text, time: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }) });
  if (notifications.length > 20) notifications.pop();
  notifDot.classList.remove('hidden');
  renderNotifications();
}

function renderNotifications() {
  if (notifications.length === 0) {
    notifList.innerHTML = '';
    notifEmpty.style.display = 'block';
    return;
  }
  notifEmpty.style.display = 'none';
  notifList.innerHTML = notifications.slice(0, 10).map(n => `
    <li>
      <span>${n.icon}</span>
      <div>
        <div style="color:var(--text-primary)">${n.text}</div>
        <div style="font-size:0.72rem;color:var(--text-muted);margin-top:2px">${n.time}</div>
      </div>
    </li>
  `).join('');
}

function toggleNotifications() {
  notifPanel.classList.toggle('hidden');
  if (!notifPanel.classList.contains('hidden')) {
    notifDot.classList.add('hidden');
    renderNotifications();
  }
}

function clearNotifications() {
  notifications = [];
  notifDot.classList.add('hidden');
  renderNotifications();
}

// Close notif panel on outside click
document.addEventListener('click', e => {
  if (!notifPanel.contains(e.target) && !document.getElementById('notif-btn').contains(e.target)) {
    notifPanel.classList.add('hidden');
  }
});

// =====================================================
//  TOAST
// =====================================================
function showToast(message, type = 'info') {
  const icons = { success: '✅', error: '❌', warning: '⚠️', info: 'ℹ️' };
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.innerHTML = `<span class="toast-icon">${icons[type]}</span><span>${message}</span>`;
  toastContainer.appendChild(toast);
  setTimeout(() => {
    toast.classList.add('out');
    setTimeout(() => toast.remove(), 300);
  }, 3200);
}

// =====================================================
//  SIDEBAR TOGGLE
// =====================================================
let sidebarOverlay = null;

function toggleSidebar() {
  const isOpen = sidebar.classList.contains('open');
  if (isOpen) closeSidebar();
  else openSidebar();
}

function openSidebar() {
  sidebar.classList.add('open');
  if (!sidebarOverlay) {
    sidebarOverlay = document.createElement('div');
    sidebarOverlay.className = 'sidebar-overlay';
    document.body.appendChild(sidebarOverlay);
    sidebarOverlay.addEventListener('click', closeSidebar);
  }
  sidebarOverlay.classList.add('active');
}

function closeSidebar() {
  sidebar.classList.remove('open');
  if (sidebarOverlay) sidebarOverlay.classList.remove('active');
}

// =====================================================
//  REAL-TIME WEBSOCKET SIMULATION
// =====================================================
function startRealtimeSimulator() {
  const liveMessages = [
    { icon: '🔄', text: 'Task board synced with server' },
    { icon: '📡', text: 'Real-time connection established' },
    { icon: '💾', text: 'All changes auto-saved' },
  ];
  let msgIndex = 0;

  wsSimInterval = setInterval(() => {
    if (Math.random() < 0.3 && tasks.length > 0) {
      addNotification(liveMessages[msgIndex % liveMessages.length].icon, liveMessages[msgIndex % liveMessages.length].text);
      msgIndex++;
    }
  }, 15000);
}

// =====================================================
//  SAMPLE TASKS SEED
// =====================================================
function seedSampleTasks(email) {
  const now = new Date();
  const tomorrow = new Date(now); tomorrow.setDate(now.getDate() + 1);
  const nextWeek = new Date(now); nextWeek.setDate(now.getDate() + 7);
  const yesterday = new Date(now); yesterday.setDate(now.getDate() - 1);

  const fmt = d => d.toISOString().split('T')[0];

  const samples = [
    {
      id: generateId(), title: 'Set up project repository',
      description: 'Initialize Git repo, configure .gitignore, and push initial commit.',
      priority: 'high', status: 'done', dueDate: fmt(yesterday),
      category: 'work', createdAt: new Date(Date.now() - 86400000*3).toISOString(), updatedAt: new Date().toISOString()
    },
    {
      id: generateId(), title: 'Design UI wireframes',
      description: 'Create wireframes for the main dashboard, task list, and modal views using Figma.',
      priority: 'medium', status: 'done', dueDate: fmt(yesterday),
      category: 'work', createdAt: new Date(Date.now() - 86400000*2).toISOString(), updatedAt: new Date().toISOString()
    },
    {
      id: generateId(), title: 'Implement user authentication',
      description: 'Build login and registration with JWT tokens, password hashing, and session management.',
      priority: 'high', status: 'inprogress', dueDate: fmt(tomorrow),
      category: 'work', createdAt: new Date(Date.now() - 86400000).toISOString(), updatedAt: new Date().toISOString()
    },
    {
      id: generateId(), title: 'Build CRUD API endpoints',
      description: 'Create REST API routes for tasks: GET, POST, PUT, DELETE with proper validation.',
      priority: 'high', status: 'inprogress', dueDate: fmt(tomorrow),
      category: 'work', createdAt: new Date(Date.now() - 3600000*12).toISOString(), updatedAt: new Date().toISOString()
    },
    {
      id: generateId(), title: 'Add drag-and-drop support',
      description: 'Implement HTML5 drag-and-drop to move tasks between status columns.',
      priority: 'medium', status: 'todo', dueDate: fmt(nextWeek),
      category: 'work', createdAt: new Date(Date.now() - 3600000*6).toISOString(), updatedAt: new Date().toISOString()
    },
    {
      id: generateId(), title: 'Write unit tests',
      description: 'Cover all CRUD functions and authentication flows with Jest test cases.',
      priority: 'medium', status: 'todo', dueDate: fmt(nextWeek),
      category: 'learning', createdAt: new Date(Date.now() - 3600000*4).toISOString(), updatedAt: new Date().toISOString()
    },
    {
      id: generateId(), title: 'Responsive mobile design',
      description: 'Ensure the app looks great on screens as small as 320px using CSS Grid and Flexbox.',
      priority: 'low', status: 'todo', dueDate: fmt(nextWeek),
      category: 'work', createdAt: new Date(Date.now() - 3600000*2).toISOString(), updatedAt: new Date().toISOString()
    },
    {
      id: generateId(), title: 'Daily morning workout',
      description: '30 mins cardio + 20 mins strength training.',
      priority: 'medium', status: 'todo', dueDate: fmt(tomorrow),
      category: 'health', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()
    }
  ];

  saveUserTasks(email, samples);
}

// =====================================================
//  KEYBOARD SHORTCUTS
// =====================================================
document.addEventListener('keydown', e => {
  if (!currentUser) return;
  // N = new task
  if (e.key === 'n' && !e.ctrlKey && !e.metaKey && document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'TEXTAREA') {
    openTaskModal();
  }
  // Esc = close modal
  if (e.key === 'Escape') {
    closeTaskModal();
    closeDeleteModal();
    notifPanel.classList.add('hidden');
  }
});

// =====================================================
//  INIT
// =====================================================
document.addEventListener('DOMContentLoaded', () => {
  checkSession();
  addNotification('🚀', 'TaskFlow loaded successfully');
});
