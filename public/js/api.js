const API_BASE = '/api';

const api = {
  setToken(token) {
    this._token = token;
  },
  getToken() {
    return this._token || localStorage.getItem('token');
  },
  clearToken() {
    this._token = null;
    localStorage.removeItem('token');
    localStorage.removeItem('rememberToken');
  },

  async _fetch(path, options = {}) {
    const headers = { 'Content-Type': 'application/json' };
    const token = this.getToken();
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const res = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers: { ...headers, ...options.headers },
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '请求失败');
    return data;
  },

  // 认证
  register(username, email, password) {
    return this._fetch('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ username, email, password }),
    });
  },
  login(username, password, remember) {
    return this._fetch('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password, remember }),
    });
  },
  autoLogin(rememberToken) {
    return this._fetch('/auth/auto-login', {
      method: 'POST',
      body: JSON.stringify({ rememberToken }),
    });
  },
  getIcalToken() {
    return this._fetch('/auth/ical-token');
  },

  // 任务
  getTasks(params = {}) {
    const q = new URLSearchParams(params).toString();
    return this._fetch(`/tasks${q ? '?' + q : ''}`);
  },
  createTask(data) {
    return this._fetch('/tasks', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },
  updateTask(id, data) {
    return this._fetch(`/tasks/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },
  deleteTask(id) {
    return this._fetch(`/tasks/${id}`, { method: 'DELETE' });
  },
  getProgress(taskId) {
    return this._fetch(`/tasks/${taskId}/progress`);
  },
  addProgress(taskId, content) {
    return this._fetch(`/tasks/${taskId}/progress`, {
      method: 'POST',
      body: JSON.stringify({ content }),
    });
  },
};
