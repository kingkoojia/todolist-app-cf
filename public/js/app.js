let allTasks = [];
let currentView = 'list';
let expandedTaskId = null;
let isListening = false;
let recognition = null;

function initApp() {
  document.getElementById('app-header').innerHTML = `
    <h1>📋 每日待办</h1>
    <div class="user-info">
      <span>👤 ${currentUser?.username || '用户'}</span>
      <span id="ical-info" style="color:var(--primary);cursor:pointer" title="日历订阅">📅 订阅</span>
      <span id="logout-btn">退出</span>
    </div>
  `;

  document.getElementById('logout-btn').addEventListener('click', handleLogout);
  document.getElementById('ical-info').addEventListener('click', showIcalInfo);

  // Tab切换
  document.querySelectorAll('.tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      currentView = tab.dataset.view;
      document.getElementById('list-view').style.display = currentView === 'list' ? 'block' : 'none';
      document.getElementById('calendar-view').style.display = currentView === 'calendar' ? 'block' : 'none';
      if (currentView === 'calendar') {
        window._allTasks = allTasks;
        renderCalendarView();
      }
    });
  });

  // 添加任务
  document.getElementById('add-task-btn').addEventListener('click', handleAddTask);
  document.getElementById('task-content').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleAddTask();
    }
  });
  document.getElementById('voice-btn').addEventListener('click', handleVoiceInput);

  loadTasks();
}

async function loadTasks() {
  try {
    allTasks = await api.getTasks();
    window._allTasks = allTasks;
    renderTaskList();
    if (currentView === 'calendar') renderCalendarView();
  } catch (err) {
    console.error('加载任务失败:', err);
  }
}

function renderTaskList() {
  const container = document.getElementById('task-list');
  
  if (allTasks.length === 0) {
    container.innerHTML = '<div class="empty-state">还没有任务，在上面添加一条吧 🎯</div>';
    return;
  }

  // 排序：非常紧急 > 紧急 > 普通，按截止日升序
  const sorted = [...allTasks].sort((a, b) => {
    const urgencyOrder = { very_urgent: 0, urgent: 1, normal: 2 };
    const ua = urgencyOrder[a.urgency] ?? 2;
    const ub = urgencyOrder[b.urgency] ?? 2;
    if (ua !== ub) return ua - ub;
    if (a.deadline && b.deadline) return a.deadline.localeCompare(b.deadline);
    if (a.deadline) return -1;
    if (b.deadline) return 1;
    return new Date(b.created_at) - new Date(a.created_at);
  });

  container.innerHTML = sorted.map(task => renderTaskItem(task)).join('');

  // 事件绑定
  for (const task of sorted) {
    const el = document.getElementById(`task-${task.id}`);
    if (!el) continue;

    el.querySelector('.task-check')?.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleTaskStatus(task);
    });

    el.querySelector('.task-body')?.addEventListener('click', () => {
      toggleExpand(task.id);
    });

    el.querySelector('.task-delete')?.addEventListener('click', (e) => {
      e.stopPropagation();
      deleteTask(task.id);
    });

    if (expandedTaskId === task.id) {
      el.querySelector('.progress-section').style.display = 'block';
      loadProgressLogs(task.id);
    }
  }
}

function renderTaskItem(task) {
  const isExpanded = expandedTaskId === task.id;
  const urgencyLabel = { normal: '普通', urgent: '紧急', very_urgent: '非常紧急' };
  const urgencyClass = { normal: '', urgent: 'badge-urgent', very_urgent: 'badge-very-urgent' };
  const isCompleted = task.status === 'completed';

  return `
    <div class="task-item${isCompleted ? ' completed' : ''}" id="task-${task.id}">
      <div class="task-top">
        <div class="task-check${isCompleted ? ' done' : ''}">${isCompleted ? '✓' : ''}</div>
        <div class="task-body">
          <div class="task-content">${escapeHtml(task.content)}</div>
          <div class="task-meta">
            ${task.urgency !== 'normal' ? `<span class="badge ${urgencyClass[task.urgency]}">${urgencyLabel[task.urgency]}</span>` : ''}
            ${task.deadline ? `<span class="badge badge-deadline">📅 截止: ${task.deadline}</span>` : ''}
            ${task.event_time ? `<span class="badge badge-date">🕐 ${formatDateTime(task.event_time)}</span>` : ''}
            ${task.status === 'pending' ? '<span class="badge badge-pending">进行中</span>' : '<span class="badge" style="background:#e8f5e9;color:#2e7d32">已完成 ✓</span>'}
          </div>
          ${task.progress ? `<div style="font-size:13px;color:var(--text2);margin-top:4px">📊 ${escapeHtml(task.progress)}</div>` : ''}
          <div class="task-actions">
            <button class="task-delete">🗑️ 删除</button>
          </div>
        </div>
      </div>
      <div class="progress-section" style="display:${isExpanded ? 'block' : 'none'}">
        <div class="progress-log" id="progress-log-${task.id}"></div>
        <textarea id="progress-input-${task.id}" placeholder="记录进展..." rows="1"></textarea>
        <div class="progress-actions">
          <button class="btn btn-small btn-primary" onclick="addProgress(${task.id})">记录进展</button>
        </div>
      </div>
    </div>
  `;
}

async function toggleTaskStatus(task) {
  const newStatus = task.status === 'completed' ? 'pending' : 'completed';
  try {
    const updated = await api.updateTask(task.id, { status: newStatus });
    Object.assign(task, updated);
    renderTaskList();
  } catch (err) {
    alert('更新失败: ' + err.message);
  }
}

function toggleExpand(taskId) {
  expandedTaskId = expandedTaskId === taskId ? null : taskId;
  renderTaskList();
}

async function loadProgressLogs(taskId) {
  try {
    const logs = await api.getProgress(taskId);
    const container = document.getElementById(`progress-log-${taskId}`);
    if (!container) return;
    if (logs.length === 0) {
      container.innerHTML = '<div style="color:#aaa;font-size:12px">暂无进展记录</div>';
    } else {
      container.innerHTML = logs.map(log => `
        <div class="progress-log-item">
          <div class="time">${log.created_at}</div>
          <div class="text">${escapeHtml(log.content)}</div>
        </div>
      `).join('');
    }
  } catch (err) {
    console.error('加载进展失败:', err);
  }
}

async function addProgress(taskId) {
  const input = document.getElementById(`progress-input-${taskId}`);
  const content = input.value.trim();
  if (!content) return;

  try {
    await api.addProgress(taskId, content);
    input.value = '';
    loadProgressLogs(taskId);
    loadTasks();
  } catch (err) {
    alert('记录失败: ' + err.message);
  }
}

async function handleAddTask() {
  const content = document.getElementById('task-content').value.trim();
  if (!content) return;

  const deadline = document.getElementById('task-deadline').value || null;
  const urgency = document.getElementById('task-urgency').value || 'normal';
  const eventTime = document.getElementById('task-event-time').value || null;
  const remindBefore = parseInt(document.getElementById('task-remind').value) || 1440;

  try {
    await api.createTask({ content, deadline, urgency, event_time: eventTime, remind_before: remindBefore });
    document.getElementById('task-content').value = '';
    document.getElementById('task-deadline').value = '';
    document.getElementById('task-event-time').value = '';
    await loadTasks();
  } catch (err) {
    alert('添加失败: ' + err.message);
  }
}

async function deleteTask(taskId) {
  if (!confirm('确定要删除这个任务吗？')) return;
  try {
    await api.deleteTask(taskId);
    await loadTasks();
  } catch (err) {
    alert('删除失败: ' + err.message);
  }
}

function handleVoiceInput() {
  if (!('webkitSpeechRecognition' in window) && !('SpeechRecognition' in window)) {
    alert('你的浏览器不支持语音输入，请使用 Chrome');
    return;
  }

  if (isListening) {
    recognition?.stop();
    return;
  }

  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  recognition = new SpeechRecognition();
  recognition.lang = 'zh-CN';
  recognition.continuous = false;
  recognition.interimResults = false;

  recognition.onstart = () => {
    isListening = true;
    document.getElementById('voice-btn').classList.add('listening');
    document.getElementById('voice-btn').textContent = '🎤 请说话...';
  };

  recognition.onresult = (event) => {
    const text = event.results[0][0].transcript;
    const contentEl = document.getElementById('task-content');
    contentEl.value += (contentEl.value ? ' ' : '') + text;
  };

  recognition.onerror = (event) => {
    console.error('语音识别错误:', event.error);
    if (event.error === 'not-allowed') {
      alert('请允许麦克风权限');
    }
  };

  recognition.onend = () => {
    isListening = false;
    document.getElementById('voice-btn').classList.remove('listening');
    document.getElementById('voice-btn').textContent = '🎤 语音输入';
  };

  recognition.start();
}

async function showIcalInfo() {
  try {
    const data = await api.getIcalToken();
    const baseUrl = window.location.origin;
    const icalUrl = `${baseUrl}/api/calendar/ical/${data.icalToken}`;

    const html = `
      <div style="position:fixed;inset:0;background:rgba(0,0,0,0.4);display:flex;align-items:center;justify-content:center;z-index:1000" id="ical-modal">
        <div style="background:#fff;border-radius:12px;padding:24px;max-width:400px;width:90%;margin:20px">
          <h2 style="font-size:18px;margin-bottom:12px">📅 日历订阅</h2>
          <p style="font-size:14px;color:#666;margin-bottom:16px">
            在手机日历中订阅这个链接，你的日程会自动同步到手机日历上。
          </p>
          <div style="background:#f5f5f5;padding:10px;border-radius:8px;font-size:13px;word-break:break-all;margin-bottom:16px">
            ${icalUrl}
          </div>
          <p style="font-size:13px;color:#888;margin-bottom:16px">
            <strong>使用方法：</strong><br>
            1. 复制上面的链接<br>
            2. 打开手机「日历」App<br>
            3. 添加「日历订阅」，粘贴链接<br>
            4. 之后你在网页上创建的日程会自动同步到手机日历
          </p>
          <div style="display:flex;gap:8px">
            <button class="btn btn-primary" id="copy-ical-btn" style="flex:1">复制链接</button>
            <button class="btn btn-outline" id="close-ical-btn" style="flex:1">关闭</button>
          </div>
        </div>
      </div>
    `;

    const modal = document.createElement('div');
    modal.innerHTML = html;
    document.body.appendChild(modal.firstElementChild);

    document.getElementById('copy-ical-btn').addEventListener('click', () => {
      navigator.clipboard.writeText(icalUrl).then(() => {
        alert('链接已复制！');
      });
    });
    document.getElementById('close-ical-btn').addEventListener('click', () => {
      document.getElementById('ical-modal').remove();
    });
    document.getElementById('ical-modal').addEventListener('click', (e) => {
      if (e.target === e.currentTarget) e.target.remove();
    });
  } catch (err) {
    alert('获取订阅链接失败: ' + err.message);
  }
}

function switchToListView(taskId) {
  document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  document.querySelector('[data-view="list"]').classList.add('active');
  currentView = 'list';
  document.getElementById('list-view').style.display = 'block';
  document.getElementById('calendar-view').style.display = 'none';
  if (taskId) {
    expandedTaskId = taskId;
    renderTaskList();
    setTimeout(() => {
      document.getElementById(`task-${taskId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 100);
  }
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function formatDateTime(str) {
  if (!str) return '';
  const d = new Date(str);
  return `${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;
}
