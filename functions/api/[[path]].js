// Cloudflare Pages Function - 处理所有 /api/* 路由
export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;

  if (method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Content-Type': 'application/json'
    }});
  }

  function json(data, status = 200) {
    return new Response(JSON.stringify(data), { status, headers: {
      'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json'
    }});
  }
  function error(msg, status = 400) {
    return json({ error: msg }, status);
  }

  // 密码哈希工具
  async function hashPassword(password, salt) {
    const enc = new TextEncoder();
    const data = enc.encode(password + salt);
    const hash = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2, '0')).join('');
  }

  try {
    // ===== 注册 =====
    if (path === '/api/auth/register' && method === 'POST') {
      const { username, email, password } = await request.json();
      if (!username || !email || !password) return error('请填写所有字段');

      const existing = await env.DB.prepare('SELECT id FROM users WHERE username = ? OR email = ?')
        .bind(username, email).first();
      if (existing) return error('用户名或邮箱已被注册');

      const pwSalt = crypto.randomUUID().slice(0, 8);
      const pwHash = await hashPassword(password, pwSalt);
      const icalToken = crypto.randomUUID();
      const rememberToken = crypto.randomUUID();

      const result = await env.DB.prepare(
        'INSERT INTO users (username, email, password_hash, ical_token, remember_token) VALUES (?, ?, ?, ?, ?)'
      ).bind(username, email, pwSalt + ':' + pwHash, icalToken, rememberToken).run();

      return json({ token: rememberToken, rememberToken,
        user: { id: result.meta.last_row_id, username, email } });
    }

    // ===== 登录 =====
    if (path === '/api/auth/login' && method === 'POST') {
      const { username, password, remember } = await request.json();
      if (!username || !password) return error('请填写用户名和密码');

      const user = await env.DB.prepare('SELECT * FROM users WHERE username = ? OR email = ?')
        .bind(username, username).first();
      if (!user) return error('用户不存在');

      const parts = user.password_hash.split(':');
      const pwHash = await hashPassword(password, parts[0]);
      if (pwHash !== parts[1]) return error('密码错误');

      let rememberToken = user.remember_token;
      if (remember) {
        rememberToken = crypto.randomUUID();
        await env.DB.prepare('UPDATE users SET remember_token = ? WHERE id = ?')
          .bind(rememberToken, user.id).run();
      }

      return json({ token: rememberToken, rememberToken,
        user: { id: user.id, username: user.username, email: user.email } });
    }

    // ===== 自动登录 =====
    if (path === '/api/auth/auto-login' && method === 'POST') {
      const { rememberToken } = await request.json();
      if (!rememberToken) return error('缺少 token');

      const user = await env.DB.prepare('SELECT * FROM users WHERE remember_token = ?')
        .bind(rememberToken).first();
      if (!user) return error('自动登录失败，请重新登录');

      return json({ token: rememberToken,
        user: { id: user.id, username: user.username, email: user.email } });
    }

    // ===== 日历订阅 token =====
    if (path === '/api/auth/ical-token' && method === 'GET') {
      const auth = request.headers.get('Authorization') || '';
      const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
      const user = token ? await env.DB.prepare('SELECT id, username, email FROM users WHERE remember_token = ?')
        .bind(token).first() : null;
      if (!user) return error('未登录', 401);

      const u = await env.DB.prepare('SELECT ical_token FROM users WHERE id = ?').bind(user.id).first();
      return json({ icalToken: u.ical_token });
    }

    // ===== 日历订阅 ICS =====
    const icalMatch = path.match(/^\/api\/calendar\/ical\/(.+)$/);
    if (icalMatch && method === 'GET') {
      const user = await env.DB.prepare('SELECT id, username FROM users WHERE ical_token = ?')
        .bind(icalMatch[1]).first();
      if (!user) return error('无效的订阅链接', 404);

      const tasks = await env.DB.prepare(
        'SELECT * FROM tasks WHERE user_id = ? AND (deadline IS NOT NULL OR event_time IS NOT NULL) ORDER BY COALESCE(event_time, deadline) ASC'
      ).bind(user.id).all();

      let ics = ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//todolist-app//ical//EN',
        'CALSCALE:GREGORIAN','X-WR-CALNAME:' + user.username + ' 的待办日程','X-WR-TIMEZONE:Asia/Shanghai'];

      for (const t of tasks.results) {
        ics.push('BEGIN:VEVENT','UID:task-' + t.id + '@todolist','SUMMARY:' + t.content);
        if (t.progress) ics.push('DESCRIPTION:进展: ' + t.progress);
        if (t.event_time) {
          const d = new Date(t.event_time);
          const ds = d.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
          ics.push('DTSTART:' + ds);
          ics.push('DTEND:' + new Date(d.getTime() + 3600000).toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z');
          if (t.remind_before) {
            ics.push('BEGIN:VALARM','TRIGGER:-PT' + t.remind_before + 'M','ACTION:DISPLAY','END:VALARM');
          }
        } else if (t.deadline) {
          ics.push('DTSTART;VALUE=DATE:' + t.deadline.replace(/-/g, ''));
          ics.push('DTEND;VALUE=DATE:' + t.deadline.replace(/-/g, ''));
        }
        ics.push('END:VEVENT');
      }
      ics.push('END:VCALENDAR');

      return new Response(ics.join('\r\n'), {
        headers: { 'Content-Type': 'text/calendar; charset=utf-8',
          'Content-Disposition': 'attachment; filename="calendar.ics"' }
      });
    }

    // ===== 获取认证用户 =====
    function getUser(req) {
      const auth = req.headers.get('Authorization') || '';
      const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
      if (!token) return null;
      return env.DB.prepare('SELECT id, username, email FROM users WHERE remember_token = ?')
        .bind(token).first();
    }

    const currentUser = path.startsWith('/api/tasks') ? await getUser(request) : null;
    if (path.startsWith('/api/tasks') && !currentUser) return error('未登录', 401);

    // ===== 获取任务列表 =====
    if (path === '/api/tasks' && method === 'GET') {
      const status = url.searchParams.get('status');
      const date = url.searchParams.get('date');
      let sql = 'SELECT * FROM tasks WHERE user_id = ?';
      let params = [currentUser.id];
      if (status) { sql += ' AND status = ?'; params.push(status); }
      if (date) { sql += ' AND (deadline = ? OR date(event_time) = ?)'; params.push(date, date); }
      sql += ' ORDER BY CASE urgency WHEN \'very_urgent\' THEN 0 WHEN \'urgent\' THEN 1 ELSE 2 END, deadline ASC, created_at DESC';
      const tasks = await env.DB.prepare(sql).bind(...params).all();
      return json(tasks.results);
    }

    // ===== 创建任务 =====
    if (path === '/api/tasks' && method === 'POST') {
      const { content, deadline, urgency, event_time, remind_before } = await request.json();
      if (!content) return error('请输入任务内容');
      const result = await env.DB.prepare(
        'INSERT INTO tasks (user_id, content, deadline, urgency, event_time, remind_before) VALUES (?, ?, ?, ?, ?, ?)'
      ).bind(currentUser.id, content, deadline || null, urgency || 'normal', event_time || null, remind_before || 1440).run();
      const task = await env.DB.prepare('SELECT * FROM tasks WHERE id = ?').bind(result.meta.last_row_id).first();
      return json(task);
    }

    // ===== 更新/删除任务 =====
    const taskMatch = path.match(/^\/api\/tasks\/(\d+)$/);
    if (taskMatch) {
      const taskId = taskMatch[1];
      const existing = await env.DB.prepare('SELECT * FROM tasks WHERE id = ? AND user_id = ?')
        .bind(taskId, currentUser.id).first();
      if (!existing) return error('任务不存在', 404);

      if (method === 'PUT') {
        const { content, status, progress, deadline, urgency, event_time, remind_before } = await request.json();
        let sets = []; let params = [];
        if (content !== undefined) { sets.push('content = ?'); params.push(content); }
        if (status !== undefined) { sets.push('status = ?'); params.push(status); }
        if (progress !== undefined) { sets.push('progress = ?'); params.push(progress); }
        if (deadline !== undefined) { sets.push('deadline = ?'); params.push(deadline || null); }
        if (urgency !== undefined) { sets.push('urgency = ?'); params.push(urgency); }
        if (event_time !== undefined) { sets.push('event_time = ?'); params.push(event_time || null); }
        if (remind_before !== undefined) { sets.push('remind_before = ?'); params.push(remind_before); }
        sets.push("updated_at = CURRENT_TIMESTAMP");
        params.push(taskId, currentUser.id);
        await env.DB.prepare('UPDATE tasks SET ' + sets.join(', ') + ' WHERE id = ? AND user_id = ?').bind(...params).run();
        const updated = await env.DB.prepare('SELECT * FROM tasks WHERE id = ?').bind(taskId).first();
        return json(updated);
      }

      if (method === 'DELETE') {
        await env.DB.prepare('DELETE FROM tasks WHERE id = ? AND user_id = ?').bind(taskId, currentUser.id).run();
        return json({ ok: true });
      }
    }

    // ===== 进展记录 =====
    const progressMatch = path.match(/^\/api\/tasks\/(\d+)\/progress$/);
    if (progressMatch) {
      const taskId = progressMatch[1];
      if (method === 'GET') {
        const logs = await env.DB.prepare('SELECT * FROM progress_logs WHERE task_id = ? ORDER BY created_at DESC')
          .bind(taskId).all();
        return json(logs.results);
      }
      if (method === 'POST') {
        const { content } = await request.json();
        if (!content) return error('请输入进展内容');
        const task = await env.DB.prepare('SELECT * FROM tasks WHERE id = ? AND user_id = ?')
          .bind(taskId, currentUser.id).first();
        if (!task) return error('任务不存在', 404);
        await env.DB.prepare('INSERT INTO progress_logs (task_id, content) VALUES (?, ?)')
          .bind(taskId, content).run();
        const logs = await env.DB.prepare('SELECT * FROM progress_logs WHERE task_id = ? ORDER BY created_at DESC')
          .bind(taskId).all();
        return json(logs.results);
      }
    }

    // ===== 检查提醒（供 cron-job.org 调用）=====
    if (path === '/api/check-reminders' && method === 'POST') {
      const { results: tasks } = await env.DB.prepare(
        'SELECT t.*, u.email, u.username FROM tasks t JOIN users u ON t.user_id = u.id WHERE t.event_time IS NOT NULL AND t.remind_email_sent = 0'
      ).all();
      const now = new Date(); let sent = 0;
      for (const task of tasks) {
        const eventTime = new Date(task.event_time);
        const remindMs = (task.remind_before || 1440) * 60 * 1000;
        if (now >= new Date(eventTime.getTime() - remindMs) && now <= eventTime) {
          const html = '<div style="font-family:sans-serif;max-width:500px"><h2>⏰ 日程提醒</h2><p><strong>' +
            task.content + '</strong></p><p>时间: ' + eventTime.toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' }) +
            '</p>' + (task.progress ? '<p>进展: ' + task.progress + '</p>' : '') +
            '<hr><p style="color:#888;font-size:12px">来自 每日待办清单</p></div>';
          try {
            const r = await fetch('https://api.mailchannels.net/tx/v1/send', {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                personalizations: [{ to: [{ email: task.email }] }],
                from: { email: 'reminder@todolist-app.pages.dev', name: '每日待办清单' },
                subject: '⏰ 提醒: ' + task.content,
                content: [{ type: 'text/html', value: html }]
              })
            });
            if (r.ok) {
              await env.DB.prepare('UPDATE tasks SET remind_email_sent = 1 WHERE id = ?').bind(task.id).run();
              sent++;
            }
          } catch(e) {}
        }
      }
      return json({ checked: tasks.length, sent });
    }

    return error('Not Found', 404);
  } catch (err) {
    return error('服务器内部错误: ' + err.message, 500);
  }
}