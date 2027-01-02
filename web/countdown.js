"use strict";

// The deadline is the clock. The timeout only wakes the visible page to paint it.
const PomeTimer = (() => {
  const fontKey = "hly_timer_font";
  const fonts = { system: "系统", mono: "等宽", serif: "衬线" };
  let key = "";
  let page = null;
  let wake = 0;
  let state;
  let notify;
  function font() {
    try {
      const choice = localStorage.getItem(fontKey);
      if (Object.hasOwnProperty.call(fonts, choice)) return choice;
    } catch {}
    return "system";
  }

  function fontOptions() {
    const selected = font();
    return Object.entries(fonts).map(([id, title]) =>
      `<option value="${id}" ${selected === id ? "selected" : ""}>${title}</option>`).join("");
  }

  function fontSettings() {
    const selected = font();
    return `<div class="setting-block">
      <label class="setting-label" for="timer-font">翻页时钟字体</label>
      <div class="timer-font-picker">
        <select id="timer-font">
          ${fontOptions()}
        </select>
        <span class="timer-digits" data-face="${selected}" aria-hidden="true">25:00</span>
      </div>
    </div>`;
  }

  function setFont(face) {
    if (!Object.hasOwnProperty.call(fonts, face)) return;
    try { localStorage.setItem(fontKey, face); }
    catch { notify("无法保存字体设置"); }
    const sample = document.querySelector(".timer-digits");
    if (sample) sample.dataset.face = face;
  }

  const maxSeconds = 180 * 60;
  function preset(seconds) {
    return { total: seconds, left: seconds, end: 0, started: false };
  }

  function load() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(key));
      if (saved && Number.isInteger(saved.total) && saved.total > 0 && saved.total <= maxSeconds &&
          Number.isInteger(saved.left) && saved.left >= 0 && saved.left <= saved.total &&
          Number.isSafeInteger(saved.end) && saved.end >= 0 && saved.end <= Date.now() + maxSeconds * 1000 && typeof saved.started === "boolean")
        return saved;
    } catch {}
    return preset(1500);
  }

  function save() {
    try { sessionStorage.setItem(key, JSON.stringify(state)); } catch {}
  }

  let target = null;
  let mode = "duration";
  const two = n => String(n).padStart(2, "0");

  function loadTarget() {
    try {
      const saved = JSON.parse(localStorage.getItem(key + "_date"));
      if (/^\d{4}-\d{2}-\d{2}$/.test(saved?.date) && Number.isFinite(Date.parse(saved.date + "T00:00:00+08:00")) &&
          typeof saved.title === "string") return saved;
    } catch {}
    return null;
  }

  function paint(value, units) {
    const clock = page.querySelector(".timer-digits");
    if (clock.dataset.time === value) return;
    clock.dataset.time = value;
    const parts = value.split(":");
    clock.setAttribute("aria-label", parts.map((v, i) => Number(v) + units[i]).join(""));
    clock.classList.toggle("long-date", parts[0].length > 3);
    clock.classList.toggle("wide-days", parts[0].length === 3);
    if (clock.children.length !== parts.length) {
      clock.innerHTML = parts.map((part, index) =>
        `<span class="flip-group" aria-hidden="true"><i class="flip-digit"><span>${part}</span></i>
          <small>${units[index]}</small></span>`).join("");
      return;
    }
    const animate = document.documentElement.dataset.motion !== "reduce" &&
      !matchMedia("(prefers-reduced-motion: reduce)").matches;
    clock.querySelectorAll(".flip-digit").forEach((tile, i) => {
      const face = tile.firstElementChild;
      if (face.textContent === parts[i]) return;
      tile.querySelector(".flip-leaf")?.remove();
      if (animate) {
        // The old lower half stays put until the new lower leaf unfolds.
        const leaf = document.createElement("span");
        leaf.className = "flip-leaf";
        leaf.dataset.before = face.textContent;
        leaf.dataset.after = parts[i];
        leaf.addEventListener("animationend", () => leaf.remove(), { once: true });
        tile.append(leaf);
      }
      face.textContent = parts[i];
    });
  }

  function paintClock(now) {
    const d = new Date(now);
    const label = d.getFullYear() + "年" + (d.getMonth() + 1) + "月" + d.getDate() +
      "日  星期" + "日一二三四五六"[d.getDay()];
    const caption = page.querySelector(".timer-status");
    if (caption.textContent !== label) caption.textContent = label;
    paint([d.getHours(), d.getMinutes(), d.getSeconds()].map(two).join(":"), "时分秒");
    wake = setTimeout(sync, 1000 - now % 1000);
  }

  function closeFocus() {
    if (!page?.classList.contains("timer-focus")) return;
    page.classList.remove("timer-focus");
    if (document.fullscreenElement === page) document.exitFullscreen().catch(() => {});
    page.querySelector(".timer-expand").focus();
  }

  function openFocus() {
    page.classList.add("timer-focus");
    page.querySelector(".timer-collapse").focus();
    // Some embedded WebViews allow only in-page full screen.
    if (page.requestFullscreen && document.fullscreenEnabled)
      page.requestFullscreen().catch(() => {});
  }

  document.addEventListener("fullscreenchange", () => {
    if (!document.fullscreenElement) closeFocus();
  });
  document.addEventListener("keydown", e => {
    if (e.key === "Escape") closeFocus();
  });
  function paintDate(now) {
    const end = Date.parse(target.date + "T00:00:00+08:00");
    const left = Math.max(0, Math.ceil((end - now) / 1000));
    const display = [Math.floor(left / 86400), Math.floor(left / 3600) % 24, Math.floor(left / 60) % 60, left % 60];
    paint(display.map(two).join(":"), "天时分秒");
    const caption = page.querySelector(".timer-status");
    const label = (target.title || "目标日") + " · " + target.date + (left ? " · 还剩" : " · 已到达");
    if (caption.textContent !== label) caption.textContent = label;
    if (left) wake = setTimeout(sync, Math.max(10, end - now - (left - 1) * 1000));
  }

  function switchMode(next) {
    mode = next;
    const date = next === "date";
    page.classList.toggle("is-clock", next === "clock");
    page.classList.toggle("is-date", date);
    page.querySelectorAll("[data-calendar-mode]").forEach(b =>
      b.setAttribute("aria-pressed", String(b.dataset.calendarMode === mode)));
    const clock = page.querySelector(".timer-digits");
    delete clock.dataset.time;
    clock.textContent = "";
    page.querySelector(".timer-date-options").hidden = !date;
    page.querySelector(".timer-duration").hidden = mode !== "duration";
    if (date) {
      // Tomorrow in China, even if the device uses a different time zone.
      const tomorrow = new Date(Date.now() + (24 + 8) * 3600000).toISOString().slice(0, 10);
      target = loadTarget() || { date: tomorrow, title: "" };
      const field = page.querySelector("[name=targetDate]");
      field.value = target.date;
      field.min = tomorrow;
      page.querySelector("[name=targetTitle]").value = target.title;
      page.querySelector(".timer-date-options small").hidden = true;
    } else if (mode === "duration") {
      showDuration(state.total);
    }
    sync();
  }

  function saveDate() {
    const field = page.querySelector("[name=targetDate]");
    const warning = page.querySelector(".timer-date-options small");
    const end = Date.parse(field.value + "T00:00:00+08:00");
    if (!field.value || !field.validity.valid || !Number.isFinite(end) || end <= Date.now()) {
      warning.hidden = false;
      return;
    }
    warning.hidden = true;
    target = { date: field.value, title: page.querySelector("[name=targetTitle]").value.trim() };
    try {
      localStorage.setItem(key + "_date", JSON.stringify(target));
      notify("目标日期已保存");
    } catch { notify("目标日期仅本次有效"); }
    sync();
  }
  function sync() {
    clearTimeout(wake);
    if (!key || document.hidden) return;
    const now = Date.now();
    if (state.end) {
      state.left = Math.min(state.total, Math.max(0, Math.ceil((state.end - now) / 1000)));
      if (!state.left) {
        state.end = 0;
        if (page && mode === "duration") showDuration(state.total);
        save();
        notify("倒计时结束，时间到");
      } else {
        // Away from the daily page, wake once at expiry, not once per second.
        const delay = state.end - now - (page && mode === "duration" ? (state.left - 1) * 1000 : 0);
        wake = setTimeout(sync, Math.max(10, delay));
      }
    }
    if (!page) return;
    if (mode === "clock") return paintClock(now);
    if (mode === "date") return paintDate(now);
    const seconds = state.left;
    const running = !!state.end;
    const active = state.started && seconds > 0;
    paint([Math.floor(seconds / 60), seconds % 60].map(two).join(":"), "分秒");
    const label = !seconds ? "时间到" : running ? "计时中" : active ? "已暂停" : "准备就绪";
    const status = page.querySelector(".timer-status");
    if (status.textContent !== label) status.textContent = label;
    page.querySelector(".timer-progress span").style.transform = "scaleX(" + seconds / state.total + ")";
    const main = page.querySelector('[data-timer="toggle"]');
    const action = running ? "暂停" : !seconds ? "再来一次" : active ? "继续" : "开始";
    if (main.textContent !== action) main.textContent = action;
    page.querySelector(".timer-editor").hidden = active;
    page.querySelector('[data-timer="add"]').disabled = !active || state.total + 60 > maxSeconds;
    page.querySelector('[data-timer="reset"]').disabled = !state.started;
  }

  function showDuration(seconds) {
    page.querySelector('[data-timer="toggle"]').disabled = false;
    page.querySelector(".timer-editor small").hidden = true;
    page.querySelector("[name=minutes]").value = Math.floor(seconds / 60);
    page.querySelector("[name=seconds]").value = seconds % 60;
    page.querySelectorAll("[data-minutes]").forEach(button => {
      button.setAttribute("aria-pressed", String(+button.dataset.minutes * 60 === seconds));
    });
  }

  function operate(event) {
    const button = event.target.closest("button[data-timer]");
    if (!button) return;
    const wasRunning = Boolean(state.end);
    sync();
    if (wasRunning && !state.end && button.dataset.timer === "toggle") return;
    switch (button.dataset.timer) {
      case "preset":
        state = preset(Number(button.dataset.minutes) * 60);
        showDuration(state.total);
        break;
      case "toggle":
        if (state.end) {
          state.end = 0;
        } else {
          if (!state.left) state.left = state.total;
          state.started = true;
          state.end = Date.now() + state.left * 1000;
        }
        break;
      case "reset":
        state = preset(state.total);
        showDuration(state.total);
        break;
      case "add":
        if (!state.left || state.total + 60 > maxSeconds) return;
        state.total += 60;
        state.left += 60;
        if (state.end) state.end += 60000;
        break;
    }
    save();
    sync();
  }

  function mount(node) {
    page = node;
    page.querySelector(".timer-expand").addEventListener("click", openFocus);
    page.querySelector(".timer-collapse").addEventListener("click", closeFocus);
    page.querySelector(".timer-modes").addEventListener("click", e => {
      const button = e.target.closest("[data-calendar-mode]");
      if (button && button.dataset.calendarMode !== mode) switchMode(button.dataset.calendarMode);
    });
    page.querySelector(".timer-date-options").addEventListener("submit", event => {
      event.preventDefault();
      event.stopPropagation();
      saveDate();
    });
    const custom = page.querySelector(".timer-editor");
    const dial = page.querySelector(".timer-digits");
    dial.dataset.face = font();
    page.addEventListener("click", operate);
    custom.addEventListener("input", () => {
      const minutes = custom.querySelector("[name=minutes]");
      const seconds = custom.querySelector("[name=seconds]");
      const duration = Number(minutes.value) * 60 + Number(seconds.value);
      const valid = minutes.validity.valid && seconds.validity.valid && duration > 0 && duration <= maxSeconds;
      page.querySelector('[data-timer="toggle"]').disabled = !valid;
      custom.querySelector("small").hidden = valid;
      if (!valid) return;
      state = preset(duration);
      page.querySelectorAll("[data-minutes]").forEach(b =>
        b.setAttribute("aria-pressed", String(+b.dataset.minutes * 60 === duration)));
      save();
      sync();
    });
    switchMode(mode);
  }

  function route(nextKey, message) {
    closeFocus();
    page = null;
    notify = message;
    if (key !== nextKey) {
      key = nextKey;
      mode = "duration";
      state = key ? load() : null;
    }
    sync();
  }

  function markup() {
    return `<section class="card timer-panel" aria-label="倒计时">
      <button type="button" class="timer-expand" title="全屏" aria-label="全屏">
        <svg width="20" height="20" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" fill="none"><path d="M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5"/></svg>
      </button>
      <button type="button" class="timer-collapse" aria-label="退出全屏">退出全屏</button>
      <div class="timer-modes" role="group" aria-label="计时方式">
        <button type="button" data-calendar-mode="clock">时钟</button>
        <button type="button" data-calendar-mode="duration">时长</button>
        <button type="button" data-calendar-mode="date">日期</button>
      </div>
      <div class="timer-status" role="status"></div>
      <div class="timer-digits" role="timer"></div>
      <form class="timer-date-options" hidden>
        <label>事项<input type="text" name="targetTitle" maxlength="24" placeholder="例如：期末考试"></label>
        <label>目标日期<input type="date" name="targetDate" required max="9999-12-31"></label>
        <button type="submit" class="primary">保存日期</button>
        <small role="alert" hidden>请选择明天或之后的日期。</small>
        <small class="muted">按北京时间当日零点计算，保存在这台设备。</small>
      </form>
      <div class="timer-duration">
        <div class="timer-progress" aria-hidden="true"><span></span></div>
        <div class="timer-actions">
          <button type="button" class="soft" data-timer="reset">重置</button>
          <button type="button" class="primary" data-timer="toggle">开始</button>
          <button type="button" class="soft" data-timer="add" aria-label="增加一分钟">+1 分钟</button>
        </div>
        <div class="timer-editor">
          <div class="timer-presets" role="group" aria-label="常用时长">
            ${[5,10,15,25,45].map(n => `<button type="button" data-timer="preset" data-minutes="${n}">${n} 分</button>`).join("")}
          </div>
          <div class="timer-fields">
            <label><input type="number" inputmode="numeric" name="minutes" min="0" max="180" step="1"> 分</label>
            <label><input type="number" inputmode="numeric" name="seconds" min="0" max="59" step="1"> 秒</label>
          </div>
          <small role="alert" hidden>请输入 1 秒到 180 分钟之间的时长，秒数为 0–59。</small>
        </div>
        <small class="muted">锁屏或切到后台后，返回时更新剩余时间。</small>
      </div>
      <div class="timer-look">
        <label for="timer-font">字体</label>
        <select id="timer-font">${fontOptions()}</select>
      </div>
    </section>`;
  }

  document.addEventListener("visibilitychange", sync);
  window.addEventListener("pageshow", sync);
  window.addEventListener("pagehide", () => clearTimeout(wake));
  return { route, markup, mount, fontSettings, setFont };
})();
