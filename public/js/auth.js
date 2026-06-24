// 认证页面逻辑
let currentUser = null;

function showAuthPage() {
  document.getElementById('auth-page').style.display = 'flex';
  document.getElementById('app').style.display = 'none';
}

function showApp() {
  document.getElementById('auth-page').style.display = 'none';
  document.getElementById('app').style.display = 'block';
}

function renderLogin() {
  document.getElementById('auth-page').innerHTML = `
    <div class="auth-box">
      <h1>📋 每日待办</h1>
      <p>登录后开始管理你的任务</p>
      <div id="auth-error" class="error-msg" style="display:none"></div>
      <div class="form-group">
        <label>用户名 / 邮箱</label>
        <input type="text" id="login-username" placeholder="输入用户名或邮箱" autocomplete="username">
      </div>
      <div class="form-group">
        <label>密码</label>
        <input type="password" id="login-password" placeholder="输入密码" autocomplete="current-password">
      </div>
      <div class="form-checkbox">
        <input type="checkbox" id="login-remember" checked>
        <label for="login-remember">记住我，下次自动登录</label>
      </div>
      <button class="btn btn-primary" id="login-btn">登录</button>
      <div class="auth-link">
        还没有账号？<span id="go-register">注册一个新账号</span>
      </div>
    </div>
  `;

  document.getElementById('login-btn').addEventListener('click', handleLogin);
  document.getElementById('go-register').addEventListener('click', renderRegister);
  document.getElementById('login-password').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') handleLogin();
  });
}

function renderRegister() {
  document.getElementById('auth-page').innerHTML = `
    <div class="auth-box">
      <h1>📋 注册账号</h1>
      <p>创建一个新账号</p>
      <div id="auth-error" class="error-msg" style="display:none"></div>
      <div class="form-group">
        <label>用户名</label>
        <input type="text" id="reg-username" placeholder="给自己取个名字" autocomplete="username">
      </div>
      <div class="form-group">
        <label>邮箱</label>
        <input type="email" id="reg-email" placeholder="用于接收提醒邮件" autocomplete="email">
      </div>
      <div class="form-group">
        <label>密码</label>
        <input type="password" id="reg-password" placeholder="设置密码" autocomplete="new-password">
      </div>
      <button class="btn btn-primary" id="register-btn">注册</button>
      <div class="auth-link">
        已有账号？<span id="go-login">去登录</span>
      </div>
    </div>
  `;

  document.getElementById('register-btn').addEventListener('click', handleRegister);
  document.getElementById('go-login').addEventListener('click', renderLogin);
  document.getElementById('reg-password').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') handleRegister();
  });
}

async function handleLogin() {
  const username = document.getElementById('login-username').value.trim();
  const password = document.getElementById('login-password').value;
  const remember = document.getElementById('login-remember').checked;

  if (!username || !password) {
    showAuthError('请填写用户名和密码');
    return;
  }

  try {
    const data = await api.login(username, password, remember);
    api.setToken(data.token);
    if (data.rememberToken) {
      localStorage.setItem('rememberToken', data.rememberToken);
    }
    localStorage.setItem('token', data.token);
    currentUser = data.user;
    showApp();
    initApp();
  } catch (err) {
    showAuthError(err.message);
  }
}

async function handleRegister() {
  const username = document.getElementById('reg-username').value.trim();
  const email = document.getElementById('reg-email').value.trim();
  const password = document.getElementById('reg-password').value;

  if (!username || !email || !password) {
    showAuthError('请填写所有字段');
    return;
  }
  if (password.length < 4) {
    showAuthError('密码至少4位');
    return;
  }

  try {
    const data = await api.register(username, email, password);
    api.setToken(data.token);
    localStorage.setItem('token', data.token);
    localStorage.setItem('rememberToken', data.rememberToken);
    currentUser = data.user;
    showApp();
    initApp();
  } catch (err) {
    showAuthError(err.message);
  }
}

function showAuthError(msg) {
  const el = document.getElementById('auth-error');
  el.textContent = msg;
  el.style.display = 'block';
}

function handleLogout() {
  api.clearToken();
  currentUser = null;
  renderLogin();
  showAuthPage();
}

async function tryAutoLogin() {
  const rememberToken = localStorage.getItem('rememberToken');
  const token = localStorage.getItem('token');
  
  if (rememberToken) {
    try {
      const data = await api.autoLogin(rememberToken);
      api.setToken(data.token);
      localStorage.setItem('token', data.token);
      currentUser = data.user;
      showApp();
      initApp();
      return true;
    } catch {
      // 自动登录失败，回退到登录页
    }
  } else if (token) {
    api.setToken(token);
    try {
      currentUser = { id: 1 }; // 暂存，实际需要验证
      showApp();
      initApp();
      return true;
    } catch {
      // 失败则去登录页
    }
  }
  return false;
}
