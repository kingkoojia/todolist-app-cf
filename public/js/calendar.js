// 日历视图
let calendarDate = new Date();

function renderCalendarView() {
  const container = document.getElementById('calendar-view');
  const year = calendarDate.getFullYear();
  const month = calendarDate.getMonth();

  const firstDay = new Date(year, month, 1);
  const lastDay = new Date(year, month + 1, 0);
  const startDay = firstDay.getDay(); // 0=Sun
  const daysInMonth = lastDay.getDate();
  const prevMonthDays = new Date(year, month, 0).getDate();

  const monthNames = ['一月','二月','三月','四月','五月','六月','七月','八月','九月','十月','十一月','十二月'];
  const dayNames = ['日','一','二','三','四','五','六'];
  const today = new Date();
  const todayStr = `${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-${String(today.getDate()).padStart(2,'0')}`;

  let html = `
    <div class="calendar-header">
      <div class="calendar-nav">
        <button id="cal-prev">&lt;</button>
        <span class="month-label">${year}年 ${monthNames[month]}</span>
        <button id="cal-next">&gt;</button>
        <button id="cal-today" class="btn btn-small btn-outline" style="margin-left:8px">今天</button>
      </div>
    </div>
    <div class="calendar-grid">
  `;

  // Day headers
  for (const d of dayNames) {
    html += `<div class="calendar-day-header">${d}</div>`;
  }

  // Previous month days
  for (let i = startDay - 1; i >= 0; i--) {
    html += `<div class="calendar-day other-month"><div class="day-num">${prevMonthDays - i}</div></div>`;
  }

  // Current month days
  const allTasks = window._allTasks || [];
  for (let d = 1; d <= daysInMonth; d++) {
    const dateStr = `${year}-${String(month+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
    const isToday = dateStr === todayStr;
    const dayTasks = allTasks.filter(t => {
      if (t.event_time) {
        const eDate = t.event_time.slice(0, 10);
        return eDate === dateStr;
      }
      if (t.deadline) return t.deadline === dateStr;
      return false;
    });

    html += `<div class="calendar-day${isToday ? ' today' : ''}">
      <div class="day-num">${d}</div>`;

    for (const task of dayTasks.slice(0, 3)) {
      const isEvent = !!task.event_time;
      const typeClass = isEvent ? 'event' : 'deadline';
      const label = task.content.length > 10 ? task.content.slice(0, 10) + '…' : task.content;
      html += `<div class="calendar-event ${typeClass}" data-task-id="${task.id}">${label}</div>`;
    }
    if (dayTasks.length > 3) {
      html += `<div style="font-size:10px;color:#888">+${dayTasks.length - 3} 项</div>`;
    }

    html += `</div>`;
  }

  // Next month days
  const totalCells = startDay + daysInMonth;
  const remaining = (7 - totalCells % 7) % 7;
  for (let d = 1; d <= remaining; d++) {
    html += `<div class="calendar-day other-month"><div class="day-num">${d}</div></div>`;
  }

  html += '</div></div>';
  container.innerHTML = html;

  // Events
  document.getElementById('cal-prev').addEventListener('click', () => {
    calendarDate.setMonth(calendarDate.getMonth() - 1);
    renderCalendarView();
  });
  document.getElementById('cal-next').addEventListener('click', () => {
    calendarDate.setMonth(calendarDate.getMonth() + 1);
    renderCalendarView();
  });
  document.getElementById('cal-today').addEventListener('click', () => {
    calendarDate = new Date();
    renderCalendarView();
  });
  // Click on event
  container.querySelectorAll('.calendar-event').forEach(el => {
    el.addEventListener('click', () => {
      const taskId = parseInt(el.dataset.taskId);
      switchToListView(taskId);
    });
  });
}
