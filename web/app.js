"use strict";

const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));
const root = $("#app");

/* ---------------- 主题模式与配色 (浅色 / 深色二态 + 6 套主题色 + 远山开关) ---------------- */
const MODE_KEY = "hly_mode";
const THEME_KEY = "hly_theme";
const MOUNTAINS_KEY = "hly_mountains";
const MOOD_KEY = "hly_mood";
const GLASS_KEY = "hly_glass";
const THEME_PRESETS = [
  {
    id: "burgundy",
    name: "金山绛红",
    light: "#8B2638",
    dark: "#D4586E",
    desc: "天山远山",
    introTitle: "金山绛红 · 天山远山",
    intro: "水墨勾勒天山远影，绛红沉淀金山校韵。从东海之滨到天山脚下，这一抹温润的红，陪伴每位学子跨越山海、笃行致远。",
  },
  {
    id: "tianshan",
    name: "赛里木蓝",
    light: "#245A8E",
    dark: "#6EA8E5",
    desc: "天山净海",
    introTitle: "赛里木湖",
    intro: "赛里木湖——“净海”，是天山海拔最高、面积最大的高山湖泊，也是大西洋暖湿气流最后眷顾的地方。愿这份澄澈与辽阔，常伴你在求学路上沉静思考。",
  },
  {
    id: "ink",
    name: "薰衣草紫",
    light: "#614A91",
    dark: "#B09EE0",
    desc: "伊犁花海",
    introTitle: "伊犁薰衣草",
    intro: "伊犁霍城与普罗旺斯、富良野齐名，是世界三大薰衣草产地之一。微风拂过连绵花海，带来故乡盛夏的芬芳，也抚平备考时的微澜。",
  },
  {
    id: "amber",
    name: "秋日胡杨",
    light: "#A66318",
    dark: "#E5B060",
    desc: "塔里木金秋",
    introTitle: "塔里木胡杨",
    intro: "塔里木河畔的胡杨林，生而千年不死，死而千年不倒，倒而千年不朽。在秋日金黄的光影里，愿你汲取这份扎根大漠的坚韧力量。",
  },
  {
    id: "pine",
    name: "夏日草原",
    light: "#246B4F",
    dark: "#67C59A",
    desc: "那拉提雪山",
    introTitle: "那拉提草原",
    intro: "被誉为“空中草原”的那拉提夏牧场，雪山、云杉、溪流与毡房相映成趣。愿这抹充满生机的青绿，为你注满昂扬的青春朝气。",
  },
  {
    id: "modu",
    name: "魔都之夜",
    light: "#181A20",
    dark: "#D6DAE4",
    desc: "陆家嘴昼夜",
    introTitle: "魔都之夜 · 陆家嘴",
    intro: "白昼浦江晴空与入夜华灯初上交相辉映，东方明珠与陆家嘴天际线勾勒出申城墨韵风骨，伴你从容专注前行。",
  },
];
let currentMode = "light";
let currentTheme = "burgundy";
let mountainsEnabled = true;
let moodEnabled = true;
let glassEnabled = false;
// HarmonyOS 3.0.0 WebView 不支持 CSS :has()，用轻量类名同步点选高亮状态
function syncChoicePills(scope = document) {
  scope.querySelectorAll(".choice-pill").forEach((pill) => {
    const inp = pill.querySelector("input");
    if (!inp) return;
    pill.classList.toggle("is-checked", Boolean(inp.checked));
    pill.classList.toggle("is-disabled", Boolean(inp.disabled));
  });
}
document.addEventListener("change", (e) => {
  const pill = e.target?.closest?.(".choice-pill");
  if (pill) syncChoicePills(pill.parentElement || document);
});

function getSavedTheme() {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (THEME_PRESETS.some((t) => t.id === saved)) return saved;
  } catch (e) {}
  return "burgundy";
}

function getSavedMountains() {
  try {
    return localStorage.getItem(MOUNTAINS_KEY) !== "off";
  } catch (e) {}
  return true;
}

function applyTheme(themeId, opts = {}) {
  const preset =
    THEME_PRESETS.find((t) => t.id === themeId) || THEME_PRESETS[0];
  if (opts.notify && currentTheme !== preset.id) pomeMotion.theme();
  currentTheme = preset.id;
  if (opts.persist !== false && document.documentElement.dataset.backdrop !== "theme")
    setBackdrop("theme");
  applySceneTint();
  if (opts.persist !== false) {
    try {
      if (preset.id === "burgundy") localStorage.removeItem(THEME_KEY);
      else localStorage.setItem(THEME_KEY, preset.id);
    } catch (e) {}
  }
  updateThemeButtons();
  updateModeButtons();
  if (opts.notify) toast(`已切换主题色：${preset.name}`);
}

function applyMountains(enabled, opts = {}) {
  mountainsEnabled = Boolean(enabled);
  document.documentElement.setAttribute(
    "data-mountains",
    mountainsEnabled ? "on" : "off",
  );
  if (opts.persist !== false) {
    try {
      if (mountainsEnabled) localStorage.removeItem(MOUNTAINS_KEY);
      else localStorage.setItem(MOUNTAINS_KEY, "off");
    } catch (e) {}
  }
  updateThemeButtons();
  if (opts.notify) toast(mountainsEnabled ? "已开启主题风景" : "已隐藏主题风景");
}

function getSavedMood() {
  try {
    return localStorage.getItem(MOOD_KEY) !== "off";
  } catch (e) {}
  return true;
}

function applyMood(enabled, opts = {}) {
  moodEnabled = Boolean(enabled);
  document.documentElement.setAttribute("data-mood", moodEnabled ? "on" : "off");
  if (opts.persist !== false) {
    try {
      if (moodEnabled) localStorage.removeItem(MOOD_KEY);
      else localStorage.setItem(MOOD_KEY, "off");
    } catch (e) {}
  }
  updateThemeButtons();
  if (opts.notify) {
    toast(moodEnabled ? "已开启节气与昼夜寄语" : "已关闭节气与昼夜寄语");
  }
}

const BACKDROP_KEY = "hly_backdrop";
function applySceneTint() {
  const html = document.documentElement;
  const scene = window.pomeTextiles[html.dataset.backdrop];
  html.dataset.theme = scene?.theme || currentTheme;
  html.toggleAttribute("data-silk", Boolean(scene));
}

function setBackdrop(value, save = true) {
  const silk = Object.prototype.hasOwnProperty.call(window.pomeTextiles, value);
  document.documentElement.dataset.backdrop = silk ? value : "theme";
  applySceneTint();
  if (save) {
    try {
      if (silk) localStorage.setItem(BACKDROP_KEY, value);
      else localStorage.removeItem(BACKDROP_KEY);
    } catch { toast("本次背景仅在当前页面生效"); }
  }
  updateThemeButtons();
  updateModeButtons();
}

function syncBackdropButtons() {
  const value = document.documentElement.dataset.backdrop;
  document.querySelectorAll("[data-backdrop-choice]").forEach(button => {
    button.setAttribute("aria-pressed", String(button.dataset.backdropChoice === value));
  });
  const description = document.getElementById("theme-desc-box");
  if (description) description.hidden = value !== "theme";
  const about = document.getElementById("silk-intro");
  if (about) about.hidden = value === "theme";
}

function backdropChoices() {
  const items = [["theme", "跟随主题"], ...Object.entries(window.pomeTextiles).map(([key, t]) => [key,t.title])];
  return items.map(([id,name]) =>
    `<button type="button" data-backdrop-choice="${id}">
       <span aria-hidden="true" class="silk-thumb"></span>
       <span>${name}</span>
     </button>`).join("");
}

const glassLevels = {
  1: ["轻透", "静态透色和边缘高光，适合低内存平板。"],
  2: ["清透", "中央清晰透光，导航边缘轻微折射，底色保留少量主题色。"],
  3: ["清透折射", "中央清晰透光，边缘保留高光。支持折射的设备会在边缘弯折背景。"],
  4: ["全域", "导航、卡片、输入框和弹窗使用液态玻璃，触摸时高光跟随手指。"],
};

function syncGlassSlider() {
  const control = $("#glass-level");
  if (!control) return;
  const html = document.documentElement;
  const level = Number(html.dataset.glassLevel);
  const [title, hint] = glassLevels[level] || glassLevels[2];
  const reduced = html.dataset.transparency === "reduce";
  control.disabled = !glassEnabled || reduced;
  control.value = String(level);
  control.setAttribute("aria-valuetext", level + " 档，" + title);
  const panel = control.closest(".glass-level-panel");
  panel.dataset.level = String(level);
  panel.classList.toggle("inactive", control.disabled);
  panel.style.setProperty("--level-fill", (level - 1) * 100 / (Object.keys(glassLevels).length - 1) + "%");
  $("#glass-level-value").textContent = title;
  $("#glass-level-hint").textContent = !glassEnabled
    ? "开启液态玻璃后可调节，已保留上次的档位。"
    : reduced ? "减少透明度已开启，当前使用实色表面。关闭该选项后恢复所选档位。"
    : hint;
}

function setGlassLevel(level, persist = true) {
  if (!Object.keys(glassLevels).includes(String(level))) return;
  document.documentElement.dataset.glassLevel = String(level);
  syncGlassSlider();
  if (persist) {
    try { localStorage.setItem(window.pomeGlass.levelKey, String(level)); }
    catch { toast("本次调整仅在当前页面生效"); }
  }
}

function glassSliderHtml() {
  return `<section class="glass-level-panel" aria-label="液态玻璃档位">
    <div class="glass-level-controls">
      <div class="glass-level-head">
        <label for="glass-level">玻璃强度</label>
        <output id="glass-level-value" for="glass-level"></output>
      </div>
      <div class="glass-track">
        <input type="range" min="1" max="4" step="1" id="glass-level" aria-describedby="glass-level-hint">
      </div>
      <div class="glass-ticks" aria-hidden="true">
        ${Object.values(glassLevels).map((item) => `<span>${item[0]}</span>`).join("")}
      </div>
    </div>
    <div class="glass-sample" aria-hidden="true">
      <div><b>石榴云</b><span>今天</span></div>
    </div>
    <small class="muted" id="glass-level-hint"></small>
  </section>`;
}

function getSavedGlass() {
  try {
    return localStorage.getItem(GLASS_KEY) !== "off";
  } catch (e) {}
  return true;
}

function applyGlass(enabled, opts = {}) {
  glassEnabled = Boolean(enabled);
  document.documentElement.setAttribute("data-glass", glassEnabled ? "on" : "off");
  if (opts.persist !== false) {
    try {
      if (glassEnabled) localStorage.setItem(GLASS_KEY, "on");
      else localStorage.setItem(GLASS_KEY, "off");
    } catch (e) {}
  }
  updateThemeButtons();
  if (opts.notify) {
    toast(glassEnabled ? "已开启液态玻璃" : "已恢复实心不透明窗口");
  }
}

/* 可扩展功能开关注册表（后续新增实验性或个性化开关直接往这里追加即可） */
function reductionSwitch(id, title, desc) {
  return {
    id, title, desc, action: "toggle-" + id, def: false,
    onText: "已开启", offText: "已关闭",
    get: () => document.documentElement.dataset[id] === "reduce",
    set(enabled, opts = {}) {
      document.documentElement.dataset[id] = enabled ? "reduce" : "normal";
      if (opts.persist !== false) {
        try { localStorage.setItem("hly_" + id, enabled ? "reduce" : "normal"); } catch {}
      }
      updateThemeButtons();
    },
  };
}
const FEATURE_SWITCHES = [
  {
    id: "mountains",
    action: "toggle-mountains",
    title: "主题风景",
    desc: "显示主题风景或所选的丝绸背景",
    get: () => mountainsEnabled,
    set: (v, o) => applyMountains(v, o),
    def: true,
    onText: "已开启",
    offText: "已隐藏",
  },
  {
    id: "glass",
    action: "toggle-glass",
    title: "液态玻璃",
    desc: "统一调节导航、天气与操作控件的玻璃质感",
    get: () => glassEnabled,
    set: (v, o) => applyGlass(v, o),
    def: true,
    onText: "已开启",
    offText: "已关闭",
  },
  reductionSwitch("transparency", "减少透明度", "加深面板底色，停用背景模糊和折射"),
  reductionSwitch("motion", "减少动态效果", "关闭过渡动画，系统减弱动态设置始终优先"),
  {
    id: "mood",
    action: "toggle-mood",
    title: "节气与昼夜寄语",
    desc: "按北京时间展示二十四节气、校园节点与时段问候",
    get: () => moodEnabled,
    set: (v, o) => applyMood(v, o),
    def: true,
    onText: "已开启",
    offText: "已关闭",
  },
];

function featureSwitchesSummaryText() {
  const on = FEATURE_SWITCHES.filter((s) => s.get()).length;
  return `集中管理装饰、视觉与实验性功能（已开启 ${on}/${FEATURE_SWITCHES.length} 项）`;
}

/* ---------------- 节气 / 昼夜氛围（UTC+8 纯本地计算，零性能开销） ---------------- */
const SOLAR_TERMS = [
  ["小寒", 5.4055, "寒意渐深，早晚多添衣"],
  ["大寒", 20.12, "岁末天寒，静待春信"],
  ["立春", 3.87, "万物向阳，新芽初动"],
  ["雨水", 18.73, "春水初生，微风渐暖"],
  ["惊蛰", 5.63, "春雷初响，生机渐舒"],
  ["春分", 20.646, "昼夜均分，春色正好"],
  ["清明", 4.81, "春风和畅，晴空万里"],
  ["谷雨", 20.1, "雨生百谷，草木青翠"],
  ["立夏", 5.52, "风暖昼长，初夏已至"],
  ["小满", 21.04, "小满未满，静心耕耘"],
  ["芒种", 5.678, "夏风拂麦，忙碌而充实"],
  ["夏至", 21.37, "白昼最长，记得补水消暑"],
  ["小暑", 7.108, "暑气初盛，午后宜静心"],
  ["大暑", 22.83, "盛夏光年，注意防暑休息"],
  ["立秋", 7.5, "一叶知秋，微风渐凉"],
  ["处暑", 23.13, "暑气渐消，天高云淡"],
  ["白露", 7.646, "凉风至，白露生，秋意渐浓"],
  ["秋分", 23.042, "天朗气清，丹桂飘香"],
  ["寒露", 8.318, "寒露凝秋，早晚添件外套"],
  ["霜降", 23.438, "秋深霜重，胡杨正金"],
  ["立冬", 7.438, "冬日初临，热茶暖手"],
  ["小雪", 22.36, "初寒轻起，雪意远山"],
  ["大雪", 7.18, "天山覆雪，申城微寒"],
  ["冬至", 21.94, "昼短夜长，记得添衣，天山与申城同冬"],
];

const SEASON_LINES = {
  spring: ["春风入校园，万事皆可期", "草木蔓发，一步一景", "晴昼渐长，向阳而行"],
  summer: ["夏木阴阴，保持节奏稳步向前", "清风伴书声，静心亦清凉", "炽热夏日，照顾好自己"],
  autumn: ["秋光澄澈，适合阅读与沉淀", "风吹银杏落，学业正当时", "云淡风轻，天山与申城共秋"],
  winter: ["岁寒知松柏，冬日亦温暖", "窗外风凉，书桌前灯光刚好", "积蓄力量，静候下一个春天"],
};

function getSolarTermDate(year, idx) {
  const y = year % 100;
  const c = SOLAR_TERMS[idx][1];
  const day = Math.floor(y * 0.2422 + c) - Math.floor((y - 1) / 4);
  const month = Math.floor(idx / 2) + 1;
  return { month, day, name: SOLAR_TERMS[idx][0], line: SOLAR_TERMS[idx][2] };
}

// 重点传统节日、校园节点与新疆特色节日（含 2026–2029 公历对照表，零第三方日历依赖）
const SPECIAL_FESTIVALS = {
  // 新疆各民族特色节日（肉孜节/开斋节、古尔邦节/宰牲节、诺鲁孜节）
  "2026-03-20": ["肉孜节", "开斋欢聚，愿同学们平安喜乐、学业有成"],
  "2027-03-09": ["肉孜节", "开斋欢聚，愿同学们平安喜乐、学业有成"],
  "2028-02-26": ["肉孜节", "开斋欢聚，愿同学们平安喜乐、学业有成"],
  "2029-02-14": ["肉孜节", "开斋欢聚，愿同学们平安喜乐、学业有成"],
  "2026-05-27": ["古尔邦节", "节日吉祥，愿天山与申城的牵挂都温暖如常"],
  "2027-05-16": ["古尔邦节", "节日吉祥，愿天山与申城的牵挂都温暖如常"],
  "2028-05-05": ["古尔邦节", "节日吉祥，愿天山与申城的牵挂都温暖如常"],
  "2029-04-24": ["古尔邦节", "节日吉祥，愿天山与申城的牵挂都温暖如常"],
  // 春节、元宵、端午、中秋、重阳（2026–2029）
  "2026-02-16": ["除夕", "岁末守岁，祝老师与同学们新春安康"],
  "2026-02-17": ["春节", "新春快乐，万事顺遂，骏马奔腾向新程"],
  "2026-03-03": ["元宵节", "花灯如昼，愿团圆与好运常伴左右"],
  "2026-06-19": ["端午节", "粽叶飘香，祝大家平安顺遂、夏安"],
  "2026-09-25": ["中秋节", "海上生明月，天山与申城共此团圆"],
  "2026-10-18": ["重阳节", "秋高气爽，遥寄敬意与安康"],
  "2027-02-05": ["除夕", "岁末守岁，祝老师与同学们新春安康"],
  "2027-02-06": ["春节", "新春快乐，愿新一年温暖丰盈、步履生花"],
  "2027-02-20": ["元宵节", "灯火可亲，祝大家元宵喜乐"],
  "2027-06-09": ["端午节", "艾草清香，祝端午安康"],
  "2027-09-15": ["中秋节", "清辉万里，祝同学们中秋团圆快乐"],
  "2027-10-08": ["重阳节", "秋风送爽，岁岁常安康"],
  "2028-01-25": ["除夕", "岁末辞旧，祝新春平安顺遂"],
  "2028-01-26": ["春节", "新春快乐，万象更新"],
  "2028-02-09": ["元宵节", "花好月圆，元宵安康"],
  "2028-05-28": ["端午节", "粽香袅袅，端午安康"],
  "2028-10-03": ["中秋节", "明月寄情，天山申城共团圆"],
  "2029-02-12": ["除夕", "辞旧迎新，祝新春吉祥"],
  "2029-02-13": ["春节", "新春快乐，万事如意"],
  "2029-02-27": ["元宵节", "灯暖春夜，元宵快乐"],
  "2029-06-16": ["端午节", "五月端阳，祝安康顺意"],
  "2029-09-22": ["中秋节", "月圆人安，中秋快乐"],
};

// 特殊节日首页开场欢迎语（渲染为：`${greet}，${姓名}`）
const FESTIVAL_GREETINGS = {
  元旦: "元旦快乐",
  除夕: "除夕安康",
  春节: "春节快乐",
  元宵节: "元宵安康",
  妇女节: "节日快乐",
  诺鲁孜节: "诺鲁孜节快乐",
  肉孜节: "肉孜节快乐",
  劳动节: "劳动节快乐",
  青年节: "五四快乐",
  端午节: "端午安康",
  古尔邦节: "古尔邦节快乐",
  教师节: "教师节快乐",
  开学季: "新学期加油",
  中秋节: "中秋安康",
  国庆节: "国庆快乐",
  重阳节: "重阳安康",
  高考加油: "高考加油",
  期末季: "期末加油",
};

function getAmbientMood(tsMs = Date.now()) {
  const bj = new Date(tsMs + 28800000);
  const year = bj.getUTCFullYear();
  const month = bj.getUTCMonth() + 1;
  const day = bj.getUTCDate();
  const mins = bj.getUTCHours() * 60 + bj.getUTCMinutes();
  const ymd = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

  let greet = "晚上好",
    daypart = "night",
    slotLine = "晚风安静，梳理今天的收获与疑问";
  if (mins >= 300 && mins < 480) {
    greet = "早安";
    daypart = "dawn";
    slotLine = "晨光刚起，新的一天慢慢开始";
  } else if (mins >= 480 && mins < 690) {
    greet = "上午好";
    daypart = "day";
    slotLine = "专注当下，课堂与思考都有回响";
  } else if (mins >= 690 && mins < 810) {
    greet = "中午好";
    daypart = "day";
    slotLine = "记得按时吃饭，歇一会儿再出发";
  } else if (mins >= 810 && mins < 1050) {
    greet = "下午好";
    daypart = "day";
    slotLine = "阳光正好，把手头的事稳步收尾";
  } else if (mins >= 1050 && mins < 1290) {
    greet = "晚上好";
    daypart = "dusk";
    slotLine = "晚风安静，梳理今天的收获与疑问";
  } else {
    greet = "夜深了";
    daypart = "night";
    slotLine = "早点休息，明天继续";
  }

  let chip = "";
  let line = "";
  let isTerm = false;

  // 1. 优先匹配传统节日、校园重要节点与新疆特色节日
  const fest = SPECIAL_FESTIVALS[ymd];
  if (fest) {
    chip = fest[0];
    line = fest[1];
    isTerm = true;
  } else if (month === 3 && day === 21) {
    chip = "诺鲁孜节";
    line = "迎春纳福，愿春风吹暖天山与申城校园";
    isTerm = true;
  } else if (month === 1 && day <= 3) {
    chip = "元旦";
    line = "一元复始，祝新的一年平安顺遂、学业进步";
    isTerm = true;
  } else if (month === 3 && day === 8) {
    chip = "妇女节";
    line = "致敬每一位温暖而坚韧的老师与女生";
    isTerm = true;
  } else if (month === 5 && day === 4) {
    chip = "青年节";
    line = "不负韶华，愿金中少年永远热忱向上";
    isTerm = true;
  } else if (month === 5 && day >= 1 && day <= 5) {
    chip = "劳动节";
    line = "致敬每一份辛勤付出，假期注意安全";
    isTerm = true;
  } else if (month === 6 && day >= 7 && day <= 9) {
    chip = "高考加油";
    line = "落笔生花，祝高三学长学姐金榜题名";
    isTerm = true;
  } else if (month === 9 && day === 10) {
    chip = "教师节";
    line = "桃李不言，祝敬爱的老师们节日快乐";
    isTerm = true;
  } else if (month === 9 && day >= 1 && day <= 7) {
    chip = "开学季";
    line = "新学期启程，欢迎回到金山中学校园";
    isTerm = true;
  } else if (month === 10 && day >= 1 && day <= 7) {
    chip = "国庆节";
    line = "山河锦绣，盛世华诞，假期注意安全";
    isTerm = true;
  } else if (month === 1 && day >= 10 && day <= 22) {
    chip = "期末季";
    line = "稳住节奏，认真复盘每一科";
    isTerm = true;
  }

  // 2. 节气当天及后 2 天突出显示节气
  if (!line) {
    const todayUtc = Date.UTC(year, month - 1, day);
    for (let i = 0; i < 24; i++) {
      const st = getSolarTermDate(year, i);
      const diff = Math.round((todayUtc - Date.UTC(year, st.month - 1, st.day)) / 86400000);
      if (diff >= 0 && diff <= 2) {
        chip = st.name;
        line = st.line;
        isTerm = true;
        break;
      }
    }
  }

  // 普通日子按季节轮换短句
  const seasonKey =
    month >= 3 && month <= 5
      ? "spring"
      : month >= 6 && month <= 8
        ? "summer"
        : month >= 9 && month <= 11
          ? "autumn"
          : "winter";
  if (!line) {
    const pool = SEASON_LINES[seasonKey];
    line = pool[(month * 31 + day) % pool.length];
  }
  const seasonLabel = { spring: "春日", summer: "夏日", autumn: "秋日", winter: "冬日" }[seasonKey];

  const timeGreet = greet;
  const festGreet = chip ? FESTIVAL_GREETINGS[chip] || "" : "";
  if (festGreet) greet = festGreet;

  return {
    greet,
    timeGreet,
    isFestival: Boolean(festGreet),
    daypart,
    slotLine,
    chip: chip || seasonLabel,
    line,
    isTerm,
  };
}

function updateThemeButtons() {
  $$('[data-action^="set-theme:"]').forEach((el) => {
    const id = el.dataset.action.split(":")[1];
    const active = !document.documentElement.hasAttribute("data-silk") && currentTheme === id;
    el.classList.toggle("active", active);
    el.setAttribute("aria-checked", String(active));
  });
  FEATURE_SWITCHES.forEach((s) => {
    const on = Boolean(s.get());
    $$(`[data-action="${s.action}"]`).forEach((el) => {
      el.classList.toggle("is-on", on);
      el.setAttribute("aria-checked", String(on));
      const st = el.querySelector(".switch-state-text");
      if (st) st.textContent = on ? s.onText : s.offText;
    });
  });
  syncGlassSlider();
  if ($(".silk-choices")) syncBackdropButtons();
  const fsSummary = $("#feature-switches-summary");
  if (fsSummary) fsSummary.textContent = featureSwitchesSummaryText();
  const descBox = $("#theme-desc-box");
  if (descBox) descBox.innerHTML = themeIntroHtml(currentTheme);
}

function themeIntroHtml(themeId) {
  const t = THEME_PRESETS.find((x) => x.id === themeId) || THEME_PRESETS[0];
  return `<div class="theme-desc-title">${esc(t.introTitle || t.name)}</div><p class="theme-desc-text">${esc(t.intro || "")}</p>`;
}
function themeSwatches() {
  return `<div class="theme-grid" role="radiogroup" aria-label="主题颜色">
    ${THEME_PRESETS.map(
      (t) => `<button type="button" class="theme-swatch${currentTheme === t.id ? " active" : ""}" role="radio" aria-checked="${currentTheme === t.id}" data-action="set-theme:${t.id}">
        <span class="swatch-dots" aria-hidden="true">
          <i class="swatch-dot" style="background:${t.light};"></i>
          <i class="swatch-dot swatch-dot-sub" style="background:${t.dark};"></i>
        </span>
        <span class="swatch-meta">
          <b>${t.name}</b>
          <small>${t.desc}</small>
        </span>
        <span class="swatch-check" aria-hidden="true">${icon("check")}</span>
      </button>`,
    ).join("")}
  </div>`;
}

function getSavedModePref() {
  try {
    return localStorage.getItem(MODE_KEY) === "dark" ? "dark" : "light";
  } catch (e) {}
  return "light";
}

function syncThemeToParent() {
  if (parent !== window) {
    parent.postMessage({ mode: currentMode }, location.origin);
  }
}

function commitModeDom(mode, persist) {
  currentMode = mode === "dark" ? "dark" : "light";
  const html = document.documentElement;
  html.setAttribute("data-mode", currentMode);
  const cs = document.querySelector('meta[name="color-scheme"]');
  if (cs) cs.setAttribute("content", currentMode === "dark" ? "dark only" : "light only");
  const tc = document.querySelector('meta[name="theme-color"]');
  if (tc) {
    tc.setAttribute("content", currentMode === "dark" ? "#121012" : "#F6F4F4");
  }
  if (persist) {
    try {
      if (currentMode === "light") localStorage.removeItem(MODE_KEY);
      else localStorage.setItem(MODE_KEY, "dark");
    } catch (e) {}
  }
  updateModeButtons();
  syncThemeToParent();
}

function applyModePref(mode, opts = {}) {
  const nextMode = mode === "dark" ? "dark" : "light";
  const persist = opts.persist !== false;
  const notify = Boolean(opts.notify);

  const changedVisual = nextMode !== currentMode;

  const done = () => {
    if (notify) {
      toast(nextMode === "dark" ? "已切换至深色模式" : "已切换至浅色模式");
    }
  };

  if (changedVisual && notify) pomeMotion.theme();
  commitModeDom(nextMode, persist);
  done();
}

function toggleMode() {
  const next = currentMode === "dark" ? "light" : "dark";
  applyModePref(next, { notify: true, persist: true });
}

function modeIcon() {
  return currentMode === "dark" ? icon("sun") : icon("moon");
}

function modeLabel() {
  return currentMode === "dark" ? "切换为浅色模式" : "切换为深色模式";
}

function modeSegmented(compact = false) {
  const items = [
    ["light", "sun", "浅色"],
    ["dark", "moon", "深色"],
  ];
  return `<div class="mode-segmented${compact ? " is-compact" : ""}" role="radiogroup" aria-label="外观模式">
    ${items
      .map(
        ([k, ic, text]) =>
          `<button type="button" class="mode-seg-btn${currentMode === k ? " active" : ""}" role="radio" aria-checked="${currentMode === k}" data-action="set-mode:${k}" title="切换为${text}模式">${icon(ic)}<span>${text}</span></button>`,
      )
      .join("")}
  </div>`;
}

function updateModeButtons() {
  $$('[data-action="mode"]').forEach((el) => {
    const isPill = el.classList.contains("mode-pill");
    const shortText = currentMode === "dark" ? "浅色模式" : "深色模式";
    el.setAttribute("aria-label", modeLabel());
    el.setAttribute("title", modeLabel());
    if (el.dataset.renderedMode !== currentMode) {
      el.dataset.renderedMode = currentMode;
      el.innerHTML = isPill
        ? `${modeIcon()}<span>${shortText}</span>`
        : modeIcon();
    }
  });
  $$('[data-action^="set-mode:"]').forEach((el) => {
    const k = el.dataset.action.split(":")[1];
    const active = currentMode === k;
    el.classList.toggle("active", active);
    el.setAttribute("aria-checked", String(active));
  });
}

/* ---------------- 文案与图标 ---------------- */
const label = {
  home: "首页",
  news: "资讯",
  notice: "通知",
  feedback: "反馈",
  tools: "填报工具",
  survey: "问卷",
  form: "填报",
  accounts: "账号管理",
  posts: "发布记录",
  scheduled: "定时发布",
  messages: "学生反馈",
  todo: "我的待办",
  profile: "个人中心",
  settings: "设置",
  weather: "天气",
  moderation: "信息管理",
  "anti-addiction": "防沉迷管控",
  "admin-chat": "管理员群聊",
};
const role = { student: "学生", teacher: "教师", admin: "管理员" };
const types = { single: "单选", multiple: "多选", short: "短答", long: "长答" };
const paths = {
  home: "M3 10 12 3l9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z",
  news: "M3 4h15v14q0 3 2 3H6q-3 0-3-3z M18 8h3v11q0 2-2 2 M7 8h7v4H7z M7 16h7",
  notice: "M4 17h16l-2-4V9a6 6 0 0 0-12 0v4z M10 20q2 2 4 0M12 3V2",
  tools: "M9 4H5v17h14V4h-4M9 2h6v4H9z M8 13l3 3 5-6",
  form: "M4 3h16v18H4z M4 9h16 M4 15h16 M10 9v12",
  survey: "M4 20h16 M6 16v-5m6 5V4m6 12V8",
  feedback: "M21 12a9 9 0 0 1-9 9H3l1.5-4A9 9 0 1 1 21 12zM8 10h8m-8 4h5",
  accounts:
    "M13 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M2 20v-1q0-5 7-5t7 5v1M17 5q5 3 0 6M18 14q4 1 4 6",
  arrow: "M9 6l6 6-6 6",
  down: "M6 9l6 6 6-6",
  back: "M15 5l-7 7 7 7",
  plus: "M12 4v16M4 12h16",
  megaphone: "M3 9h5L20 4v16L8 15H3z M8 9v6l2 6H6l-1-6M22 10v4",
  calendar:
    "M4 5h16v16H4zM8 3v4m8-4v4M4 10h16m-12 4h1m3 0h1m3 0h1m-9 3h1m3 0h1",
  key: "M14 14a6 6 0 1 0-4-4l-7 7v4h4v-3h3zM16 8h.1",
  upload: "M12 16V4m0 0-4 4m4-4 4 4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2",
  download: "M12 4v12m0 0-4-4m4 4 4-4M4 18v2a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-2",
  trash: "M3 6h18M8 6V4h8v2m-1 0v14H9V6",
  close: "M18 6 6 18M6 6l12 12",
  eye: "M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12Z M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z",
  eyeOff: "M3 3l18 18 M10.6 10.6a2 2 0 0 0 2.8 2.8 M9.9 5.2A9.8 9.8 0 0 1 12 5c6 0 9.5 7 9.5 7a17 17 0 0 1-3.1 4 M6.6 6.6A17 17 0 0 0 2.5 12s3.5 7 9.5 7a9.7 9.7 0 0 0 5.4-1.6",
  moon: "M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z",
  sun: "M12 3v2m0 14v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M3 12h2m14 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z",
  monitor: "M3 5h18v12H3z M8 21h8 M12 17v4",
  wifiOff: "M2 2l20 20 M8.5 16.5a5 5 0 0 1 7 0 M5 13a10 10 0 0 1 5.17-2.69 M14.83 10.31A10 10 0 0 1 19 13 M1.42 9a15.9 15.9 0 0 1 4.7-2.88 M10.71 5.05A16 16 0 0 1 22.58 9 M12 20h.01",
  refresh: "M21 12a9 9 0 1 1-2.64-6.36L21 8 M21 3v5h-5",
  copy: "M9 9h11v11H9z M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1",
  check: "M5 13l4 4L19 7",
  printer: "M6 9V3h12v6 M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2 M6 14h12v7H6z",
  inbox: "M4 4h16v12l-3 4H7l-3-4z M4 13h5l2 2h2l2-2h5",
  clock: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z M12 6v6l4 2",
  alert: "M12 9v4m0 4h.01 M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z",
  settings: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.604.852.997 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z",
  info: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z M12 16v-4 M12 8h.01",
  palette: "M12 3a9 9 0 1 0 0 18c1.1 0 2-.9 2-2 0-.5-.2-1-.5-1.3-.3-.4-.5-.8-.5-1.2 0-1.1.9-2 2-2h2.3A4.7 4.7 0 0 0 21 9.8C21 6 17 3 12 3Z M7.5 11.5h.01 M10.5 7.5h.01 M14.5 7.5h.01 M17 11h.01",
  sparkles: "M12 3l1.9 5.2L19 10l-5.1 1.8L12 17l-1.9-5.2L5 10l5.1-1.8L12 3Z M19 17l.9 2.1L22 20l-2.1.9L19 23l-.9-2.1L16 20l2.1-.9L19 17Z",
  shield: "M12 3l7 3v6c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6l7-3Z M9 12l2 2 4-4",
  weather: "M6.5 18h11a4 4 0 0 0 .8-7.9A5.5 5.5 0 0 0 7.6 8.4 3.8 3.8 0 0 0 6.5 18Z M12 3v1.5 M5.6 5.6l1.1 1.1 M18.4 5.6l-1.1 1.1",
  chat: "M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5Z",
};

const icon = (k) =>
  `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[k] || paths.home}"/></svg>`;

const esc = (v) =>
  String(v ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

const pad = (n) => String(n).padStart(2, "0");
function date(t, full = false) {
  const d = new Date(t * 1000 + 28800000);
  return (
    (full ? d.getUTCFullYear() + "-" : "") +
    pad(d.getUTCMonth() + 1) +
    "-" +
    pad(d.getUTCDate()) +
    " " +
    pad(d.getUTCHours()) +
    ":" +
    pad(d.getUTCMinutes())
  );
}

function todayStr() {
  const d = new Date(Date.now() + 28800000);
  return `${d.getUTCFullYear()}年${d.getUTCMonth() + 1}月${d.getUTCDate()}日 星期${"日一二三四五六"[d.getUTCDay()]}`;
}

function formatSize(bytes) {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function fileExtLabel(name, mime) {
  const m = String(mime || "").toLowerCase();
  if (m === "image/jpeg" || m === "image/png" || m === "image/webp") return "IMG";
  if (m === "video/mp4") return "MP4";
  if (m === "application/pdf") return "PDF";
  const parts = String(name || "").split(".");
  if (parts.length > 1) return parts.pop().slice(0, 4).toUpperCase();
  return "FILE";
}

function guessMime(file) {
  const ext = String(file.name || "").split(".").pop().toLowerCase();
  if (ext === "pdf") return "application/pdf";
  if (ext === "csv") return "text/csv";
  if (file.type && file.type !== "application/octet-stream") return file.type;
  const map = {
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    png: "image/png",
    webp: "image/webp",
    mp4: "video/mp4",
    txt: "text/plain",
    doc: "application/msword",
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    xls: "application/vnd.ms-excel",
    xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ppt: "application/vnd.ms-powerpoint",
    pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    zip: "application/zip",
  };
  return map[ext] || "application/octet-stream";
}

/* ---------------- 全局状态与 API ---------------- */
let me = null,
  demo = false,
  counts = {},
  toastTimer = null,
  revision = 0,
  current = null,
  loadMore = null,
  loadedResults = [],
  groups = [],
  selected = new Set(),
  audRev = 0,
  searchRev = 0,
  stagedFiles = [], // { file, dataUrl, id }
  editingPost = null,
  editingSchedule = null,
  removedMediaIds = new Set(),
  accountIds = new Set(),
  accountUserMap = new Map(),
  credentials = [],
  accOffset = 0,
  accRev = 0;

const safeInitial = (n) => esc((String(n || "?").trim() || "?")[0]);

function csvSafe(v) {
  let s = String(v ?? "");
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return `"${s.replaceAll('"', '""')}"`;
}

function safeFileName(s) {
  return String(s || "导出")
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, "_")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60) || "导出";
}

function toBeijingInputValue(ts) {
  if (!ts) return "";
  const d = new Date(ts * 1000 + 28800000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

function parseBeijingDeadline(raw, label = "截止时间") {
  const s = String(raw || "").trim();
  if (!s) return null;
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) throw Error(`${label}格式有误`);
  const [, yy, mo, dd, hh, mi, ss] = m;
  const y = Number(yy),
    month = Number(mo),
    day = Number(dd),
    hour = Number(hh),
    minute = Number(mi),
    second = Number(ss || "0");
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) {
    throw Error(`${label}日期或时间无效`);
  }
  const iso = `${yy}-${mo}-${dd}T${hh}:${mi}:${ss || "00"}+08:00`;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) throw Error(`${label}格式有误`);
  const check = new Date(ms + 28800000);
  if (
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() + 1 !== month ||
    check.getUTCDate() !== day ||
    check.getUTCHours() !== hour ||
    check.getUTCMinutes() !== minute
  ) {
    throw Error("截止时间日期不存在，请重新选择");
  }
  return Math.floor(ms / 1000);
}

function presetDeadlineValue(preset) {
  const nowSec = Math.floor(Date.now() / 1000);
  const bj = new Date(nowSec * 1000 + 28800000);
  if (preset === "clear") return "";
  if (preset === "24h") return toBeijingInputValue(nowSec + 86400);
  if (preset === "3d") return toBeijingInputValue(nowSec + 3 * 86400);
  if (preset === "tomorrow20") {
    const t = new Date(Date.UTC(bj.getUTCFullYear(), bj.getUTCMonth(), bj.getUTCDate() + 1, 20, 0, 0));
    return toBeijingInputValue(Math.floor(t.getTime() / 1000) - 28800);
  }
  if (preset === "friday18") {
    const wd = bj.getUTCDay();
    let add = (5 - wd + 7) % 7;
    if (add === 0 && bj.getUTCHours() >= 18) add = 7;
    const t = new Date(Date.UTC(bj.getUTCFullYear(), bj.getUTCMonth(), bj.getUTCDate() + add, 18, 0, 0));
    return toBeijingInputValue(Math.floor(t.getTime() / 1000) - 28800);
  }
  return "";
}

const pwdField = (labelText, name, attrs) =>
  `<label>${labelText}<div class="pwd-wrap"><input type="password" name="${name}" ${attrs}><button type="button" class="pwd-toggle" data-action="toggle-pwd" aria-label="显示密码" aria-pressed="false">${icon("eye")}</button></div></label>`;

const student = () => me && me.role === "student";
const perms = () => (me && me.perms) || {};
const canPublishNews = () =>
  Boolean(
    me &&
      (me.role === "admin" ||
        (perms().publish_news !== undefined
          ? perms().publish_news
          : (!student() && perms().publish !== false) || (student() && perms().publish))),
  );
const canPublishNotice = () =>
  Boolean(
    me &&
      (me.role === "admin" ||
        (perms().publish_notice !== undefined
          ? perms().publish_notice
          : (!student() && perms().publish !== false) || (student() && perms().publish))),
  );
const canPublishForm = () =>
  Boolean(
    me &&
      (me.role === "admin" ||
        (perms().publish_form !== undefined
          ? perms().publish_form
          : (!student() && perms().publish !== false) || (student() && perms().publish))),
  );
const canPublish = () =>
  Boolean(canPublishNews() || canPublishNotice() || canPublishForm());
const canPublishCalendar = () =>
  Boolean(me && (me.role === "admin" || perms().publish_calendar));
const canReplyFeedback = () =>
  Boolean(
    me &&
      (me.role === "admin" ||
        (!student() && perms().reply_feedback !== false) ||
        perms().reply_feedback),
  );
const canManage = () =>
  Boolean(me && (me.role === "admin" || me.manager || perms().manage_accounts));
const canModerate = () => Boolean(me && (me.role === "admin" || perms().moderate));
const canAntiAddiction = () =>
  Boolean(me && (me.role === "admin" || perms().anti_addiction));
const canViewSummary = () => Boolean(me && (me.role === "admin" || (!student() && perms().view_summary !== false) || perms().view_summary));
const canNotifyIndividual = () => Boolean(me && (me.role === "admin" || (!student() && perms().notify_individual !== false) || perms().notify_individual));
const canPublishKind = (kind) => {
  if (!me) return false;
  if (me.role === "admin") return true;
  if (kind === "news") return canPublishNews();
  if (kind === "notice") return canPublishNotice();
  if (kind === "form" || kind === "survey") return canPublishForm();
  if (kind === "feedback") return canNotifyIndividual() || canReplyFeedback();
  return false;
};
const publishScope = () => {
  if (!me || me.role === "admin") return "all";
  return perms().publish_scope || (me.room ? "class" : me.grade ? "grade" : "all");
};

const DEPARTMENTS = [
  { id: "", name: "无", titles: [] },
  {
    id: "新疆籍学生自管会",
    name: "新疆籍学生自管会",
    titles: ["无", "主席", "副主席", "部长", "副部长"],
  },
  {
    id: "民族教育管理办公室",
    name: "民族教育管理办公室",
    titles: ["民族教育管理办公室主任", "民族教育管理办公室副主任", "内派教师", "班主任"],
  },
];
let editingAccountId = null;
let accTab = "create";
let modKind = "all";
let modStatus = "all";
let modOffset = 0;
let aaDays = 7;
let aaConfig = null;
let usageHeartbeatTimer = null;
let usageHeartbeatRev = 0;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
let lastLightboxTrigger = null;
let slowNetCount = 0;
let isFlushingQueue = false;
let resultFilter = "all";
let accountStatusFilter = "all";
let accountRoleFilter = "all";
let loadedAccountsCache = [];
let loadedAccountsTotal = 0;
let csvPreviewRows = null;
let csvPreviewErrors = 0;
let draftTimer = null;

const btn = (action, title, cls = "", extra = "") =>
  `<button type="button" class="${cls}" data-action="${action}"${extra ? " " + extra : ""}>${title}</button>`;
const empty = (t, sub = "") =>
  `<div class="empty">${icon("inbox")}<b>${t}</b>${sub ? `<small>${sub}</small>` : ""}</div>`;
const skeletonRows = (n = 4) =>
  Array.from({ length: n })
    .map(
      () =>
        `<div class="skeleton-row" aria-hidden="true"><span class="sk sk-pill"></span><div class="sk-lines"><span class="sk sk-title"></span><span class="sk sk-sub"></span></div><span class="sk sk-state"></span></div>`,
    )
    .join("");
const skeletonCardHtml = (lines = 5) =>
  `<section class="card card-flush">${skeletonRows(lines)}</section>`;

async function copyText(text, okMsg = "已复制到剪贴板") {
  const s = String(text ?? "");
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(s);
      toast(okMsg);
      return true;
    }
  } catch (e) {}
  try {
    const ta = document.createElement("textarea");
    ta.value = s;
    ta.style.cssText = "position:fixed;left:-9999px;top:0;opacity:0;";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    if (ok) {
      toast(okMsg);
      return true;
    }
  } catch (e) {}
  toast("复制失败，请手动选择复制");
  return false;
}

/* ---------------- 草稿自动暂存 & 离线待发队列 (sessionStorage，按用户隔离) ---------------- */
function userStoragePrefix(type) {
  return me ? `hly_${type}_${me.id}` : `hly_${type}_anon`;
}

const API_CACHE_PREFIX = "hly_api_cache_v1_";
const API_CACHE_MAX = 60;

function isCacheableApiPath(path) {
  return (
    path === "home" ||
    path.startsWith("posts") ||
    path.startsWith("messages") ||
    path.startsWith("calendar") ||
    path === "teachers" ||
    path === "groups"
  );
}

function loadUserApiCache() {
  if (!me || !me.id) return {};
  try {
    const raw = localStorage.getItem(API_CACHE_PREFIX + me.id);
    const obj = raw ? JSON.parse(raw) : {};
    return obj && typeof obj === "object" ? obj : {};
  } catch (e) {
    return {};
  }
}

function readApiCache(path) {
  const store = loadUserApiCache();
  const entry = store[path];
  return entry && typeof entry === "object" ? entry : null;
}

function writeApiCache(path, etag, data) {
  if (!me || !me.id || !etag) return;
  try {
    const store = loadUserApiCache();
    store[path] = { etag, at: Date.now(), data };
    const keys = Object.keys(store);
    if (keys.length > API_CACHE_MAX) {
      keys
        .sort((a, b) => (store[a]?.at || 0) - (store[b]?.at || 0))
        .slice(0, keys.length - API_CACHE_MAX)
        .forEach((k) => delete store[k]);
    }
    localStorage.setItem(API_CACHE_PREFIX + me.id, JSON.stringify(store));
  } catch (e) {}
}

function clearApiCache() {
  try {
    const rm = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(API_CACHE_PREFIX)) rm.push(k);
    }
    rm.forEach((k) => localStorage.removeItem(k));
  } catch (e) {}
}

function clearUserSessionData() {
  PomeTimer.route("", toast);
  clearApiCache();
  try {
    const uid = me ? me.id : null;
    const rm = [];
    for (let i = 0; i < sessionStorage.length; i++) {
      const k = sessionStorage.key(i);
      if (!k) continue;
      if (
        k.startsWith("hly_draft_") ||
        k.startsWith("hly_queue_") ||
        (uid && k.includes(`_${uid}`))
      ) {
        rm.push(k);
      }
    }
    rm.forEach((k) => sessionStorage.removeItem(k));
  } catch (e) {}
}

function saveDraft(scope, payload) {
  if (!me) return;
  try {
    sessionStorage.setItem(
      `${userStoragePrefix("draft")}_${scope}`,
      JSON.stringify({ at: Date.now(), data: payload }),
    );
  } catch (e) {}
}

function loadDraft(scope) {
  if (!me) return null;
  try {
    const raw = sessionStorage.getItem(`${userStoragePrefix("draft")}_${scope}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.data) return null;
    return parsed;
  } catch (e) {
    return null;
  }
}

function clearDraft(scope) {
  if (!me) return;
  if ($("form[data-draft-scope]")?.dataset.draftScope === scope) clearTimeout(draftTimer);
  try {
    sessionStorage.removeItem(`${userStoragePrefix("draft")}_${scope}`);
  } catch (e) {}
}

function formatDraftTime(ts) {
  const d = new Date(ts + 28800000);
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

function getRetryQueue() {
  if (!me) return [];
  try {
    const raw = sessionStorage.getItem(userStoragePrefix("queue"));
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch (e) {
    return [];
  }
}

function setRetryQueue(arr) {
  if (!me) return;
  try {
    if (!arr.length) sessionStorage.removeItem(userStoragePrefix("queue"));
    else sessionStorage.setItem(userStoragePrefix("queue"), JSON.stringify(arr));
  } catch (e) {}
  updateNetBar();
}

function enqueueRetry(item) {
  const q = getRetryQueue();
  const dedupeIdx = q.findIndex(
    (x) => x.path === item.path && x.method === item.method,
  );
  const entry = {
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    at: Date.now(),
    ...item,
  };
  if (dedupeIdx >= 0 && item.path === "messages") {
    throw Error("已有一条反馈待发送，本次内容保留在草稿中");
  }
  if (dedupeIdx >= 0) q[dedupeIdx] = entry;
  else q.push(entry);
  setRetryQueue(q);
}

function updateNetBar() {
  const bar = $("#net-bar");
  if (!bar) return;
  const offline = navigator.onLine === false;
  const queue = me ? getRetryQueue() : [];
  if (!offline && slowNetCount <= 0 && queue.length === 0) {
    bar.hidden = true;
    bar.innerHTML = "";
    return;
  }
  bar.hidden = false;
  if (offline) {
    bar.className = "net-bar is-offline";
    bar.innerHTML = `${icon("wifiOff")}<span>当前处于离线状态（校园网未连接）${queue.length ? ` · 已有 <b>${queue.length}</b> 项待发内容暂存` : " · 填写内容会自动保存为草稿"}</span>`;
  } else if (queue.length > 0) {
    bar.className = "net-bar is-queue";
    bar.innerHTML = `${icon("clock")}<span>网络已连接 · 有 <b>${queue.length}</b> 项待重试操作</span><span class="space"></span>${btn("retry-queue", `${icon("refresh")}<span>${isFlushingQueue ? "重试中…" : "立即重试"}</span>`, "net-bar-btn", isFlushingQueue ? "disabled" : "")}${btn("clear-queue", "清空", "net-bar-btn is-muted")}`;
  } else {
    bar.className = "net-bar is-slow";
    bar.innerHTML = `${icon("clock")}<span>校园网响应较慢，正在努力加载…</span>`;
  }
}

async function flushRetryQueue(silent = false) {
  if (!me || isFlushingQueue || navigator.onLine === false) return;
  const queue = getRetryQueue();
  if (!queue.length) return;
  const owner = me;
  isFlushingQueue = true;
  updateNetBar();
  const completed = new Set();
  let okCount = 0;
  for (const item of queue) {
    if (owner !== me) break;
    try {
      await api(item.path, item.body, item.method || "POST", { skipNetQueue: true });
      okCount++;
      completed.add(item.id);
    } catch (e) {
      if (e.status === 429) {
        toast(e.message);
      } else if (!e.isNetwork && !(e.status >= 502)) {
        completed.add(item.id);
        // 业务错误 (409/422 等) 不再无限重试，提示用户
        toast(`待发「${item.label || "操作"}」未成功：${e.message}`);
      }
    }
  }
  isFlushingQueue = false;
  if (owner !== me) return;
  const remaining = getRetryQueue().filter((item) => !completed.has(item.id));
  setRetryQueue(remaining);
  if (okCount > 0) {
    toast(`已自动补发 ${okCount} 项暂存操作`);
    if (remaining.length === 0) render().catch(() => {});
  } else if (!silent && remaining.length > 0) {
    toast(`仍有 ${remaining.length} 项待发，请检查网络连接`);
  }
}

function toast(s) {
  const el = $("#toast");
  if (!el) return;
  el.textContent = s;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    if ($("#toast")) $("#toast").textContent = "";
  }, 3600);
}

function uploadMediaWithProgress(file, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/media", true);
    xhr.setRequestHeader("X-HLY", "1");
    xhr.setRequestHeader("Content-Type", guessMime(file));
    xhr.timeout = 120000;
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && typeof onProgress === "function") {
        onProgress(Math.min(99, Math.round((e.loaded / e.total) * 100)));
      }
    };
    xhr.onload = () => {
      let json = { detail: "服务器暂时无法响应" };
      try {
        json = JSON.parse(xhr.responseText || "{}");
      } catch (e) {}
      if (xhr.status >= 200 && xhr.status < 300) {
        if (typeof onProgress === "function") onProgress(100);
        resolve(json);
      } else {
        if (xhr.status === 401) {
          handleSessionExpired(json.detail || "登录已失效，请重新登录");
        }
        const err = Error(json.detail || "上传失败");
        err.status = xhr.status;
        reject(err);
      }
    };
    xhr.onerror = () => {
      const err = Error("网络连接中断，请稍后重试");
      err.isNetwork = true;
      reject(err);
    };
    xhr.ontimeout = () => {
      const err = Error("上传超时，请检查校园网信号");
      err.isNetwork = true;
      reject(err);
    };
    xhr.send(file);
  });
}

async function api(path, data, method, opts = {}) {
  const isFile = data instanceof File;
  if (isFile) {
    return uploadMediaWithProgress(data, opts.onProgress);
  }
  const httpMethod = (
    method || (data !== undefined && data !== null ? "POST" : "GET")
  ).toUpperCase();
  const cacheable =
    httpMethod === "GET" && Boolean(me && me.id) && isCacheableApiPath(path);
  const cached = cacheable ? readApiCache(path) : null;
  const headers = { "X-HLY": "1" };
  if (data !== undefined && data !== null) {
    headers["Content-Type"] = "application/json";
  }
  if (cached && cached.etag && !opts.skipCache) {
    headers["If-None-Match"] = cached.etag;
  }
  let slowMarked = false;
  const slowTimer = setTimeout(() => {
    slowMarked = true;
    slowNetCount++;
    updateNetBar();
  }, 2200);
  let res;
  try {
    res = await fetch("/api/" + path, {
      method: httpMethod,
      headers,
      body:
        data !== undefined && data !== null ? JSON.stringify(data) : undefined,
    });
  } catch (e) {
    clearTimeout(slowTimer);
    if (slowMarked && slowNetCount > 0) {
      slowNetCount = Math.max(0, slowNetCount - 1);
    }
    updateNetBar();
    if (cacheable && cached && cached.data !== undefined) {
      return JSON.parse(JSON.stringify(cached.data));
    }
    const err = Error(
      navigator.onLine === false
        ? "当前离线，请连接校园网后重试"
        : "网络连接失败，请稍后重试",
    );
    err.isNetwork = true;
    throw err;
  }
  clearTimeout(slowTimer);
  if (slowMarked && slowNetCount > 0) slowNetCount = Math.max(0, slowNetCount - 1);
  updateNetBar();

  if (res.status === 304) {
    if (cached && cached.data !== undefined) {
      return JSON.parse(JSON.stringify(cached.data));
    }
    if (!opts.skipCache) {
      return api(path, data, method, { ...opts, skipCache: true });
    }
  }

  const json = await res.json().catch(() => ({ detail: "服务器暂时无法响应" }));
  if (!res.ok) {
    if (res.status === 401 && path !== "login" && path !== "me") {
      handleSessionExpired(json.detail || "登录已失效，请重新登录");
    }
    const err = Error(json.detail || "操作失败");
    err.status = res.status;
    throw err;
  }
  if (cacheable) {
    const etag = res.headers.get("etag");
    if (etag) writeApiCache(path, etag, json);
  }
  return json;
}

/* ---------------- 导航历史栈 ---------------- */
let navHistory = [],
  currentRoute = "",
  isGoingBack = false;

function resetNavHistory() {
  navHistory = [];
  currentRoute = "";
  isGoingBack = false;
}

function go(page) {
  if (location.hash === "#" + page) render();
  else location.hash = page;
}

const TOP_LEVEL_PAGES = new Set([
  "home",
  "news",
  "notice",
  "tools",
  "feedback",
  "weather",
  "moderation",
  "admin-chat",
  "accounts",
  "anti-addiction",
  "settings",
]);

function resolveTopLevelPage(fallback = "home") {
  if (!me) return "login";
  const raw = String(fallback || "home").trim().replace(/^#/, "");
  const parts = raw.split("/").filter(Boolean);
  let head = parts[0] || "home";
  if ((head === "detail" || head === "message") && parts[2]) {
    head = parts[2];
  }
  if (head === "daily" || head === "calendar" || head === "countdown") {
    head = "weather";
  }
  if (head === "accounts" && !canManage()) return "home";
  if (head === "moderation" && !canModerate()) return "home";
  if (head === "anti-addiction" && !canAntiAddiction()) return "home";
  if (head === "admin-chat" && me.role !== "admin") return "home";
  return TOP_LEVEL_PAGES.has(head) ? head : "home";
}

function goBack(fallback = "home") {
  const target = resolveTopLevelPage(fallback);
  navHistory = [];
  isGoingBack = true;
  go(target);
}

/* ---------------- 页面骨架 (持久化侧栏/顶栏/底栏，切页仅更新内容区，避免闪烁与重排) ---------------- */
function syncNavActive(tab) {
  let navChanged = false;
  for (const nav of $$(".side-nav, .bottom-nav")) {
    const next = Array.from(nav.children).find(el => (el.dataset.navKey || el.dataset.bnavKey) === tab);
    const old = nav.querySelector("[aria-current=page]");
    if (next === old) continue;
    navChanged = true;
    pomeMotion.moveCapsule(old, next);
    if (old) {
      old.classList.remove("active", "slide-lens");
      old.removeAttribute("aria-current");
    }
    if (next) {
      next.classList.add("active");
      next.setAttribute("aria-current", "page");
    }
  }
  const sidePill = document.querySelector(".side-nav .side-liquid-pill");
  if (navChanged || !sidePill || sidePill.style.opacity === "0") {
    pomeMotion.syncSidePill(navChanged);
  }
}

function syncNavBadges() {
  const existingShell = root.querySelector(".shell");
  if (!existingShell || !me) return;
  const badges = student()
    ? {
        notice: counts.notices,
        feedback: counts.feedback,
        tools: counts.pending,
      }
    : {
        notice: counts.notices,
        feedback: counts.pending,
      };
  ["home", "news", "notice", "tools", "feedback"].forEach((k) => {
    const countVal = badges[k] ? (badges[k] > 99 ? "99+" : String(badges[k])) : "";
    const sBtn = existingShell.querySelector(`.side-nav [data-nav-key="${k}"]`);
    if (sBtn) {
      let badge = sBtn.querySelector(".nav-badge");
      if (countVal) {
        if (!badge) {
          badge = document.createElement("span");
          badge.className = "nav-badge";
          sBtn.appendChild(badge);
        }
        if (badge.textContent !== countVal) badge.textContent = countVal;
      } else if (badge) {
        badge.remove();
      }
    }
    const bBtn = existingShell.querySelector(`.bottom-nav [data-bnav-key="${k}"]`);
    if (bBtn) {
      let dot = bBtn.querySelector(".dot");
      if (countVal) {
        if (!dot) {
          dot = document.createElement("i");
          dot.className = "dot";
          dot.setAttribute("aria-label", "有未读");
          bBtn.appendChild(dot);
        }
      } else if (dot) {
        dot.remove();
      }
    }
  });
}

function shell(tab, body, opts = {}) {
  const back = opts.back || null;
  const titleText = opts.title || (tab ? label[tab] : "石榴云");
  const isHome = tab === "home" && !back;
  const badges = student()
    ? {
        notice: counts.notices,
        feedback: counts.feedback,
        tools: counts.pending,
      }
    : {
        notice: counts.notices,
        feedback: counts.pending,
      };

  const shortLabel = {
    home: "首页",
    news: "资讯",
    notice: "通知",
    tools: "填报",
    feedback: "反馈",
    accounts: "账号",
  };
  const navKeys = ["home", "news", "notice", "tools", "feedback"];
  const shellKey = `${me.username}|${me.role}|${canManage() ? 1 : 0}|${canModerate() ? 1 : 0}|${canAntiAddiction() ? 1 : 0}|${canPublishNews() ? 1 : 0}${canPublishNotice() ? 1 : 0}${canPublishForm() ? 1 : 0}${canNotifyIndividual() ? 1 : 0}|${demo ? 1 : 0}`;
  const existingShell = root.querySelector(".shell");

  if (existingShell && existingShell.dataset.shellKey === shellKey) {
    existingShell.classList.toggle("is-chat-mode", tab === "admin-chat");
    syncNavActive(tab);
    syncNavBadges();

    const tb = existingShell.querySelector(".topbar");
    if (tb) {
      tb.classList.toggle("is-home", isHome);
      tb.classList.toggle("is-back", Boolean(back));
      const mBrand = tb.querySelector(".mobile-brand");
      if (mBrand) {
        let span = mBrand.querySelector("span");
        if (isHome && !span) {
          span = document.createElement("span");
          span.textContent = "石榴云";
          mBrand.appendChild(span);
        } else if (!isHome && span) {
          span.remove();
        }
      }
      let backBtn = tb.querySelector(".back-btn");
      if (back) {
        if (!backBtn) {
          backBtn = document.createElement("button");
          backBtn.type = "button";
          backBtn.className = "back-btn";
          backBtn.innerHTML = `${icon("back")}<span>返回</span>`;
          const titleEl = tb.querySelector(".topbar-title");
          tb.insertBefore(backBtn, titleEl || null);
        }
        backBtn.setAttribute("data-action", "back:" + back);
      } else if (backBtn) {
        backBtn.remove();
      }
      const titleB = tb.querySelector(".topbar-title b");
      if (titleB && titleB.textContent !== titleText) {
        titleB.textContent = titleText;
      }
    }

    const sheet = existingShell.querySelector(".sheet");
    let prevRoute = "";
    if (sheet) {
      sheet.classList.toggle("is-chat-sheet", tab === "admin-chat");
      const inner = sheet.querySelector(".sheet-inner");
      if (inner) {
        prevRoute = inner.dataset.route || "";
        pomeMotion.page(inner, body, currentRoute);
      }
    }
    if (window.scrollY > 0 && prevRoute.split("/")[0] !== currentRoute.split("/")[0]) {
      window.scrollTo(0, 0);
    }
    updateModeButtons();
    updateTopbarScroll();
    updateNetBar();
    syncChoicePills();
    return;
  }

  const sideNav = navKeys
    .map((k) =>
      btn(
        "go:" + k,
        `${icon(k)}<span class="nav-label-full">${label[k]}</span><span class="nav-label-short">${shortLabel[k]}</span>${badges[k] ? `<span class="nav-badge">${badges[k] > 99 ? "99+" : badges[k]}</span>` : ""}`,
        "nav-btn" + (tab === k ? " active" : ""),
        `data-nav-key="${k}"${tab === k ? ' aria-current="page"' : ""}`,
      ),
    )
    .join("");

  const extraSideNav =
    btn(
      "go:weather",
      `${icon("weather")}<span class="nav-label-full">日常</span><span class="nav-label-short">日常</span>`,
      "nav-btn" + (["weather", "daily", "calendar", "countdown"].includes(tab) ? " active" : ""),
      `data-nav-key="weather"${["weather", "daily", "calendar", "countdown"].includes(tab) ? ' aria-current="page"' : ""}`,
    ) +
    (canModerate()
      ? btn(
          "go:moderation",
          `${icon("shield")}<span class="nav-label-full">信息管理</span><span class="nav-label-short">审核</span>`,
          "nav-btn" + (tab === "moderation" ? " active" : ""),
          `data-nav-key="moderation"${tab === "moderation" ? ' aria-current="page"' : ""}`,
        )
      : "") +
    (me.role === "admin"
      ? btn(
          "go:admin-chat",
          `${icon("chat")}<span class="nav-label-full">管理员群聊</span><span class="nav-label-short">群聊</span>`,
          "nav-btn" + (tab === "admin-chat" ? " active" : ""),
          `data-nav-key="admin-chat"${tab === "admin-chat" ? ' aria-current="page"' : ""}`,
        )
      : "") +
    (canManage()
      ? btn(
          "go:accounts",
          `${icon("accounts")}<span class="nav-label-full">账号管理</span><span class="nav-label-short">${shortLabel.accounts}</span>`,
          "nav-btn" + (tab === "accounts" ? " active" : ""),
          `data-nav-key="accounts"${tab === "accounts" ? ' aria-current="page"' : ""}`,
        )
      : "") +
    (canAntiAddiction()
      ? btn(
          "go:anti-addiction",
          `${icon("clock")}<span class="nav-label-full">防沉迷</span><span class="nav-label-short">防沉迷</span>`,
          "nav-btn" + (tab === "anti-addiction" ? " active" : ""),
          `data-nav-key="anti-addiction"${tab === "anti-addiction" ? ' aria-current="page"' : ""}`,
        )
      : "");

  const bottomNav = navKeys
    .map((k) =>
      btn(
        "go:" + k,
        `${icon(k)}<span>${shortLabel[k]}</span>${badges[k] ? '<i class="dot" aria-label="有未读"></i>' : ""}`,
        "bnav-btn" + (tab === k ? " active" : ""),
        `data-bnav-key="${k}"${tab === k ? ' aria-current="page"' : ""}`,
      ),
    )
    .join("");

  root.innerHTML = `
  <div class="shell${tab === "admin-chat" ? " is-chat-mode" : ""}" data-shell-key="${esc(shellKey)}">
    <aside class="sidebar" aria-label="主导航">
      <div class="brand sidebar-brand">
        <img class="brand-emblem" src="/static/emblem.png" alt="上海市金山中学校徽" decoding="async" />
        <div class="brand-meta">
          <span>石榴云</span>
          <small>上海市金山中学</small>
        </div>
      </div>

      <nav class="side-nav" aria-label="功能菜单">
        ${sideNav}
        ${extraSideNav}
        ${btn(
          "go:settings",
          `${icon("settings")}<span class="nav-label-full">设置</span><span class="nav-label-short">设置</span>`,
          "nav-btn nav-btn-subtle" + (tab === "settings" ? " active" : ""),
          `data-nav-key="settings"${tab === "settings" ? ' aria-current="page"' : ""}`,
        )}
      </nav>

      ${btn(
        "go:profile",
        `<span class="avatar">${safeInitial(me.name)}</span>
         <span class="sidebar-profile-meta">
           <b>${esc(me.name)}</b>
           <small>${role[me.role]} · ${esc(me.grade + me.room) || "全校范围"}</small>
         </span>`,
        "sidebar-profile",
        `title="个人中心 · ${esc(me.name)}" aria-label="个人中心"`,
      )}
    </aside>

    <div class="workspace">
      <header class="topbar${isHome ? " is-home" : ""}${back ? " is-back" : ""}">
        <div class="brand mobile-brand">
          <img class="brand-emblem" src="/static/emblem.png" alt="上海市金山中学校徽" decoding="async" />
          ${isHome ? "<span>石榴云</span>" : ""}
        </div>
        ${
          back
            ? btn("back:" + back, `${icon("back")}<span>返回</span>`, "back-btn")
            : ""
        }
        <div class="topbar-title"><b>${esc(titleText)}</b></div>
        <div class="space"></div>
        ${demo ? '<span class="demo-tag">演示</span>' : ""}
        <button type="button" class="finder-entry" data-action="site-search" aria-label="全站搜索" aria-haspopup="dialog" aria-keyshortcuts="Control+k Meta+k">
          ${finderIcon}<span>搜索全站</span><kbd>Ctrl K</kbd>
        </button>
        <button type="button" class="topbar-date topbar-date-btn" data-action="go:calendar" title="点击打开日历">${todayStr()}</button>
        ${btn("reload-page", icon("refresh"), "mode-btn reload-btn", 'aria-label="重新加载" title="重新加载"')}
        ${btn("mode", modeIcon(), "mode-btn")}
        ${btn(
          "go:profile",
          `<span class="avatar">${safeInitial(me.name)}</span><span class="profile-role-text">${role[me.role]}端</span>${icon("down")}`,
          "profile-pill profile",
          `aria-label="个人中心（${role[me.role]}端）"`,
        )}
      </header>

      <div id="net-bar" class="net-bar" role="status" aria-live="polite" hidden></div>

      <main class="sheet${tab === "admin-chat" ? " is-chat-sheet" : ""}">
        <div class="sheet-inner" data-route="${esc(currentRoute)}">${body}</div>
      </main>
    </div>

    <nav class="bottom-nav" aria-label="底部导航">${bottomNav}</nav>
  </div>`;
  updateModeButtons();
  updateTopbarScroll();
  updateNetBar();
  syncChoicePills();
  pomeMotion.syncSidePill(false);
}

/* ---------------- 列表行组件 ---------------- */
function section(title, target, rows) {
  return `<section class="card card-flush">
    <div class="section-head">
      <h2>${title}</h2>
      ${btn("go:" + target, `查看全部${icon("arrow")}`)}
    </div>
    ${rows || empty("暂无内容")}
  </section>`;
}

function postRow(p, back, opts = {}) {
  let text = "",
    status = "";
  const isInbox = opts.inbox !== undefined ? Boolean(opts.inbox) : student();
  if (isInbox) {
    const task = ["form", "survey"].includes(p.kind);
    text = task
      ? p.sent_at
        ? "已提交"
        : p.deadline && p.deadline <= Date.now() / 1000
          ? "已截止"
          : "待填写"
      : p.read_at
        ? "已读"
        : "未读";
    if (["待填写", "未读"].includes(text)) status = "unread";
    else if (["已提交", "已读"].includes(text)) status = "done";
  } else {
    text = ["form", "survey"].includes(p.kind)
      ? `${p.submitted}/${p.total} 已交`
      : `${p.reads}/${p.total} 已读`;
  }
  return btn(
    "go:detail/" + p.id + "/" + back,
    `<span class="badge ${p.kind}">${label[p.kind]}</span>
     <div class="info">
       <b>${esc(p.title)}</b>
       <div class="meta">${esc(isInbox ? p.publisher : p.audience)}<span>·</span>${date(p.created)}</div>
     </div>
     <span class="state ${status}">${text}</span>`,
    "item",
  );
}

function messageRow(m, back) {
  const adminOnly = !student() && me?.role === "admin" && m.teacher_role === "admin";
  const toLabel = adminOnly && m.teacher && m.teacher !== me.id ? ` · 发给 ${esc(m.teacher_name || "管理员")}` : "";
  return btn(
    "go:message/" + m.id + "/" + back,
    `<span class="avatar">${safeInitial(m.name)}</span>
     <div class="info">
       <b>${esc(m.title)}</b>
       <div class="meta">${esc(m.name)}${toLabel}<span>·</span>${date(m.created)}${adminOnly ? `<span>·</span><span>仅管理员</span>` : ""}</div>
     </div>
     <span class="state ${m.reply_post ? "done" : "unread"}">${m.reply_post ? "已回复" : "待回复"}</span>`,
    "item",
  );
}

/* ---------------- ① 登录页 ---------------- */
let weatherState = null;
let weatherLoading = false;

function weatherSvg(kind) {
  const paths = {
    sun: '<circle cx="12" cy="12" r="4.5"/><path d="M12 2.5v2.2M12 19.3v2.2M4.7 4.7l1.6 1.6M17.7 17.7l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.7 19.3l1.6-1.6M17.7 6.3l1.6-1.6"/>',
    cloud: '<path d="M6.5 18h11a4 4 0 0 0 .8-7.9A5.5 5.5 0 0 0 7.6 8.4 3.8 3.8 0 0 0 6.5 18Z"/>',
    rain: '<path d="M6.5 14.5h11a3.6 3.6 0 0 0 .7-7.1A5 5 0 0 0 8.2 6.1a3.4 3.4 0 0 0-1.7 8.4Z"/><path d="M9 17.5l-1 3M13 17.5l-1 3M17 17.5l-1 3"/>',
    snow: '<path d="M6.5 14h11a3.6 3.6 0 0 0 .7-7.1A5 5 0 0 0 8.2 5.6 3.4 3.4 0 0 0 6.5 14Z"/><circle cx="9" cy="18" r="1"/><circle cx="12.5" cy="19.5" r="1"/><circle cx="16" cy="18" r="1"/>',
    fog: '<path d="M4 9h16M3 13h18M5 17h14"/>',
    thunder: '<path d="M6.5 13.5h11a3.6 3.6 0 0 0 .7-7.1A5 5 0 0 0 8.2 5.1 3.4 3.4 0 0 0 6.5 13.5Z"/><path d="M13 13.5l-2.5 4h3L11.5 21"/>',
  };
  return `<svg class="w-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[kind] || paths.cloud}</svg>`;
}

function getWeatherSummary(data) {
  const api = window.HLY_WEATHER;
  if (!api || !data || !data.current || !data.daily) return null;
  const cur = data.current;
  const code = Number(cur.weather_code ?? 2);
  const label = api.weatherCodeLabel(code);
  const kind = api.weatherIconKind(code);
  const temp = Math.round(Number(cur.temperature_2m ?? 0));
  const tmax = Math.round(Number(data.daily.temperature_2m_max?.[0] ?? temp));
  const tmin = Math.round(Number(data.daily.temperature_2m_min?.[0] ?? temp));
  const rain = Number(data.daily.precipitation_probability_max?.[0] ?? 0);
  const advice = api.buildClothingAdvice(cur, tmax, tmin, rain);
  return {
    temp,
    tmax,
    tmin,
    rain,
    wind: Math.round(Number(cur.wind_speed_10m ?? 0)),
    humidity: Math.round(Number(cur.relative_humidity_2m ?? 0)),
    label,
    kind,
    advice,
    place: data.location || "上海金山",
    isFallback: Boolean(data.isFallback),
  };
}

function loginWeatherHtml() {
  const s = getWeatherSummary(weatherState);
  if (!s) {
    return `<button type="button" class="login-weather-strip" data-action="open-weather">
      <span class="w-strip-main">${weatherSvg("cloud")}<b>上海金山</b><span class="muted">正在获取今日天气…</span></span>
    </button>`;
  }
  return `<button type="button" class="login-weather-strip" data-action="open-weather">
    <span class="w-strip-main">
      ${weatherSvg(s.kind)}
      <b>${s.temp}°C</b>
      <span>${esc(s.label)}</span>
      <span class="muted">${s.tmin}°–${s.tmax}°</span>
      <span class="w-strip-more">一周预报 ›</span>
    </span>
    <span class="w-strip-advice">${esc(s.advice)}</span>
  </button>`;
}

function heroWeatherRailHtml() {
  const s = getWeatherSummary(weatherState);
  if (!s) {
    return `<button type="button" class="hero-weather-rail" data-action="go:weather" aria-label="打开天气详情页">
      <span class="hw-top">${weatherSvg("cloud")}<b>--°</b></span>
      <span class="hw-cond">上海金山</span>
      <span class="hw-range muted">加载中…</span>
      <span class="hw-link">天气详情 ›</span>
    </button>`;
  }
  return `<button type="button" class="hero-weather-rail" data-action="go:weather" aria-label="打开天气详情页与出行穿衣建议">
    <span class="hw-top">${weatherSvg(s.kind)}<b>${s.temp}°</b></span>
    <span class="hw-cond">${esc(s.label)} · ${esc(s.place === "上海金山" ? "金山" : s.place)}</span>
    <span class="hw-range">${s.tmin}° / ${s.tmax}°</span>
    <span class="hw-link">打开显示详情 ›</span>
  </button>`;
}

function heroAdviceHtml() {
  const s = getWeatherSummary(weatherState);
  if (!s) {
    return `<div class="hero-advice-box"><span class="ha-label">穿衣建议</span><span class="ha-text">正在获取实时天气与穿衣建议…</span></div>`;
  }
  return `<div class="hero-advice-box">
    <span class="ha-label">穿衣建议</span>
    <span class="ha-text">${esc(s.advice)}</span>
    <span class="ha-meta">降水 ${s.rain}% · 湿度 ${s.humidity}% · 风速 ${s.wind} km/h</span>
  </div>`;
}

function paintWeatherSlots() {
  const loginSlot = $("#login-weather-slot");
  if (loginSlot) loginSlot.innerHTML = loginWeatherHtml();
  const railSlot = $("#hero-weather-slot");
  if (railSlot) railSlot.innerHTML = heroWeatherRailHtml();
  const adviceSlot = $("#hero-advice-slot");
  if (adviceSlot) adviceSlot.innerHTML = heroAdviceHtml();
  const wpSlot = $("#weather-page-root");
  if (wpSlot) wpSlot.innerHTML = weatherPageInnerHtml(weatherState);
}

function weatherPageInnerHtml(data) {
  const api = window.HLY_WEATHER;
  const d = api?.buildWeatherDetail?.(data);
  if (!d) {
    return `<section class="card wp-empty"><p class="muted">正在获取天气与出行建议…</p></section>`;
  }
  const days = data?.daily?.time || [];
  const weekday = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
  const allMin = Math.min(...(data.daily.temperature_2m_min || [d.tmin]).map(Number));
  const allMax = Math.max(...(data.daily.temperature_2m_max || [d.tmax]).map(Number));
  const span = Math.max(1, allMax - allMin);

  const hourlyHtml = d.hourly
    .map(
      (h) => `<div class="wp-hour-item${h.isNow ? " is-now" : ""}">
        <span class="wp-hour-time">${esc(h.label)}</span>
        ${weatherSvg(h.kind)}
        <b class="wp-hour-temp">${h.temp}°</b>
        <span class="wp-hour-rain">${h.rain >= 20 ? h.rain + "%" : "·"}</span>
      </div>`,
    )
    .join("");

  const weekRows = days
    .map((dateStr, i) => {
      const dt = new Date(dateStr + "T12:00:00");
      const dayName = i === 0 ? "今天" : i === 1 ? "明天" : weekday[dt.getDay()];
      const code = Number(data.daily.weather_code?.[i] ?? 2);
      const hi = Math.round(Number(data.daily.temperature_2m_max?.[i] ?? 0));
      const lo = Math.round(Number(data.daily.temperature_2m_min?.[i] ?? 0));
      const pr = Math.round(Number(data.daily.precipitation_probability_max?.[i] ?? 0));
      const leftPct = Math.max(0, Math.round(((lo - allMin) / span) * 100));
      const widthPct = Math.max(12, Math.round(((hi - lo) / span) * 100));
      return `<div class="wp-day-row${i === 0 ? " is-today" : ""}">
        <div class="wp-day-name"><b>${dayName}</b><small class="muted">${dateStr.slice(5)}</small></div>
        <div class="wp-day-cond">${weatherSvg(api.weatherIconKind(code))}<span>${esc(api.weatherCodeLabel(code))}</span></div>
        <div class="wp-day-rain">${pr >= 15 ? pr + "%" : ""}</div>
        <div class="wp-day-range">
          <span class="wp-lo muted">${lo}°</span>
          <span class="wp-bar-track"><i class="wp-bar-fill" style="left:${leftPct}%;width:${Math.min(100 - leftPct, widthPct)}%;"></i></span>
          <b class="wp-hi">${hi}°</b>
        </div>
      </div>`;
    })
    .join("");

  const indicesHtml = d.indices
    .map(
      (idx) => `<div class="wp-index-card">
        <span class="wp-idx-label muted">${esc(idx.label)}</span>
        <b class="wp-idx-value">${esc(idx.value)}</b>
        <small class="muted">${esc(idx.note)}</small>
      </div>`,
    )
    .join("");

  const updTime = data.updatedAt ? new Date(data.updatedAt).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" }) : "";

  return `
  <div class="weather-page stack">
    <section class="card wp-hero">
      <div class="hero-campus-bg" aria-hidden="true"></div>
      <div class="wp-hero-inner">
        <div class="wp-hero-top">
          <span class="wp-loc-badge">${esc(d.location)}</span>
          <span class="wp-src muted">${updTime ? "更新于 " + updTime : ""}</span>
        </div>
        <div class="wp-hero-main">
          <div class="wp-temp-cluster">
            ${weatherSvg(d.kind)}
            <strong>${d.temp}°</strong>
          </div>
          <div class="wp-cond-meta">
            <h2>${esc(d.label)}</h2>
            <p>最高 ${d.tmax}° · 最低 ${d.tmin}° · 体感 ${d.feelsLike}°</p>
            <div class="wp-hero-pills">
              <span>降水 ${d.rain}%</span>
              <span>湿度 ${d.humidity}%</span>
              <span>${esc(d.windLevel.level)} ${d.wind} km/h</span>
              <span>空气质量 ${esc(d.aqiText || "暂无")}</span>
            </div>
          </div>
        </div>
        <p class="wp-hero-summary">${esc(d.advice)}</p>
      </div>
    </section>

    <section class="wp-advice-grid">
      <article class="card wp-advice-card">
        <div class="wp-advice-head">
          <span class="wp-pill">穿衣建议</span>
          <h3>${esc(d.clothing.title)}</h3>
        </div>
        <ul class="wp-advice-list">
          ${d.clothing.items.map((t) => `<li>${esc(t)}</li>`).join("")}
        </ul>
      </article>
      <article class="card wp-advice-card">
        <div class="wp-advice-head">
          <span class="wp-pill is-travel">出行建议</span>
          <h3>${esc(d.travel.title)}</h3>
        </div>
        <ul class="wp-advice-list">
          ${d.travel.items.map((t) => `<li>${esc(t)}</li>`).join("")}
        </ul>
      </article>
    </section>

    <section class="card wp-section">
      <div class="wp-sec-head">
        <h3>今日时段变化</h3>
        <small class="muted">基于实况与今日高低温估算</small>
      </div>
      <div class="wp-hourly-strip">${hourlyHtml}</div>
    </section>

    <section class="card wp-section">
      <div class="wp-sec-head">
        <h3>未来 7 天预报</h3>
        <small class="muted">温度区间条按本周最低 / 最高温归一化</small>
      </div>
      <div class="wp-week-list">${weekRows}</div>
    </section>

    <section class="wp-indices-grid">${indicesHtml}</section>
  </div>`;
}

function formatDurationSec(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}分${rem}秒`;
}

function stopUsageHeartbeat() {
  if (usageHeartbeatTimer) {
    clearInterval(usageHeartbeatTimer);
    usageHeartbeatTimer = null;
  }
  usageHeartbeatRev++;
}

let weatherAutoTimer = null;
let lastAntiAddictionStatus = null;
let liveWs = null;
let liveRetryTimer = null;
let liveRetryMs = 5000;

function disconnectLiveSocket() {
  if (liveRetryTimer) {
    clearTimeout(liveRetryTimer);
    liveRetryTimer = null;
  }
  const ws = liveWs;
  liveWs = null;
  if (ws) {
    try {
      ws.onclose = null;
      ws.close();
    } catch (_) {}
  }
}

function handleSessionExpired(msg = "请重新登录") {
  disconnectLiveSocket();
  stopUsageHeartbeat();
  lastAntiAddictionStatus = null;
  clearUserSessionData();
  me = null;
  go("login");
  toast(msg);
}

function connectLiveSocket() {
  disconnectLiveSocket();
  if (
    !me ||
    me.must_change ||
    location.protocol === "file:" ||
    typeof WebSocket !== "function"
  ) {
    return;
  }
  const scheme = location.protocol === "https:" ? "wss://" : "ws://";
  let ws;
  try {
    ws = new WebSocket(scheme + location.host + "/api/live");
  } catch (_) {
    return;
  }
  liveWs = ws;
  ws.onopen = () => {
    if (liveWs === ws) liveRetryMs = 5000;
  };
  ws.onmessage = (ev) => {
    if (liveWs !== ws || !me) return;
    try {
      const msg = JSON.parse(ev.data || "{}");
      if (msg.type === "refresh" && currentRoute === "admin-chat" && me.role === "admin") {
        syncAdminChatLatest().catch(() => {});
      }
    } catch (_) {}
  };
  ws.onclose = (ev) => {
    if (liveWs !== ws) return;
    liveWs = null;
    if (!me) return;
    if (ev && ev.code === 4401) {
      api("me")
        .then(() => {
          if (me) connectLiveSocket();
        })
        .catch((err) => {
          if (me) handleSessionExpired(err.message || "登录已失效，请重新登录");
        });
      return;
    }
    const delay = liveRetryMs;
    liveRetryMs = Math.min(30000, liveRetryMs * 2);
    liveRetryTimer = setTimeout(() => {
      if (me && !liveWs) connectLiveSocket();
    }, delay);
  };
}

function startWeatherAutoRefresh() {
  if (weatherAutoTimer) return;
  weatherAutoTimer = setInterval(() => {
    if (document.hidden || !window.HLY_WEATHER) return;
    if (
      student() &&
      lastAntiAddictionStatus &&
      lastAntiAddictionStatus.applies &&
      !lastAntiAddictionStatus.allowed
    ) {
      return;
    }
    const updatedAt = Number(weatherState?.updatedAt || 0);
    if (!weatherState || Date.now() - updatedAt >= 60 * 60 * 1000) {
      ensureWeatherLoaded(false);
    }
  }, 5 * 60 * 1000);
}

async function fetchAntiAddictionStatus() {
  try {
    const st = await api("anti-addiction/status");
    lastAntiAddictionStatus = st;
    return st;
  } catch (err) {
    if (err.status === 404) return { applies: false, allowed: true };
    throw err;
  }
}

function renderUsageBannerHtml(st) {
  const used = Number(st.used_seconds || 0);
  const usedMin = Math.floor(used / 60);
  const remMin = Math.max(0, Math.ceil(Number(st.remaining_seconds || 0) / 60));
  return `<div class="aa-status-banner" role="status">
    <span>今日已使用 ${usedMin} 分钟（${formatDurationSec(used)}） / 剩余 ${remMin} 分钟</span>
    <small class="muted">每日上限 ${Number(st.daily_limit_minutes || 0)} 分钟</small>
  </div>`;
}

function renderAntiAddictionGuardHtml(st, sectionLabel = "该板块") {
  const isLimit = st.reason === "limit_reached";
  const windows = Array.isArray(st.weekday_windows) && st.weekday_windows.length
    ? st.weekday_windows.map((w) => `${esc(w.start)}–${esc(w.end)}`).join("、")
    : "暂未设置开放时段";
  const reasonDesc = isLimit
    ? `今日天气与资讯累计使用已达上限（已使用 ${formatDurationSec(st.used_seconds)} / 每日上限 ${Number(st.daily_limit_minutes || 0)} 分钟）。请先休息或专注学习。`
    : st.message || "当前不在允许浏览的时间段内，请稍后再试。";
  return `<section class="card stack aa-guard-card">
    <div class="flex">
      <span class="badge notice">防沉迷提示</span>
      <span class="muted">${esc(sectionLabel)}</span>
    </div>
    <h2>当前暂不可访问${esc(sectionLabel)}</h2>
    <p>${esc(reasonDesc)}</p>
    <div class="aa-guard-rules stack" style="gap:4px;">
      <div><b>每日可使用时长：</b>${Number(st.daily_limit_minutes || 0)} 分钟（今日已用 ${formatDurationSec(st.used_seconds)}）</div>
      <div><b>工作日开放时段：</b>${windows}</div>
      <div><b>休息日规则：</b>${st.weekend_all_day ? "周六、周日全天开放（仍受每日总时长限制）" : "按工作日开放时段执行"}</div>
      ${st.next_window ? `<div><b>下次开放时间：</b>${esc(st.next_window)}</div>` : ""}
    </div>
    <div class="flex">
      ${btn("go:home", "返回首页", "primary")}
    </div>
  </section>`;
}

function startUsageHeartbeat(section, rev, onBlocked) {
  stopUsageHeartbeat();
  if (!student() || !me) return;
  const hbRev = usageHeartbeatRev;
  usageHeartbeatTimer = setInterval(async () => {
    if (document.hidden || rev !== revision || hbRev !== usageHeartbeatRev || !student()) return;
    try {
      const st = await api("anti-addiction/heartbeat", { section, seconds: 30 });
      if (rev !== revision || hbRev !== usageHeartbeatRev) return;
      const banner = $("#aa-usage-banner");
      if (banner && st.applies && st.enabled) {
        banner.innerHTML = renderUsageBannerHtml(st);
      }
      if (st.applies && !st.allowed) {
        stopUsageHeartbeat();
        onBlocked(st);
      }
    } catch (err) {
      if (err.status === 403 && rev === revision && hbRev === usageHeartbeatRev) {
        stopUsageHeartbeat();
        try {
          const st = await fetchAntiAddictionStatus();
          if (rev === revision) onBlocked(st);
        } catch (_) {}
      }
    }
  }, 30000);
}

const CAL_KIND_LABEL = { activity: "活动", exam: "考试", holiday: "放假", meeting: "会议" };
const CAL_MIN_YEAR = 1927;
const CAL_MAX_YEAR = Math.max(2035, new Date().getFullYear() + 5);
function jumpToYearMonth(y, m) {
  const nowD = new Date();
  calSelectedDate = y === nowD.getFullYear() && m === nowD.getMonth() + 1 ? todayYmd() : fmtYmd(y, m, 1);
  switchCalendarMonth(y, m);
}
function openCalendarYmModal() {
  let dlg = $("#cal-ym-dialog");
  if (!dlg) {
    dlg = document.createElement("dialog");
    dlg.id = "cal-ym-dialog";
    dlg.className = "hly-dialog cal-ym-dialog";
    document.body.appendChild(dlg);
  }
  let pickedYear = Math.max(CAL_MIN_YEAR, Math.min(CAL_MAX_YEAR, calViewYear));
  const years = [];
  for (let y = CAL_MAX_YEAR; y >= CAL_MIN_YEAR; y--) years.push(y);
  const renderYm = () => {
    dlg.innerHTML = `<div class="stack" style="gap:12px;">
      <div class="flex" style="justify-content:space-between;align-items:center;">
        <h2 style="margin:0;font-size:17px;">选择年份与月份</h2>
        <button type="button" class="icon-close" data-dlg-close aria-label="关闭">${icon("close")}</button>
      </div>
      <div class="cal-ym-years">${years.map((y) => `<button type="button" class="cal-ym-year-btn${y === pickedYear ? " active" : ""}" data-ym-year="${y}">${y}</button>`).join("")}</div>
      <div class="cal-ym-months">${CN_MONTH_NAMES.map((mn, i) => `<button type="button" class="cal-ym-month-btn${pickedYear === calViewYear && i + 1 === calViewMonth ? " active" : ""}" data-ym-month="${i + 1}">${i + 1}月</button>`).join("")}</div>
      <div class="flex" style="justify-content:space-between;padding-top:4px;">
        <button type="button" class="soft" data-ym-today>回到今天</button>
        <button type="button" class="link" data-dlg-close>取消</button>
      </div>
    </div>`;
    const activeYrBtn = dlg.querySelector(".cal-ym-year-btn.active");
    if (activeYrBtn) activeYrBtn.scrollIntoView({ block: "center" });
  };
  dlg.onclick = (e) => {
    if (e.target === dlg || e.target.closest("[data-dlg-close]")) return dlg.close();
    if (e.target.closest("[data-ym-today]")) {
      const d = new Date();
      calSelectedDate = todayYmd();
      switchCalendarMonth(d.getFullYear(), d.getMonth() + 1);
      return dlg.close();
    }
    const yrBtn = e.target.closest("[data-ym-year]");
    if (yrBtn) {
      pickedYear = Number(yrBtn.dataset.ymYear);
      return renderYm();
    }
    const mBtn = e.target.closest("[data-ym-month]");
    if (mBtn) {
      jumpToYearMonth(pickedYear, Number(mBtn.dataset.ymMonth));
      return dlg.close();
    }
  };
  renderYm();
  if (typeof dlg.showModal === "function") {
    if (!dlg.open) dlg.showModal();
  } else {
    dlg.setAttribute("open", "");
  }
}
const CN_MONTH_NAMES = ["一月", "二月", "三月", "四月", "五月", "六月", "七月", "八月", "九月", "十月", "十一月", "十二月"];
const LUNAR_DAYS = ["", "初一", "初二", "初三", "初四", "初五", "初六", "初七", "初八", "初九", "初十", "十一", "十二", "十三", "十四", "十五", "十六", "十七", "十八", "十九", "二十", "廿一", "廿二", "廿三", "廿四", "廿五", "廿六", "廿七", "廿八", "廿九", "三十"];
const CN_HOLIDAYS = {
  // 2026 年法定节假日与调休
  "2026-01-01": { name: "元旦", rest: true }, "2026-01-02": { rest: true }, "2026-01-03": { rest: true },
  "2026-02-14": { work: true }, "2026-02-15": { rest: true }, "2026-02-16": { name: "除夕", rest: true },
  "2026-02-17": { name: "春节", rest: true }, "2026-02-18": { rest: true }, "2026-02-19": { rest: true },
  "2026-02-20": { rest: true }, "2026-02-21": { rest: true }, "2026-02-22": { rest: true },
  "2026-02-23": { rest: true }, "2026-02-28": { work: true },
  "2026-04-04": { rest: true }, "2026-04-05": { name: "清明", rest: true }, "2026-04-06": { rest: true },
  "2026-05-01": { name: "劳动节", rest: true }, "2026-05-02": { rest: true }, "2026-05-03": { rest: true },
  "2026-05-04": { rest: true }, "2026-05-05": { rest: true }, "2026-05-09": { work: true },
  "2026-06-19": { name: "端午", rest: true }, "2026-06-20": { rest: true }, "2026-06-21": { rest: true },
  "2026-09-20": { work: true }, "2026-09-25": { name: "中秋", rest: true }, "2026-09-26": { rest: true }, "2026-09-27": { rest: true },
  "2026-10-01": { name: "国庆", rest: true }, "2026-10-02": { rest: true }, "2026-10-03": { rest: true },
  "2026-10-04": { rest: true }, "2026-10-05": { rest: true }, "2026-10-06": { rest: true },
  "2026-10-07": { rest: true }, "2026-10-10": { work: true },
  // 2027 年国务院法定节假日与调休
  "2027-01-01": { name: "元旦", rest: true }, "2027-01-02": { rest: true }, "2027-01-03": { rest: true },
  "2027-01-31": { work: true },
  "2027-02-05": { name: "除夕", rest: true }, "2027-02-06": { name: "春节", rest: true },
  "2027-02-07": { rest: true }, "2027-02-08": { rest: true }, "2027-02-09": { rest: true },
  "2027-02-10": { rest: true }, "2027-02-11": { rest: true }, "2027-02-12": { rest: true },
  "2027-02-13": { rest: true }, "2027-02-14": { work: true },
  "2027-04-03": { rest: true }, "2027-04-04": { rest: true }, "2027-04-05": { name: "清明", rest: true },
  "2027-05-01": { name: "劳动节", rest: true }, "2027-05-02": { rest: true }, "2027-05-03": { rest: true },
  "2027-05-04": { rest: true }, "2027-05-05": { rest: true }, "2027-05-08": { work: true },
  "2027-06-09": { name: "端午", rest: true },
  "2027-09-15": { name: "中秋", rest: true }, "2027-09-26": { work: true },
  "2027-10-01": { name: "国庆", rest: true }, "2027-10-02": { rest: true }, "2027-10-03": { rest: true },
  "2027-10-04": { rest: true }, "2027-10-05": { rest: true }, "2027-10-06": { rest: true },
  "2027-10-07": { rest: true }, "2027-10-09": { work: true },
};
const CN_TERMS = {
  "2026-01-05": "小寒", "2026-01-20": "大寒", "2026-02-04": "立春", "2026-02-18": "雨水",
  "2026-03-05": "惊蛰", "2026-03-20": "春分", "2026-04-05": "清明", "2026-04-20": "谷雨",
  "2026-05-05": "立夏", "2026-05-21": "小满", "2026-06-05": "芒种", "2026-06-21": "夏至",
  "2026-07-07": "小暑", "2026-07-23": "大暑", "2026-08-07": "立秋", "2026-08-23": "处暑",
  "2026-09-07": "白露", "2026-09-23": "秋分", "2026-10-08": "寒露", "2026-10-23": "霜降",
  "2026-11-07": "立冬", "2026-11-22": "小雪", "2026-12-07": "大雪", "2026-12-22": "冬至",
  "2027-01-05": "小寒", "2027-01-20": "大寒", "2027-02-04": "立春", "2027-02-19": "雨水",
  "2027-03-06": "惊蛰", "2027-03-21": "春分", "2027-04-05": "清明", "2027-04-20": "谷雨",
  "2027-05-06": "立夏", "2027-05-21": "小满", "2027-06-06": "芒种", "2027-06-21": "夏至",
  "2027-07-07": "小暑", "2027-07-23": "大暑", "2027-08-08": "立秋", "2027-08-23": "处暑",
  "2027-09-08": "白露", "2027-09-23": "秋分", "2027-10-08": "寒露", "2027-10-23": "霜降",
  "2027-11-07": "立冬", "2027-11-22": "小雪", "2027-12-07": "大雪", "2027-12-22": "冬至",
};
const _lunarFmt = (() => {
  try {
    return new Intl.DateTimeFormat("zh-CN-u-ca-chinese", { month: "short", day: "numeric" });
  } catch {
    return null;
  }
})();
const _lunarCache = new Map();
function getLunarInfo(y, m, d) {
  if (!_lunarFmt) return { text: "", isFirst: false, full: "" };
  const ckey = y * 10000 + m * 100 + d;
  const hit = _lunarCache.get(ckey);
  if (hit) return hit;
  try {
    const dt = new Date(y, m - 1, d, 12, 0, 0);
    const parts = _lunarFmt.formatToParts(dt);
    const mp = parts.find((p) => p.type === "month")?.value || "";
    const dp = parseInt(parts.find((p) => p.type === "day")?.value || "0", 10);
    if (!dp || dp < 1 || dp > 30) return { text: "", isFirst: false, full: "" };
    const isFirst = dp === 1;
    const monthLabel = mp.replace(/^十一月$/, "冬月").replace(/^十二月$/, "腊月");
    const dayLabel = LUNAR_DAYS[dp] || "";
    const out = {
      text: isFirst ? (monthLabel || "初一") : dayLabel,
      isFirst,
      full: `农历${mp}${dayLabel}`,
    };
    if (_lunarCache.size > 1200) _lunarCache.clear();
    _lunarCache.set(ckey, out);
    return out;
  } catch {
    return { text: "", isFirst: false, full: "" };
  }
}
const CAL_CACHE_TTL = 60000;
const calMonthCache = new Map();
let calViewYear = new Date().getFullYear(),
  calViewMonth = new Date().getMonth() + 1,
  calSelectedDate = "",
  calEventsCache = [],
  calLoadedMonth = "",
  calShowForm = false,
  calSubmitting = false,
  calFetchSeq = 0,
  calGroupsCache = null,
  calGroupsPromise = null,
  calFormDraft = null;

function fmtYmd(y, m, d) {
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}
function todayYmd() {
  const d = new Date();
  return fmtYmd(d.getFullYear(), d.getMonth() + 1, d.getDate());
}
function monthKey(y, m) {
  return `${y}-${String(m).padStart(2, "0")}`;
}
function shiftMonth(y, m, delta) {
  let ny = y, nm = m + delta;
  while (nm < 1) { nm += 12; ny -= 1; }
  while (nm > 12) { nm -= 12; ny += 1; }
  return [ny, nm];
}
function getMonthEvents(y, m) {
  return calMonthCache.get(monthKey(y, m))?.rows || [];
}
function isMonthFresh(y, m) {
  const hit = calMonthCache.get(monthKey(y, m));
  return Boolean(hit && Date.now() - hit.at < CAL_CACHE_TTL);
}
function upsertEventIntoCache(ev) {
  if (!ev || !ev.event_date) return;
  const startKey = ev.event_date.slice(0, 7);
  const endKey = (ev.end_date || ev.event_date).slice(0, 7);
  for (const [mk, entry] of calMonthCache.entries()) {
    if (mk >= startKey && mk <= endKey) {
      const next = entry.rows.filter((x) => x.id !== ev.id);
      next.push(ev);
      next.sort((a, b) => {
        if (a.event_date !== b.event_date) return a.event_date < b.event_date ? -1 : 1;
        const ta = a.event_time || "99:99";
        const tb = b.event_time || "99:99";
        if (ta !== tb) return ta < tb ? -1 : 1;
        return (a.id || 0) - (b.id || 0);
      });
      calMonthCache.set(mk, { rows: next, at: Date.now() });
    }
  }
  const curMk = monthKey(calViewYear, calViewMonth);
  if (calMonthCache.has(curMk)) {
    calEventsCache = calMonthCache.get(curMk).rows;
    calLoadedMonth = curMk;
  }
}
function removeEventFromCache(id) {
  const numId = Number(id);
  for (const [mk, entry] of calMonthCache.entries()) {
    const next = entry.rows.filter((x) => Number(x.id) !== numId);
    if (next.length !== entry.rows.length) {
      calMonthCache.set(mk, { rows: next, at: Date.now() });
    }
  }
  const curMk = monthKey(calViewYear, calViewMonth);
  calEventsCache = calMonthCache.get(curMk)?.rows || [];
}
function eventsOnDate(ymd, list = calEventsCache) {
  return list.filter((e) =>
    e.end_date ? ymd >= e.event_date && ymd <= e.end_date : e.event_date === ymd,
  );
}
async function ensureCalGroups() {
  if (!canPublishCalendar()) return [];
  if (calGroupsCache) return calGroupsCache;
  if (!calGroupsPromise) {
    calGroupsPromise = api("calendar/groups")
      .then((rows) => {
        calGroupsCache = Array.isArray(rows) ? rows : [];
        return calGroupsCache;
      })
      .catch(() => [])
      .finally(() => { calGroupsPromise = null; });
  }
  return calGroupsPromise;
}
async function loadCalendarMonth(y, m, force = false) {
  const mk = monthKey(y, m);
  if (!force && isMonthFresh(y, m)) {
    const rows = getMonthEvents(y, m);
    if (y === calViewYear && m === calViewMonth) {
      calEventsCache = rows;
      calLoadedMonth = mk;
    }
    return rows;
  }
  try {
    const rows = await api("calendar?month=" + encodeURIComponent(mk));
    const list = Array.isArray(rows) ? rows : [];
    calMonthCache.set(mk, { rows: list, at: Date.now() });
    if (y === calViewYear && m === calViewMonth) {
      calEventsCache = list;
      calLoadedMonth = mk;
    }
    return list;
  } catch {
    return getMonthEvents(y, m);
  }
}
function rerenderCalendarSlot(preserveForm = false) {
  const slot = $("#calendar-page-root");
  if (!slot) return;
  const activeForm = $("#cal-form");
  if (preserveForm && calShowForm && activeForm && activeForm.contains(document.activeElement)) {
    // 保护正在输入/选择中的表单，避免后台刷新重建节点导致原生时间/日期弹窗卡死或残留大框
    const grid = slot.querySelector(".cal-grid");
    if (grid) {
      grid.innerHTML = buildMonthCells(calViewYear, calViewMonth, calSelectedDate, calEventsCache, "cal-pick");
    }
    return;
  }
  if (preserveForm && calShowForm && activeForm) {
    const fd = new FormData(activeForm);
    calFormDraft = Object.fromEntries(fd.entries());
  }
  slot.innerHTML = renderCalendarPageInner();
  bindCalForm();
}
function prefetchAdjacentMonths(y, m) {
  setTimeout(() => {
    for (const delta of [-1, 1]) {
      const [ay, am] = shiftMonth(y, m, delta);
      if (!isMonthFresh(ay, am)) {
        loadCalendarMonth(ay, am).catch(() => {});
      }
    }
  }, 150);
}
function switchCalendarMonth(y, m) {
  calViewYear = y;
  calViewMonth = m;
  const mk = monthKey(y, m);
  const cached = getMonthEvents(y, m);
  calEventsCache = cached;
  calLoadedMonth = calMonthCache.has(mk) ? mk : "";
  rerenderCalendarSlot(true);
  const seq = ++calFetchSeq;
  if (!isMonthFresh(y, m)) {
    const prevJson = JSON.stringify(cached);
    loadCalendarMonth(y, m).then((rows) => {
      if (seq !== calFetchSeq) return;
      if (y !== calViewYear || m !== calViewMonth) return;
      if (JSON.stringify(rows) !== prevJson) {
        rerenderCalendarSlot(true);
      }
    });
  }
  prefetchAdjacentMonths(y, m);
}
function buildMonthCells(y, m, selectedYmd, list, actionName) {
  const firstDow = new Date(y, m - 1, 1).getDay();
  const lead = (firstDow + 6) % 7;
  const daysInMonth = new Date(y, m, 0).getDate();
  const prevDays = new Date(y, m - 1, 0).getDate();
  const today = todayYmd();
  const cells = [];
  const makeCell = (cy, cm, cd, isOut) => {
    const ymd = fmtYmd(cy, cm, cd);
    const dow = new Date(cy, cm - 1, cd).getDay();
    const isWknd = dow === 0 || dow === 6;
    const lunar = getLunarInfo(cy, cm, cd);
    const hol = CN_HOLIDAYS[ymd];
    const term = CN_TERMS[ymd];
    const evs = eventsOnDate(ymd, list);
    const pills = [];
    if (hol?.name) pills.push(`<span class="cal-pill is-holiday">★ ${esc(hol.name)}</span>`);
    else if (term) pills.push(`<span class="cal-pill is-term">★ ${esc(term)}</span>`);
    for (const ev of evs) {
      if (pills.length >= 2) break;
      const prefix = ev.event_time ? `${ev.event_time} ` : "";
      pills.push(`<span class="cal-pill is-event${ev.scope_mode === "self" ? " is-self" : ""}">${esc(prefix + ev.title)}</span>`);
    }
    const badge = hol?.rest
      ? '<i class="cal-badge is-rest">休</i>'
      : hol?.work
        ? '<i class="cal-badge is-work">班</i>'
        : "";
    const cls = [
      "cal-cell",
      isOut ? "is-out" : "",
      isWknd ? "is-wknd" : "",
      ymd === today ? "is-today" : "",
      ymd === selectedYmd ? "is-selected" : "",
    ].filter(Boolean).join(" ");
    return `<button type="button" class="${cls}" data-action="${actionName}:${ymd}">
      ${badge}
      <span class="cal-day-wrap">
        <span class="cal-day-num">${cd}</span>
        ${lunar.text ? `<span class="cal-lunar${lunar.isFirst ? " is-month-first" : ""}">${esc(lunar.text)}</span>` : ""}
      </span>
      ${pills.length ? `<span class="cal-pills">${pills.join("")}</span>` : ""}
    </button>`;
  };
  for (let i = lead - 1; i >= 0; i--) {
    const pm = m === 1 ? 12 : m - 1;
    const py = m === 1 ? y - 1 : y;
    cells.push(makeCell(py, pm, prevDays - i, true));
  }
  for (let d = 1; d <= daysInMonth; d++) cells.push(makeCell(y, m, d, false));
  const rem = (7 - (cells.length % 7)) % 7;
  for (let d = 1; d <= rem; d++) {
    const nm = m === 12 ? 1 : m + 1;
    const ny = m === 12 ? y + 1 : y;
    cells.push(makeCell(ny, nm, d, true));
  }
  return cells.join("");
}
function dailySegHtml(active) {
  return `<div class="daily-seg" role="tablist" aria-label="日常">
    <button type="button" role="tab" aria-selected="${active === "weather"}" class="${active === "weather" ? "active" : ""}" data-action="go:weather">天气</button>
    <button type="button" role="tab" aria-selected="${active === "calendar"}" class="${active === "calendar" ? "active" : ""}" data-action="go:calendar">日历</button>
    <button type="button" role="tab" aria-selected="${active === "countdown"}" class="${active === "countdown" ? "active" : ""}" data-action="go:countdown">倒计时</button>
  </div>`;
}
function countdownView() {
  const body = `<div class="stack">${dailySegHtml("countdown")}${PomeTimer.markup()}</div>`;
  shell("weather", body, { title: "日常", back: "home" });
  PomeTimer.mount($(".timer-panel"));
  pomeMotion.syncHorizontalPills(false);
}

// Keep only IDs on this device. The server rechecks event visibility on every home visit.
function pinnedIds() {
  if (!me) return [];
  try {
    const ids = JSON.parse(localStorage.getItem(userStoragePrefix("calendar_pins")));
    if (Array.isArray(ids)) return [...new Set(ids.filter(id => Number.isSafeInteger(id) && id > 0))].slice(0,50);
  } catch {}
  return [];
}

function setPinned(id, on) {
  if (!me || !Number.isSafeInteger(id) || id <= 0) return false;
  const saved = new Set(pinnedIds());
  if (on && saved.size >= 50 && !saved.has(id)) {
    toast("首页最多显示 50 项，请先取消一项");
    return false;
  }
  if (on) saved.add(id);
  else saved.delete(id);
  try {
    localStorage.setItem(userStoragePrefix("calendar_pins"), JSON.stringify([...saved]));
    return true;
  } catch {
    toast("无法保存，请检查浏览器存储权限");
    return false;
  }
}

async function loadPinnedEvents() {
  const ids = pinnedIds();
  if (!ids.length) return [];
  try {
    return await api("calendar?ids=" + ids.join(","));
  } catch {
    return null;
  }
}

function homeEvents(list) {
  if (list && !list.length) return "";
  const today = todayYmd();
  const ordered = (list || []).slice().sort((a,b) => {
    const done = ev => (ev.end_date || ev.event_date) < today;
    return Number(done(a)) - Number(done(b)) ||
      (a.event_date + (a.event_time || "24:00")).localeCompare(b.event_date + (b.event_time || "24:00"));
  });
  return `<section class="card pin-agenda" aria-label="日历待办">
    <header><h3>日历待办</h3><button type="button" class="pin-manage" data-action="go:calendar">打开日历 ${icon("arrow")}</button></header>
    ${list ? ordered.map(ev => {
      const end = ev.end_date || ev.event_date;
      const current = ev.event_date <= today && end >= today;
      const label = current ? "今天" : end < today ? "已过期" : ev.event_date.slice(5).replace("-", "/");
      const link = current ? today : ev.event_date;
      return `<div class="pin-row">
        <button type="button" class="pin-open" data-action="go:calendar/${esc(link)}">
          <strong>${esc(label)}</strong><span>${esc(ev.title)}
          <small>${esc([ev.event_date, ev.event_time, ev.location].filter(Boolean).join(" · "))}</small></span>
        </button>
        <button type="button" class="pin-off" data-action="unpin:${ev.id}" aria-label="从首页移除 ${esc(ev.title)}" title="仅从首页移除">×</button>
      </div>`;
    }).join("") : '<small class="muted">日历待办暂时无法加载</small>'}
  </section>`;
}

function renderCalendarPageInner() {
  if (!calSelectedDate) calSelectedDate = todayYmd();
  const [sy, sm, sd] = calSelectedDate.split("-").map(Number);
  const selLunar = getLunarInfo(sy, sm, sd);
  const selHol = CN_HOLIDAYS[calSelectedDate];
  const selTerm = CN_TERMS[calSelectedDate];
  const canPub = canPublishCalendar();
  const canAdd = Boolean(me);
  const pinned = pinnedIds();
  const dayEvents = eventsOnDate(calSelectedDate, calEventsCache);
  const holBanner = (selHol || selTerm)
    ? `<div class="flex" style="gap:6px;flex-wrap:wrap;">
         ${selHol?.rest ? `<span class="cal-kind-tag is-rest">法定休${selHol.name ? " · " + esc(selHol.name) : ""}</span>` : ""}
         ${selHol?.work ? `<span class="cal-kind-tag is-work">调休上班</span>` : ""}
         ${selTerm ? `<span class="cal-kind-tag is-rest">节气 · ${esc(selTerm)}</span>` : ""}
       </div>`
    : "";
  const eventsHtml = dayEvents.length
    ? dayEvents.map((ev) => {
        const canDel = Boolean(me && (me.role === "admin" || canModerate() || ev.author === me.id));
        const isSelf = ev.scope_mode === "self";
        const scopeText = ev.scope_label || (isSelf ? "仅自己可见" : "");
        const timeText = ev.event_time ? ` ${ev.event_time}` : "";
        return `<div class="cal-event-item">
          <div class="stack cal-event-body" style="gap:4px;">
            <div class="cal-event-title-row">
              <span class="cal-kind-tag">${esc(CAL_KIND_LABEL[ev.kind] || "活动")}</span>
              ${scopeText ? `<span class="cal-scope-tag${isSelf ? " is-self" : ""}">${esc(scopeText)}</span>` : ""}
              <b>${esc(ev.title)}</b>
              <button type="button" class="cal-pick" data-action="pin-event:${ev.id}" aria-pressed="${pinned.includes(ev.id)}" aria-label="首页显示 ${esc(ev.title)}">
                ${pinned.includes(ev.id) ? "✓ 首页已显示" : "显示在首页"}
              </button>
            </div>
            <small class="muted">${esc(ev.event_date + timeText)}${ev.end_date ? " 至 " + esc(ev.end_date) : ""}${ev.location ? " · " + esc(ev.location) : ""}${ev.author_name ? " · " + esc(ev.author_name) : ""}</small>
            ${ev.note ? `<small class="cal-event-note">${esc(ev.note)}</small>` : ""}
          </div>
          ${canDel ? btn("cal-del:" + ev.id, "删除", "danger-btn") : ""}
        </div>`;
      }).join("")
    : `<p class="muted" style="margin:4px 0;">当天暂无待办或活动</p>`;
  const pscope = publishScope();
  const scopeOptions = canPub
    ? [
        `<option value="all">${pscope === "all" || me?.role === "admin" ? "全体可见" : "管理范围内全体"}</option>`,
        ...(me?.role === "admin" || pscope === "all" || pscope === "grade" ? [`<option value="grade">指定年级</option>`] : []),
        `<option value="class">指定班级</option>`,
        ...(me?.role === "admin" ? [`<option value="teachers">所有老师</option>`, `<option value="admins">所有管理员</option>`] : []),
        `<option value="self">仅自己可见</option>`,
      ].join("")
    : "";
  const formHtml = canAdd && calShowForm
    ? `<form id="cal-form" class="card stack" style="gap:10px;padding:14px;">
         <label>${canPub ? "待办/活动标题" : "个人待办内容"}<input name="title" maxlength="60" required placeholder="${canPub ? "例如：高二阶段考试 / 民族团结主题班会" : "例如：交数学作业 / 复习英语单词"}"></label>
         <label class="check-row cal-home-check"><input type="checkbox" name="showOnHome">显示在我的首页</label>
         <div class="grid-2" style="display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:8px;">
           <label>开始日期<input name="event_date" type="date" required value="${esc(calSelectedDate)}"></label>
           <label>具体时间（选填）<input name="event_time" type="time"></label>
         </div>
         <div class="grid-2" style="display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:8px;">
           <label>结束日期（选填）<input name="end_date" type="date"></label>
           <label>类型<select name="kind"><option value="activity">${canPub ? "活动" : "待办"}</option><option value="exam">考试</option><option value="holiday">放假</option><option value="meeting">会议</option></select></label>
         </div>
         ${
           canPub
             ? `<label>可见范围<select name="scope_mode" id="cal-scope-mode">${scopeOptions}</select></label>
                <div id="cal-scope-extra" class="grid-2" style="display:none;grid-template-columns:1fr 1fr;gap:8px;">
                  <label id="cal-scope-grade-wrap">年级<select name="scope_grade" id="cal-scope-grade"></select></label>
                  <label id="cal-scope-room-wrap">班级<select name="scope_room" id="cal-scope-room"></select></label>
                </div>`
             : `<input type="hidden" name="scope_mode" value="self"><small class="muted">仅自己可见（个人待办）</small>`
         }
         <label>地点（选填）<input name="location" maxlength="40" placeholder="如：报告厅 / 教室"></label>
         <label>备注（选填）<input name="note" maxlength="200" placeholder="简短说明"></label>
         <div class="flex" style="justify-content:flex-end;">
           ${btn("cal-toggle-form", "取消", "soft")}
           <button type="submit" class="primary" ${calSubmitting ? "disabled" : ""}>${calSubmitting ? "保存中…" : "保存"}</button>
         </div>
       </form>`
    : "";
  return `<div class="cal-layout">
    <section class="card cal-apple-card stack" style="gap:6px;">
      <div class="cal-apple-head">
        <button type="button" class="cal-month-btn" data-action="cal-open-ym" aria-label="快速选择年份和月份">
          <h2>${CN_MONTH_NAMES[calViewMonth - 1]}</h2>
          <span>${calViewYear}年</span>
          <span class="cal-ym-caret" aria-hidden="true">▾</span>
        </button>
        <div class="cal-nav">
          <button type="button" data-action="cal-prev" aria-label="上个月">‹</button>
          <button type="button" data-action="cal-today">今天</button>
          <button type="button" data-action="cal-next" aria-label="下个月">›</button>
        </div>
      </div>
      <div class="cal-week"><span>一</span><span>二</span><span>三</span><span>四</span><span>五</span><span class="is-wknd">六</span><span class="is-wknd">日</span></div>
      <div class="cal-grid">${buildMonthCells(calViewYear, calViewMonth, calSelectedDate, calEventsCache, "cal-pick")}</div>
    </section>
    <section class="card stack" style="gap:12px;">
      <div class="flex" style="justify-content:space-between;align-items:flex-start;gap:8px;">
        <div class="stack" style="gap:2px;">
          <h2 style="margin:0;font-size:18px;">${sm}月${sd}日</h2>
          <small class="muted">${sy}年${selLunar.full ? " · " + esc(selLunar.full) : ""}</small>
        </div>
        ${canAdd ? btn("cal-toggle-form", calShowForm ? "收起" : `${icon("plus")}${canPub ? "添加活动" : "添加待办"}`, "soft") : ""}
      </div>
      ${holBanner}
      ${formHtml}
      <div class="stack" style="gap:8px;">${eventsHtml}</div>
    </section>
  </div>`;
}
async function calendarView(rev) {
  if (!calSelectedDate) calSelectedDate = todayYmd();
  calEventsCache = getMonthEvents(calViewYear, calViewMonth);
  const mk = monthKey(calViewYear, calViewMonth);
  calLoadedMonth = calMonthCache.has(mk) ? mk : "";
  shell("weather", `<div class="stack">${dailySegHtml("calendar")}<div id="calendar-page-root">${renderCalendarPageInner()}</div></div>`, { title: "日常", back: "home" });
  bindCalForm();
  const prevJson = JSON.stringify(calEventsCache);
  const seq = ++calFetchSeq;
  if (!isMonthFresh(calViewYear, calViewMonth)) {
    const rows = await loadCalendarMonth(calViewYear, calViewMonth);
    if (rev !== undefined && rev !== revision) return;
    if (seq === calFetchSeq && JSON.stringify(rows) !== prevJson) {
      rerenderCalendarSlot(true);
    }
  }
  prefetchAdjacentMonths(calViewYear, calViewMonth);
}
function syncCalScopeFields(form) {
  const modeSel = form.querySelector("#cal-scope-mode");
  const extra = form.querySelector("#cal-scope-extra");
  const gWrap = form.querySelector("#cal-scope-grade-wrap");
  const rWrap = form.querySelector("#cal-scope-room-wrap");
  const gSel = form.querySelector("#cal-scope-grade");
  const rSel = form.querySelector("#cal-scope-room");
  if (!modeSel || !extra) return;
  const mode = modeSel.value;
  if (mode !== "grade" && mode !== "class") {
    extra.style.display = "none";
    return;
  }
  extra.style.display = "grid";
  gWrap.style.display = "";
  rWrap.style.display = mode === "class" ? "" : "none";
  const applyGroups = (list) => {
    if (!list.length) return;
    const grades = [...new Set(list.map((x) => x.grade).filter(Boolean))];
    const prevG = gSel.value || calFormDraft?.scope_grade || me?.grade || grades[0] || "";
    gSel.innerHTML = opts(grades);
    if (grades.includes(prevG)) gSel.value = prevG;
    const fillRooms = () => {
      const roomsList = list.filter((x) => x.grade === gSel.value).map((x) => x.room).filter(Boolean);
      const prevR = rSel.value || calFormDraft?.scope_room || me?.room || roomsList[0] || "";
      rSel.innerHTML = opts(roomsList);
      if (roomsList.includes(prevR)) rSel.value = prevR;
    };
    fillRooms();
    gSel.onchange = fillRooms;
  };
  if (calGroupsCache) {
    applyGroups(calGroupsCache);
  } else {
    ensureCalGroups().then((list) => {
      if (document.body.contains(form)) applyGroups(list);
    });
  }
}
function bindCalForm() {
  const form = $("#cal-form");
  if (!form) return;
  if (calFormDraft) {
    for (const [k, v] of Object.entries(calFormDraft)) {
      const el = form.elements[k];
      if (el?.type === "checkbox") el.checked = v === "on";
      else if (el && typeof v === "string") el.value = v;
    }
    calFormDraft = null;
  }
  const modeSel = form.querySelector("#cal-scope-mode");
  if (modeSel) {
    modeSel.onchange = () => syncCalScopeFields(form);
    syncCalScopeFields(form);
  }
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (calSubmitting) return;
    const subBtn = form.querySelector('button[type="submit"]');
    const fd = new FormData(form);
    const scopeMode = String(fd.get("scope_mode") || "self");
    const payload = {
      title: String(fd.get("title") || "").trim(),
      event_date: String(fd.get("event_date") || "").trim(),
      end_date: String(fd.get("end_date") || "").trim(),
      event_time: String(fd.get("event_time") || "").trim(),
      kind: String(fd.get("kind") || "activity"),
      location: String(fd.get("location") || "").trim(),
      note: String(fd.get("note") || "").trim(),
      scope_mode: scopeMode,
      scope_grade: scopeMode === "grade" || scopeMode === "class" ? String(fd.get("scope_grade") || "").trim() : "",
      scope_room: scopeMode === "class" ? String(fd.get("scope_room") || "").trim() : "",
    };
    if (!payload.title) return toast("请输入标题", true);
    calSubmitting = true;
    if (subBtn) { subBtn.disabled = true; subBtn.textContent = "保存中…"; }
    try {
      const created = await api("calendar", payload, "POST");
      if (form.elements.showOnHome.checked) setPinned(created.id, true);
      upsertEventIntoCache(created);
      calShowForm = false;
      calFormDraft = null;
      const [ey, em] = payload.event_date.split("-").map(Number);
      calSelectedDate = payload.event_date;
      if (ey && em && (ey !== calViewYear || em !== calViewMonth)) {
        calViewYear = ey;
        calViewMonth = em;
        calEventsCache = getMonthEvents(ey, em);
      }
      rerenderCalendarSlot(false);
      loadCalendarMonth(calViewYear, calViewMonth, true).then(() => {
        if (calViewYear === ey && calViewMonth === em) rerenderCalendarSlot(true);
      });
      toast(payload.scope_mode === "self" ? "已添加个人待办" : "已添加校历活动");
    } catch (err) {
      toast(err.message || "保存失败", true);
    } finally {
      calSubmitting = false;
      if (subBtn && document.body.contains(subBtn)) {
        subBtn.disabled = false;
        subBtn.textContent = "保存";
      }
    }
  };
}

async function weatherView(rev) {
  if (!weatherState && window.HLY_WEATHER) {
    weatherState = window.HLY_WEATHER.getCached();
  }
  if (!student()) {
    const body = `<div class="stack">${dailySegHtml("weather")}<div id="weather-page-root">${weatherPageInnerHtml(weatherState)}</div></div>`;
    shell("weather", body, { title: "日常", back: "home" });
    ensureWeatherLoaded();
    return;
  }
  shell("weather", `<div class="stack">${dailySegHtml("weather")}${skeletonCardHtml(4)}</div>`, { title: "日常", back: "home" });
  const st = await fetchAntiAddictionStatus();
  if (rev !== undefined && rev !== revision) return;
  if (st.applies && !st.allowed) {
    shell("weather", `<div class="stack">${dailySegHtml("weather")}${renderAntiAddictionGuardHtml(st, "天气")}</div>`, {
      title: "日常",
      back: "home",
    });
    return;
  }
  const banner =
    st.applies && st.enabled
      ? `<div id="aa-usage-banner">${renderUsageBannerHtml(st)}</div>`
      : "";
  const body = `<div class="stack">${dailySegHtml("weather")}${banner}<div id="weather-page-root">${weatherPageInnerHtml(weatherState)}</div></div>`;
  shell("weather", body, { title: "日常", back: "home" });
  ensureWeatherLoaded();
  if (st.applies && st.enabled) {
    startUsageHeartbeat("weather", rev, (blockedSt) => {
      shell("weather", `<div class="stack">${dailySegHtml("weather")}${renderAntiAddictionGuardHtml(blockedSt, "天气")}</div>`, {
        title: "日常",
        back: "home",
      });
    });
  }
}

function ensureWeatherLoaded(force = false) {
  if (!window.HLY_WEATHER) return;
  if (!weatherState && !force) {
    weatherState = window.HLY_WEATHER.getCached();
  }
  if (weatherLoading && !force) return;
  weatherLoading = true;
  window.HLY_WEATHER.load(force)
    .then((data) => {
      weatherState = data;
      paintWeatherSlots();
    })
    .finally(() => {
      weatherLoading = false;
    });
}

function openWeatherDialog() {
  const api = window.HLY_WEATHER;
  if (!api) return;
  let dlg = $("#weather-dlg");
  if (dlg) dlg.remove();
  dlg = document.createElement("dialog");
  dlg.id = "weather-dlg";
  dlg.className = "hly-dialog weather-dlg";

  const renderInner = (data) => {
    const s = getWeatherSummary(data);
    const days = data?.daily?.time || [];
    const weekday = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
    const rows = days
      .map((dateStr, i) => {
        const dt = new Date(dateStr + "T12:00:00");
        const dayName = i === 0 ? "今天" : i === 1 ? "明天" : weekday[dt.getDay()];
        const code = Number(data.daily.weather_code?.[i] ?? 2);
        const hi = Math.round(Number(data.daily.temperature_2m_max?.[i] ?? 0));
        const lo = Math.round(Number(data.daily.temperature_2m_min?.[i] ?? 0));
        const pr = Math.round(Number(data.daily.precipitation_probability_max?.[i] ?? 0));
        return `<div class="wd-row${i === 0 ? " is-today" : ""}">
          <span class="wd-day"><b>${dayName}</b><small class="muted">${dateStr.slice(5)}</small></span>
          <span class="wd-cond">${weatherSvg(api.weatherIconKind(code))}<span>${esc(api.weatherCodeLabel(code))}</span></span>
          <span class="wd-rain muted">${pr}%</span>
          <span class="wd-temp"><b>${hi}°</b><span class="muted">/ ${lo}°</span></span>
        </div>`;
      })
      .join("");

    dlg.innerHTML = `<div class="stack wd-inner">
      <div class="flex">
        <div class="wd-head-copy">
          <b>${esc(data?.location || "上海金山")} · 一周天气</b>
        </div>
        <div class="space"></div>
        <button type="button" class="link" data-dlg-close>关闭</button>
      </div>
      ${
        s
          ? `<div class="wd-now">
               <div class="wd-now-left">${weatherSvg(s.kind)}<strong>${s.temp}°C</strong><span>${esc(s.label)}</span></div>
               <div class="wd-now-stats muted">湿度 ${s.humidity}% · 风速 ${s.wind} km/h · 降水 ${s.rain}%</div>
             </div>
             <div class="hero-advice-box is-inline">
               <span class="ha-label">穿衣建议</span>
               <span class="ha-text">${esc(s.advice)}</span>
             </div>`
          : ""
      }
      <div class="wd-list">${rows || '<p class="muted">暂无天气数据</p>'}</div>
    </div>`;

    dlg.querySelectorAll("[data-dlg-close]").forEach((el) =>
      el.addEventListener("click", () => dlg.close()),
    );
  };

  renderInner(weatherState);
  document.body.appendChild(dlg);
  dlg.addEventListener("close", () => dlg.remove());
  dlg.showModal();
  if (!weatherState) ensureWeatherLoaded(true);
}

function loginView() {
  const mood = getAmbientMood();
  if (!weatherState && window.HLY_WEATHER) {
    weatherState = window.HLY_WEATHER.getCached();
  }
  root.innerHTML = `
  <div class="login-shell" data-daypart="${moodEnabled ? mood.daypart : "day"}">
    <div class="login-card">
      <div class="login-brand-side">
        <div class="login-campus-bg" aria-hidden="true"></div>
        <div class="login-brand-content">
          <img class="login-logo brand-emblem" src="/static/emblem.png" alt="上海市金山中学校徽" />
          <p class="login-eyebrow">上海市金山中学</p>
          <h1>石榴云</h1>
          <p class="login-subtitle">新疆籍学生智慧管理系统</p>
          <div id="login-weather-slot">${loginWeatherHtml()}</div>
          ${moodEnabled ? `<p class="login-mood"><span class="term-chip${mood.isTerm ? " is-term" : ""}">${esc(mood.chip)}</span><span>${esc(mood.line)}</span></p>` : ""}
          <div class="login-mode-row">
            ${modeSegmented(true)}
          </div>
        </div>
      </div>

      <form id="login" class="login-form-side">
        <div>
          <h2>账号登录</h2>
          <p class="muted" style="margin-top:4px;">请使用学校分配的账号与密码登录</p>
        </div>
        <label>账号<input name="username" autocomplete="username" autocorrect="off" autocapitalize="none" spellcheck="false" enterkeyhint="next" required placeholder="请输入账号"></label>
        ${pwdField("密码", "password", 'required autocomplete="current-password" enterkeyhint="done" placeholder="请输入密码"')}
        <button type="submit" class="primary" style="width:100%;height:44px;">登录</button>
        ${
          demo
            ? `<div class="login-demo-box">
                 <small>演示快捷登录 · 请勿录入真实学生信息</small>
                 <div class="flex">${Object.keys(role)
                   .map((k) => btn("demo:" + k, role[k] + "端", "soft"))
                   .join("")}</div>
               </div>`
            : ""
        }
      </form>
    </div>
    <footer class="login-foot">石榴云 · 上海市金山中学新疆籍学生智慧管理系统 · <button type="button" class="foot-link" data-action="go:settings">设置</button></footer>
  </div>`;
  updateModeButtons();
  ensureWeatherLoaded();
}

async function login(data) {
  me = await api("login", data);
  lastAntiAddictionStatus = null;
  resetNavHistory();
  connectLiveSocket();
  go(me.must_change ? "password" : "home");
}

/* ---------------- ② 首页 (学生端 / 教师管理员端) ---------------- */
function heroSubMetaText() {
  return student()
    ? `上海市金山中学 · ${esc(me.grade + me.room) || "新疆籍"}`
    : `上海市金山中学 · ${esc(me.department || role[me.role])}`;
}

function hero() {
  const mood = getAmbientMood();
  if (!weatherState && window.HLY_WEATHER) {
    weatherState = window.HLY_WEATHER.getCached();
  }
  const subMeta = heroSubMetaText();
  const subMood = moodEnabled ? mood.line : "";
  const cta = student() ? btn("go:write", `${icon("plus")}提交反馈`, "primary") : "";
  setTimeout(() => {
    ensureWeatherLoaded();
  }, 0);
  return `
  <div class="hero-row hero-banner hero-split">
    <div class="hero-campus-bg" aria-hidden="true"></div>
    <div id="hero-weather-slot" class="hero-weather-slot">${heroWeatherRailHtml()}</div>
    <div class="hero-main">
      <div class="hero-main-top">
        <div class="hero-copy">
          <small>${icon("calendar")}${todayStr()}${moodEnabled ? `<span class="term-chip${mood.isTerm ? " is-term" : ""}">${esc(mood.chip)}</span>` : ""}</small>
          <h1>${esc(moodEnabled ? mood.greet : mood.timeGreet)}，${esc(me.name)}</h1>
          <p class="hero-sub-meta">${subMeta}</p>
          ${subMood ? `<p class="hero-sub-mood">${esc(subMood)}</p>` : ""}
        </div>
        ${cta ? `<div class="hero-cta">${cta}</div>` : ""}
      </div>
      <div id="hero-advice-slot">${heroAdviceHtml()}</div>
    </div>
  </div>`;
}

function buildQuickActionItems() {
  const canManageAccounts = canManage();
  const quickItems = [];
  if (canPublishNotice()) quickItems.push(["notice", "发布通知", "推送公告与附件", "create/notice", "megaphone"]);
  if (canPublishNews()) quickItems.push(["news", "发布资讯", "图文动态与文件", "create/news", "news"]);
  if (canPublishForm()) quickItems.push(["form", "发布填报/问卷", "收集表、问卷与文件", "create/form", "form"]);
  if (canNotifyIndividual()) quickItems.push(["feedback", "发布反馈", "定向通知或答复", "create/feedback", "feedback"]);
  if (me && me.role === "admin") quickItems.push(["admin-chat", "管理员群聊", "内部实时协作沟通", "admin-chat", "chat"]);
  if (canModerate()) quickItems.push(["moderation", "信息管理", "全站审核与统筹删除", "moderation", "shield"]);
  if (canManageAccounts) quickItems.push(["accounts", "账号管理", "导入/重置/停用", "accounts", "accounts"]);
  if (canAntiAddiction()) quickItems.push(["anti-addiction", "防沉迷管控", "学生时段与时长管控", "anti-addiction", "clock"]);
  return quickItems;
}

function buildHomeTopArea() {
  if (student()) {
    const nNotices = Number(counts.notices || 0);
    const nFeedback = Number(counts.feedback || 0);
    const nPending = Number(counts.pending || 0);
    const kpis = `<section class="metrics-grid">
      ${[
        ["notice/new", "未读通知", nNotices, "查看通知 →"],
        ["feedback/new", "未读反馈", nFeedback, "去查看 →"],
        ["tools/new", "待填项目", nPending, "去填报 →"],
      ]
        .map(([target, title, n, foot]) =>
          btn(
            "go:" + target,
            `<div class="metric-top">
               <span>${title}</span>
               <span class="badge ${n > 0 ? "notice" : ""}">${n > 0 ? "待处理" : "已清空"}</span>
             </div>
             <strong>${n}</strong>
             <div class="metric-foot"><span>点击进入</span><span>${foot}</span></div>`,
            "metric-card" + (n > 0 ? " is-active" : ""),
          ),
        )
        .join("")}
    </section>`;
    const quickItems = buildQuickActionItems().filter(
      ([k]) => !["anti-addiction"].includes(k) || canAntiAddiction(),
    );
    if (quickItems.length && (canPublish() || canNotifyIndividual())) {
      quickItems.push(["posts", "我发布的", "已发通知与定时任务", "posts", "calendar"]);
    }
    const quick = quickItems.length
      ? `<section class="quick-grid" data-count="${quickItems.length}">
          ${quickItems
            .map(([k, title, desc, target, ic]) =>
              btn(
                "go:" + target,
                `<span class="quick-glyph">${icon(ic)}</span>
                 <span><b>${title}</b><small>${desc}</small></span>`,
                "quick-tile " + k,
              ),
            )
            .join("")}
        </section>`
      : "";
    return kpis + quick;
  }
  const canManageAccounts = canManage();
  const nPublished = Number(counts.published || 0);
  const nPending = Number(counts.pending || 0);
  const nStaffNotices = Number(counts.notices || 0);
  const staffNoticeStrip = nStaffNotices > 0
    ? btn(
        "go:notice/inbox",
        `${icon("notice")}<span>收到 <b>${nStaffNotices}</b> 条未读通知</span><span class="space"></span><span>查看 →</span>`,
        "unread-notice-strip",
      )
    : "";
  const kpis = `<section class="metrics-grid">
    ${btn(
      "go:posts",
      `<div class="metric-top"><span>已发布内容</span><span class="badge">全部</span></div>
       <strong>${nPublished}</strong>
       <div class="metric-foot"><span>含通知、资讯与问卷</span><span>查看记录 →</span></div>`,
      "metric-card",
    )}
    ${btn(
      "go:feedback",
      `<div class="metric-top"><span>待回复反馈</span><span class="badge ${nPending > 0 ? "notice" : ""}">${nPending > 0 ? "待处理" : "已清空"}</span></div>
       <strong>${nPending}</strong>
       <div class="metric-foot"><span>学生私信反馈</span><span>去处理 →</span></div>`,
      "metric-card" + (nPending > 0 ? " is-active" : ""),
    )}
    ${btn(
      canManageAccounts ? "go:accounts" : "go:password",
      `<div class="metric-top"><span>${canManageAccounts ? "账号与权限" : "安全设置"}</span><span class="badge">${role[me.role]}</span></div>
       <strong class="metric-text">${canManageAccounts ? "账号管理" : "修改密码"}</strong>
       <div class="metric-foot"><span>${canManageAccounts ? "导入名单 · 批量启停" : "更新登录密码"}</span><span>进入 →</span></div>`,
      "metric-card",
    )}
  </section>`;

  const quickItems = buildQuickActionItems().filter(([k]) => k !== "accounts");
  if (!quickItems.length) {
    quickItems.push(
      canManageAccounts
        ? ["accounts", "账号管理", "导入/重置/停用", "accounts", "accounts"]
        : ["key", "修改密码", "管理登录口令", "password", "key"],
    );
  }
  const quick = `<section class="quick-grid" data-count="${quickItems.length}">
    ${quickItems
      .map(([k, title, desc, target, ic]) =>
        btn(
          "go:" + target,
          `<span class="quick-glyph">${icon(ic)}</span>
           <span><b>${title}</b><small>${desc}</small></span>`,
          "quick-tile " + k,
        ),
      )
      .join("")}
  </section>`;
  return staffNoticeStrip + kpis + quick;
}

async function home(rev, countsPromise = null) {
  const skBento = `<div class="bento-grid">
    ${section(student() ? "我的待办" : "最近发布", student() ? "todo" : "posts", skeletonRows(3))}
    ${section(student() ? "最新资讯" : "学生反馈", student() ? "news" : "feedback", skeletonRows(3))}
  </div>`;
  shell(
    "home",
    `${hero()}<div id="home-top">${buildHomeTopArea()}</div><div id="home-bento">${skBento}</div>`,
    { title: "首页" },
  );

  const [, posts, other, pinned] = await Promise.all([
    countsPromise || Promise.resolve(counts),
    api(student() ? "posts?state=todo&limit=5" : "posts?limit=5"),
    student()
      ? api("posts?kind=news&limit=4").catch((err) => (err.status === 403 ? { _blocked: true } : Promise.reject(err)))
      : api("messages?pending=true&limit=4"),
    loadPinnedEvents(),
  ]);
  if (rev !== revision) return;

  const bento = homeEvents(pinned) + `<div class="bento-grid">
    ${section(
      student() ? "我的待办" : "最近发布",
      student() ? "todo" : "posts",
      posts.map((p) => postRow(p, "home")).join(""),
    )}
    ${
      student()
        ? section(
            "最新资讯",
            "news",
            other && other._blocked
              ? empty("今日资讯浏览已受限", "点击右上角查看详情")
              : other.map((p) => postRow(p, "home")).join(""),
          )
        : section(
            "学生反馈",
            "feedback",
            other.map((m) => messageRow(m, "home")).join(""),
          )
    }
  </div>`;

  const topEl = $("#home-top");
  const bentoEl = $("#home-bento");
  if (topEl && bentoEl) {
    const subEl = $(".hero-sub-meta");
    if (subEl) subEl.innerHTML = heroSubMetaText();
    topEl.innerHTML = buildHomeTopArea();
    bentoEl.innerHTML = bento;
    syncNavBadges();
  } else {
    shell("home", hero() + buildHomeTopArea() + bento, { title: "首页" });
  }
}

/* ---------------- ③ 个人中心 & 修改密码 ---------------- */
function profile() {
  const body = `
  <section class="card stack">
    <div class="flex" style="gap:14px;">
      <span class="avatar" style="width:52px;height:52px;font-size:20px;">${safeInitial(me.name)}</span>
      <div>
        <h2 style="font-size:20px;">${esc(me.name)}</h2>
        <p class="muted">${role[me.role]} · ${esc(me.username)} · ${esc(me.grade + me.room) || "全校范围"}${me.department ? ` · ${esc(me.department)}${me.titles?.length ? `（${esc(me.titles.join(" / "))}）` : ""}` : ""}</p>
      </div>
    </div>
    <div class="stack" style="gap:8px;padding-top:10px;border-top:1px solid var(--border-color);">
      <span class="muted" style="font-weight:600;">外观模式</span>
      ${modeSegmented(false)}
    </div>
    <div class="flex" style="padding-top:8px;border-top:1px solid var(--border-color);">
      ${me.role === "admin" ? btn("go:admin-chat", `${icon("chat")}<span>管理员群聊</span>`, "soft") : ""}
      ${canManage() ? btn("go:accounts", `${icon("accounts")}<span>账号管理</span>`, "soft") : ""}
      ${canModerate() ? btn("go:moderation", `${icon("shield")}<span>信息管理</span>`, "soft") : ""}
      ${canAntiAddiction() ? btn("go:anti-addiction", `${icon("clock")}<span>防沉迷</span>`, "soft") : ""}
      ${btn("go:settings", `${icon("settings")}<span>设置</span>`, "soft")}
      ${btn("go:password", "修改密码", "soft")}
      ${btn("logout", "退出登录", "danger-btn")}
    </div>
  </section>
  ${
    demo
      ? `<section class="card stack">
           <h3>切换演示身份</h3>
           <div class="flex">${Object.keys(role)
             .map((k) => btn("demo:" + k, role[k] + "端", "soft"))
             .join("")}</div>
           <small class="muted">演示密码 <code>DemoOnly2026</code> · 仅供虚构数据试用</small>
         </section>`
      : ""
  }`;
  shell("profile", body, { title: "个人中心", back: "home" });
}

function passwordView() {
  const body = `
  <form class="card stack" id="password">
    <h2>${me.must_change ? "首次登录，请修改临时密码" : "设置新密码"}</h2>
    ${pwdField("原密码", "old", 'required autocomplete="current-password" enterkeyhint="next"')}
    ${pwdField("新密码（至少 6 位）", "new", 'required minlength="6" maxlength="128" placeholder="至少 6 位，且不同于原密码" autocomplete="new-password" enterkeyhint="next"')}
    ${pwdField("确认新密码", "confirm", 'required minlength="6" maxlength="128" autocomplete="new-password" enterkeyhint="done"')}
    <div class="flex">
      <button type="submit" class="primary">修改并重新登录</button>
      ${btn("logout", "退出登录", "soft")}
    </div>
  </form>`;
  if (me.must_change) {
    root.innerHTML = `<div class="login-shell"><div style="width:100%;max-width:520px;">${body}</div></div>`;
  } else {
    shell("profile", body, { title: "修改密码", back: "profile" });
  }
}

/* ---------------- ③-b 设置与关于 ---------------- */
let appVersion = "1.7.13";
function aboutView() {
  root.innerHTML = `
  <main class="hly-about">
    <header>
      <button type="button" class="about-back" data-action="close-about" aria-label="返回设置">${icon("back")}<span>关于</span></button>
      <span class="space"></span>
      ${btn("mode", modeIcon(), "mode-btn")}
    </header>
    <article>
      <img class="about-logo" width="52" height="52" src="/static/about-logo.svg" alt="石榴云">
      <h1>石榴云 · 学生智慧管理系统</h1>
      <p lang="en">Smart Student Management System · v${esc(appVersion)}</p>
      <p class="about-intro">本系统致力于通过数字化、信息化与智能化技术，构建高效、便捷、安全的学生综合管理平台。系统集学生信息管理、通知发布、日常生活及数据统计等功能于一体，优化日常管理流程，提升校园管理效率，推动学生管理工作的数字化转型。</p>
      <p><b>策划</b>　28届王睿 罗玉英老师</p>
      <p><b>作者</b>　28届武治宇 28届彭梓轩</p>
      <small>由金山中学民族教育管理办公室监制</small>
      <footer>
        <h2>技术支持</h2>
        <div class="credit-vendors-grid">
          <div class="credit-vendor"><span class="credit-vendor-ico"><img src="/static/vendor/python.svg" alt="Python"></span><b>Python</b></div>
          <div class="credit-vendor"><span class="credit-vendor-ico"><img src="/static/vendor/open-meteo.svg" alt="Open-Meteo"></span><b>Open-Meteo</b></div>
          <div class="credit-vendor"><span class="credit-vendor-ico"><img src="/static/vendor/fastapi.svg" alt="FastAPI"></span><b>FastAPI</b></div>
          <div class="credit-vendor"><span class="credit-vendor-ico"><img src="/static/vendor/sqlite.svg" alt="SQLite"></span><b>SQLite</b></div>
          <div class="credit-vendor"><span class="credit-vendor-ico is-mono"><img src="/static/vendor/openai.svg" alt="ChatGPT"></span><b>OpenAI</b></div>
          <div class="credit-vendor"><span class="credit-vendor-ico"><img src="/static/vendor/gemini-color.svg" alt="Gemini"></span><b>Google</b></div>
          <div class="credit-vendor"><span class="credit-vendor-ico"><img src="/static/vendor/aliyun.svg" alt="阿里云"></span><b>阿里云</b></div>
          <div class="credit-vendor"><span class="credit-vendor-ico is-mono"><img src="/static/vendor/github.svg" alt="GitHub"></span><b>GitHub</b></div>
        </div>
        <small class="about-icp">网站经工业和信息化部备案通过</small>
      </footer>
    </article>
  </main>`;
  updateModeButtons();
  window.scrollTo(0, 0);
}

function settingsView() {
  const body = `
  <div class="settings-single-wrap">
    <section class="card stack">
      <div class="settings-head">
        ${icon("palette")}
        <div>
          <h2>外观与偏好设置</h2>
          <small class="muted">设置仅保存在当前设备浏览器，切换后即时生效</small>
        </div>
      </div>

      <div class="setting-block">
        <div class="setting-label">外观模式</div>
        ${modeSegmented(false)}
      </div>

      <div class="setting-block">
        <div class="setting-label">主题颜色</div>
        ${themeSwatches()}
        <div id="theme-desc-box" class="theme-desc-box" aria-live="polite">${themeIntroHtml(currentTheme)}</div>
      </div>

      <div class="setting-block">
        <div class="setting-label">背景图案</div>
        <div class="silk-choices" role="group" aria-label="背景图案">
          ${backdropChoices()}
        </div>
        <p id="silk-intro" class="silk-intro" hidden>艾德莱斯是新疆的传统丝绸。织工先把经线按图案分段扎紧、染色，再织入纬线。染料沿丝线自然晕开，便形成了石榴花、菱形等纹样独特的羽状边缘。</p>
      </div>
      ${PomeTimer.fontSettings()}

      <button type="button" class="setting-row" data-action="go:settings/features">
        <div>
          <b>功能开关</b>
          <small class="muted" id="feature-switches-summary" style="display:block;">${esc(featureSwitchesSummaryText())}</small>
        </div>
        ${icon("arrow")}
      </button>
      <button type="button" class="setting-row" data-action="go:settings/about">
        <b>关于</b>${icon("arrow")}
      </button>
    </section>
  </div>`;

  if (!me) {
    root.innerHTML = `
    <div class="login-shell settings-guest-shell">
      <div class="settings-guest-wrap">
        <div class="settings-guest-bar">
          ${btn("back:login", `${icon("back")}<span>返回登录</span>`, "back-btn")}
          <b>设置</b>
          <span class="space"></span>
          ${btn("mode", modeIcon(), "mode-btn")}
        </div>
        ${body}
      </div>
    </div>`;
    updateModeButtons();
    updateThemeButtons();
  } else {
    shell("settings", body, { title: "设置", back: "home" });
    updateThemeButtons();
  }
}

function featureSwitchesView() {
  const rowsHtml = FEATURE_SWITCHES.map((s) => {
    const on = Boolean(s.get());
    return `<div class="setting-row">
      <div>
        <b>${esc(s.title)}</b>
        <small class="muted" style="display:block;">${esc(s.desc)}</small>
      </div>
      <button type="button" class="toggle-switch${on ? " is-on" : ""}" role="switch" aria-label="${esc(s.title)}" aria-checked="${on}" data-action="${s.action}">
        <span class="switch-state-text">${on ? s.onText : s.offText}</span>
        <span class="switch-track" aria-hidden="true"><i class="switch-thumb"></i></span>
      </button>
    </div>
    ${s.id === "glass" ? glassSliderHtml() : ""}`;
  }).join("");
  const body = `
  <div class="settings-single-wrap">
    <section class="card stack">
      <div class="settings-head">
        ${icon("palette")}
        <div>
          <h2>功能开关</h2>
          <small class="muted" id="feature-switches-summary">${esc(featureSwitchesSummaryText())}</small>
        </div>
      </div>
      ${rowsHtml}
      <div class="flex" style="justify-content:flex-end;padding-top:6px;">
        <button type="button" class="soft" data-action="reset-feature-switches">恢复默认</button>
      </div>
    </section>
  </div>`;
  if (!me) {
    root.innerHTML = `
    <div class="login-shell settings-guest-shell">
      <div class="settings-guest-wrap">
        <div class="settings-guest-bar">
          ${btn("back:settings", `${icon("back")}<span>返回设置</span>`, "back-btn")}
          <b>功能开关</b>
          <span class="space"></span>
          ${btn("mode", modeIcon(), "mode-btn")}
        </div>
        ${body}
      </div>
    </div>`;
    updateModeButtons();
    updateThemeButtons();
  } else {
    shell("settings", body, { title: "功能开关", back: "settings" });
    updateThemeButtons();
  }
}

/* ---------------- ④ 列表页 ---------------- */
async function listing(page, filter, rev, countsPromise = null) {
  const msgs = page === "feedback" && (student() ? filter === "mine" : !filter);
  const full = ["posts", "todo"].includes(page);
  const path = page + (filter ? "/" + filter : "");
  const studentHasPubForPage =
    student() &&
    ((page === "notice" && canPublishNotice()) ||
      (page === "news" && canPublishNews()) ||
      (page === "tools" && canPublishForm()));

  let controls = "";
  if (!full) {
    if (page === "tools") {
      controls = `<div class="flex">${canPublishForm() ? btn("go:create/form", `${icon("plus")}发布填报/问卷`, "primary") : ""}${canPublishForm() ? btn("go:scheduled/form", "定时发布", "soft") : ""}${canModerate() ? btn("go:moderation", `${icon("shield")}信息管理`, "soft") : ""}</div>`;
    } else if (page === "notice" && canPublishNotice()) {
      controls = `<div class="flex">${btn("go:create/notice", `${icon("plus")}发布${label[page]}`, "primary")}${btn("go:scheduled/notice", "定时发布", "soft")}</div>`;
    } else if (page === "news" && canPublishNews()) {
      controls = `<div class="flex">${btn("go:create/news", `${icon("plus")}发布${label[page]}`, "primary")}${btn("go:scheduled/news", "定时发布", "soft")}</div>`;
    } else if (page === "feedback") {
      const fbBtns = [];
      if (student()) fbBtns.push(btn("go:write", `${icon("plus")}提交反馈`, "primary"));
      if (canNotifyIndividual()) {
        fbBtns.push(btn("go:create/feedback", `${icon("plus")}定向反馈`, student() ? "soft" : "primary"));
      }
      if (canModerate()) fbBtns.push(btn("go:moderation", `${icon("shield")}信息管理`, "soft"));
      controls = fbBtns.length > 1 ? `<div class="flex">${fbBtns.join("")}</div>` : fbBtns[0] || "";
    } else if (canPublish() && !["notice", "news"].includes(page)) {
      controls = btn("go:create/" + page, `${icon("plus")}发布${label[page]}`, "primary");
    }
  }

  if (page === "posts" && (!student() || canPublish() || canNotifyIndividual())) {
    controls = "";
  }

  const effectiveFilter =
    !student() && page === "notice" && !canPublishNotice()
      ? "inbox"
      : !student() && page === "tools" && !canPublishForm()
        ? "inbox"
        : filter || "";
  const isStaffInbox =
    !student() &&
    (page === "notice" || page === "tools") &&
    effectiveFilter === "inbox";
  const isStudentSent =
    student() &&
    ((studentHasPubForPage && effectiveFilter === "sent") || page === "posts");
  let tabs = [];
  if (page === "feedback") {
    tabs = student()
      ? [
          ["", "收到的反馈"],
          ["new", "未读"],
          ["mine", "我提交的"],
        ]
      : [
          ["", "学生反馈"],
          ["sent", "已发布"],
        ];
  } else if (student() && ["tools", "notice", "news"].includes(page)) {
    if (page === "news") {
      tabs = studentHasPubForPage
        ? [
            ["", "全部资讯"],
            ["sent", "我发布的"],
          ]
        : [];
    } else {
      tabs = [
        ["", "全部"],
        ["new", page === "tools" ? "待填写" : "未读"],
        ...(studentHasPubForPage ? [["sent", "我发布的"]] : []),
      ];
    }
  } else if (!student() && page === "notice") {
    tabs = canPublishNotice()
      ? [
          ["", "我发布的"],
          ["inbox", "收到的通知" + (counts.notices ? ` (${counts.notices})` : "")],
        ]
      : [["inbox", "收到的通知"]];
  } else if (!student() && page === "tools") {
    tabs = canPublishForm()
      ? [
          ["", "我发布的"],
          ["inbox", "收到的填报" + (counts.forms_pending ? ` (${counts.forms_pending})` : "")],
        ]
      : [["inbox", "收到的填报" + (counts.forms_pending ? ` (${counts.forms_pending})` : "")]];
  }

  const headRow = `<div class="hero-row">
    <div>
      <h1>${label[page]}</h1>
      <p>${
        page === "news"
          ? "校园动态、图文报道与通知文件"
          : page === "notice"
            ? "重要公告与附件，点击详情自动标记已读"
            : page === "tools"
              ? "在线表单与问卷任务，提交后不可重复修改"
              : page === "feedback"
                ? "学生实名反馈与教师一对一回复"
                : "查看全部相关记录"
      }</p>
    </div>
    ${controls}
  </div>`;

  const postsSeg =
    page === "posts" && (!student() || canPublish() || canNotifyIndividual())
      ? `<div class="daily-seg" role="tablist" aria-label="发布管理">
           <button type="button" role="tab" aria-selected="true" class="active" data-action="go:posts">已发布</button>
           <button type="button" role="tab" aria-selected="false" data-action="go:scheduled">定时发布</button>
         </div>`
      : "";

  const skeletonBody =
    (page === "news" && student() && !isStudentSent ? `<div id="aa-usage-banner"></div>` : "") +
    headRow +
    postsSeg +
    `<section class="card card-flush">
      ${tabs.length ? `<div class="tabs">${tabs.map(([k, t]) => btn("go:" + page + (k ? "/" + k : ""), t, effectiveFilter === k ? "active" : "")).join("")}</div>` : ""}
      <div id="rows">${skeletonRows(5)}</div>
      <div id="more" style="padding:12px 16px;"></div>
    </section>`;

  shell(full ? "home" : page, skeletonBody, {
    title: label[page],
    back: full ? "home" : null,
  });

  let aaStatus = null;
  if (page === "news" && student() && !isStudentSent) {
    aaStatus = await fetchAntiAddictionStatus();
    if (rev !== revision) return;
    if (aaStatus.applies && !aaStatus.allowed) {
      shell("news", renderAntiAddictionGuardHtml(aaStatus, "资讯"), {
        title: label[page],
      });
      return;
    }
    if (aaStatus.applies && aaStatus.enabled && $("#aa-usage-banner")) {
      $("#aa-usage-banner").innerHTML = renderUsageBannerHtml(aaStatus);
    }
  }

  const query = msgs
    ? "messages?"
    : page === "posts"
      ? "posts?box=sent"
      : page === "todo"
        ? "posts?state=todo"
        : isStaffInbox
          ? `posts?kind=${page}&box=inbox`
          : isStudentSent
            ? `posts?kind=${page}&box=sent`
            : "posts?kind=" +
              page +
              (filter === "new"
                ? "&state=" + (page === "tools" ? "pending" : "unread")
                : "");
  const [, initialRows] = await Promise.all([
    countsPromise || Promise.resolve(counts),
    api(query),
  ]);
  if (rev !== revision) return;
  if (!student() && page === "notice" && canPublishNotice()) {
    const inboxTab = root.querySelector('[data-action="go:notice/inbox"]');
    if (inboxTab) {
      inboxTab.textContent =
        "收到的通知" + (counts.notices ? ` (${counts.notices})` : "");
    }
  }
  if (!student() && page === "tools") {
    const inboxTab = root.querySelector('[data-action="go:tools/inbox"]');
    if (inboxTab) {
      inboxTab.textContent =
        "收到的填报" + (counts.forms_pending ? ` (${counts.forms_pending})` : "");
    }
  }

  if (page === "news" && student() && !isStudentSent && aaStatus && aaStatus.applies && aaStatus.enabled) {
    startUsageHeartbeat("news", rev, (blockedSt) => {
      shell("news", renderAntiAddictionGuardHtml(blockedSt, "资讯"), {
        title: label[page],
      });
    });
  }
  const rowOpts = isStudentSent ? { inbox: false } : { inbox: isStaffInbox || student() };
  const initialHtml =
    initialRows.map((r) => (msgs ? messageRow(r, path) : postRow(r, path, rowOpts))).join("") ||
    empty("暂无内容", "当前分类下还没有新的记录");
  let before = initialRows.length ? initialRows[initialRows.length - 1].id : null;

  if ($("#rows") && $("#more")) {
    $("#rows").innerHTML = initialHtml;
    $("#more").innerHTML = initialRows.length === 20 ? btn("more", "加载更多", "soft") : "";
  }

  loadMore = async () => {
    if (!before) return;
    const rows = await api(query + "&before=" + before);
    if (rev !== revision) return;
    $("#rows").insertAdjacentHTML(
      "beforeend",
      rows.map((r) => (msgs ? messageRow(r, path) : postRow(r, path, rowOpts))).join(""),
    );
    $("#more").innerHTML =
      rows.length === 20 ? btn("more", "加载更多", "soft") : "";
    if (rows.length) before = rows[rows.length - 1].id;
  };
}

async function scheduledView(rev, filterKind = "") {
  const fk = ["notice", "news", "form"].includes(filterKind) ? filterKind : "";
  const seg = `<div class="daily-seg" role="tablist" aria-label="发布管理">
    <button type="button" role="tab" aria-selected="false" data-action="go:posts">已发布</button>
    <button type="button" role="tab" aria-selected="true" class="active" data-action="go:scheduled">定时发布</button>
  </div>`;
  const filters = `<div class="flex" style="gap:8px;flex-wrap:wrap;">
    ${btn("go:scheduled", "全部", fk === "" ? "primary" : "soft")}
    ${btn("go:scheduled/notice", "通知", fk === "notice" ? "primary" : "soft")}
    ${btn("go:scheduled/news", "资讯", fk === "news" ? "primary" : "soft")}
    ${btn("go:scheduled/form", "填报/问卷", fk === "form" ? "primary" : "soft")}
  </div>`;
  shell("posts", `<div class="stack">${seg}${filters}${skeletonCardHtml(4)}</div>`, {
    title: "定时发布记录",
    back: "posts",
  });
  const raw = await api("scheduled-posts");
  if (rev !== revision) return;
  const data = raw.filter((item) => {
    if (!fk) return true;
    if (fk === "form") return item.kind === "form" || item.kind === "survey";
    return item.kind === fk;
  });
  const rows = data.map((item) => `
    <section class="card stack">
      <h2>${esc(item.title)}</h2>
      <small class="muted">${esc(label[item.kind])} · ${date(item.due, true)}</small>
      <div class="flex" style="flex-wrap:wrap;gap:8px;">
        <span class="state">${item.post ? "已发布" : item.error ? "发布失败" : "待发布"}</span>
        ${item.post
          ? btn("go:detail/" + item.post + "/scheduled", "查看详情", "soft")
          : `${!item.error ? btn("edit-schedule:" + item.id, "修改", "soft") : ""}${btn("cancel-schedule:" + item.id, item.error ? "移除记录" : "删除", "danger-btn")}`}
      </div>
      ${item.error ? `<p class="red">${esc(item.error)}</p>` : ""}
    </section>`).join("");
  shell("posts", `<div class="stack">${seg}${filters}${rows || '<p class="card muted">暂无定时发布记录</p>'}</div>`, {
    title: "定时发布记录",
    back: "posts",
  });
}

/* ---------------- ⑤ 详情页 (含内置 PDF 预览、问卷统计与管理端导出) ---------------- */
function questionHtml(q, i, answers) {
  const name = "q" + i,
    value = answers?.[i],
    req = q.required ? "required" : "";
  let inner = "";
  if (answers) {
    inner = `<div class="aside">${esc(Array.isArray(value) ? value.join("、") : value) || "未填写"}</div>`;
  } else if (q.type === "short") {
    inner = `<input name="${name}" maxlength="300" placeholder="请输入回答" ${req}>`;
  } else if (q.type === "long") {
    inner = `<textarea name="${name}" maxlength="5000" placeholder="请输入详细内容" ${req}></textarea>`;
  } else {
    inner = q.options
      .map(
        (s, j) =>
          `<label class="opt-card"><input name="${name}" type="${q.type === "single" ? "radio" : "checkbox"}" value="${j}"${q.type === "single" && q.required ? " required" : ""}><span>${esc(s)}</span></label>`,
      )
      .join("");
  }
  return `<fieldset class="q-fieldset" data-qid="${i}" data-type="${q.type}" data-required="${q.required ? "1" : "0"}"><legend>${i + 1}. ${esc(q.label)} ${q.required ? '<span class="red" aria-label="必填">*</span>' : ""}<small>${types[q.type]}</small></legend><div class="q-body stack">${inner}</div></fieldset>`;
}

function renderMediaAttachments(media) {
  if (!media || !media.length) return "";
  const images = [];
  const videos = [];
  const docs = [];
  media.forEach((f) => {
    const t = String(f.type || "").toLowerCase();
    if (t.startsWith("image/")) images.push(f);
    else if (t === "video/mp4") videos.push(f);
    else docs.push(f);
  });

  const singleMedia = images.length + videos.length === 1;
  const mediaGrid =
    images.length || videos.length
      ? `<div class="media-grid${singleMedia ? " media-single" : ""}">
          ${images
            .map(
              (f, idx) =>
                `<button type="button" class="media-img-btn" data-action="zoom:/api/media/${esc(f.id)}" aria-label="放大查看图片 ${idx + 1}"><img loading="lazy" alt="发布图片 ${idx + 1}" src="/api/media/${esc(f.id)}"></button>`,
            )
            .join("")}
          ${videos
            .map(
              (f) =>
                `<video controls playsinline preload="metadata" src="/api/media/${esc(f.id)}"></video>`,
            )
            .join("")}
        </div>`
      : "";

  const docCards = docs.length
    ? `<div class="file-cards">
        ${docs
          .map(
            (f, idx) => {
              const href = "/api/media/" + encodeURIComponent(f.id);
              const pdf = f.type === "application/pdf";
              if (pdf) {
                return `<a class="file-card" href="${href}" data-action="preview-pdf:${href}">
                  <span class="file-ext">${fileExtLabel("", f.type)}</span>
                  <span class="file-info">
                    <b>附件文件 ${idx + 1}</b>
                    <small>应用内全屏预览 PDF</small>
                  </span>
                  ${icon("file")}
                </a>`;
              }
              return `<div class="file-card is-static" aria-label="暂不支持在平板内直接打开">
                <span class="file-ext">${fileExtLabel("", f.type)}</span>
                <span class="file-info">
                  <b>附件文件 ${idx + 1}</b>
                  <small>${esc(f.type || "文件")} · 暂不支持平板内直接打开</small>
                </span>
                ${icon("file")}
              </div>`;
            },
          )
          .join("")}
      </div>`
    : "";

  return mediaGrid + docCards;
}

function ringChartSvg(pct, caption, sub, tone = "primary") {
  const safe = Math.max(0, Math.min(100, Number(pct) || 0));
  const r = 34;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - safe / 100);
  return `<div class="ring-card">
    <svg class="ring-svg" viewBox="0 0 84 84" role="img" aria-label="${esc(caption)} ${safe}%">
      <circle class="ring-track" cx="42" cy="42" r="${r}" />
      <circle class="ring-arc is-${tone}" cx="42" cy="42" r="${r}" stroke-dasharray="${c.toFixed(2)}" stroke-dashoffset="${offset.toFixed(2)}" transform="rotate(-90 42 42)" />
      <text class="ring-num" x="42" y="42" dominant-baseline="central" text-anchor="middle">${safe}%</text>
    </svg>
    <div class="ring-meta">
      <b>${esc(caption)}</b>
      <small>${esc(sub)}</small>
    </div>
  </div>`;
}

function renderSummaryCharts(post, rows) {
  if (!post.questions.length || !rows.length) return "";
  const answeredRows = rows.filter((r) => Array.isArray(r.answers));
  if (!answeredRows.length) return "";
  return `<div class="card stack chart-panel">
    <div class="flex" style="justify-content:space-between;">
      <div>
        <h3>已加载回答统计（${answeredRows.length}${post.total ? ` / ${post.total}` : ""} 份）</h3>
        <small class="muted">柱状高亮项为当前最多人选择的选项</small>
      </div>
      ${btn("export-results", `${icon("download")}导出汇总 CSV`, "soft")}
    </div>
    ${post.questions
      .map((q, qi) => {
        if (q.type !== "single" && q.type !== "multiple") {
          const texts = answeredRows
            .map((r) => ({ n: r.name, g: r.grade + r.room, v: String(r.answers[qi] || "").trim() }))
            .filter((x) => x.v);
          return `<div class="stack chart-q" style="gap:6px;">
            <b>${qi + 1}. ${esc(q.label)} <small class="muted">${types[q.type]} · ${texts.length} 条回答</small></b>
            ${
              texts.length
                ? `<details class="text-answers-box"><summary>展开查看文本回答（${texts.length} 条）</summary><div class="stack" style="gap:8px;margin-top:8px;">${texts
                    .slice(0, 50)
                    .map(
                      (x) =>
                        `<div class="text-answer-item"><small>${esc(x.g)} · ${esc(x.n)}</small><p>${esc(x.v)}</p></div>`,
                    )
                    .join("")}${texts.length > 50 ? `<small class="muted">仅展示前 50 条，全部内容可导出 CSV 查看</small>` : ""}</div></details>`
                : `<small class="muted">暂无文本回答</small>`
            }
          </div>`;
        }
        const countsPerOpt = q.options.map((opt) =>
          answeredRows.filter((r) => {
            const a = r.answers[qi];
            return Array.isArray(a) ? a.includes(opt) : a === opt;
          }).length,
        );
        const maxCnt = Math.max(1, ...countsPerOpt);
        const bars = q.options
          .map((opt, oi) => {
            const cnt = countsPerOpt[oi];
            const pct = Math.round((cnt / answeredRows.length) * 100);
            const isTop = cnt > 0 && cnt === maxCnt;
            return `<div class="progress-row${isTop ? " is-top" : ""}">
              <div class="progress-meta"><span>${esc(opt)}</span><span class="tabular"><b>${cnt}</b> 人 (${pct}%)</span></div>
              <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
            </div>`;
          })
          .join("");
        return `<div class="stack chart-q" style="gap:8px;"><b>${qi + 1}. ${esc(q.label)} <small class="muted">${types[q.type]}</small></b>${bars}</div>`;
      })
      .join("")}
  </div>`;
}

function renderFilteredResults(post) {
  const box = $("#results");
  if (!box) return;
  const hasQ = post.questions.length > 0;
  const filtered = loadedResults.filter((r) => {
    if (resultFilter === "submitted") return Boolean(r.sent_at);
    if (resultFilter === "read_only") return Boolean(r.read_at && !r.sent_at);
    if (resultFilter === "read") return Boolean(r.read_at);
    if (resultFilter === "unread") return !r.read_at;
    return true;
  });
  const countMap = {
    all: loadedResults.length,
    submitted: loadedResults.filter((r) => r.sent_at).length,
    read_only: loadedResults.filter((r) => r.read_at && !r.sent_at).length,
    read: loadedResults.filter((r) => r.read_at).length,
    unread: loadedResults.filter((r) => !r.read_at).length,
  };
  const chips = hasQ
    ? [
        ["all", "全部"],
        ["submitted", "已提交"],
        ["read_only", "已读未交"],
        ["unread", "未读"],
      ]
    : [
        ["all", "全部"],
        ["read", "已读"],
        ["unread", "未读"],
      ];
  const bar = $("#result-filter-bar");
  if (bar) {
    if (!loadedResults.length) {
      bar.innerHTML = "";
    } else {
      const pendingTarget = hasQ
        ? loadedResults.filter((r) => !r.sent_at)
        : loadedResults.filter((r) => !r.read_at);
      bar.innerHTML = `<div class="filter-bar">
        <div class="filter-chips" role="tablist" aria-label="筛选收件状态">
          ${chips
            .map(([k, t]) => {
              const cntLabel =
                k === "submitted" && hasQ && post.submitted > countMap.submitted
                  ? `${countMap[k]}/${post.submitted}`
                  : `${countMap[k]}`;
              return btn(
                "result-filter:" + k,
                `${t} <span class="chip-n">${cntLabel}</span>`,
                "chip-btn" + (resultFilter === k ? " active" : ""),
              );
            })
            .join("")}
        </div>
        ${pendingTarget.length ? btn("copy-unsubmitted", `${icon("copy")}${hasQ ? `复制未交 (${pendingTarget.length})` : `复制未读 (${pendingTarget.length})`}`, "soft chip-copy") : `<span class="state done">当前已全部${hasQ ? "提交" : "已读"}</span>`}
      </div>`;
    }
  }
  box.innerHTML =
    filtered
      .map(
        (r) => `<div class="result-row">
          <div class="result-row-head">
            <b><span class="r-class">${esc(r.grade + r.room)}</span> ${esc(r.name)} <small class="muted">${esc(r.username)}</small></b>
            <span class="state ${r.sent_at ? "done" : r.read_at ? "" : "unread"}">${r.sent_at ? "已交 " + date(r.sent_at) : r.read_at ? "已读" : "未读"}</span>
          </div>
          ${r.answers ? `<details><summary>查看回答</summary><div class="stack" style="margin-top:8px;">${post.questions.map((q, i) => questionHtml(q, i, r.answers)).join("")}</div></details>` : ""}
        </div>`,
      )
      .join("") || (loadedResults.length ? empty("当前筛选下无记录", "切换上方状态查看其他学生") : "");
}

function getAnswerCompletion(form) {
  if (!form || !current || !current.questions) {
    return { total: 0, answered: 0, reqTotal: 0, reqAnswered: 0, firstMissing: -1, skippedOpt: 0 };
  }
  const values = new FormData(form);
  let answered = 0,
    reqTotal = 0,
    reqAnswered = 0,
    firstMissing = -1,
    skippedOpt = 0;
  current.questions.forEach((q, i) => {
    const sel = values.getAll("q" + i);
    const done =
      q.type === "multiple" || q.type === "single"
        ? sel.length > 0
        : String(sel[0] || "").trim().length > 0;
    const fs = form.querySelector(`fieldset[data-qid="${i}"]`);
    if (fs) {
      fs.classList.toggle("is-answered", done);
      if (done) fs.classList.remove("is-missing");
    }
    if (done) answered++;
    if (q.required) {
      reqTotal++;
      if (done) reqAnswered++;
      else if (firstMissing < 0) firstMissing = i;
    } else if (!done) {
      skippedOpt++;
    }
  });
  return {
    total: current.questions.length,
    answered,
    reqTotal,
    reqAnswered,
    firstMissing,
    skippedOpt,
  };
}

function updateAnswerProgress() {
  const form = $("#answer");
  const bar = $("#answer-progress");
  if (!form || !bar || !current || !current.questions) return;
  const st = getAnswerCompletion(form);
  const pct = st.total ? Math.round((st.answered / st.total) * 100) : 0;
  bar.innerHTML = `<div class="ap-top">
    <span class="tabular"><b>已答 ${st.answered} / ${st.total} 题</b>${st.reqTotal ? ` · 必填 ${st.reqAnswered}/${st.reqTotal}` : ""}</span>
    <span class="ap-right">
      ${st.firstMissing >= 0 ? btn("jump-missing", `跳到第 ${st.firstMissing + 1} 题`, "link ap-jump") : `<span class="state done">必填已齐</span>`}
      <b class="tabular ap-pct">${pct}%</b>
    </span>
  </div>
  <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>`;
  const sum = $("#answer-summary");
  if (sum) {
    sum.textContent =
      st.firstMissing >= 0
        ? `还有 ${st.reqTotal - st.reqAnswered} 道必填题未完成，提交前会定位到对应题目`
        : `必填已全部完成（共答 ${st.answered}/${st.total} 题${st.skippedOpt ? `，${st.skippedOpt} 道选填未填` : ""}）· 实名提交后不可修改`;
  }
}

function attachDialogOutsideDismissFallback(dlg) {
  if ("closedBy" in HTMLDialogElement.prototype) return;
  const outside = (e) => {
    const r = dlg.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  let pressedOutside = false;
  dlg.addEventListener("pointerdown", (e) => {
    pressedOutside = outside(e);
  });
  dlg.addEventListener("pointerup", (e) => {
    if (pressedOutside && outside(e)) dlg.close("");
  });
}

function confirmPublishModal({
  kind = "notice",
  kindLabel = "通知",
  title = "",
  audienceLabel = "",
  total = 0,
  unit = "名学生",
  mediaCount = 0,
  publishAt = null,
} = {}) {
  return new Promise((resolve) => {
    const dlg = document.createElement("dialog");
    dlg.className = "confirm-dialog publish-confirm-dialog";
    dlg.setAttribute("closedby", "any");
    dlg.setAttribute("aria-labelledby", "pub-confirm-title");
    dlg.innerHTML = `<form method="dialog" class="stack">
      <div class="pub-confirm-head">
        <h2 id="pub-confirm-title">${publishAt ? "确认定时发布" : "确认发布内容"}</h2>
        <button type="submit" value="cancel" class="icon-close" aria-label="关闭">${icon("close")}</button>
      </div>
      <div class="pub-confirm-title-box">
        <span class="badge ${esc(kind)}">${esc(kindLabel)}</span>
        <strong>${esc(title || "未命名内容")}</strong>
      </div>
      <div class="pub-confirm-meta">
        <div>
          <small>接收范围</small>
          <b>${esc(audienceLabel || "选定范围")}</b>
        </div>
        <div>
          <small>预计送达</small>
          <b class="tabular">${total} ${esc(unit)}</b>
        </div>
        <div>
          <small>附件数量</small>
          <b>${mediaCount > 0 ? `${mediaCount} 个附件` : "无附件"}</b>
        </div>
        <div>
          <small>发送方式</small>
          <b>${publishAt ? date(publishAt, true) : "立即发送"}</b>
        </div>
      </div>
      <p class="pub-confirm-note">${
        publishAt
          ? "已设定的内容将在到达北京时间后自动发送给以上接收成员，发布前可在「定时发布记录」中取消。"
          : "确认发布后，系统将立即向以上接收成员推送该内容。"
      }</p>
      <div class="flex" style="justify-content:flex-end;">
        <button type="submit" value="cancel" class="outline-btn" autofocus>返回修改</button>
        <button type="submit" value="confirm" class="primary">${publishAt ? "确认定时发布" : "确认发布"}</button>
      </div>
    </form>`;
    attachDialogOutsideDismissFallback(dlg);
    let settled = false;
    dlg.addEventListener("close", () => {
      if (settled) return;
      settled = true;
      const ok = dlg.returnValue === "confirm";
      dlg.returnValue = "";
      dlg.remove();
      resolve(ok);
    }, { once: true });
    document.body.appendChild(dlg);
    dlg.showModal();
  });
}

function confirmActionModal({
  title = "确认操作",
  message = "",
  confirmText = "确认",
  danger = false,
} = {}) {
  return new Promise((resolve) => {
    const dlg = document.createElement("dialog");
    dlg.className = "confirm-dialog";
    dlg.setAttribute("closedby", "any");
    dlg.setAttribute("aria-labelledby", "confirm-modal-title");
    dlg.innerHTML = `<form method="dialog" class="stack">
      <div class="flex" style="justify-content:space-between;">
        <h2 id="confirm-modal-title">${esc(title)}</h2>
        <button type="submit" value="cancel" class="icon-close" aria-label="关闭">${icon("close")}</button>
      </div>
      <p class="muted" style="line-height:1.65;">${esc(message)}</p>
      <div class="flex" style="justify-content:flex-end;">
        <button type="submit" value="cancel" class="outline-btn" autofocus>取消</button>
        <button type="submit" value="confirm" class="${danger ? "danger-btn" : "primary"}">${esc(confirmText)}</button>
      </div>
    </form>`;
    attachDialogOutsideDismissFallback(dlg);
    let settled = false;
    dlg.addEventListener("close", () => {
      if (settled) return;
      settled = true;
      const ok = dlg.returnValue === "confirm";
      dlg.returnValue = "";
      dlg.remove();
      resolve(ok);
    }, { once: true });
    document.body.appendChild(dlg);
    dlg.showModal();
  });
}

function openAnswerReviewDialog() {
  const form = $("#answer");
  if (!form || !current) return;
  const st = getAnswerCompletion(form);
  let dlg = $("#answer-review-dialog");
  if (dlg) dlg.remove();
  dlg = document.createElement("dialog");
  dlg.id = "answer-review-dialog";
  dlg.className = "confirm-dialog";
  dlg.setAttribute("closedby", "any");
  dlg.setAttribute("aria-labelledby", "review-dlg-title");
  dlg.innerHTML = `<div class="stack">
    <div class="flex" style="justify-content:space-between;">
      <h2 id="review-dlg-title">提交前核对</h2>
      <button type="button" class="icon-close" data-dlg-close aria-label="关闭">${icon("close")}</button>
    </div>
    <p class="muted"><b>${esc(current.title)}</b></p>
    <div class="review-stats">
      <div><small>已答题目</small><strong class="tabular">${st.answered}/${st.total}</strong></div>
      <div><small>必填完成</small><strong class="tabular">${st.reqAnswered}/${st.reqTotal}</strong></div>
      <div><small>选填跳过</small><strong class="tabular">${st.skippedOpt}</strong></div>
    </div>
    ${
      st.firstMissing >= 0
        ? `<div class="staged-warn">仍有 ${st.reqTotal - st.reqAnswered} 道必填题未填写（例如第 ${st.firstMissing + 1} 题），请返回补充后再提交。</div>`
        : `<p class="muted">本次为<b>实名提交</b>，提交后不可重复修改，请确认填写无误。</p>`
    }
    <div class="flex" style="justify-content:flex-end;">
      <button type="button" class="outline-btn" data-dlg-close>返回修改</button>
      ${st.firstMissing >= 0 ? `<button type="button" class="primary" data-dlg-jump="${st.firstMissing}">定位第 ${st.firstMissing + 1} 题</button>` : `<button type="button" class="primary" data-dlg-submit>确认无误并提交</button>`}
    </div>
  </div>`;
  document.body.appendChild(dlg);
  dlg.addEventListener("click", (e) => {
    if (e.target.closest("[data-dlg-close]")) return dlg.close();
    const jump = e.target.closest("[data-dlg-jump]");
    if (jump) {
      const idx = jump.dataset.dlgJump;
      dlg.close();
      const fs = form.querySelector(`fieldset[data-qid="${idx}"]`);
      if (fs) {
        fs.classList.add("is-missing");
        fs.scrollIntoView({ behavior: pomeMotion.reduced() ? "auto" : "smooth", block: "center" });
        const first = fs.querySelector("input, textarea");
        if (first) first.focus({ preventScroll: true });
      }
      return;
    }
    if (e.target.closest("[data-dlg-submit]")) {
      dlg.close();
      busy(form.querySelector('button[type="submit"]'), () =>
        submit(form, { skipConfirm: true }),
      );
      return;
    }
    if (!("closedBy" in HTMLDialogElement.prototype) && e.target === dlg) {
      const r = dlg.getBoundingClientRect();
      const inside =
        r.top <= e.clientY &&
        e.clientY <= r.top + r.height &&
        r.left <= e.clientX &&
        e.clientX <= r.left + r.width;
      if (!inside) dlg.close();
    }
  });
  dlg.addEventListener("close", () => dlg.remove());
  dlg.showModal();
}

function captureAnswerDraft(form) {
  if (!form || !current) return {};
  const values = new FormData(form);
  const out = {};
  current.questions.forEach((q, i) => {
    const key = "q" + i;
    out[key] = q.type === "multiple" ? values.getAll(key) : values.get(key) || "";
  });
  return out;
}

function applyAnswerDraft(form, data) {
  if (!form || !data || !current) return;
  current.questions.forEach((q, i) => {
    const key = "q" + i;
    const val = data[key];
    if (val === undefined || val === null || val === "") return;
    if (q.type === "multiple" && Array.isArray(val)) {
      const set = new Set(val.map(String));
      form
        .querySelectorAll(`input[name="${key}"]`)
        .forEach((el) => (el.checked = set.has(el.value)));
    } else if (q.type === "single") {
      const el = form.querySelector(`input[name="${key}"][value="${CSS.escape(String(val))}"]`);
      if (el) el.checked = true;
    } else {
      const el = form.querySelector(`[name="${key}"]`);
      if (el) el.value = String(val);
    }
  });
}

async function detail(id, back, rev) {
  const backHead = (back || "home").split("/")[0];
  const guessTab = ["news", "notice", "tools", "feedback"].includes(backHead) ? backHead : "home";
  shell(guessTab, skeletonCardHtml(5), { title: "内容详情", back });
  let p;
  try {
    p = await api("posts/" + id);
  } catch (err) {
    if (student() && err.status === 403 && rev === revision) {
      const st = await fetchAntiAddictionStatus().catch(() => null);
      if (rev !== revision) return;
      if (st && st.applies && !st.allowed) {
        shell("news", renderAntiAddictionGuardHtml(st, "资讯"), {
          title: "资讯详情",
          back,
        });
        return;
      }
    }
    throw err;
  }
  if (rev !== revision) return;
  let aaStatus = null;
  if (student() && p.kind === "news") {
    aaStatus = await fetchAntiAddictionStatus();
    if (rev !== revision) return;
    if (aaStatus.applies && !aaStatus.allowed) {
      shell("news", renderAntiAddictionGuardHtml(aaStatus, "资讯"), {
        title: "资讯详情",
        back,
      });
      return;
    }
  }
  if (Number(p.is_recipient) === 1 && !p.read_at) {
    api("posts/" + id + "/read", {})
      .then(() => {
        api("home").then((c) => { counts = c; syncNavBadges(); }).catch(() => {});
      })
      .catch(() => {});
  }
  current = p;
  loadedResults = [];
  resultFilter = p.questions.length > 0 && p.submitted > 0 ? "submitted" : "all";

  const filesHtml = renderMediaAttachments(p.media);
  const closed = p.deadline && p.deadline <= Date.now() / 1000;
  const questions = p.questions
    .map((q, i) => questionHtml(q, i, p.answers))
    .join("");
  const isRecipient = Number(p.is_recipient) === 1;
  const canFill = isRecipient && questions && !closed && !p.sent_at;
  const answerScope = `answer:${id}:${p.revision}`;
  const draft = canFill ? loadDraft(answerScope) : null;

  const fill =
    isRecipient && questions
      ? `<form class="card stack form-card" id="answer" data-draft-scope="${answerScope}">
          <div class="flex" style="justify-content:space-between;">
            <div>
              <h2>${p.sent_at ? "已提交" : closed ? "已截止" : "填写" + label[p.kind]}</h2>
              <small class="muted">实名提交 · 发布者可查看回答${canFill ? " · 填写内容自动暂存" : ""}</small>
            </div>
          </div>
          ${draft ? `<div class="draft-banner" id="draft-banner"><span>已恢复上次未提交草稿（${formatDraftTime(draft.at)}）</span>${btn("discard-draft:" + answerScope, "清空草稿", "link")}</div>` : ""}
          ${canFill ? `<div id="answer-progress" class="answer-progress" aria-live="polite"></div>` : ""}
          <fieldset class="form-outer stack" ${closed || p.sent_at ? "disabled" : ""}>
            ${questions}
            ${
              canFill
                ? `<div class="submit-bar">
                     <small id="answer-summary" class="muted"></small>
                     <div class="flex">
                       ${btn("review-answer", "核对后提交", "outline-btn")}
                       <button type="submit" class="primary">确认提交</button>
                     </div>
                   </div>`
                : ""
            }
          </fieldset>
        </form>`
      : "";

  const readPct = p.total ? Math.round((p.reads / p.total) * 100) : 0;
  const subPct = p.total ? Math.round((p.submitted / p.total) * 100) : 0;

  const results = canViewSummary() && (p.author === me.id || canModerate())
    ? `<section class="card stack">
        <div class="flex" style="justify-content:space-between;">
          <h2>收件与统计概况</h2>
          <span class="badge">${esc(p.audience)} · 共 ${p.total} 人</span>
        </div>
        <div class="rings-grid">
          ${ringChartSvg(readPct, "阅读完成率", `${p.reads} / ${p.total} 人已读`, "primary")}
          ${
            questions
              ? ringChartSvg(subPct, "提交完成率", `${p.submitted} / ${p.total} 人已交 · 待交 ${Math.max(0, p.total - p.submitted)} 人`, "success")
              : ""
          }
        </div>
        ${
          questions
            ? `<details><summary>展开查看题目</summary>${p.questions.map((q, i) => `<p class="block"><b>${i + 1}. ${esc(q.label)}</b> ${q.required ? '<span class="red">*</span>' : ""}</p><small class="muted">${esc(q.options.join(" / "))}</small>`).join("")}</details>`
            : ""
        }
        <div class="flex">
          ${btn("xlsx:posts/" + p.id + "/results.xlsx", `${icon("download")}导出完整 Excel`, "soft")}
        </div>
        <div id="summary-charts"></div>
        <div id="result-filter-bar"></div>
        <div id="results"></div>
        <div id="more">${btn("more", "查看收件明细", "soft")}</div>
      </section>`
    : "";

  const canEditPost = canPublishKind(p.kind) && p.author === me.id;
  const canModifyPost = canEditPost || canModerate();
  const aaBanner =
    student() && p.kind === "news" && aaStatus && aaStatus.applies && aaStatus.enabled
      ? `<div id="aa-usage-banner">${renderUsageBannerHtml(aaStatus)}</div>`
      : "";
  const body = `
    ${aaBanner}
    <article class="card article-card">
      <div class="flex" style="justify-content:space-between;align-items:flex-start;">
        <div class="flex">
          <span class="badge ${p.kind}">${label[p.kind]}</span>
          ${p.review_status === "rejected" ? `<span class="state rejected">已驳回</span>` : ""}
          <span class="muted">${esc(p.publisher)} · ${date(p.created, true)}${p.updated ? ` · 已编辑 ${date(p.updated)}` : ""}</span>
          ${p.deadline ? `<span class="state ${closed ? "" : "unread"}">${closed ? "已截止 " : "截止 "}${date(p.deadline, true)}</span>` : ""}
        </div>
        ${
          canModifyPost
            ? `<div class="flex">${canEditPost ? btn("go:edit/" + p.id, "编辑内容", "soft") : ""}${btn("recall-post:" + p.id + "?revision=" + p.revision, "撤回", "danger-btn")}</div>`
            : ""
        }
      </div>
      <h1>${esc(p.title)}</h1>
      ${p.subtitle ? `<p class="subtitle">${esc(p.subtitle)}</p>` : ""}
      <div class="body">${esc(p.body)}</div>
      ${filesHtml}
    </article>
    ${fill}
    ${results}`;

  shell(p.kind === "form" || p.kind === "survey" ? "tools" : p.kind, body, {
    title: label[p.kind] + "详情",
    back,
  });

  if (canFill) {
    if (draft) applyAnswerDraft($("#answer"), draft.data);
    updateAnswerProgress();
  }
  if (student() && p.kind === "news" && aaStatus && aaStatus.applies && aaStatus.enabled) {
    startUsageHeartbeat("news", rev, (blockedSt) => {
      shell("news", renderAntiAddictionGuardHtml(blockedSt, "资讯"), {
        title: "资讯详情",
        back,
      });
    });
  }

  let offset = 0;
  let loadingMore = false;
  loadMore = async () => {
    if (loadingMore) return;
    loadingMore = true;
    try {
      const rows = await api("posts/" + id + "/results?offset=" + offset);
      if (rev !== revision) return;
      const seen = new Set(loadedResults.map((r) => r.username));
      const fresh = rows.filter((r) => !seen.has(r.username));
      loadedResults = loadedResults.concat(fresh);
      if ($("#summary-charts")) {
        $("#summary-charts").innerHTML = renderSummaryCharts(p, loadedResults);
      }
      renderFilteredResults(p);
      offset += rows.length;
      if ($("#more")) {
        $("#more").innerHTML =
          rows.length > 0 && offset < p.total
            ? btn("more", `加载更多（已载 ${offset}/${p.total}）`, "soft")
            : "";
      }
    } finally {
      loadingMore = false;
    }
  };
  if (
    canViewSummary() &&
    (p.author === me.id || canModerate()) &&
    p.questions.length > 0 &&
    p.submitted > 0
  ) {
    loadMore().catch(() => {});
  }
}

/* ---------------- ⑥ 私人反馈 ---------------- */
async function writeMessage(rev) {
  shell("feedback", skeletonCardHtml(4), { title: "提交反馈", back: "feedback" });
  const teachers = await api("teachers");
  if (rev !== revision) return;
  const draft = loadDraft("write");
  const body = `
  <form id="write" class="card stack" data-draft-scope="write">
    <h2>提交反馈</h2>
    ${draft ? `<div class="draft-banner" id="draft-banner"><span>已恢复上次反馈草稿（${formatDraftTime(draft.at)}）</span>${btn("discard-draft:write", "清空草稿", "link")}</div>` : ""}
    <div class="stack" style="gap:8px;">
      <span class="setting-label">反馈对象（勾选接收老师）</span>
      <div class="choice-grid">
        ${
          teachers.length
            ? teachers
                .map((t, idx) => {
                  const sub = [t.department, Array.isArray(t.titles) && t.titles.length ? t.titles.join(" / ") : "", t.grade + t.room].filter(Boolean).join(" · ");
                  return `<label class="choice-pill"><input type="radio" name="teacher" value="${t.id}" data-role="${esc(t.role || "teacher")}" ${idx === 0 && !draft?.data?.teacher ? "checked" : ""} required><span class="choice-pill-meta"><span>${esc(t.name)}</span>${sub ? `<small>${esc(sub)}</small>` : ""}</span></label>`;
                })
                .join("")
            : `<p class="muted">暂无可接收反馈的老师</p>`
        }
      </div>
    </div>
    <label>标题<input name="title" required maxlength="120" placeholder="简短概括反馈内容"></label>
    <label>内容<textarea name="body" maxlength="5000" required placeholder="请详细描述你的建议或遇到的问题"></textarea></label>
    <p class="muted" id="write-privacy-hint">仅你和所选老师可见。每人每小时最多提交一条反馈，输入内容自动暂存为草稿。</p>
    <div><button type="submit" class="primary">提交反馈</button></div>
  </form>`;
  shell("feedback", body, { title: "提交反馈", back: "feedback" });
  const fWrite = $("#write");
  const syncPrivacyHint = () => {
    const hint = $("#write-privacy-hint");
    const checked = fWrite?.querySelector('input[name="teacher"]:checked');
    if (!hint || !checked) return;
    hint.textContent = checked.dataset.role === "admin"
      ? "发给管理员的反馈仅你和管理员可见，普通老师无法查看。每人每小时最多提交一条反馈，输入内容自动暂存为草稿。"
      : "仅你和所选老师可见。每人每小时最多提交一条反馈，输入内容自动暂存为草稿。";
  };
  if (draft && fWrite) {
    if (draft.data.teacher) {
      const targetRadio = fWrite.querySelector(`input[name="teacher"][value="${CSS.escape(String(draft.data.teacher))}"]`);
      if (targetRadio) targetRadio.checked = true;
    }
    if (draft.data.title) fWrite.elements.title.value = draft.data.title;
    if (draft.data.body) fWrite.elements.body.value = draft.data.body;
  }
  fWrite?.querySelectorAll('input[name="teacher"]').forEach((r) => {
    r.addEventListener("change", syncPrivacyHint);
  });
  syncPrivacyHint();
}

async function message(id, back, rev) {
  shell("feedback", skeletonCardHtml(4), { title: "反馈详情", back });
  const m = await api("messages/" + id);
  if (rev !== revision) return;
  if (student() && m.reply_post) {
    api("posts/" + m.reply_post + "/read", {})
      .then(() => {
        api("home").then((c) => { counts = c; syncNavBadges(); }).catch(() => {});
      })
      .catch(() => {});
  }
  const isAdminFeedback = m.teacher_role === "admin";
  const replyRole = m.reply_author_role || m.teacher_role;
  const replyBadgeText = replyRole === "admin" ? "管理员回复" : "老师回复";
  const replyMeta = [
    m.reply_author_name || m.teacher_name || "",
    m.reply_created ? date(m.reply_created, true) : "",
  ].filter(Boolean).join(" · ");
  const canRecallMsg = Boolean(me && (m.student === me.id || student() || (isAdminFeedback ? me.role === "admin" : canModerate())));
  const canRecallReply = Boolean(me && m.reply && (m.teacher === me.id || (isAdminFeedback ? me.role === "admin" : canModerate())));
  const replyDraft = !student() && !m.reply ? loadDraft("reply:" + id) : null;
  const followupsHtml = (m.replies || []).map((r) => {
    const badgeText = r.sender_role === "student" ? "学生追问" : r.sender_role === "admin" ? "管理员回复" : "老师回复";
    return `<section class="card stack">
      <div class="flex" style="justify-content:space-between;">
        <div class="flex">
          <span class="badge feedback">${badgeText}</span>
          <span class="muted">${esc(r.sender_name || "")} · ${date(r.created, true)}</span>
        </div>
      </div>
      <p class="body">${esc(r.body)}</p>
    </section>`;
  }).join("");
  const canFollowup = Boolean(m.reply && me && (me.id === m.student || me.id === m.teacher || me.role === "admin" || (!isAdminFeedback && canModerate())));
  const body = `
  <section class="card stack">
    <div class="flex" style="justify-content:space-between;">
      <div class="flex">
        <span class="badge feedback">反馈</span>
        ${isAdminFeedback ? `<span class="badge">仅管理员可见</span>` : ""}
        <span class="muted">${student() ? "发送给 " : esc(m.grade + m.room) + " "}${esc(m.name)}${!student() && isAdminFeedback && m.teacher_name ? ` · 发给 ${esc(m.teacher_name)}` : ""} · ${date(m.created, true)}</span>
      </div>
      ${canRecallMsg ? btn("recall-msg:" + m.id, "撤回反馈", "danger-btn") : ""}
    </div>
    <h2>${esc(m.title)}</h2>
    <p class="body">${esc(m.body)}</p>
  </section>
  ${
    m.reply
      ? `<section class="card stack">
           <div class="flex" style="justify-content:space-between;">
             <div class="flex">
               <span class="badge feedback">${replyBadgeText}</span>
               ${replyMeta ? `<span class="muted">${esc(replyMeta)}</span>` : ""}
             </div>
             ${canRecallReply ? btn("recall-reply:" + m.id, "撤回回复", "soft") : ""}
           </div>
           <p class="body">${esc(m.reply)}</p>
         </section>
         ${followupsHtml}
         ${
           canFollowup
             ? `<form class="card stack" id="reply-followup" data-id="${m.id}">
                  <label>继续回复<textarea name="body" required maxlength="10000" placeholder="继续追问或补充说明..."></textarea></label>
                  <div><button type="submit" class="primary">发送回复</button></div>
                </form>`
             : ""
         }`
      : student()
        ? `<div class="card">${empty(isAdminFeedback ? "等待管理员回复" : "等待老师回复", isAdminFeedback ? "管理员回复后将在通知和反馈中提醒你" : "老师回复后将在通知和反馈中提醒你")}</div>`
        : `<form class="card stack" id="reply" data-id="${m.id}" data-draft-scope="reply:${id}">
             ${replyDraft ? `<div class="draft-banner" id="draft-banner"><span>已恢复上次回复草稿（${formatDraftTime(replyDraft.at)}）</span>${btn("discard-draft:reply:" + id, "清空草稿", "link")}</div>` : ""}
             <label>回复学生<textarea name="body" required maxlength="10000" placeholder="输入回复内容..."></textarea></label>
             <p class="muted">回复只会发送给这位学生，输入自动暂存为草稿。</p>
             <div><button type="submit" class="primary">发送回复</button></div>
           </form>`
  }`;
  shell("feedback", body, { title: "反馈详情", back });
  if (replyDraft && $("#reply") && replyDraft.data.body) {
    $("#reply").elements.body.value = replyDraft.data.body;
  }
}

/* ---------------- ⑦ 发布中心 & 文件上传接口 (/api/media) ---------------- */
const opts = (values) =>
  values.map((s) => `<option>${esc(s)}</option>`).join("");

function addQuestion() {
  $("#questions").insertAdjacentHTML(
    "beforeend",
    `<section class="question stack">
      <div class="flex">
        <select aria-label="题型" class="type" style="width:auto;min-width:110px;">
          ${Object.keys(types).map((k) => `<option value="${k}">${types[k]}</option>`).join("")}
        </select>
        <label class="check-row"><input type="checkbox" class="req" checked><span>必填</span></label>
        <div class="space"></div>
        ${btn("remove", "删除", "link")}
      </div>
      <input placeholder="输入题目内容" class="q" maxlength="300" required>
      <textarea class="options" placeholder="每行一个选项，至少两项" required></textarea>
    </section>`,
  );
}

function renderStagedFiles() {
  const box = $("#staged-files");
  if (!box) return;
  if (!stagedFiles.length) {
    box.innerHTML = "";
    return;
  }
  box.innerHTML = stagedFiles
      .map(
        (s, i) => `<div class="staged-item">
          ${
            s.dataUrl
              ? `<img class="staged-thumb" src="${s.dataUrl}" alt="">`
              : `<span class="file-ext">${fileExtLabel(s.file.name, guessMime(s.file))}</span>`
          }
          <div class="file-info">
            <b>${esc(s.file.name)}</b>
            <small>${formatSize(s.file.size)} · ${esc(guessMime(s.file))}</small>
          </div>
          ${btn("unstage:" + i, `${icon("trash")}移除`, "link")}
        </div>`,
      )
      .join("");
}

function deadlineFieldHtml(valueStr = "") {
  const nextMinute = toBeijingInputValue(Math.floor(Date.now() / 1000) + 60);
  const minStr = valueStr && valueStr < nextMinute ? valueStr : nextMinute;
  return `<div class="stack" style="gap:8px;">
    <label>截止时间（北京时间 UTC+8，选填）<input type="datetime-local" name="deadline" value="${esc(valueStr)}" min="${esc(minStr)}"></label>
    <div class="deadline-presets" role="group" aria-label="快捷截止时间">
      ${[
        ["24h", "+24小时"],
        ["tomorrow20", "明天 20:00"],
        ["3d", "3天后"],
        ["friday18", "本周五 18:00"],
        ["clear", "清空"],
      ]
        .map(([k, t]) => btn("deadline-preset:" + k, t, "chip-btn"))
        .join("")}
    </div>
  </div>`;
}

function renderExistingMedia() {
  const box = $("#existing-media");
  if (!box || !editingPost) return;
  const keep = (editingPost.media || []).filter((m) => !removedMediaIds.has(m.id));
  if (!keep.length) {
    box.innerHTML = "";
    return;
  }
  box.innerHTML = keep
    .map((m) => {
      const t = String(m.type || "").toLowerCase();
      const isImg = t.startsWith("image/");
      const thumb = isImg
        ? `<img class="staged-thumb" src="/api/media/${esc(m.id)}" alt="">`
        : `<span class="file-ext">${fileExtLabel("", t)}</span>`;
      return `<div class="staged-item">
        ${thumb}
        <div class="file-info">
          <b>${isImg ? "已上传图片" : t.startsWith("video/") ? "已上传视频" : "已上传附件"}</b>
          <small>${esc(t)}</small>
        </div>
        ${btn("rm-existing-media:" + m.id, `${icon("trash")}移除`, "link")}
      </div>`;
    })
    .join("");
}

function addFilesToStage(fileList) {
  const incoming = Array.from(fileList || []);
  const keptCount = editingPost
    ? (editingPost.media || []).filter((m) => !removedMediaIds.has(m.id)).length
    : 0;
  for (const file of incoming) {
    if (keptCount + stagedFiles.length >= 9) {
      toast("最多保留 9 个附件");
      break;
    }
    const dup = stagedFiles.some(
      (s) =>
        s.file.name === file.name &&
        s.file.size === file.size &&
        s.file.lastModified === file.lastModified,
    );
    if (dup) continue;
    const mime = guessMime(file);
    if (!["image/jpeg", "image/png", "image/webp", "application/pdf"].includes(mime)) {
      toast(`不支持「${file.name}」的格式，仅支持 JPG、PNG、WebP 图片和 PDF 文件`);
      continue;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      toast(`「${file.name}」超过 10 MB 限制`);
      continue;
    }
    const entry = { file, dataUrl: "" };
    stagedFiles.push(entry);
    // CSP 仅允许 img-src 'self' data:，使用 FileReader 生成 data URL 预览
    if (mime.startsWith("image/")) {
      const reader = new FileReader();
      reader.onload = () => {
        if (!stagedFiles.includes(entry)) return;
        entry.dataUrl = String(reader.result || "");
        renderStagedFiles();
      };
      reader.readAsDataURL(file);
    }
  }
  renderStagedFiles();
}

function capturePublishDraft(form) {
  if (!form) return null;
  const questions = $$(".question").map((el) => ({
    type: el.querySelector(".type").value,
    label: el.querySelector(".q").value,
    required: el.querySelector(".req").checked,
    options: el.querySelector(".options").value,
  }));
  return {
    title: form.elements.title?.value || "",
    subtitle: form.elements.subtitle?.value || "",
    body: form.elements.body?.value || "",
    deadline: form.elements.deadline?.value || "",
    publishAt: form.elements.publish_at?.value || "",
    mode: $("#mode")?.value || "all",
    grade: $("#grade")?.value || "",
    room: $("#room")?.value || "",
    questions,
  };
}

function applyPublishDraft(form, data) {
  if (!form || !data) return;
  if (data.title && form.elements.title) form.elements.title.value = data.title;
  if (data.subtitle && form.elements.subtitle) {
    form.elements.subtitle.value = data.subtitle;
  }
  if (data.body && form.elements.body) form.elements.body.value = data.body;
  if (data.deadline && form.elements.deadline) {
    form.elements.deadline.value = data.deadline;
  }
  if (data.publishAt && form.elements.publish_at) form.elements.publish_at.value = data.publishAt;
  if (Array.isArray(data.questions) && data.questions.length && $("#questions")) {
    $("#questions").innerHTML = "";
    data.questions.forEach((qd) => {
      addQuestion();
      const el = $$(".question").pop();
      if (!el) return;
      el.querySelector(".type").value = qd.type || "single";
      el.querySelector(".q").value = qd.label || "";
      el.querySelector(".req").checked = qd.required !== false;
      const optEl = el.querySelector(".options");
      optEl.value = qd.options || "";
      optEl.hidden = !["single", "multiple"].includes(el.querySelector(".type").value);
      optEl.required = !optEl.hidden;
    });
  }
}

async function composer(kind, rev, editPost = null, editSched = null) {
  editingPost = editPost;
  editingSchedule = editSched;
  removedMediaIds = new Set();
  stagedFiles = [];
  const list = editPost ? [] : await api("groups");
  if (rev !== revision) return;
  if (!editPost) {
    groups = list;
    selected = new Set();
  }
  const actualKind = editPost ? editPost.kind : editSched ? editSched.kind : kind;
  const form = ["form", "survey"].includes(actualKind);
  const lockQuestions = Boolean(editPost && editPost.submitted > 0);
  const scope = editPost || editSched ? "" : "create:" + actualKind;
  const draft = scope ? loadDraft(scope) : null;
  const deadlineVal = editPost
    ? toBeijingInputValue(editPost.deadline)
    : editSched
      ? toBeijingInputValue(editSched.payload?.deadline)
      : "";
  const prefill = editPost || (editSched ? editSched.payload || {} : null);
  const prefillTitle = editPost ? editPost.title : editSched ? editSched.title : "";
  const prefillSub = prefill ? prefill.subtitle || "" : "";
  const prefillBody = prefill ? prefill.body || "" : "";
  const prefillPubAt = editSched ? toBeijingInputValue(editSched.due) : "";

  const allowedKinds = [
    canPublishNotice() ? ["notice", "通知"] : null,
    canPublishNews() ? ["news", "资讯"] : null,
    canPublishForm() ? ["form", "填报"] : null,
    canPublishForm() ? ["survey", "问卷"] : null,
    canNotifyIndividual() ? ["feedback", "定向反馈"] : null,
  ].filter(Boolean);
  if (!editPost && !allowedKinds.some(([k]) => k === actualKind)) {
    if (allowedKinds.length) return go("create/" + allowedKinds[0][0]);
    return go("home");
  }

  const body = `
  <form id="publish" data-kind="${actualKind}" data-edit-id="${editPost ? editPost.id : ""}" data-draft-scope="${scope}" class="stack">
    ${draft ? `<div class="draft-banner" id="draft-banner"><span>已恢复上次编辑草稿（${formatDraftTime(draft.at)}，附件需重新选择）</span>${btn("discard-draft:" + scope, "清空草稿", "link")}</div>` : ""}
    ${lockQuestions ? `<div class="staged-warn">已有 <b>${editPost.submitted}</b> 名学生提交作答，题目已锁定以保护数据；仍可修改标题、副标题、正文、附件及截止时间。</div>` : ""}
    <div class="card stack">
      <h2>${editPost ? "修改内容" : "内容编辑"}</h2>
      ${
        !editPost && allowedKinds.length > 1
          ? `<label>发布类型<select id="pub-kind">${allowedKinds
              .map(([k, t]) => `<option value="${k}"${k === actualKind ? " selected" : ""}>${t}</option>`)
              .join("")}</select></label>`
          : ""
      }
      <label>标题<input name="title" maxlength="120" required placeholder="请输入标题" value="${prefill ? esc(prefillTitle) : ""}"></label>
      <label>副标题<input name="subtitle" maxlength="200" placeholder="选填，简短补充说明" value="${prefill ? esc(prefillSub) : ""}"></label>
      <label>正文<textarea name="body" maxlength="100000" rows="6" placeholder="输入内容，支持长文${editPost || editSched ? "" : "（自动暂存草稿）"}">${prefill ? esc(prefillBody) : ""}</textarea></label>

      <div class="stack" style="gap:8px;">
        <span style="font-size:13px;font-weight:600;color:var(--text-secondary);">文件与媒体附件（最多 9 个）</span>
        ${editPost ? `<div id="existing-media" class="staged-files"></div>` : ""}
        <div class="dropzone" id="dropzone">
          <input name="files" type="file" multiple accept="image/jpeg,image/png,image/webp,.pdf">
          <div class="dropzone-icon">${icon("upload")}</div>
          <b>${editPost ? "点击追加或拖拽新文件到此处" : "点击选择或拖拽文件到此处"}</b>
          <small>支持 JPG、PNG、WebP 图片和 PDF 文件（单个 ≤10 MiB）。</small>
        </div>
        <div id="staged-files" class="staged-files"></div>
        <div id="upload-progress" hidden></div>
      </div>
    </div>

    ${
      form
        ? `<section class="card stack">
             <div class="flex" style="justify-content:space-between;">
               <h2>题目设置</h2>
               ${lockQuestions ? `<span class="state">已锁定（${editPost.submitted} 人已提交）</span>` : btn("add", `${icon("plus")}添加题目`, "soft")}
             </div>
             <div id="questions" class="stack"></div>
             ${deadlineFieldHtml(deadlineVal)}
           </section>`
        : ""
    }

    ${
      editPost
        ? `<section class="card stack">
             <div class="flex" style="justify-content:space-between;">
               <span class="muted">接收对象保持不变：<b>${esc(editPost.audience)}</b> · 共 ${editPost.total} 人</span>
               <div class="flex">
                 ${btn("back:detail/" + editPost.id + "/home", "取消", "soft")}
                 <button type="submit" class="primary">保存修改</button>
               </div>
             </div>
           </section>`
        : `<section class="card stack">
             <span class="setting-label">发布对象（点选接收范围）</span>
             <div class="choice-grid" role="radiogroup" aria-label="发布对象">
               <label class="choice-pill"><input type="radio" name="aud_mode" value="all" ${publishScope() === "all" || me.grade ? "checked" : "disabled"}><span>${publishScope() === "all" ? "全体学生" : me.grade ? "管理范围内全体" : "全体学生（无权限）"}</span></label>
               <label class="choice-pill"><input type="radio" name="aud_mode" value="grade" ${publishScope() === "class" ? "disabled" : publishScope() === "grade" && !me.grade ? "checked" : ""}><span>按年级</span></label>
               <label class="choice-pill"><input type="radio" name="aud_mode" value="class" ${publishScope() === "class" && !me.grade ? "checked" : ""}><span>按班级</span></label>
               <label class="choice-pill"><input type="radio" name="aud_mode" value="students" ${!canNotifyIndividual() ? "disabled" : ""}><span>单个 / 指定学生</span></label>
               ${me.role === "admin" && ["notice", "form", "survey"].includes(actualKind) ? `<label class="choice-pill"><input type="radio" name="aud_mode" value="teachers"><span>所有老师</span></label><label class="choice-pill"><input type="radio" name="aud_mode" value="admins"><span>所有管理员</span></label>` : ""}
             </div>
             <input type="hidden" id="mode" value="${publishScope() === "all" || me.grade ? "all" : publishScope()}">
             <div id="range" class="stack"></div>
             <label>定时发布时间（北京时间，选填）<input type="datetime-local" name="publish_at" value="${esc(prefillPubAt)}"></label>
             <div class="flex" style="justify-content:space-between;">
               <p id="count" class="red"></p>
               <button type="submit" class="primary">${editSched ? "保存定时修改" : "确认发布"}</button>
             </div>
           </section>`
    }
  </form>`;

  shell(form ? "tools" : actualKind, body, {
    title: editPost
      ? "编辑" + label[actualKind]
      : actualKind === "form"
        ? "发布填报/问卷"
        : "发布" + label[actualKind],
    back: editPost ? "detail/" + editPost.id + "/home" : "home",
  });
  if (form) {
    if (editPost && editPost.questions && editPost.questions.length) {
      editPost.questions.forEach((qd) => {
        addQuestion();
        const el = $$(".question").pop();
        if (!el) return;
        el.querySelector(".type").value = qd.type || "single";
        el.querySelector(".q").value = qd.label || "";
        el.querySelector(".req").checked = qd.required !== false;
        const optEl = el.querySelector(".options");
        optEl.value = (qd.options || []).join("\n");
        optEl.hidden = !["single", "multiple"].includes(qd.type);
        optEl.required = !optEl.hidden;
        if (lockQuestions) {
          el.querySelectorAll("input, select, textarea, button").forEach((c) => {
            c.disabled = true;
          });
        }
      });
    } else {
      addQuestion();
    }
  }
  if (editPost) {
    renderExistingMedia();
  } else {
    if (draft && $("#publish")) applyPublishDraft($("#publish"), draft.data);
    if (draft?.data?.mode && $("#mode")) {
      const targetRadio = $(`#publish input[name="aud_mode"][value="${CSS.escape(draft.data.mode)}"]`);
      if (targetRadio && !targetRadio.disabled) {
        targetRadio.checked = true;
        $("#mode").value = draft.data.mode;
      }
    }
  }
  bindDropzone();
  if (!editPost) {
    await changeRange();
    if (draft?.data?.grade && $("#grade")) {
      $("#grade").value = draft.data.grade;
      rooms();
      if (draft?.data?.room && $("#room")) $("#room").value = draft.data.room;
      await previewCount();
    }
  }
}

async function editPostView(id, rev) {
  const p = await api("posts/" + id);
  if (rev !== revision) return;
  if (!canPublishKind(p.kind) || p.author !== me.id) return go("detail/" + id + "/home");
  return composer(p.kind, rev, p);
}

function bindDropzone() {
  const dz = $("#dropzone");
  if (!dz) return;
  ["dragenter", "dragover"].forEach((ev) => {
    dz.addEventListener(ev, (e) => {
      e.preventDefault();
      dz.classList.add("dragover");
    });
  });
  ["dragleave", "drop"].forEach((ev) => {
    dz.addEventListener(ev, (e) => {
      e.preventDefault();
      dz.classList.remove("dragover");
    });
  });
  dz.addEventListener("drop", (e) => {
    if (e.dataTransfer && e.dataTransfer.files) {
      addFilesToStage(e.dataTransfer.files);
    }
  });
}

function audience() {
  const mode = $("#mode").value,
    a = { mode };
  if (mode === "students") a.ids = [...selected];
  if ($("#grade")) a.grade = $("#grade").value;
  if ($("#room")) a.room = $("#room").value;
  return a;
}

async function previewCount() {
  const rev = ++audRev;
  $("#count").textContent = "正在核对范围…";
  try {
    const a = audience();
    const { total } = await api("audience", a);
    const unit =
      a.mode === "teachers"
        ? "名老师"
        : a.mode === "admins"
          ? "名管理员"
          : "名学生";
    if (rev === audRev && $("#count")) {
      $("#count").textContent = "预计发送给 " + total + " " + unit;
    }
  } catch (e) {
    if (rev === audRev && $("#count")) $("#count").textContent = e.message;
  }
}

async function findStudents(offset = 0) {
  const rev = ++searchRev;
  const rows = await api(
    "students?q=" + encodeURIComponent($("#search").value) + "&offset=" + offset,
  );
  if (rev !== searchRev || !$("#choices")) return;
  const html = rows
    .map(
      (r) =>
        `<label><input type="checkbox" class="recipient" value="${r.id}" ${selected.has(r.id) ? "checked" : ""}><span>${esc(r.name + " · " + r.grade + r.room + " · " + r.username)}</span></label>`,
    )
    .join("");
  if (!offset) $("#choices").innerHTML = "";
  $("#choices").insertAdjacentHTML(
    "beforeend",
    html || (!offset ? empty("没有匹配的学生") : ""),
  );
  $("#next").innerHTML =
    rows.length === 50 ? btn("next:" + (offset + 50), "更多学生", "link") : "";
}

async function changeRange() {
  const mode = $("#mode").value;
  $("#range").innerHTML = "";
  if (mode === "students") {
    $("#range").innerHTML =
      '<input id="search" placeholder="搜索姓名或账号"><div class="choose" id="choices"></div><div id="next"></div>';
    await findStudents();
  } else if (!["all", "teachers", "admins"].includes(mode)) {
    $("#range").innerHTML =
      `<select aria-label="年级" id="grade">${opts([...new Set(groups.map((g) => g.grade))])}</select>` +
      (mode === "class" ? '<select aria-label="班级" id="room"></select>' : "");
    rooms();
  }
  await previewCount();
}

function rooms() {
  if ($("#room")) {
    $("#room").innerHTML = opts(
      groups.filter((g) => g.grade === $("#grade").value).map((g) => g.room),
    );
  }
}

async function publish(form, data) {
  const kind = form.dataset.kind;
  const editId = form.dataset.editId ? Number(form.dataset.editId) : null;
  const original = editingPost;
  const isEdit = Boolean(editId && original && original.id === editId);
  if (editId && !isEdit) throw Error("编辑内容已切换，请重新打开");
  const lockQuestions = Boolean(isEdit && editingPost.submitted > 0);
  const isForm = ["form", "survey"].includes(kind);
  const title = String(data.title || "").trim();
  const body = String(data.body || "");
  if (!title) throw Error("请填写标题");

  const files = stagedFiles.map((s) => s.file);
  const keptMediaCount = isEdit
    ? (editingPost.media || []).filter((m) => !removedMediaIds.has(m.id)).length
    : 0;
  if (keptMediaCount + files.length > 9) throw Error("最多保留 9 个附件");

  const questions = lockQuestions
    ? editingPost.questions
    : $$(".question").map((el, idx) => {
        const type = el.querySelector(".type").value;
        const labelText = el.querySelector(".q").value.trim();
        if (!labelText) throw Error(`请填写第 ${idx + 1} 题的题目内容`);
        const isChoice = ["single", "multiple"].includes(type);
        const options = isChoice
          ? el
              .querySelector(".options")
              .value.split(/\r?\n/)
              .map((s) => s.trim())
              .filter(Boolean)
          : [];
        if (isChoice) {
          if (options.length < 2) throw Error(`第 ${idx + 1} 题至少需要两个选项`);
          if (new Set(options).size !== options.length) {
            throw Error(`第 ${idx + 1} 题存在重复选项`);
          }
          if (options.some((o) => o.length > 150)) {
            throw Error(`第 ${idx + 1} 题选项长度不能超过 150 字`);
          }
        }
        return {
          label: labelText,
          type,
          required: el.querySelector(".req").checked,
          options,
        };
      });

  if (isForm && !questions.length) {
    throw Error("问卷和填报至少需要添加 1 道题目");
  }
  if (!body.trim() && !keptMediaCount && !files.length && !questions.length) {
    throw Error("请填写正文或添加附件");
  }

  // The minute-resolution input must not discard seconds on an unchanged deadline.
  const keepDeadline = isEdit && isForm && data.deadline === toBeijingInputValue(original.deadline);
  const deadline = keepDeadline ? original.deadline : isForm ? parseBeijingDeadline(data.deadline) : null;
  if (
    deadline !== null &&
    (!isEdit || deadline !== editingPost.deadline) &&
    deadline <= Math.floor(Date.now() / 1000)
  ) {
    throw Error("截止时间需晚于当前北京时间");
  }

  const publishAt = isEdit ? null : parseBeijingDeadline(data.publish_at, "发布时间");
  if (publishAt !== null && publishAt <= Math.floor(Date.now() / 1000)) {
    throw Error("发布时间需晚于当前北京时间");
  }
  if (publishAt !== null && deadline !== null && deadline <= publishAt) {
    throw Error("截止时间需晚于定时发布时间");
  }
  let a = null;
  if (!isEdit) {
    a = audience();
    const { total } = await api("audience", a);
    const unit =
      a.mode === "teachers"
        ? "名老师"
        : a.mode === "admins"
          ? "名管理员"
          : "名学生";
    const audLabel =
      a.mode === "teachers"
        ? "所有老师"
        : a.mode === "admins"
          ? "所有管理员"
          : a.mode === "students"
            ? "指定学生"
            : a.mode === "class"
              ? `${a.grade || ""}${a.room || ""}`
              : a.mode === "grade"
                ? `${a.grade || ""}`
                : publishScope() === "all"
                  ? "全体学生"
                  : `${me.grade || ""}${me.room || ""}` || "管理范围内学生";
    const ok = await confirmPublishModal({
      kind,
      kindLabel: label[kind] || kind,
      title,
      audienceLabel: audLabel,
      total,
      unit,
      mediaCount: files.length,
      publishAt,
    });
    if (!ok) return;
  }
  const media = [];
  const prog = $("#upload-progress");
  try {
    for (const file of files) {
      const idx = media.length + 1;
      if (prog) {
        prog.hidden = false;
        prog.innerHTML = `<div class="progress-row"><div class="progress-meta"><span>正在上传 ${idx}/${files.length} · ${esc(file.name)}</span><b class="tabular" id="up-pct">0%</b></div><div class="progress-track"><div class="progress-fill" id="up-bar" style="width:0%"></div></div></div>`;
      }
      try {
        const res = await api("media", file, "POST", {
          onProgress: (pct) => {
            if ($("#up-pct")) $("#up-pct").textContent = pct + "%";
            if ($("#up-bar")) $("#up-bar").style.width = pct + "%";
          },
        });
        media.push(res.id);
      } catch (err) {
        if (err.status === 415) {
          throw Error(
            `不支持「${file.name}」的格式，请核对附件类型`,
          );
        }
        throw err;
      }
    }
    if (isEdit) {
      const payload = {
        title,
        subtitle: String(data.subtitle || "").trim(),
        body,
        revision: original.revision,
        add_media: media,
        remove_media: [...removedMediaIds],
      };
      if (!lockQuestions && isForm) payload.questions = questions;
      if (isForm) payload.deadline = deadline;
      await api("posts/" + editId, payload, "PATCH");
      if (prog) prog.hidden = true;
      stagedFiles = [];
      editingPost = null;
      removedMediaIds = new Set();
      toast("已保存修改");
      goBack("detail/" + editId + "/home");
      return;
    }
    if (editingSchedule && !isEdit) {
      if (!publishAt) throw Error("请选择定时发布时间");
      const keptSchedMedia = (editingSchedule.payload?.media || []).filter((id) => !removedMediaIds.has(id));
      await api("scheduled-posts/" + editingSchedule.id, {
        publish_at: publishAt,
        kind,
        title,
        subtitle: String(data.subtitle || "").trim(),
        body,
        questions,
        media: [...keptSchedMedia, ...media],
        audience: a,
        deadline,
      }, "PATCH");
      if (prog) prog.hidden = true;
      stagedFiles = [];
      editingSchedule = null;
      toast("已保存定时发布修改");
      go("scheduled");
      return;
    }
    const result = await api(publishAt ? "scheduled-posts" : "posts", {
      ...(publishAt ? { publish_at: publishAt } : {}),
      kind,
      title,
      subtitle: String(data.subtitle || "").trim(),
      body,
      questions,
      media,
      audience: a,
      deadline,
    });
    if (prog) prog.hidden = true;
    stagedFiles = [];
    clearDraft("create:" + kind);
    toast(publishAt ? "已安排定时发布" : "已发布给 " + result.total + " 人");
    go(publishAt ? "scheduled" : "home");
  } catch (e) {
    if (prog) prog.hidden = true;
    await Promise.allSettled(
      media.map((id) => api("media/" + id, null, "DELETE")),
    );
    throw e;
  }
}

/* ---------------- ⑧ 账号管理 ---------------- */
const header = "账号,姓名,角色,年级,班级,可管理学生账号";
function download(name, text) {
  const url = URL.createObjectURL(
    new Blob(["\uFEFF" + text], { type: "text/csv;charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function exportResultsCsv() {
  if (!current || !loadedResults.length) return toast("请先加载收件明细");
  const cols = [
    "账号",
    "姓名",
    "年级",
    "班级",
    "状态",
    "提交时间",
    ...current.questions.map((q, i) => `${i + 1}.${q.label}`),
  ];
  const lines = [cols.map(csvSafe).join(",")];
  loadedResults.forEach((r) => {
    lines.push(
      [
        r.username,
        r.name,
        r.grade,
        r.room,
        r.sent_at ? "已提交" : r.read_at ? "已读" : "未读",
        r.sent_at ? date(r.sent_at, true) : "",
        ...current.questions.map((q, i) => {
          const a = r.answers ? r.answers[i] : "";
          return Array.isArray(a) ? a.join(" / ") : a || "";
        }),
      ]
        .map(csvSafe)
        .join(","),
    );
  });
  download(`${safeFileName(current.title)}_明细汇总.csv`, lines.join("\r\n"));
  if (loadedResults.length < (current.total || 0)) {
    toast(`已导出已加载的 ${loadedResults.length}/${current.total} 人（如需全部请先加载更多）`);
  } else {
    toast(`已导出汇总 CSV（共 ${loadedResults.length} 人）`);
  }
}

let importPreview = null;

function importText(file) {
  if (importPreview?.file === file) return importPreview.text;
  const text = readImportFile(file);
  importPreview = { file, text };
  text.catch(() => {
    if (importPreview?.text === text) importPreview = null;
  });
  return text;
}

async function readImportFile(file) {
  if (!file?.size) throw Error("请选择非空的 CSV 或 XLSX 文件");
  if (/\.xlsx$/i.test(file.name)) {
    if (file.size > 1048576) throw Error("XLSX 超过 1 MiB，请分批导入");
    const response = await fetch("/api/accounts/xlsx/preview", {
      method: "POST",
      headers: { "X-HLY": "1", "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
      body: file,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw Error(data.detail || "无法读取 Excel 名单");
    return data.csv;
  }
  if (!/\.csv$/i.test(file.name)) throw Error("请选择 CSV 或 XLSX 文件");
  if (file.size > 100000) throw Error("CSV 超过 100 KB，请分批导入");
  return file.text();
}

async function downloadXlsx(path) {
  const response = await fetch("/api/" + path);
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw Error(data.detail || "Excel 导出失败");
  }
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = response.headers.get("content-disposition")?.match(/filename="([^"]+)"/)?.[1] || "石榴云.xlsx";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

function parseCsvLine(line) {
  const out = [];
  let cur = "",
    inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      out.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

function previewCsvImport(text) {
  const box = $("#csv-preview");
  csvPreviewRows = [];
  csvPreviewErrors = 0;
  if (!box) return;
  const clean = String(text || "").replace(/^\uFEFF/, "");
  const rawLines = clean.split(/\r?\n/);
  const head = parseCsvLine(rawLines[0] || "").map((s) => s.trim());
  const expected = [...header.split(","), "职务", "头像"];
  const headerOk = head.length >= 6 && head.length <= 8 &&
    head.every((v, i) => v === expected[i]);
  if (!headerOk) {
    csvPreviewErrors = 1;
    box.innerHTML = `<div class="staged-warn">表头不匹配，请下载账号导入模板</div>`;
    return;
  }
  const seen = new Set();
  const rows = [];
  for (let i = 1; i < rawLines.length; i++) {
    if (!rawLines[i].trim()) continue;
    const cols = parseCsvLine(rawLines[i]);
    const errs = [];
    if (cols.length !== head.length) errs.push("列数与表头不符");
    const [username = "", name = "", rawRole = "", grade = "", room = "", grant = ""] =
      cols.map((s) => s.trim());
    const roleText = rawRole === "新疆籍学生" ? "学生" : rawRole;
    if (!/^[A-Za-z0-9][A-Za-z0-9_.-]{2,39}$/.test(username)) {
      errs.push("账号需为 3–40 位字母/数字/._-");
    } else if (seen.has(username.toLowerCase())) {
      errs.push("账号重复");
    } else {
      seen.add(username.toLowerCase());
    }
    if (!name || name.length > 40) errs.push("姓名无效");
    if (!["学生", "教师"].includes(roleText)) errs.push("角色需为学生/教师");
    if (!["是", "否", ""].includes(grant)) errs.push("授权列需为是/否");
    if (room && !grade) errs.push("填班级需填年级");
    if (roleText === "学生" && (!grade || !room || grant === "是")) {
      errs.push("学生需填年级班级且不可授权");
    }
    if (me.role !== "admin") {
      if (
        roleText !== "学生" ||
        (me.grade && grade !== me.grade) ||
        (me.room && room !== me.room)
      ) {
        errs.push("仅可导入范围内学生");
      }
    }
    rows.push({
      line: i + 1,
      username,
      name,
      roleText,
      grade,
      room,
      grant: grant || "否",
      errs,
    });
  }
  if (!rows.length) {
    csvPreviewErrors = 1;
    box.innerHTML = `<div class="staged-warn">文件中没有检测到账号数据行</div>`;
    return;
  }
  if (rows.length > 100) {
    csvPreviewErrors++;
  }
  csvPreviewRows = rows;
  csvPreviewErrors += rows.filter((r) => r.errs.length).length;
  const okCnt = rows.length - rows.filter((r) => r.errs.length).length;
  box.innerHTML = `<div class="csv-preview-wrap stack" style="gap:8px;">
    <div class="flex" style="justify-content:space-between;">
      <small><b>预检结果：</b>${rows.length} 行 · <span class="ok-txt">${okCnt} 行合法</span>${csvPreviewErrors ? ` · <span class="red">${rows.length - okCnt} 行有误${rows.length > 100 ? "（超过 100 人上限）" : ""}</span>` : ""}</small>
    </div>
    <div tabindex="0" role="region" aria-label="CSV 导入预览表" class="table-wrapper">
      <table class="csv-table">
        <thead>
          <tr><th>行</th><th>账号</th><th>姓名</th><th>角色</th><th>年级班级</th><th>预检</th></tr>
        </thead>
        <tbody>
          ${rows
            .slice(0, 100)
            .map(
              (r) => `<tr class="${r.errs.length ? "is-err" : ""}">
                <th>${r.line}</th>
                <td>${esc(r.username || "—")}</td>
                <td>${esc(r.name || "—")}</td>
                <td>${esc(r.roleText || "—")}</td>
                <td>${esc(r.grade + r.room || "全校")}</td>
                <td>${r.errs.length ? `<span class="red">${esc(r.errs.join("；"))}</span>` : `<span class="ok-txt">通过</span>`}</td>
              </tr>`,
            )
            .join("")}
        </tbody>
      </table>
    </div>
  </div>`;
}

function renderAccountTitles(dept, selectedTitles = [], boxSelector = "#acc-titles-box", chkClass = "acc-title-chk") {
  const box = $(boxSelector);
  if (!box) return;
  const info = DEPARTMENTS.find((d) => d.id === dept) || DEPARTMENTS[0];
  if (!info.titles.length) {
    box.innerHTML = `<small class="muted">选择“新疆籍学生自管会”或“民族教育管理办公室”后可多选对应职务。</small>`;
    return;
  }
  // Preserve legacy labels when an administrator edits unrelated fields.
  const set = new Set(selectedTitles.map((t) =>
    dept === "民族教育管理办公室" && ["主任", "副主任"].includes(t) ? dept + t : t,
  ));
  const choices = [...new Set([...info.titles, ...set])];
  box.innerHTML = `<div class="stack" style="gap:6px;">
    <span class="setting-label">职务（可多选${dept === "新疆籍学生自管会" ? " · 结合上方年级与班级展示" : ""}）</span>
    <div class="choice-grid">
      ${choices
        .map(
          (t) => `<label class="choice-pill"><input type="checkbox" class="${chkClass}" value="${esc(t)}" ${set.has(t) ? "checked" : ""}><span>${esc(t.replace(/^民族教育管理办公室/, ""))}</span></label>`,
        )
        .join("")}
    </div>
  </div>`;
  syncChoicePills(box);
}

function defaultTeacherScope(form) {
  if (form.elements.room?.value.trim()) return "class";
  return form.elements.grade?.value.trim() ? "grade" : "all";
}

function defaultAccountPermsForRole(roleVal, form) {
  const isTeacher = roleVal === "teacher";
  const sc = isTeacher ? defaultTeacherScope(form) : "class";
  return {
    publish: isTeacher,
    publish_news: isTeacher,
    publish_notice: isTeacher,
    publish_form: isTeacher,
    publish_calendar: isTeacher,
    publish_scope: sc,
    notify_individual: isTeacher,
    reply_feedback: isTeacher,
    manage_accounts: false,
    manage_scope: sc,
    view_summary: isTeacher,
    moderate: false,
    anti_addiction: false,
  };
}

function renderPermControls(prefix, isAdm) {
  return `<div class="perm-list">
    <div class="perm-row">
      <label class="perm-check"><input type="checkbox" name="${prefix}_pub_news"><span>1. 发布资讯</span></label>
    </div>
    <div class="perm-row">
      <label class="perm-check"><input type="checkbox" name="${prefix}_pub_notice"><span>2. 发布通知</span></label>
    </div>
    <div class="perm-row">
      <label class="perm-check"><input type="checkbox" name="${prefix}_pub_form"><span>3. 发布填报</span></label>
    </div>
    <div class="perm-row">
      <span style="font-weight:600;">4. 发布范围</span>
      <div class="perm-scope-radios">
        <label class="perm-opt"><input type="radio" name="${prefix}_scope" value="all"><span>全部</span></label>
        <label class="perm-opt"><input type="radio" name="${prefix}_scope" value="grade"><span>仅年级</span></label>
        <label class="perm-opt"><input type="radio" name="${prefix}_scope" value="class" checked><span>仅班级</span></label>
      </div>
    </div>
    <div class="perm-row">
      <label class="perm-check"><input type="checkbox" name="${prefix}_notify_ind"><span>5. 是否可向个人发布通知</span></label>
    </div>
    <div class="perm-row">
      <label class="perm-check"><input type="checkbox" name="${prefix}_reply"><span>6. 是否可回复他人反馈</span></label>
    </div>
    <div class="perm-row">
      <label class="perm-check"><input type="checkbox" name="${prefix}_manage" ${isAdm ? "" : "disabled"}><span>7. 是否可管理账号</span></label>
      <div class="perm-sub-row">
        <span>管理范围</span>
        <div class="perm-scope-radios">
          <label class="perm-opt"><input type="radio" name="${prefix}_manage_scope" value="all" ${isAdm ? "" : "disabled"}><span>全部</span></label>
          <label class="perm-opt"><input type="radio" name="${prefix}_manage_scope" value="grade" ${isAdm ? "" : "disabled"}><span>仅年级</span></label>
          <label class="perm-opt"><input type="radio" name="${prefix}_manage_scope" value="class" checked ${isAdm ? "" : "disabled"}><span>仅班级</span></label>
        </div>
      </div>
    </div>
    <div class="perm-row">
      <label class="perm-check"><input type="checkbox" name="${prefix}_summary"><span>8. 是否可查看填报总结信息</span></label>
    </div>
    <div class="perm-row">
      <label class="perm-check"><input type="checkbox" name="${prefix}_moderate" ${isAdm ? "" : "disabled"}><span>9. 是否可对全部信息进行管理审核</span></label>
    </div>
    <div class="perm-row">
      <label class="perm-check"><input type="checkbox" name="${prefix}_anti_addiction" ${isAdm ? "" : "disabled"}><span>10. 是否可进行防沉迷管控</span></label>
    </div>
    <div class="perm-row">
      <label class="perm-check"><input type="checkbox" name="${prefix}_pub_calendar"><span>11. 是否可发布日历待办/活动</span></label>
    </div>
  </div>`;
}

function syncPermScopeState(form, prefix) {
  if (!form) return;
  const isAdm = me && me.role === "admin";
  const hasPub = Boolean(
    form.elements[`${prefix}_pub_news`]?.checked ||
      form.elements[`${prefix}_pub_notice`]?.checked ||
      form.elements[`${prefix}_pub_form`]?.checked,
  );
  const pubRadios = form.querySelectorAll(`input[name="${prefix}_scope"]`);
  pubRadios.forEach((r) => {
    r.disabled = !hasPub;
  });
  const pubRow = pubRadios[0]?.closest(".perm-row");
  if (pubRow) pubRow.classList.toggle("is-dimmed", !hasPub);

  const hasManage = Boolean(form.elements[`${prefix}_manage`]?.checked);
  const mgRadios = form.querySelectorAll(`input[name="${prefix}_manage_scope"]`);
  mgRadios.forEach((r) => {
    r.disabled = !isAdm || !hasManage;
  });
  const mgSub = mgRadios[0]?.closest(".perm-sub-row");
  if (mgSub) mgSub.classList.toggle("is-dimmed", !isAdm || !hasManage);
}

function applyPermControls(form, prefix, p) {
  if (!form || !p) return;
  const legacyPub = Boolean(p.publish);
  if (form.elements[`${prefix}_pub_news`]) {
    form.elements[`${prefix}_pub_news`].checked = p.publish_news !== undefined ? Boolean(p.publish_news) : legacyPub;
  }
  if (form.elements[`${prefix}_pub_notice`]) {
    form.elements[`${prefix}_pub_notice`].checked = p.publish_notice !== undefined ? Boolean(p.publish_notice) : legacyPub;
  }
  if (form.elements[`${prefix}_pub_form`]) {
    form.elements[`${prefix}_pub_form`].checked = p.publish_form !== undefined ? Boolean(p.publish_form) : legacyPub;
  }
  const scopeVal = p.publish_scope || "class";
  const sr = form.querySelector(`input[name="${prefix}_scope"][value="${scopeVal}"]`);
  if (sr) sr.checked = true;
  if (form.elements[`${prefix}_notify_ind`]) form.elements[`${prefix}_notify_ind`].checked = Boolean(p.notify_individual);
  if (form.elements[`${prefix}_reply`]) form.elements[`${prefix}_reply`].checked = Boolean(p.reply_feedback);
  if (form.elements[`${prefix}_manage`]) form.elements[`${prefix}_manage`].checked = Boolean(p.manage_accounts);
  const manageScopeVal = p.manage_scope || scopeVal || "class";
  const msr = form.querySelector(`input[name="${prefix}_manage_scope"][value="${manageScopeVal}"]`);
  if (msr) msr.checked = true;
  if (form.elements[`${prefix}_summary`]) form.elements[`${prefix}_summary`].checked = Boolean(p.view_summary);
  if (form.elements[`${prefix}_moderate`]) form.elements[`${prefix}_moderate`].checked = Boolean(p.moderate);
  if (form.elements[`${prefix}_anti_addiction`]) form.elements[`${prefix}_anti_addiction`].checked = Boolean(p.anti_addiction);
  if (form.elements[`${prefix}_pub_calendar`]) form.elements[`${prefix}_pub_calendar`].checked = Boolean(p.publish_calendar);
  syncPermScopeState(form, prefix);
}

function readPermControls(form, prefix) {
  const pubNews = Boolean(form.elements[`${prefix}_pub_news`]?.checked);
  const pubNotice = Boolean(form.elements[`${prefix}_pub_notice`]?.checked);
  const pubForm = Boolean(form.elements[`${prefix}_pub_form`]?.checked);
  const sr = form.querySelector(`input[name="${prefix}_scope"]:checked`);
  const msr = form.querySelector(`input[name="${prefix}_manage_scope"]:checked`);
  return {
    publish: Boolean(pubNews || pubNotice || pubForm),
    publish_news: pubNews,
    publish_notice: pubNotice,
    publish_form: pubForm,
    publish_scope: sr ? sr.value : "class",
    notify_individual: Boolean(form.elements[`${prefix}_notify_ind`]?.checked),
    reply_feedback: Boolean(form.elements[`${prefix}_reply`]?.checked),
    manage_accounts: Boolean(form.elements[`${prefix}_manage`]?.checked),
    manage_scope: msr ? msr.value : "class",
    view_summary: Boolean(form.elements[`${prefix}_summary`]?.checked),
    moderate: Boolean(form.elements[`${prefix}_moderate`]?.checked),
    anti_addiction: Boolean(form.elements[`${prefix}_anti_addiction`]?.checked),
    publish_calendar: Boolean(form.elements[`${prefix}_pub_calendar`]?.checked),
  };
}

function applyAccountFormValues(user = null) {
  const form = $("#acc-form");
  if (!form) return;
  editingAccountId = user ? user.id : null;
  if ($("#acc-form-title")) {
    $("#acc-form-title").textContent = user ? `编辑账号：${user.name} · ${user.username}` : "新增单个账号";
  }
  if ($("#acc-cancel-edit")) $("#acc-cancel-edit").hidden = !user;
  if ($("#acc-delete-btn")) {
    $("#acc-delete-btn").hidden = !user || me.role !== "admin" || user.role === "admin";
  }
  form.elements.username.value = user ? user.username : "";
  form.elements.username.readOnly = Boolean(user);
  form.elements.name.value = user ? user.name : "";
  form.elements.password.value = "";
  form.elements.password.placeholder = user
    ? "留空则保持原密码不变（自定义至少 6 位）"
    : "留空则自动生成临时密码（自定义至少 6 位）";
  const rVal = user ? (user.role === "admin" ? "teacher" : user.role) : "student";
  form.elements.role.value = rVal;
  form.elements.grade.value = user ? user.grade || "" : "";
  form.elements.room.value = user ? user.room || "" : "";
  const deptVal = user ? user.department || "" : "";
  form.elements.department.value = deptVal;
  if ($("#acc-active-wrap")) $("#acc-active-wrap").hidden = !user;
  if (form.elements.active) form.elements.active.value = user && !user.active ? "0" : "1";
  renderAccountTitles(deptVal, user ? user.titles || [] : []);

  delete form.dataset.manualScope;
  const p = (user && user.perms) || defaultAccountPermsForRole(rVal, form);
  applyPermControls(form, "p", p);
}

function renderFilteredAccounts() {
  const box = $("#accounts");
  if (!box) return;
  const filtered = loadedAccountsCache.filter((u) => {
    if (accountStatusFilter === "active" && (!u.active || u.must_change)) {
      return false;
    }
    if (accountStatusFilter === "pending" && (!u.active || !u.must_change)) {
      return false;
    }
    if (accountStatusFilter === "disabled" && u.active) return false;
    if (accountRoleFilter !== "all" && u.role !== accountRoleFilter) {
      return false;
    }
    return true;
  });
  const countEl = $("#acc-filter-hint");
  if (countEl) {
    countEl.textContent =
      accountStatusFilter === "all" && accountRoleFilter === "all"
        ? `本页 ${loadedAccountsCache.length} 人`
        : `本页筛选 ${filtered.length} / ${loadedAccountsCache.length} 人`;
  }
  box.innerHTML =
    filtered
      .map((u) => {
        const deptStr = u.department
          ? `${u.department}${u.titles?.length ? `（${u.titles.join(" / ")}）` : ""}`
          : "";
        return `<div class="item acc-item-row${accountIds.has(u.id) ? " is-selected" : ""}" data-uid="${u.id}">
          ${u.role === "admin" ? "" : `<input class="acc" value="${u.id}" type="checkbox" ${accountIds.has(u.id) ? "checked" : ""}>`}
          <div class="info">
            <b>${esc(u.name)} · ${esc(u.username)}</b>
            <div class="meta">${role[u.role]}<span>·</span>${esc(u.grade + u.room) || "全校"}${deptStr ? `<span>·</span>${esc(deptStr)}` : ""}${u.perms?.moderate ? "<span>·</span>信息审核" : ""}${u.manager && u.role === "teacher" ? "<span>·</span>账号管理" : ""}</div>
          </div>
          <span class="state ${u.active ? (u.must_change ? "unread" : "done") : ""}">${u.active ? (u.must_change ? "待改密" : "正常") : "已停用"}</span>
          ${u.role === "admin" ? "" : `<span class="acc-row-actions">${btn("edit-acc:" + u.id, "编辑", "soft acc-edit-btn")}${me.role === "admin" ? btn("del-acc:" + u.id, "删除", "danger-btn acc-del-btn") : ""}</span>`}
        </div>`;
      })
      .join("") || empty("暂无匹配账号", "调整筛选条件或清空搜索关键词");
  updateSelected();
}

async function accountView(rev) {
  accountIds = new Set();
  accountUserMap = new Map();
  accTab = "create";
  accountStatusFilter = "all";
  accountRoleFilter = "all";
  editingAccountId = null;
  csvPreviewRows = null;
  csvPreviewErrors = 0;
  const isAdm = me.role === "admin";
  const body = `
  <div class="admin-grid">
    <section class="card stack">
      <div class="tabs">
        ${btn("acc-tab:create", "新建 / 编辑", accTab === "create" ? "active" : "")}
        ${btn("acc-tab:import", "批量导入", accTab === "import" ? "active" : "")}
        ${btn("acc-tab:multi", "多选设置", accTab === "multi" ? "active" : "")}
      </div>

      <form id="acc-form" class="stack" ${accTab === "create" ? "" : "hidden"}>
        <div class="flex" style="justify-content:space-between;">
          <h2 id="acc-form-title">新增单个账号</h2>
          <button type="button" id="acc-cancel-edit" class="link" data-action="cancel-acc-edit" hidden>切换为新建</button>
        </div>
        <div class="acc-form-grid">
          <label>姓名<input name="name" required maxlength="40" placeholder="真实姓名"></label>
          <label>账号<input name="username" required maxlength="40" placeholder="如 4231401"></label>
          <label>密码<input name="password" maxlength="128" placeholder="留空则自动生成临时密码（自定义至少 6 位）"></label>
          <label>账号性质
            <select name="role" ${isAdm ? "" : "disabled"}>
              <option value="student">学生</option>
              ${isAdm ? '<option value="teacher">教师</option>' : ""}
            </select>
          </label>
          <label>年级<input name="grade" maxlength="40" placeholder="如 高一"></label>
          <label>班级<input name="room" maxlength="40" placeholder="如 1班"></label>
          <label id="acc-active-wrap" hidden>账号状态
            <select name="active">
              <option value="1">正常（启用）</option>
              <option value="0">已停用</option>
            </select>
          </label>
        </div>
        <label>所属部门
          <select name="department">
            ${DEPARTMENTS.map((d) => `<option value="${esc(d.id)}">${esc(d.name)}</option>`).join("")}
          </select>
        </label>
        <div id="acc-titles-box"><small class="muted">选择“新疆籍学生自管会”或“民族教育管理办公室”后可多选对应职务。</small></div>
        <div class="stack" style="gap:8px;padding-top:6px;border-top:1px solid var(--border-color);">
          <span class="setting-label">账号权限配置（10 项细分权限）</span>
          ${renderPermControls("p", isAdm)}
        </div>
        <div class="flex" style="justify-content:space-between;">
          <button type="submit" class="primary">保存账号</button>
          ${isAdm ? `<button type="button" id="acc-delete-btn" class="danger-btn" data-action="del-editing-acc" hidden>删除账号</button>` : ""}
        </div>
      </form>

      <div id="acc-import-pane" class="stack" ${accTab === "import" ? "" : "hidden"}>
        <h2>批量导入账号</h2>
        <p class="muted">支持 UTF-8 CSV 和 Excel（.xlsx），每批最多 100 人。${isAdm ? "教师年级留空表示全校权限。" : "仅可导入范围内学生。"}</p>
        <div class="flex">
          ${btn("template", `${icon("download")}下载 CSV 模板`, "soft")}
          ${btn("xlsx:accounts/xlsx/template", `${icon("download")}下载 Excel 模板`, "soft")}
        </div>
        <form id="import" class="stack">
          <label>选择名单文件<input name="file" type="file" accept=".csv,.xlsx,text/csv,text/plain" required></label>
          <div id="csv-preview"></div>
          <button type="submit" class="primary">导入账号</button>
        </form>
      </div>

      <form id="acc-multi-form" class="stack" ${accTab === "multi" ? "" : "hidden"}>
        <h2>批量多选设置</h2>
        <div class="multi-banner">
          <div class="flex" style="width:100%;justify-content:space-between;">
            <span>已勾选 <b id="multi-selected-count">${accountIds.size}</b> 个账号</span>
            <small class="muted">仅勾选“修改此项”的字段会应用到所选账号</small>
          </div>
          <div id="multi-selected-chips" class="multi-chips"></div>
        </div>

        <div class="multi-field-block" data-multi-block="active">
          <div class="multi-field-head">
            <b>账号状态</b>
            <label class="multi-toggle"><input type="checkbox" class="multi-apply-chk" name="apply_active"><span>修改此项</span></label>
          </div>
          <select name="multi_active">
            <option value="1">启用账号</option>
            <option value="0">停用账号</option>
          </select>
        </div>

        <div class="multi-field-block" data-multi-block="password">
          <div class="multi-field-head">
            <b>密码设置</b>
            <label class="multi-toggle"><input type="checkbox" class="multi-apply-chk" name="apply_password"><span>修改此项</span></label>
          </div>
          <select name="multi_password_mode">
            <option value="keep">保持不变</option>
            <option value="set">统一设密</option>
            <option value="reset">随机重置（生成临时密码清单）</option>
          </select>
          <input name="multi_password" maxlength="128" placeholder="请输入至少 6 位统一新密码" hidden>
        </div>

        <div class="multi-field-block" data-multi-block="role">
          <div class="multi-field-head">
            <b>账号性质</b>
            <label class="multi-toggle"><input type="checkbox" class="multi-apply-chk" name="apply_role" ${isAdm ? "" : "disabled"}><span>修改此项</span></label>
          </div>
          <select name="multi_role" ${isAdm ? "" : "disabled"}>
            <option value="student">学生</option>
            ${isAdm ? '<option value="teacher">教师</option>' : ""}
          </select>
          ${isAdm ? "" : `<small class="muted">仅系统管理员可修改账号性质</small>`}
        </div>

        <div class="multi-field-block" data-multi-block="grade_room">
          <div class="multi-field-head">
            <b>年级与班级</b>
            <label class="multi-toggle"><input type="checkbox" class="multi-apply-chk" name="apply_grade_room"><span>修改此项</span></label>
          </div>
          <div class="acc-form-grid">
            <label>年级<input name="multi_grade" maxlength="40" placeholder="如 高一"></label>
            <label>班级<input name="multi_room" maxlength="40" placeholder="如 1班"></label>
          </div>
          <small class="muted">仅填写年级时可只更新年级而保留各班原班级；留空并勾选“修改此项”可清空。</small>
        </div>

        <div class="multi-field-block" data-multi-block="department">
          <div class="multi-field-head">
            <b>所属部门与职务</b>
            <label class="multi-toggle"><input type="checkbox" class="multi-apply-chk" name="apply_department"><span>修改此项</span></label>
          </div>
          <label>所属部门
            <select name="multi_department">
              ${DEPARTMENTS.map((d) => `<option value="${esc(d.id)}">${esc(d.name)}</option>`).join("")}
            </select>
          </label>
          <div id="acc-multi-titles-box"><small class="muted">选择“新疆籍学生自管会”或“民族教育管理办公室”后可多选对应职务。</small></div>
        </div>

        <div class="multi-field-block" data-multi-block="perms">
          <div class="multi-field-head">
            <b>账号权限配置（10 项细分权限）</b>
            <label class="multi-toggle"><input type="checkbox" class="multi-apply-chk" name="apply_perms"><span>修改此项</span></label>
          </div>
          ${renderPermControls("mp", isAdm)}
        </div>

        <div class="flex" style="justify-content:space-between;">
          <button type="submit" class="primary">应用到所选账号</button>
          ${isAdm ? btn("batch-del-acc", "批量删除所选", "danger-btn") : ""}
        </div>
      </form>
    </section>

    <section class="card stack">
      <div class="flex acc-dir-head" style="justify-content:space-between;">
        <h2>账号名录</h2>
        ${btn("xlsx:accounts/xlsx/export", `${icon("download")}导出 Excel 名录`, "soft")}
        <small id="selected" class="muted">已选 0 人</small>
      </div>
      <input id="find" placeholder="搜索姓名或账号">
      <div class="filter-bar" id="acc-filters">
        <div class="filter-chips" role="tablist" aria-label="按状态筛选">
          ${[
            ["all", "全部"],
            ["active", "正常"],
            ["pending", "待改密"],
            ["disabled", "已停用"],
          ]
            .map(([k, t]) =>
              btn("acc-status:" + k, t, "chip-btn" + (k === "all" ? " active" : "")),
            )
            .join("")}
        </div>
        ${
          me.role === "admin"
            ? `<div class="filter-chips" aria-label="按角色筛选">
                 ${[
                   ["all", "全部角色"],
                   ["student", "学生"],
                   ["teacher", "教师"],
                 ]
                   .map(([k, t]) =>
                     btn("acc-role:" + k, t, "chip-btn is-sub" + (k === "all" ? " active" : "")),
                   )
                   .join("")}
               </div>`
            : ""
        }
      </div>
      <div class="flex">
        <label class="check-row"><input id="all" type="checkbox"><span>本页全选</span></label>
        <small id="acc-filter-hint" class="muted"></small>
        <div class="space"></div>
        ${btn("clear", "清空选择", "link")}
      </div>
      <div class="accounts-list" id="accounts"></div>
      <div class="flex" id="pages"></div>
    </section>
  </div>`;
  const initialAcc = await api("accounts?q=&offset=0");
  if (rev !== undefined && rev !== revision) return;
  shell("accounts", body, { title: "账号管理", back: "home" });
  accOffset = 0;
  loadedAccountsCache = initialAcc.items;
  initialAcc.items.forEach((u) => accountUserMap.set(u.id, u));
  loadedAccountsTotal = initialAcc.total;
  syncPermScopeState($("#acc-form"), "p");
  syncPermScopeState($("#acc-multi-form"), "mp");
  renderFilteredAccounts();
  $("#pages").innerHTML =
    `<small class="muted">共 ${initialAcc.total} 人</small><div class="space"></div>` +
    (50 < initialAcc.total ? btn("page:50", "下一页", "link") : "");
}

/* ---------------- ⑨ 信息管理（全站内容审核与删除） ---------------- */
function renderModerationList(data, offset) {
  const list = $("#mod-list");
  if (list) {
    list.innerHTML =
      data.items
        .map((item) => {
          const isPost = item.item_type === "post";
          const stCls =
            item.review_status === "rejected"
              ? "rejected"
              : item.review_status === "approved"
                ? "done"
                : "unread";
          const stText =
            item.review_status === "rejected"
              ? "已驳回"
              : item.review_status === "approved"
                ? "已通过"
                : "待审核";
          const openRoute = isPost
            ? `detail/${item.id}/moderation`
            : `message/${item.id}/moderation`;
          return `<div class="mod-row">
            <div class="mod-info">
              <div class="flex">
                <span class="badge ${esc(item.kind)}">${label[item.kind] || esc(item.kind)}</span>
                <span class="state ${stCls}">${stText}</span>
                <small class="muted">${esc(item.author_name)} (${esc(item.author_username)}) · ${date(item.created)} · ${esc(item.audience || "")}</small>
              </div>
              <b>${esc(item.title)}</b>
              ${item.snippet ? `<p class="mod-snippet">${esc(item.snippet)}</p>` : ""}
            </div>
            <div class="mod-actions">
              ${btn("go:" + openRoute, "查看", "soft")}
              ${
                isPost
                  ? item.review_status === "rejected"
                    ? btn("mod-review:" + item.id + ":approved", "通过", "soft")
                    : btn("mod-review:" + item.id + ":rejected", "驳回", "soft")
                  : ""
              }
              ${btn(isPost ? "mod-del-post:" + item.id + "?revision=" + item.revision : "mod-del-msg:" + item.id, "删除", "danger-btn")}
            </div>
          </div>`;
        })
        .join("") || empty("暂无符合条件的内容", "尝试切换类型或清空搜索词");
  }
  const pager = $("#mod-pages");
  if (pager) {
    pager.innerHTML =
      (offset ? btn("mod-page:" + Math.max(0, offset - 50), "上一页", "soft") : "") +
      `<small class="muted">共 ${data.total} 条内容</small><div class="space"></div>` +
      (offset + 50 < data.total ? btn("mod-page:" + (offset + 50), "下一页", "soft") : "");
  }
}

async function loadModerationItems(offset = 0) {
  const q = ($("#mod-search") && $("#mod-search").value) || "";
  const data = await api(
    `moderation/items?kind=${encodeURIComponent(modKind)}&status=${encodeURIComponent(modStatus)}&q=${encodeURIComponent(q)}&offset=${offset}`,
  );
  modOffset = offset;
  renderModerationList(data, offset);
}

async function moderationView(rev) {
  const body = `
  <div class="hero-row">
    <div>
      <h1>信息管理</h1>
      <p>全站内容审核与统筹删除（含其他人发布的通知、资讯、填报与反馈）</p>
    </div>
  </div>
  <section class="card stack">
    <input id="mod-search" placeholder="搜索标题、发布人姓名或账号">
    <div class="filter-bar">
      <div class="filter-chips" role="tablist" aria-label="内容分类">
        ${[
          ["all", "全部"],
          ["notice", "通知"],
          ["news", "资讯"],
          ["tools", "填报/问卷"],
          ["feedback", "反馈"],
        ]
          .map(([k, t]) => btn("mod-kind:" + k, t, "chip-btn" + (modKind === k ? " active" : "")))
          .join("")}
      </div>
      <div class="filter-chips" role="tablist" aria-label="审核状态">
        ${[
          ["all", "全部状态"],
          ["approved", "已通过"],
          ["rejected", "已驳回"],
        ]
          .map(([k, t]) => btn("mod-status:" + k, t, "chip-btn is-sub" + (modStatus === k ? " active" : "")))
          .join("")}
      </div>
    </div>
    <div class="card card-flush" id="mod-list">${skeletonRows(5)}</div>
    <div class="flex" id="mod-pages"></div>
  </section>`;
  shell("moderation", body, { title: "信息管理", back: "home" });
  const data = await api(
    `moderation/items?kind=${encodeURIComponent(modKind)}&status=${encodeURIComponent(modStatus)}&q=&offset=0`,
  );
  if (rev !== undefined && rev !== revision) return;
  modOffset = 0;
  renderModerationList(data, 0);
}

function switchAccTab(tab) {
  accTab = tab;
  $$('[data-action^="acc-tab:"]').forEach((b) =>
    b.classList.toggle("active", b.dataset.action === "acc-tab:" + tab),
  );
  if ($("#acc-form")) $("#acc-form").hidden = tab !== "create";
  if ($("#acc-import-pane")) $("#acc-import-pane").hidden = tab !== "import";
  if ($("#acc-multi-form")) $("#acc-multi-form").hidden = tab !== "multi";
}

function syncMultiFormFromSelection(users) {
  const mf = $("#acc-multi-form");
  if (!mf) return;
  mf.querySelectorAll(".multi-apply-chk").forEach((c) => {
    c.checked = false;
  });
  mf.querySelectorAll(".multi-field-block").forEach((b) => {
    b.classList.remove("is-enabled");
  });
  if (mf.elements.multi_password_mode) mf.elements.multi_password_mode.value = "keep";
  if (mf.elements.multi_password) {
    mf.elements.multi_password.hidden = true;
    mf.elements.multi_password.value = "";
  }
  if (!users.length) {
    if (mf.elements.multi_grade) {
      mf.elements.multi_grade.value = "";
      mf.elements.multi_grade.placeholder = "如 高一";
      delete mf.elements.multi_grade.dataset.touched;
    }
    if (mf.elements.multi_room) {
      mf.elements.multi_room.value = "";
      mf.elements.multi_room.placeholder = "如 1班";
      delete mf.elements.multi_room.dataset.touched;
    }
    if (mf.elements.multi_department) mf.elements.multi_department.value = "";
    renderAccountTitles("", [], "#acc-multi-titles-box", "acc-multi-title-chk");
    syncPermScopeState(mf, "mp");
    return;
  }

  const sameActive = users.every((u) => Boolean(u.active) === Boolean(users[0].active));
  if (mf.elements.multi_active && sameActive) {
    mf.elements.multi_active.value = users[0].active ? "1" : "0";
  }

  const sameRole = users.every((u) => u.role === users[0].role);
  if (mf.elements.multi_role && sameRole && users[0].role !== "admin") {
    mf.elements.multi_role.value = users[0].role;
  }

  const sameGrade = users.every((u) => (u.grade || "") === (users[0].grade || ""));
  if (mf.elements.multi_grade) {
    mf.elements.multi_grade.value = sameGrade ? users[0].grade || "" : "";
    mf.elements.multi_grade.placeholder = sameGrade ? "如 高一" : "多项不同（填写后统一修改）";
    delete mf.elements.multi_grade.dataset.touched;
  }

  const sameRoom = users.every((u) => (u.room || "") === (users[0].room || ""));
  if (mf.elements.multi_room) {
    mf.elements.multi_room.value = sameRoom ? users[0].room || "" : "";
    mf.elements.multi_room.placeholder = sameRoom ? "如 1班" : "多项不同（填写后统一修改）";
    delete mf.elements.multi_room.dataset.touched;
  }

  const sameDept = users.every((u) => (u.department || "") === (users[0].department || ""));
  if (mf.elements.multi_department) {
    const deptVal = sameDept ? users[0].department || "" : "";
    mf.elements.multi_department.value = deptVal;
    const sharedTitles = sameDept
      ? (users[0].titles || []).filter((t) => users.every((u) => (u.titles || []).includes(t)))
      : [];
    renderAccountTitles(deptVal, sharedTitles, "#acc-multi-titles-box", "acc-multi-title-chk");
  }

  const pKeys = [
    "publish_news",
    "publish_notice",
    "publish_form",
    "publish_calendar",
    "notify_individual",
    "reply_feedback",
    "manage_accounts",
    "view_summary",
    "moderate",
    "anti_addiction",
  ];
  const sharedPerms = {};
  pKeys.forEach((k) => {
    sharedPerms[k] = users.every((u) => Boolean(u.perms && u.perms[k]));
  });
  sharedPerms.publish = Boolean(
    sharedPerms.publish_news || sharedPerms.publish_notice || sharedPerms.publish_form,
  );
  const firstPubScope = users[0].perms?.publish_scope || "class";
  sharedPerms.publish_scope = users.every(
    (u) => (u.perms?.publish_scope || "class") === firstPubScope,
  )
    ? firstPubScope
    : "class";
  const firstMgScope = users[0].perms?.manage_scope || "class";
  sharedPerms.manage_scope = users.every(
    (u) => (u.perms?.manage_scope || "class") === firstMgScope,
  )
    ? firstMgScope
    : "class";
  applyPermControls(mf, "mp", sharedPerms);
}

function updateSelected(opts = {}) {
  if ($("#selected")) $("#selected").textContent = "已选 " + accountIds.size + " 人";
  if ($("#multi-selected-count")) $("#multi-selected-count").textContent = String(accountIds.size);
  $$(".acc-item-row[data-uid]").forEach((row) => {
    const uid = Number(row.dataset.uid);
    const checked = accountIds.has(uid);
    row.classList.toggle("is-selected", checked);
    const chk = row.querySelector(".acc");
    if (chk) chk.checked = checked;
  });
  if ($("#all")) {
    $("#all").checked =
      $$(".acc").length > 0 && $$(".acc").every((el) => el.checked);
  }
  const chipsBox = $("#multi-selected-chips");
  const selectedUsers = [...accountIds]
    .map((id) => accountUserMap.get(id) || loadedAccountsCache.find((u) => u.id === id))
    .filter(Boolean);
  if (chipsBox) {
    chipsBox.innerHTML = selectedUsers.length
      ? selectedUsers
          .slice(0, 12)
          .map(
            (u) =>
              `<span class="sel-chip"><span>${esc(u.name)}</span><button type="button" data-action="unselect-acc:${u.id}" aria-label="移出 ${esc(u.name)}">×</button></span>`,
          )
          .join("") +
        (selectedUsers.length > 12
          ? `<span class="sel-chip is-more">等共 ${selectedUsers.length} 人</span>`
          : "")
      : `<small class="muted">请在右侧勾选或点击账号行，选 1 人编辑、选 2 人以上统一设置</small>`;
  }
  if (opts.autoSwitch && accTab !== "import") {
    if (accountIds.size === 0) {
      switchAccTab("create");
      applyAccountFormValues(null);
    } else if (accountIds.size === 1) {
      const only = selectedUsers[0];
      if (only) {
        switchAccTab("create");
        applyAccountFormValues(only);
      }
    } else {
      switchAccTab("multi");
      syncMultiFormFromSelection(selectedUsers);
    }
  }
}

async function loadAccounts(offset) {
  const n = ++accRev;
  const { items, total } = await api(
    "accounts?q=" + encodeURIComponent($("#find").value) + "&offset=" + offset,
  );
  if (n !== accRev || !$("#accounts")) return;
  if (offset > 0 && !items.length && total > 0) {
    return loadAccounts(Math.max(0, offset - 50));
  }
  accOffset = offset;
  loadedAccountsCache = items;
  items.forEach((u) => accountUserMap.set(u.id, u));
  loadedAccountsTotal = total;
  renderFilteredAccounts();
  $("#pages").innerHTML =
    (offset ? btn("page:" + (offset - 50), "上一页", "link") : "") +
    `<small class="muted">共 ${total} 人</small><div class="space"></div>` +
    (offset + 50 < total ? btn("page:" + (offset + 50), "下一页", "link") : "");
}

function showCredentials(rows) {
  credentials = rows;
  const body = `
  <section class="card stack cred-print-sheet">
    <div class="cred-print-head">
      <h2>已生成 ${rows.length} 个临时密码</h2>
      <p class="muted">上海市金山中学 · 石榴云临时凭证清单 · 离开本页后不再显示，请逐人安全分发并删除临时文件。</p>
    </div>
    <div class="flex no-print">
      ${btn("export", `${icon("download")}下载临时密码 CSV`, "primary")}
      ${btn("copy-all-creds", `${icon("copy")}复制全部`, "soft")}
      ${btn("print-creds", `${icon("printer")}打印清单`, "outline-btn")}
      ${btn("go:accounts", "返回账号管理", "soft")}
    </div>
    <div class="accounts-list">
      ${rows
        .map(
          (r, i) =>
            `<div class="cred-row"><div class="cred-info"><b>${esc(r.username)}</b><code>${esc(r.password)}</code></div>${btn("copy-cred:" + i, `${icon("copy")}<span>复制</span>`, "link no-print")}</div>`,
        )
        .join("")}
    </div>
  </section>`;
  shell("accounts", body, { title: "临时密码", back: "accounts" });
  window.scrollTo(0, 0);
}

/* ---------------- ⑩ 防沉迷管控 ---------------- */
function renderAntiAddictionWindows(windows = []) {
  const box = $("#aa-windows-list");
  if (!box) return;
  if (!windows.length) {
    box.innerHTML = `<small class="muted">当前未配置工作日开放时段（学生工作日将无法访问天气与资讯）。</small>`;
    return;
  }
  box.innerHTML = windows
    .map(
      (w) => `<div class="aa-window-row">
        <input type="time" class="aa-win-start" value="${esc(w.start || "12:00")}" required aria-label="开始时间">
        <span class="muted">至</span>
        <input type="time" class="aa-win-end" value="${esc(w.end || "13:30")}" required aria-label="结束时间">
        ${btn("aa-del-window", "删除", "link")}
      </div>`,
    )
    .join("");
}

function readAntiAddictionWindows() {
  return $$("#aa-windows-list .aa-window-row").map((row) => ({
    start: row.querySelector(".aa-win-start")?.value || "",
    end: row.querySelector(".aa-win-end")?.value || "",
  }));
}

function renderAntiAddictionStats(data) {
  const box = $("#aa-stats-body");
  if (!box) return;
  const s = data?.summary || {};
  const items = Array.isArray(data?.items) ? data.items : [];
  const days = Number(data?.days || aaDays || 7);
  box.innerHTML = `
    <div class="aa-kpi-grid">
      <div class="aa-kpi-item"><small>今日有使用记录学生</small><strong>${Number(s.active_students || 0)} 人</strong></div>
      <div class="aa-kpi-item"><small>今日全校合计</small><strong>${formatDurationSec(s.today_total_sec)}</strong></div>
      <div class="aa-kpi-item"><small>近 ${days} 天全校合计</small><strong>${formatDurationSec(s.range_total_sec)}</strong></div>
    </div>
    ${
      items.length
        ? `<div class="table-wrapper" tabindex="0" role="region" aria-label="学生防沉迷使用统计">
             <table class="csv-table">
               <thead>
                 <tr>
                   <th>姓名 / 账号</th>
                   <th>年级班级</th>
                   <th>今日天气</th>
                   <th>今日资讯</th>
                   <th>今日合计</th>
                   <th>近 ${days} 天合计</th>
                 </tr>
               </thead>
               <tbody>
                 ${items
                   .map(
                     (r) => `<tr>
                       <th>${esc(r.name)} <small class="muted">${esc(r.username)}</small></th>
                       <td>${esc((r.grade || "") + (r.room || "")) || "—"}</td>
                       <td>${formatDurationSec(r.today_weather_sec)}</td>
                       <td>${formatDurationSec(r.today_news_sec)}</td>
                       <td><b>${formatDurationSec(r.today_total_sec)}</b></td>
                       <td>${formatDurationSec(r.range_total_sec)}</td>
                     </tr>`,
                   )
                   .join("")}
               </tbody>
             </table>
           </div>`
        : empty("暂无匹配学生记录", "尝试调整搜索关键词")
    }`;
}

async function loadAntiAddictionStats() {
  const q = ($("#aa-search") && $("#aa-search").value.trim()) || "";
  const data = await api(`anti-addiction/stats?days=${aaDays}&q=${encodeURIComponent(q)}`);
  renderAntiAddictionStats(data);
}

async function antiAddictionView(rev) {
  shell("anti-addiction", skeletonCardHtml(5), { title: "防沉迷管控", back: "home" });
  const [cfg, stats] = await Promise.all([
    api("anti-addiction/config"),
    api(`anti-addiction/stats?days=${aaDays}&q=`),
  ]);
  if (rev !== revision) return;
  aaConfig = cfg;

  const body = `
  <div class="hero-row">
    <div>
      <h1>防沉迷管控</h1>
      <p>限制学生浏览「天气」与「资讯」的每日总时长与工作日开放时段（学习通知、填报与反馈不受影响）</p>
    </div>
  </div>
  <div class="stack">
    <form id="aa-config-form" class="card stack">
      <h2>规则配置</h2>
      <div class="perm-row">
        <label class="perm-check"><input type="checkbox" name="enabled" ${cfg.enabled ? "checked" : ""}><span>启用学生防沉迷管控</span></label>
      </div>
      <label>每日可使用总时长（分钟，0–1440，天气与资讯合并计算）
        <input type="number" name="daily_limit_minutes" min="0" max="1440" required value="${Number(cfg.daily_limit_minutes ?? 30)}">
      </label>
      <div class="stack" style="gap:8px;">
        <div class="flex" style="justify-content:space-between;">
          <span class="setting-label">工作日开放时段（周一至周五，北京时间）</span>
          ${btn("aa-add-window", `${icon("plus")}添加时段`, "soft")}
        </div>
        <div id="aa-windows-list" class="aa-window-list"></div>
      </div>
      <div class="perm-row">
        <label class="perm-check"><input type="checkbox" name="weekend_all_day" ${cfg.weekend_all_day ? "checked" : ""}><span>休息日全天开放（周六、周日不受工作日时段限制）</span></label>
      </div>
      <div class="flex">
        <button type="submit" class="primary">保存防沉迷配置</button>
      </div>
    </form>

    <section id="aa-stats-card" class="card stack">
      <div class="flex" style="justify-content:space-between;">
        <h2>学生使用统计</h2>
        <div class="flex">
          <div class="filter-chips" role="tablist" aria-label="统计周期">
            ${btn("aa-days:7", "近 7 天", "chip-btn" + (aaDays === 7 ? " active" : ""))}
            ${btn("aa-days:30", "近 30 天", "chip-btn" + (aaDays === 30 ? " active" : ""))}
          </div>
          ${btn("aa-refresh", `${icon("refresh")}<span>刷新</span>`, "soft")}
        </div>
      </div>
      <input id="aa-search" placeholder="搜索学生姓名、账号或班级">
      <div id="aa-stats-body" class="stack"></div>
    </section>
  </div>`;

  shell("anti-addiction", body, { title: "防沉迷管控", back: "home" });
  renderAntiAddictionWindows(cfg.weekday_windows || []);
  renderAntiAddictionStats(stats);
}

/* ---------------- ⑦-c 管理员专属微信风格群聊 ---------------- */
let adminChatMessages = [];
let adminChatMembers = [];
let adminChatHasMore = false;
let adminChatPollTimer = null;
let adminChatSyncing = false;

function stopAdminChatPoll() {
  if (adminChatPollTimer) {
    clearInterval(adminChatPollTimer);
    adminChatPollTimer = null;
  }
}

function renderAdminChatTimeline(scrollToBottom = false) {
  const box = $("#chat-timeline");
  if (!box) return;
  const nearBottom =
    scrollToBottom || box.scrollHeight - box.scrollTop - box.clientHeight < 96;
  const parts = [];
  if (adminChatHasMore) {
    parts.push(`<div class="chat-more-bar">${btn("chat-older", "加载更早消息", "soft")}</div>`);
  }
  if (!adminChatMessages.length) {
    parts.push(empty("暂无群聊消息", "在这里与所有管理员账号实时沟通协作"));
  } else {
    let lastShownTs = 0;
    adminChatMessages.forEach((m) => {
      if (!lastShownTs || m.created - lastShownTs >= 300) {
        parts.push(`<div class="chat-time-divider">${date(m.created, true)}</div>`);
        lastShownTs = m.created;
      }
      if (m.deleted) {
        parts.push(
          `<div class="chat-recalled">${m.sender === me.id ? "你" : esc(m.sender_name)} 撤回了一条消息</div>`,
        );
        return;
      }
      const isSelf = m.sender === me.id;
      parts.push(`<div class="chat-row ${isSelf ? "is-self" : "is-other"}" data-chat-id="${m.id}">
        <span class="chat-avatar" title="${esc(m.sender_name)}">${safeInitial(m.sender_name)}</span>
        <div class="chat-col">
          <div class="chat-sender-meta">
            <b>${esc(m.sender_name)}</b>
            <span>${esc(date(m.created).slice(6))}</span>
          </div>
          <div class="chat-bubble-wrap">
            <div class="chat-bubble">${esc(m.body)}</div>
            ${isSelf ? `<button type="button" class="chat-recall-btn" data-action="chat-recall:${m.id}" aria-label="撤回消息">撤回</button>` : ""}
          </div>
        </div>
      </div>`);
    });
  }
  box.innerHTML = parts.join("");
  if (nearBottom) {
    box.scrollTop = box.scrollHeight;
  }
}

function renderAdminChatHeaderMeta() {
  const countEl = $("#chat-member-count");
  const pillsEl = $("#chat-members-pills");
  if (countEl) countEl.textContent = `${adminChatMembers.length} 位管理员`;
  if (pillsEl) {
    pillsEl.innerHTML = adminChatMembers
      .map((u) => `<span class="chat-member-chip" title="${esc(u.username)}"><i>${safeInitial(u.name)}</i><span>${esc(u.name)}</span></span>`)
      .join("");
  }
}

async function syncAdminChatLatest(forceScroll = false) {
  if (!me || me.role !== "admin" || currentRoute !== "admin-chat" || adminChatSyncing) return;
  adminChatSyncing = true;
  try {
    const lastId = adminChatMessages.length ? adminChatMessages[adminChatMessages.length - 1].id : 0;
    const res = await api(lastId ? `admin-chat/messages?after=${lastId}&limit=100` : "admin-chat/messages?limit=50");
    if (currentRoute !== "admin-chat") return;
    adminChatMembers = res.members || adminChatMembers;
    let changed = false;
    if (!lastId) {
      adminChatMessages = res.messages || [];
      adminChatHasMore = Boolean(res.has_more);
      changed = true;
    } else {
      const recalledSet = new Set(res.recalled_ids || []);
      adminChatMessages.forEach((m) => {
        if (!m.deleted && recalledSet.has(m.id)) {
          m.deleted = true;
          m.body = "";
          changed = true;
        }
      });
      const existing = new Set(adminChatMessages.map((m) => m.id));
      (res.messages || []).forEach((m) => {
        if (!existing.has(m.id)) {
          adminChatMessages.push(m);
          changed = true;
        }
      });
    }
    renderAdminChatHeaderMeta();
    if (changed) renderAdminChatTimeline(forceScroll);
  } finally {
    adminChatSyncing = false;
  }
}

async function loadOlderAdminChat() {
  if (!adminChatMessages.length || !adminChatHasMore) return;
  const firstId = adminChatMessages[0].id;
  const box = $("#chat-timeline");
  const prevH = box ? box.scrollHeight : 0;
  const res = await api(`admin-chat/messages?before=${firstId}&limit=50`);
  if (currentRoute !== "admin-chat") return;
  const existing = new Set(adminChatMessages.map((m) => m.id));
  const prepended = (res.messages || []).filter((m) => !existing.has(m.id));
  adminChatMessages = [...prepended, ...adminChatMessages];
  adminChatHasMore = Boolean(res.has_more);
  renderAdminChatTimeline(false);
  if (box) box.scrollTop = Math.max(0, box.scrollHeight - prevH);
}

async function adminChatView(rev) {
  stopAdminChatPoll();
  adminChatMessages = [];
  adminChatMembers = [];
  adminChatHasMore = false;
  const body = `
  <section class="chat-shell">
    <div class="chat-head">
      <div class="chat-head-left">
        <span class="quick-glyph" style="width:36px;height:36px;">${icon("chat")}</span>
        <div>
          <h2>管理员群聊</h2>
          <small id="chat-member-count">正在连接…</small>
        </div>
      </div>
      <div class="chat-members-pills" id="chat-members-pills"></div>
      <div class="flex" style="gap:6px;">
        ${btn("chat-refresh", `${icon("refresh")}<span>刷新</span>`, "soft")}
      </div>
    </div>
    <div class="chat-timeline" id="chat-timeline" aria-live="polite">
      ${skeletonRows(4)}
    </div>
    <form class="chat-composer" id="admin-chat-form">
      <textarea name="body" maxlength="2000" rows="1" placeholder="输入群聊消息，Enter 发送、Shift+Enter 换行" required enterkeyhint="send"></textarea>
      <button type="submit" class="primary">发送</button>
    </form>
  </section>`;
  shell("admin-chat", body, { title: "管理员群聊", back: "home" });

  const data = await api("admin-chat/messages?limit=50");
  if (rev !== revision || currentRoute !== "admin-chat") return;
  adminChatMessages = data.messages || [];
  adminChatMembers = data.members || [];
  adminChatHasMore = Boolean(data.has_more);
  renderAdminChatHeaderMeta();
  renderAdminChatTimeline(true);

  adminChatPollTimer = setInterval(() => {
    if (!document.hidden && currentRoute === "admin-chat" && me && me.role === "admin") {
      syncAdminChatLatest(false).catch(() => {});
    }
  }, 6000);
}

/* ---------------- 路由 ---------------- */
async function render() {
  $("#site-search")?.close();
  stopUsageHeartbeat();
  stopAdminChatPoll();
  closeLightbox();
  $("#pdf-preview")?.close();
  importPreview = null;
  const rev = ++revision;
  credentials = [];
  const route = location.hash.slice(1) || (me ? "home" : "login");
  const about = route === "settings/about" || route === "about";
  if (about && !history.state?.about) {
    // Keep a settings entry below the child window, including for old bookmarks.
    try {
      if (currentRoute !== "settings") {
        history.replaceState(null, "", "#settings");
        history.pushState({ about: true }, "", "#settings/about");
      } else {
        history.replaceState({ about: true }, "", "#settings/about");
      }
    } catch (e) {}
  }
  const rawRoute = about ? "settings" : route;
  if (currentRoute && currentRoute !== rawRoute) {
    if (!isGoingBack && (!me || currentRoute !== "login")) {
      if (navHistory[navHistory.length - 1] !== currentRoute) {
        navHistory.push(currentRoute);
        if (navHistory.length > 25) navHistory.shift();
      }
    }
    isGoingBack = false;
  }
  currentRoute = rawRoute;
  PomeTimer.route(me && !me.must_change ? userStoragePrefix("timer") : "", toast);
  const [page, k, ...rest] = rawRoute.split("/");
  const back = rest.join("/") || "home";
  if (parent !== window) {
    parent.postMessage(
      { demo, username: me?.username, mode: currentMode },
      location.origin,
    );
  }
  if (about) return aboutView();
  if (root.querySelector(".shell") && me && !me.must_change) {
    const navTab =
      ["weather", "daily", "calendar", "countdown"].includes(page)
        ? "weather"
        : ["home", "news", "notice", "tools", "feedback", "moderation", "accounts", "anti-addiction", "admin-chat", "settings"].includes(page || "home")
          ? (page || "home")
          : "";
    if (navTab) syncNavActive(navTab);
  }
  if (page === "settings") {
    if (k === "features") return featureSwitchesView();
    return settingsView();
  }
  if (!me) return loginView();
  if (me.must_change || page === "password") return passwordView();
  if (page === "profile") return profile();
  if (page === "weather" || page === "daily") return weatherView(rev);
  if (page === "countdown") return countdownView();
  if (page === "calendar") {
    if (/^\d{4}-\d{2}-\d{2}$/.test(k)) {
      calSelectedDate = k;
      [calViewYear, calViewMonth] = k.split("-").map(Number);
    }
    return calendarView(rev);
  }
  if (page === "scheduled" && (!student() || canPublish() || canNotifyIndividual())) return scheduledView(rev, k || "");
  if (page === "edit-schedule" && (!student() || canPublish() || canNotifyIndividual()) && /^\d+$/.test(k)) {
    const task = await api("scheduled-posts/" + k);
    if (rev !== revision) return;
    return composer(task.kind, rev, null, task);
  }
  if (page === "accounts" && canManage()) return accountView(rev);
  if (page === "moderation" && canModerate()) return moderationView(rev);
  if (page === "anti-addiction" && canAntiAddiction()) return antiAddictionView(rev);
  if (page === "admin-chat" && me.role === "admin") return adminChatView(rev);
  if (
    page === "create" &&
    canPublishKind(k) &&
    ["notice", "feedback", "news", "form", "survey"].includes(k)
  ) {
    return composer(k, rev);
  }
  if (page === "write" && student()) return writeMessage(rev);
  if (page === "edit" && (canPublish() || canNotifyIndividual()) && /^\d+$/.test(k)) {
    return editPostView(k, rev);
  }
  if (page === "detail" && /^\d+$/.test(k)) return detail(k, back, rev);
  if (page === "message" && /^\d+$/.test(k)) return message(k, back, rev);
  const countsPromise = api("home")
    .then((c) => {
      counts = c;
      if (rev === revision) syncNavBadges();
      return c;
    })
    .catch(() => counts);
  if (
    ["news", "notice", "tools", "feedback"].includes(page) ||
    (page === "posts" && (!student() || canPublish() || canNotifyIndividual())) ||
    (page === "todo" && student())
  ) {
    return listing(page, k, rev, countsPromise);
  }
  if (page && page !== "home") {
    history.replaceState(null, "", "#home");
  }
  return home(rev, countsPromise);
}

/* ---------------- 事件处理 ---------------- */
function closeLightbox() {
  const existing = document.querySelector(".lightbox");
  if (!existing) return;
  existing.remove();
  document.body.classList.remove("has-modal");
  if (lastLightboxTrigger && lastLightboxTrigger.isConnected) {
    try {
      lastLightboxTrigger.focus({ preventScroll: true });
    } catch (e) {}
  }
  lastLightboxTrigger = null;
}

function openLightbox(src, triggerEl = null) {
  closeLightbox();
  lastLightboxTrigger = triggerEl;
  const box = document.createElement("div");
  box.className = "lightbox";
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-modal", "true");
  box.setAttribute("aria-label", "图片预览");
  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "lightbox-close";
  closeBtn.setAttribute("aria-label", "关闭预览");
  closeBtn.innerHTML = icon("close");
  closeBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    closeLightbox();
  });
  const img = document.createElement("img");
  img.src = src;
  img.alt = "预览图片";
  img.addEventListener("click", (e) => e.stopPropagation());
  box.appendChild(closeBtn);
  box.appendChild(img);
  box.addEventListener("click", closeLightbox);
  document.body.classList.add("has-modal");
  document.body.appendChild(box);
  closeBtn.focus({ preventScroll: true });
}

let cachedTopbarEl = null;
let lastTopbarScrolled = null;

function updateTopbarScroll() {
  if (!cachedTopbarEl || !cachedTopbarEl.isConnected) {
    cachedTopbarEl = document.querySelector(".topbar");
    lastTopbarScrolled = null;
  }
  if (!cachedTopbarEl) return;
  const scrolled = window.scrollY > 4;
  if (scrolled !== lastTopbarScrolled) {
    lastTopbarScrolled = scrolled;
    cachedTopbarEl.classList.toggle("is-scrolled", scrolled);
  }
}

/* All dynamic hits come from the signed-in user's search endpoint. */
const finderIcon = '<svg width="19" height="19" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5"/></svg>';
const searchKinds = {
  all: "全部", news: "资讯", notice: "通知", tools: "填报",
  message: "反馈", calendar: "日历", link: "功能",
};

function searchPages() {
  const links = [
    ["home","首页","待办 未读"], ["news","资讯","新闻 动态"],
    ["notice","通知","公告 收件箱"], ["tools","填报工具","问卷 表单 填报"],
    ["feedback","反馈","消息 回复 建议"], ["weather","天气","气温 穿衣建议"],
    ["calendar","日历","日程 活动 待办"], ["countdown","倒计时","翻页 计时器 日期 计时"],
    ["profile","个人中心","资料 账号"], ["settings","外观设置","主题 字体 壁纸 背景 丝绸 艾德莱斯 石榴红 靛青蓝 孔雀绿 米白丝绸"],
    ["settings/features","功能开关","液态玻璃 档位 折射 透明度 动态效果"],
    ["settings/about","关于石榴云","版本"],
  ];
  if (canPublish()) links.push(["posts","已发布","定时发布"]);
  if (canManage()) links.push(["accounts","账号管理","用户 班级"]);
  if (canModerate()) links.push(["moderation","信息管理","审核"]);
  if (canAntiAddiction()) links.push(["anti-addiction","防沉迷管控","限时"]);
  if (me.role === "admin") links.push(["admin-chat","管理员群聊","沟通"]);
  return links;
}

function openSiteSearch() {
  if (!me || me.must_change || $("#site-search") || $("dialog[open]")) return;
  const owner = me.id;
  const dialog = document.createElement("dialog");
  dialog.className = "search-sheet";
  dialog.id = "site-search";
  dialog.setAttribute("aria-label","全站搜索");
  dialog.innerHTML = `<div class="search-head">
    <label>${finderIcon}<input type="search" autocomplete="off" maxlength="60" aria-label="全站搜索" placeholder="搜索通知、资讯、填报、反馈、日历…" autofocus></label>
    <button type="button" class="search-close">取消</button>
    </div>
    <div class="search-scope" role="group" aria-label="筛选结果">
      ${Object.entries(searchKinds).map(([key,label]) =>
        `<button type="button" data-scope="${key}" aria-pressed="${key === "all"}">${label}</button>`).join("")}
    </div>
    <div class="search-list"></div>
    <div class="search-note" role="status"></div>`;
  document.body.appendChild(dialog);
  const input = dialog.querySelector("input");
  const list = dialog.querySelector(".search-list");
  const note = dialog.querySelector(".search-note");
  const pages = searchPages();
  let timer, generation = 0, scope = "all", rows = [], pending = false, failed = false;
  let targets = [];

  function show() {
    const q = input.value.trim().toLowerCase();
    const byScope = scope === "all" ? rows : rows.filter(row => row.group === scope);
    const pagesHere = pages.filter(([route,title,aliases]) =>
      (scope === "all" || scope === "link") &&
      (!q ? ["notice","tools","calendar","countdown","settings"].includes(route) :
        (title + " " + aliases).toLowerCase().includes(q)));
    const matches = pagesHere.map(([route,title]) => ({route,title,group:"link"}));
    targets = q ? byScope.concat(matches) : matches;
    list.innerHTML = (!q ? '<b class="search-heading">常用功能</b>' : "") + targets.map((hit,i) =>
      `<button type="button" class="find-row" data-hit="${i}">
        <span class="find-kind">${searchKinds[hit.group]}</span>
        <span><b>${esc(hit.title)}</b>${hit.meta ? `<small>${esc(hit.meta)}</small>` : ""}</span>
        ${icon("arrow")}
      </button>`).join("");
    note.textContent = pending ? "正在搜索…" : failed ? "校园内容暂时无法加载，仍可搜索功能。" :
      !q ? "仅搜索你有权查看的内容" : !targets.length ? "没有匹配结果，试试更短的关键词" :
      "显示 " + targets.length + " 条结果";
    list.scrollTop = 0;
  }

  function refresh() {
    clearTimeout(timer);
    const seq = ++generation;
    const q = input.value.trim();
    rows = [];
    failed = false;
    pending = !!q && scope !== "link";
    show();
    if (!pending) return;
    timer = setTimeout(async () => {
      try {
        const data = await api("search", {q});
        if (seq !== generation || !dialog.open || me?.id !== owner) return;
        rows = data.map(row => {
          const feedback = row.kind === "message";
          const calendar = row.kind === "calendar";
          const group = ["form","survey"].includes(row.kind) ? "tools" : row.kind;
          const route = calendar ? "calendar/" + row.date : feedback ?
            "message/" + row.id + "/feedback" : "detail/" + row.id + "/" + group;
          return {route, group, title:row.title, meta:calendar ? row.date :
            [row.publisher, row.created && date(row.created)].filter(Boolean).join(" · ")};
        });
      } catch {
        if (generation !== seq) return;
        failed = true;
      }
      if (generation !== seq || !dialog.open || me?.id !== owner) return;
      pending = false;
      show();
    }, 300);
  }

  function visit(row) {
    if (!row || owner !== me?.id) return;
    dialog.close();
    go(row.route);
  }

  input.addEventListener("input", e => {
    if (!e.isComposing) refresh();
  });
  input.addEventListener("compositionend", refresh);
  input.addEventListener("keydown", e => {
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === "ArrowDown" || e.key === "Enter") {
      e.preventDefault();
      if (e.key === "ArrowDown") list.querySelector("button")?.focus();
      else if (!pending) visit(targets[0]);
    }
  });
  list.addEventListener("keydown", e => {
    if (!["ArrowUp","ArrowDown"].includes(e.key)) return;
    e.preventDefault();
    const button = e.target.closest("button");
    if (e.key === "ArrowDown") button?.nextElementSibling?.focus();
    else if (button?.previousElementSibling?.matches("button")) button.previousElementSibling.focus();
    else input.focus({preventScroll:true});
  });
  dialog.addEventListener("click", e => {
    if (e.target.closest(".search-close")) return dialog.close();
    const filter = e.target.closest("[data-scope]");
    if (filter) {
      const last = scope;
      scope = filter.dataset.scope;
      dialog.querySelectorAll("[data-scope]").forEach(b => b.setAttribute("aria-pressed",String(b===filter)));
      pomeMotion.syncHorizontalPills(true);
      if (last === "link" || scope === "link") refresh();
      else show();
    }
    const hit = e.target.closest("[data-hit]");
    if (hit) visit(targets[Number(hit.dataset.hit)]);
  });
  dialog.addEventListener("close", () => {
    clearTimeout(timer);
    generation++;
    document.body.classList.remove("finding");
    dialog.remove();
  }, {once:true});
  attachDialogOutsideDismissFallback(dialog);
  show();
  dialog.showModal();
  document.body.classList.add("finding");
  pomeMotion.syncHorizontalPills(false);
  input.focus({preventScroll:true});
}
document.addEventListener("keydown", e => {
  if (me && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k" && !me.must_change) {
    e.preventDefault();
    openSiteSearch();
  }
});

async function action(el) {
  const [key, ...rest] = el.dataset.action.split(":");
  const value = rest.join(":");
  if (key === "site-search") return openSiteSearch();
  if (key === "reload-page") {
    el.classList.add("is-spinning");
    location.reload();
    return;
  }
  if (key === "mode") {
    return toggleMode();
  }
  if (key === "set-mode") {
    return applyModePref(value, { notify: true, persist: true });
  }
  if (key === "set-theme") {
    return applyTheme(value, { notify: true, persist: true });
  }
  if (key === "toggle-mountains") {
    return applyMountains(!mountainsEnabled, { notify: true, persist: true });
  }
  if (key === "toggle-mood") {
    return applyMood(!moodEnabled, { notify: true, persist: true });
  }
  if (key === "toggle-glass") {
    return applyGlass(!glassEnabled, { notify: true, persist: true });
  }
  if (key === "toggle-motion" || key === "toggle-transparency") {
    const setting = FEATURE_SWITCHES.find(s => s.action === key);
    return setting.set(!setting.get());
  }
  if (key === "reset-feature-switches") {
    FEATURE_SWITCHES.forEach((s) => s.set(s.def, { notify: false, persist: true }));
    setBackdrop("theme");
    setGlassLevel(window.pomeGlass.defaultLevel);
    toast("已恢复全部功能开关默认设置");
    return;
  }
  if (key === "chat-older") return loadOlderAdminChat();
  if (key === "chat-refresh") {
    await syncAdminChatLatest(true);
    toast("群聊已刷新");
    return;
  }
  if (key === "chat-recall") {
    const ok = await confirmActionModal({
      title: "撤回群聊消息",
      message: "确认撤回这条管理员群聊消息？",
      confirmText: "确认撤回",
      danger: true,
    });
    if (!ok) return;
    await api("admin-chat/messages/" + value, null, "DELETE");
    const target = adminChatMessages.find((m) => String(m.id) === String(value));
    if (target) {
      target.deleted = true;
      target.body = "";
      renderAdminChatTimeline(false);
    }
    toast("已撤回消息");
    return;
  }
  if (key === "toggle-pwd") {
    const input = el.closest(".pwd-wrap")?.querySelector("input");
    if (!input) return;
    const show = input.type === "password";
    input.type = show ? "text" : "password";
    el.setAttribute("aria-pressed", String(show));
    el.setAttribute("aria-label", show ? "隐藏密码" : "显示密码");
    el.innerHTML = show ? icon("eyeOff") : icon("eye");
    input.focus({ preventScroll: true });
    return;
  }
  if (key === "zoom") return openLightbox(value, el);
  if (key === "preview-pdf") {
    const rev = revision;
    const { openPdfPreview } = await import("/static/pdf-preview.mjs");
    if (rev === revision && !$("#pdf-preview")?.open) return openPdfPreview(value);
    return;
  }
  if (key === "xlsx") return downloadXlsx(value);
  if (key === "cal-open-ym") {
    return openCalendarYmModal();
  }
  if (key === "cal-prev") {
    const [ny, nm] = shiftMonth(calViewYear, calViewMonth, -1);
    switchCalendarMonth(ny, nm);
    return;
  }
  if (key === "cal-next") {
    const [ny, nm] = shiftMonth(calViewYear, calViewMonth, 1);
    switchCalendarMonth(ny, nm);
    return;
  }
  if (key === "cal-today") {
    const d = new Date();
    calSelectedDate = todayYmd();
    switchCalendarMonth(d.getFullYear(), d.getMonth() + 1);
    return;
  }
  if (key === "cal-pick") {
    calSelectedDate = value;
    rerenderCalendarSlot(true);
    return;
  }
  if (key === "cal-toggle-form") {
    calShowForm = !calShowForm;
    if (!calShowForm) calFormDraft = null;
    rerenderCalendarSlot(false);
    return;
  }
  if (key === "pin-event" || key === "unpin") {
    const id = Number(value);
    const on = key === "pin-event" && !pinnedIds().includes(id);
    if (!setPinned(id, on)) return;
    if (key === "unpin") {
      const section = el.closest(".pin-agenda");
      el.closest(".pin-row")?.remove();
      if (!section.querySelector(".pin-row")) section.remove();
    } else {
      el.setAttribute("aria-pressed", String(on));
      el.textContent = on ? "✓ 首页已显示" : "显示在首页";
    }
    toast(on ? "已添加到首页" : "已从首页移除，日历中保留");
    return;
  }
  if (key === "cal-del") {
    const ok = await confirmActionModal({
      title: "删除日历待办/活动",
      message: "确认删除这条日历待办/活动吗？删除后无法恢复。",
      confirmText: "确认删除",
      danger: true,
    });
    if (!ok) return;
    await api("calendar/" + value, null, "DELETE");
    if (pinnedIds().includes(Number(value))) setPinned(Number(value), false);
    removeEventFromCache(value);
    rerenderCalendarSlot(true);
    loadCalendarMonth(calViewYear, calViewMonth, true).catch(() => {});
    toast("已删除待办/活动");
    return;
  }
  if (key === "edit-schedule") return go("edit-schedule/" + value);
  if (key === "cancel-schedule") {
    const ok = await confirmActionModal({
      title: "移除定时发布记录",
      message: "确认移除这条定时发布记录？未发送的任务将随之取消。",
      confirmText: "确认移除",
      danger: true,
    });
    if (!ok) return;
    await api("scheduled-posts/" + value, null, "DELETE");
    await render();
    return;
  }
  if (key === "go") return go(value);
  if (key === "close-about") return go("settings");
  if (key === "back") return goBack(value);
  if (key === "demo" && demo) {
    return login({ username: value, password: "DemoOnly2026" });
  }
  if (key === "logout") {
    disconnectLiveSocket();
    stopUsageHeartbeat();
    lastAntiAddictionStatus = null;
    try {
      await api("logout", {});
    } catch (err) {
      throw Error("退出登录未完成，请确认网络连接后重试");
    }
    clearUserSessionData();
    resetNavHistory();
    me = null;
    return go("login");
  }
  if (key === "retry-queue") return flushRetryQueue(false);
  if (key === "clear-queue") {
    setRetryQueue([]);
    return toast("已清空待发队列");
  }
  if (key === "discard-draft") {
    clearDraft(value);
    const banner = $("#draft-banner");
    if (banner) banner.remove();
    toast("已清空草稿");
    if (value.startsWith("create:")) {
      const kind = value.split(":")[1];
      return composer(kind, revision);
    }
    if (value === "write") return writeMessage(revision);
    if (value.startsWith("reply:")) {
      const f = $("#reply");
      if (f && f.elements.body) f.elements.body.value = "";
      return;
    }
    if (value.startsWith("answer:")) {
      const f = $("#answer");
      if (f) {
        f.reset();
        updateAnswerProgress();
      }
      return;
    }
    return;
  }
  if (key === "jump-missing") {
    const form = $("#answer");
    if (!form) return;
    const st = getAnswerCompletion(form);
    if (st.firstMissing >= 0) {
      const fs = form.querySelector(`fieldset[data-qid="${st.firstMissing}"]`);
      if (fs) {
        fs.classList.add("is-missing");
        fs.scrollIntoView({ behavior: pomeMotion.reduced() ? "auto" : "smooth", block: "center" });
        const first = fs.querySelector("input, textarea");
        if (first) first.focus({ preventScroll: true });
      }
    }
    return;
  }
  if (key === "review-answer") return openAnswerReviewDialog();
  if (key === "result-filter") {
    resultFilter = value;
    if (current) renderFilteredResults(current);
    return;
  }
  if (key === "copy-unsubmitted") {
    if (!current) return;
    const hasQ = current.questions.length > 0;
    const list = loadedResults.filter((r) => (hasQ ? !r.sent_at : !r.read_at));
    if (!list.length) return toast("当前没有需要提醒的学生");
    const byClass = new Map();
    list.forEach((r) => {
      const cls = r.grade + r.room || "未分班";
      if (!byClass.has(cls)) byClass.set(cls, []);
      byClass.get(cls).push(r.name);
    });
    const text =
      `【${current.title}】${hasQ ? "未提交" : "未读"}名单（已加载 ${loadedResults.length}/${current.total} 人中共 ${list.length} 人）：\n` +
      [...byClass.entries()]
        .map(([cls, names]) => `${cls}：${names.join("、")}`)
        .join("\n");
    return copyText(text, `已复制 ${list.length} 人名单`);
  }
  if (key === "acc-status") {
    accountStatusFilter = value;
    $$('[data-action^="acc-status:"]').forEach((b) =>
      b.classList.toggle("active", b.dataset.action === "acc-status:" + value),
    );
    return renderFilteredAccounts();
  }
  if (key === "acc-role") {
    accountRoleFilter = value;
    $$('[data-action^="acc-role:"]').forEach((b) =>
      b.classList.toggle("active", b.dataset.action === "acc-role:" + value),
    );
    return renderFilteredAccounts();
  }
  if (key === "copy-cred") {
    const r = credentials[Number(value)];
    if (!r) return;
    const ok = await copyText(r.password, `已复制 ${r.username} 的临时密码`);
    if (ok) {
      el.innerHTML = `${icon("check")}<span>已复制</span>`;
      el.classList.add("is-copied");
    }
    return;
  }
  if (key === "copy-all-creds") {
    const text = credentials
      .map((r) => `${r.username}\t${r.password}`)
      .join("\n");
    return copyText(text, `已复制 ${credentials.length} 条账号与临时密码`);
  }
  if (key === "print-creds") {
    window.print();
    return;
  }
  if (key === "more") return loadMore && loadMore();
  if (key === "export-results") return exportResultsCsv();
  if (key === "add") {
    addQuestion();
    scheduleDraftSave($("#publish"));
    return;
  }
  if (key === "remove") {
    el.closest(".question").remove();
    scheduleDraftSave($("#publish"));
    return;
  }
  if (key === "unstage") {
    stagedFiles.splice(Number(value), 1);
    return renderStagedFiles();
  }
  if (key === "rm-existing-media") {
    removedMediaIds.add(value);
    return renderExistingMedia();
  }
  if (key === "deadline-preset") {
    const input = $('#publish input[name="deadline"]');
    if (input) {
      input.value = presetDeadlineValue(value);
      scheduleDraftSave($("#publish"));
    }
    return;
  }
  if (key === "next") return findStudents(+value);
  if (key === "template") {
    return download(
      "石榴云账号导入模板.csv",
      header +
        "\r\ns001,示例同学,学生,高一,1班,否\r\n" +
        (me.role === "admin" ? "t001,示例老师,教师,高一,1班,否\r\n" : ""),
    );
  }
  if (key === "export") {
    return download(
      "临时密码.csv",
      "账号,临时密码\r\n" +
        credentials
          .map((x) => `${csvSafe(x.username)},${csvSafe(x.password)}`)
          .join("\r\n"),
    );
  }
  if (key === "page") return loadAccounts(+value);
  if (key === "aa-add-window") {
    const wins = readAntiAddictionWindows();
    if (wins.length >= 12) return toast("最多配置 12 个开放时段");
    wins.push({ start: "12:00", end: "13:30" });
    renderAntiAddictionWindows(wins);
    return;
  }
  if (key === "aa-del-window") {
    el.closest(".aa-window-row")?.remove();
    const wins = readAntiAddictionWindows();
    if (!wins.length) renderAntiAddictionWindows([]);
    return;
  }
  if (key === "aa-days") {
    aaDays = Number(value) === 30 ? 30 : 7;
    $$('[data-action^="aa-days:"]').forEach((b) =>
      b.classList.toggle("active", b.dataset.action === "aa-days:" + aaDays),
    );
    return loadAntiAddictionStats();
  }
  if (key === "aa-refresh") {
    toast("正在刷新统计…");
    return loadAntiAddictionStats();
  }
  if (key === "open-weather") return openWeatherDialog();
  if (key === "recall-post") {
    const ok = await confirmActionModal({
      title: "撤回并删除内容",
      message: "确认撤回并删除这条内容？撤回后已发收件箱记录将一并撤销。",
      confirmText: "确认撤回",
      danger: true,
    });
    if (!ok) return;
    await api("posts/" + value, null, "DELETE");
    toast("已撤回内容");
    return goBack("home");
  }
  if (key === "recall-msg") {
    const ok = await confirmActionModal({
      title: "撤回反馈",
      message: "确认撤回这条反馈？",
      confirmText: "确认撤回",
      danger: true,
    });
    if (!ok) return;
    await api("messages/" + value, null, "DELETE");
    toast("已撤回反馈");
    return goBack("feedback");
  }
  if (key === "recall-reply") {
    const ok = await confirmActionModal({
      title: "撤回回复",
      message: "确认撤回这条反馈回复？",
      confirmText: "确认撤回",
      danger: true,
    });
    if (!ok) return;
    await api("messages/" + value + "/reply", null, "DELETE");
    toast("已撤回回复");
    return render();
  }
  if (key === "acc-tab") {
    if (value === "create") {
      if (accountIds.size > 1) {
        accountIds.clear();
        applyAccountFormValues(null);
        updateSelected();
      } else if (accountIds.size === 1) {
        const only = accountUserMap.get([...accountIds][0]);
        if (only) applyAccountFormValues(only);
      } else {
        applyAccountFormValues(null);
      }
      switchAccTab("create");
      return;
    }
    if (value === "multi") {
      switchAccTab("multi");
      const users = [...accountIds]
        .map((id) => accountUserMap.get(id) || loadedAccountsCache.find((u) => u.id === id))
        .filter(Boolean);
      syncMultiFormFromSelection(users);
      updateSelected();
      return;
    }
    switchAccTab(value);
    return;
  }
  if (key === "edit-acc") {
    const uid = Number(value);
    if (!accountUserMap.has(uid) && !loadedAccountsCache.find((x) => x.id === uid)) return;
    accountIds = new Set([uid]);
    updateSelected({ autoSwitch: true });
    $("#acc-form")?.scrollIntoView({ behavior: pomeMotion.reduced() ? "auto" : "smooth", block: "start" });
    return;
  }
  if (key === "cancel-acc-edit") {
    accountIds.clear();
    updateSelected({ autoSwitch: true });
    return;
  }
  if (key === "unselect-acc") {
    accountIds.delete(Number(value));
    updateSelected({ autoSwitch: true });
    return;
  }
  if (key === "del-acc" || key === "del-editing-acc") {
    if (me.role !== "admin") return toast("仅系统管理员可删除账号");
    const uid = key === "del-editing-acc" ? editingAccountId : Number(value);
    const u = accountUserMap.get(uid) || loadedAccountsCache.find((x) => x.id === uid);
    if (!uid || !u || u.role === "admin") return toast("不可删除此账号");
    const ok = await confirmActionModal({
      title: "永久删除账号",
      message: `确认永久删除账号「${u.name} (${u.username})」？该账号的会话、收件记录、反馈与发布内容将被一并清除，无法恢复。`,
      confirmText: "确认删除",
      danger: true,
    });
    if (!ok) return;
    await api("accounts/" + uid, null, "DELETE");
    accountIds.delete(uid);
    accountUserMap.delete(uid);
    if (editingAccountId === uid) applyAccountFormValues(null);
    await loadAccounts(accOffset);
    updateSelected({ autoSwitch: true });
    toast(`已删除账号 ${u.name}`);
    return;
  }
  if (key === "batch-del-acc") {
    if (me.role !== "admin") return toast("仅系统管理员可删除账号");
    const ids = [...accountIds];
    if (!ids.length) return toast("请先在右侧勾选要删除的账号");
    const ok = await confirmActionModal({
      title: "批量永久删除账号",
      message: `确认永久删除已勾选的 ${ids.length} 个账号？相关会话、收件记录、反馈与发布内容将被一并清除，无法恢复。`,
      confirmText: `确认删除 (${ids.length})`,
      danger: true,
    });
    if (!ok) return;
    const res = await api("accounts/batch-delete", { ids });
    ids.forEach((id) => accountUserMap.delete(id));
    accountIds.clear();
    applyAccountFormValues(null);
    await loadAccounts(0);
    updateSelected({ autoSwitch: true });
    toast(`已删除 ${res.deleted} 个账号`);
    return;
  }
  if (key === "mod-kind") {
    modKind = value;
    $$('[data-action^="mod-kind:"]').forEach((b) =>
      b.classList.toggle("active", b.dataset.action === "mod-kind:" + value),
    );
    return loadModerationItems(0);
  }
  if (key === "mod-status") {
    modStatus = value;
    $$('[data-action^="mod-status:"]').forEach((b) =>
      b.classList.toggle("active", b.dataset.action === "mod-status:" + value),
    );
    return loadModerationItems(0);
  }
  if (key === "mod-page") return loadModerationItems(Number(value));
  if (key === "mod-review") {
    const [pid, st] = value.split(":");
    await api(`moderation/posts/${pid}/review`, { status: st });
    toast(st === "approved" ? "已审核通过" : "已驳回隐藏");
    return loadModerationItems(modOffset);
  }
  if (key === "mod-del-post") {
    const ok = await confirmActionModal({
      title: "全站永久删除",
      message: "确认从全站永久删除这条内容？所有收件箱记录将同步移除。",
      confirmText: "永久删除",
      danger: true,
    });
    if (!ok) return;
    await api("posts/" + value, null, "DELETE");
    toast("已删除内容");
    return loadModerationItems(modOffset);
  }
  if (key === "mod-del-msg") {
    const ok = await confirmActionModal({
      title: "全站永久删除反馈",
      message: "确认从全站永久删除这条反馈？",
      confirmText: "永久删除",
      danger: true,
    });
    if (!ok) return;
    await api("messages/" + value, null, "DELETE");
    toast("已删除反馈");
    return loadModerationItems(modOffset);
  }
  if (key === "clear") {
    accountIds.clear();
    updateSelected({ autoSwitch: true });
  }
}

async function submit(form, opts = {}) {
  const values = new FormData(form),
    data = Object.fromEntries(values);
  if (form.id === "login") return login(data);
  if (form.id === "password") {
    if (String(data.new || "").trim().length < 6) {
      throw Error("新密码至少需要 6 位有效字符");
    }
    if (data.new === data.old) throw Error("请使用不同于原密码的新密码");
    if (data.new !== data.confirm) throw Error("两次密码不一致");
    await api("password", { old: data.old, new: data.new });
    disconnectLiveSocket();
    stopUsageHeartbeat();
    lastAntiAddictionStatus = null;
    clearUserSessionData();
    me = null;
    toast("密码已修改，请重新登录");
    go("login");
  }
  if (form.id === "publish") return publish(form, data);
  if (form.id === "answer") {
    for (let i = 0; i < current.questions.length; i++) {
      const q = current.questions[i];
      if (!q.required) continue;
      const sel = values.getAll("q" + i);
      const missing =
        q.type === "multiple" || q.type === "single"
          ? sel.length === 0
          : !String(sel[0] || "").trim();
      if (missing) {
        const fs = form.querySelector(`fieldset[data-qid="${i}"]`);
        if (fs) {
          fs.classList.add("is-missing");
          fs.scrollIntoView({ behavior: pomeMotion.reduced() ? "auto" : "smooth", block: "center" });
          const first = fs.querySelector("input, textarea");
          if (first) first.focus({ preventScroll: true });
        }
        throw Error(`请完成第 ${i + 1} 题`);
      }
    }
    const st = getAnswerCompletion(form);
    if (!opts.skipConfirm) {
      const ok = await confirmActionModal({
        title: `提交${label[current.kind] || "问卷"}`,
        message: `确认提交「${current.title}」？已答 ${st.answered}/${st.total} 题${st.skippedOpt ? `（${st.skippedOpt} 道选填未填）` : ""}，实名提交后不可修改。`,
        confirmText: "确认提交",
      });
      if (!ok) return;
    }
    const answers = current.questions.map((q, i) => {
      const sel = values.getAll("q" + i);
      if (q.type === "multiple") return sel.map((j) => q.options[j]);
      if (q.type === "single") return q.options[sel[0]] || null;
      return sel[0];
    });
    const path = "posts/" + current.id + "/submit";
    const payload = { answers, revision: current.revision };
    try {
      await api(path, payload);
      clearDraft(form.dataset.draftScope);
      toast("提交成功");
      go("tools");
    } catch (err) {
      if (err.isNetwork || err.status >= 502) {
        enqueueRetry({
          path,
          method: "POST",
          body: payload,
          label: `问卷提交：${current.title}`,
        });
        toast("网络异常，答卷已暂存待发队列，联网后自动补交");
        return;
      }
      throw err;
    }
  }
  if (form.id === "write") {
    if (!String(data.title || "").trim() || !String(data.body || "").trim()) {
      throw Error("请填写反馈标题与内容");
    }
    const payload = { ...data, teacher: Number(data.teacher) };
    try {
      await api("messages", payload);
      clearDraft("write");
      toast("反馈已发送");
      go("feedback/mine");
    } catch (err) {
      if (err.isNetwork || err.status >= 502) {
        enqueueRetry({
          path: "messages",
          method: "POST",
          body: payload,
          label: `学生反馈：${data.title}`,
        });
        clearDraft("write");
        toast("网络异常，反馈已加入待发队列，联网后自动重试");
        return;
      }
      throw err;
    }
  }
  if (form.id === "admin-chat-form") {
    const text = String(data.body || "").trim();
    if (!text) return;
    const msg = await api("admin-chat/messages", { body: text });
    if (form.elements.body) {
      form.elements.body.value = "";
      form.elements.body.focus({ preventScroll: true });
    }
    if (msg && msg.id && !adminChatMessages.some((m) => m.id === msg.id)) {
      adminChatMessages.push(msg);
    }
    renderAdminChatTimeline(true);
    return;
  }
  if (form.id === "reply-followup") {
    const text = String(data.body || "").trim();
    if (!text) throw Error("请填写回复内容");
    await api("messages/" + form.dataset.id + "/followup", { body: text });
    toast("已发送回复");
    await render();
    return;
  }
  if (form.id === "reply") {
    if (!String(data.body || "").trim()) throw Error("请填写回复内容");
    const path = "messages/" + form.dataset.id + "/reply";
    try {
      await api(path, data);
      clearDraft("reply:" + form.dataset.id);
      toast("回复已发送");
      go("feedback");
    } catch (err) {
      if (err.isNetwork || err.status >= 502) {
        enqueueRetry({
          path,
          method: "POST",
          body: data,
          label: "反馈回复",
        });
        clearDraft("reply:" + form.dataset.id);
        toast("网络异常，回复已加入待发队列，联网后自动重试");
        return;
      }
      throw err;
    }
  }
  if (form.id === "acc-form") {
    const username = String(form.elements.username.value || "").trim();
    const name = String(form.elements.name.value || "").trim();
    const password = String(form.elements.password.value || "").trim();
    if (password && password.length < 6) {
      throw Error(editingAccountId ? "新密码至少需要 6 位" : "自定义密码至少需要 6 位");
    }
    const roleVal = form.elements.role.value || "student";
    const grade = String(form.elements.grade.value || "").trim();
    const room = String(form.elements.room.value || "").trim();
    const department = form.elements.department.value || "";
    const titles = $$(".acc-title-chk:checked").map((c) => c.value);
    const permsPayload = readPermControls(form, "p");
    if (editingAccountId) {
      await api("accounts/" + editingAccountId, {
        name,
        password,
        role: roleVal,
        grade,
        room,
        department,
        titles,
        active: form.elements.active ? form.elements.active.value !== "0" : true,
        perms: permsPayload,
      }, "PATCH");
      toast("已更新账号信息");
      accountIds.clear();
      await loadAccounts(accOffset);
      updateSelected({ autoSwitch: true });
      return;
    }
    const res = await api("accounts", {
      username,
      name,
      password,
      role: roleVal,
      grade,
      room,
      department,
      titles,
      perms: permsPayload,
    });
    if (res.credentials && res.credentials.length) {
      showCredentials(res.credentials);
      return;
    }
    toast("已创建账号 " + res.user.username);
    applyAccountFormValues(null);
    await loadAccounts(0);
    return;
  }
  if (form.id === "acc-multi-form") {
    const ids = [...accountIds];
    if (!ids.length || ids.length > 100) {
      throw Error("请先在右侧账号名录勾选 1 至 100 个账号");
    }
    const applyActive = Boolean(form.elements.apply_active?.checked);
    const applyPassword = Boolean(form.elements.apply_password?.checked);
    const applyRole = Boolean(form.elements.apply_role?.checked);
    const applyGradeRoom = Boolean(form.elements.apply_grade_room?.checked);
    const applyDepartment = Boolean(form.elements.apply_department?.checked);
    const applyPerms = Boolean(form.elements.apply_perms?.checked);
    if (
      !applyActive &&
      !applyPassword &&
      !applyRole &&
      !applyGradeRoom &&
      !applyDepartment &&
      !applyPerms
    ) {
      throw Error("请至少勾选一项“修改此项”后再应用");
    }
    const passwordMode = applyPassword
      ? form.elements.multi_password_mode?.value || "keep"
      : "keep";
    const passwordVal =
      passwordMode === "set" ? String(form.elements.multi_password?.value || "").trim() : "";
    if (passwordMode === "set" && passwordVal.length < 6) {
      throw Error("统一设置的密码至少需要 6 位");
    }
    const gradeEl = form.elements.multi_grade;
    const roomEl = form.elements.multi_room;
    const gradeTouched = Boolean(gradeEl?.dataset.touched);
    const roomTouched = Boolean(roomEl?.dataset.touched);
    const applyGrade = applyGradeRoom && (gradeTouched || !roomTouched);
    const applyRoom = applyGradeRoom && (roomTouched || !gradeTouched);

    const payload = {
      ids,
      apply_active: applyActive,
      active: form.elements.multi_active?.value !== "0",
      password_mode: passwordMode,
      password: passwordVal,
      apply_role: applyRole,
      role: applyRole ? form.elements.multi_role?.value || "student" : null,
      apply_grade: applyGrade,
      grade: applyGrade ? String(gradeEl?.value || "").trim() : "",
      apply_room: applyRoom,
      room: applyRoom ? String(roomEl?.value || "").trim() : "",
      apply_department: applyDepartment,
      department: applyDepartment ? form.elements.multi_department?.value || "" : "",
      titles: applyDepartment ? $$(".acc-multi-title-chk:checked").map((c) => c.value) : [],
      apply_perms: applyPerms,
      perms: applyPerms ? readPermControls(form, "mp") : null,
    };
    const ok = await confirmActionModal({
      title: "批量修改账号",
      message: `确认将当前勾选的修改项批量应用到 ${ids.length} 个账号？原登录会话可能会失效。`,
      confirmText: "确认应用",
    });
    if (!ok) return;
    const result = await api("accounts/batch-edit", payload);
    if (result.credentials && result.credentials.length) {
      showCredentials(result.credentials);
      return;
    }
    accountIds.clear();
    await loadAccounts(accOffset);
    updateSelected({ autoSwitch: true });
    toast(`已批量更新 ${result.total} 个账号`);
    return;
  }
  if (form.id === "aa-config-form") {
    const enabled = Boolean(form.elements.enabled?.checked);
    const dailyLimit = Number(form.elements.daily_limit_minutes?.value);
    if (!Number.isFinite(dailyLimit) || dailyLimit < 0 || dailyLimit > 1440) {
      throw Error("每日总时长需为 0 到 1440 之间的整数");
    }
    const weekdayWindows = readAntiAddictionWindows();
    for (let i = 0; i < weekdayWindows.length; i++) {
      const w = weekdayWindows[i];
      if (!w.start || !w.end || w.start >= w.end) {
        throw Error(`第 ${i + 1} 个开放时段的结束时间必须晚于开始时间`);
      }
    }
    const weekendAllDay = Boolean(form.elements.weekend_all_day?.checked);
    const saved = await api(
      "anti-addiction/config",
      {
        enabled,
        daily_limit_minutes: Math.round(dailyLimit),
        weekday_windows: weekdayWindows,
        weekend_all_day: weekendAllDay,
      },
      "PUT",
    );
    aaConfig = saved;
    renderAntiAddictionWindows(saved.weekday_windows || []);
    toast("防沉迷规则已保存");
    return;
  }
  if (form.id === "import") {
    const csv = await importText(form.elements.file.files[0]);
    previewCsvImport(csv);
    if (csvPreviewErrors > 0) {
      throw Error(`CSV 预检发现 ${csvPreviewErrors} 处错误，请按上方表格修正后再导入`);
    }
    const ok = await confirmActionModal({
      title: "确认导入账号名单",
      message: "确认导入该文件中的账号？请先核对角色、年级、班级和管理权限。",
      confirmText: "确认导入",
    });
    if (ok) {
      showCredentials(await api("accounts/import", { csv }));
    }
  }
}

async function busy(button, fn) {
  if (!button || button.disabled) return;
  button.disabled = true;
  try {
    await fn();
  } catch (e) {
    toast(e.message);
  } finally {
    button.disabled = false;
  }
}

root.addEventListener("click", (e) => {
  const face = e.target.closest("[data-face-choice]");
  if (face) return PomeTimer.setFont(face.dataset.faceChoice);
  const scene = e.target.closest("[data-backdrop-choice]");
  if (scene) {
    if (!mountainsEnabled) applyMountains(true);
    return setBackdrop(scene.dataset.backdropChoice);
  }
  const el = e.target.closest("[data-action]");
  if (el) {
    if (el.matches("a[data-action]")) e.preventDefault();
    if (el.matches(".nav-btn")) {
      Promise.resolve(action(el)).catch((err) => toast(err.message));
      return;
    }
    busy(el, () => action(el));
    return;
  }
  const accRow = e.target.closest(".acc-item-row[data-uid]");
  if (accRow && !e.target.closest("input, button, a, label")) {
    const chk = accRow.querySelector(".acc");
    if (!chk) return;
    const uid = Number(accRow.dataset.uid);
    if (accountIds.has(uid)) accountIds.delete(uid);
    else accountIds.add(uid);
    updateSelected({ autoSwitch: true });
  }
});

root.addEventListener("submit", (e) => {
  e.preventDefault();
  const form = e.target;
  busy(form.querySelector("button:not([type=button])"), () => submit(form));
});

root.addEventListener("change", async (e) => {
  if (e.target.id === "timer-font") return PomeTimer.setFont(e.target.value);
  if (e.target.id === "glass-level") return setGlassLevel(e.target.value);
  const el = e.target;
  try {
    if (el.name === "files" && el.closest("#publish")) {
      addFilesToStage(el.files);
      el.value = "";
    }
    if (el.name === "file" && el.closest("#import")) {
      importPreview = null;
      const file = el.files && el.files[0];
      if (!file) {
        if ($("#csv-preview")) $("#csv-preview").innerHTML = "";
        csvPreviewRows = null;
        csvPreviewErrors = 0;
      } else {
        const preview = $("#csv-preview");
        preview.textContent = "正在检查名单…";
        try {
          const text = await importText(file);
          if (el.isConnected && el.files[0] === file) previewCsvImport(text);
        } catch (error) {
          if (el.isConnected && el.files[0] === file) preview.textContent = error.message;
        }
      }
    }
    if (el.closest("#answer")) {
      updateAnswerProgress();
      scheduleDraftSave(el.closest("#answer"));
    }
    if (el.closest("#publish") || el.closest("#write") || el.closest("#reply")) {
      scheduleDraftSave(el.closest("form"));
    }
    if (el.name === "aud_mode" && el.closest("#publish")) {
      if ($("#mode")) $("#mode").value = el.value;
      await changeRange();
    }
    if (el.id === "pub-kind" && el.closest("#publish")) {
      return go("create/" + el.value);
    }
    if (el.closest("#acc-form")) {
      if (el.name === "department") {
        renderAccountTitles(el.value, []);
      } else if (el.name === "role" && !editingAccountId) {
        const f = el.closest("#acc-form");
        delete f.dataset.manualScope;
        const dp = defaultAccountPermsForRole(el.value, f);
        applyPermControls(f, "p", dp);
      } else if (el.name === "p_scope" || el.name === "p_manage_scope") {
        el.form.dataset.manualScope = "1";
      } else if (el.classList.contains("acc-title-chk") && el.value === "无" && el.checked) {
        $$(".acc-title-chk").forEach((c) => {
          if (c !== el) c.checked = false;
        });
        syncChoicePills($("#acc-titles-box"));
      } else if (el.classList.contains("acc-title-chk") && el.value !== "无" && el.checked) {
        $$(".acc-title-chk").forEach((c) => {
          if (c.value === "无") c.checked = false;
        });
        syncChoicePills($("#acc-titles-box"));
      }
      syncPermScopeState(el.form, "p");
    }
    if (el.closest("#acc-multi-form")) {
      const block = el.closest(".multi-field-block");
      if (el.classList.contains("multi-apply-chk")) {
        if (block) block.classList.toggle("is-enabled", el.checked);
        if (el.name === "apply_password" && !el.checked) {
          const mf = el.closest("#acc-multi-form");
          if (mf.elements.multi_password_mode) mf.elements.multi_password_mode.value = "keep";
          if (mf.elements.multi_password) {
            mf.elements.multi_password.hidden = true;
            mf.elements.multi_password.value = "";
          }
        }
      } else if (block) {
        const chk = block.querySelector(".multi-apply-chk");
        if (chk && !chk.disabled) {
          chk.checked = true;
          block.classList.add("is-enabled");
        }
      }
      if (el.name === "multi_password_mode") {
        const mf = el.closest("#acc-multi-form");
        if (mf.elements.multi_password) {
          mf.elements.multi_password.hidden = el.value !== "set";
        }
      }
      if (el.name === "multi_department") {
        renderAccountTitles(el.value, [], "#acc-multi-titles-box", "acc-multi-title-chk");
      } else if (el.classList.contains("acc-multi-title-chk") && el.value === "无" && el.checked) {
        $$(".acc-multi-title-chk").forEach((c) => {
          if (c !== el) c.checked = false;
        });
        syncChoicePills($("#acc-multi-titles-box"));
      } else if (el.classList.contains("acc-multi-title-chk") && el.value !== "无" && el.checked) {
        $$(".acc-multi-title-chk").forEach((c) => {
          if (c.value === "无") c.checked = false;
        });
        syncChoicePills($("#acc-multi-titles-box"));
      }
      if (el.name === "multi_grade" || el.name === "multi_room") {
        el.dataset.touched = "1";
      }
      syncPermScopeState(el.form, "mp");
    }
    if (el.id === "mode") await changeRange();
    if (el.id === "grade") rooms();
    if (el.id === "grade" || el.id === "room") await previewCount();
    if (el.classList.contains("type")) {
      const options = el.closest(".question").querySelector(".options");
      options.hidden = !["single", "multiple"].includes(el.value);
      options.required = !options.hidden;
    }
    if (el.classList.contains("recipient")) {
      if (el.checked) selected.add(+el.value);
      else selected.delete(+el.value);
      await previewCount();
    }
    if (el.id === "all") {
      const checked = el.checked;
      $$(".acc").forEach((c) => {
        c.checked = checked;
        if (checked) accountIds.add(+c.value);
        else accountIds.delete(+c.value);
      });
      updateSelected({ autoSwitch: true });
    }
    if (el.classList.contains("acc")) {
      if (el.checked) accountIds.add(+el.value);
      else accountIds.delete(+el.value);
      updateSelected({ autoSwitch: true });
    }
  } catch (e) {
    toast(e.message);
  }
});

function scheduleDraftSave(form) {
  if (!form || !me) return;
  const scope = form.dataset.draftScope;
  if (!scope) return;
  clearTimeout(draftTimer);
  draftTimer = setTimeout(() => {
    if (!form.isConnected) return;
    if (form.id === "publish") saveDraft(scope, capturePublishDraft(form));
    else if (form.id === "answer") saveDraft(scope, captureAnswerDraft(form));
    else if (form.id === "write") {
      saveDraft(scope, {
        teacher: form.elements.teacher?.value || "",
        title: form.elements.title?.value || "",
        body: form.elements.body?.value || "",
      });
    } else if (form.id === "reply") {
      saveDraft(scope, { body: form.elements.body?.value || "" });
    }
  }, 300);
}

let timer;
// Dragging updates the shared CSS tokens. Persist only on a committed change.

root.addEventListener("input", (e) => {
  if (e.target.id === "glass-level") return setGlassLevel(e.target.value, false);
  if (["search", "find", "mod-search", "aa-search"].includes(e.target.id)) {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (e.target.isConnected) {
        if (e.target.id === "search") findStudents().catch((err) => toast(err.message));
        else if (e.target.id === "find") loadAccounts(0).catch((err) => toast(err.message));
        else if (e.target.id === "aa-search") loadAntiAddictionStats().catch((err) => toast(err.message));
        else loadModerationItems(0).catch((err) => toast(err.message));
      }
    }, 250);
  }
  const account = e.target.closest("#acc-form");
  if (account && !editingAccountId && !account.dataset.manualScope &&
      account.elements.role.value === "teacher" && ["grade", "room"].includes(e.target.name)) {
    const sc = defaultTeacherScope(account);
    const sr = account.querySelector(`input[name="p_scope"][value="${sc}"]`);
    if (sr) sr.checked = true;
    const msr = account.querySelector(`input[name="p_manage_scope"][value="${sc}"]`);
    if (msr) msr.checked = true;
  }
  const multiBlock = e.target.closest("#acc-multi-form .multi-field-block");
  if (multiBlock && !e.target.classList.contains("multi-apply-chk")) {
    const chk = multiBlock.querySelector(".multi-apply-chk");
    if (chk && !chk.disabled) {
      chk.checked = true;
      multiBlock.classList.add("is-enabled");
    }
    if (e.target.name === "multi_grade" || e.target.name === "multi_room") {
      e.target.dataset.touched = "1";
    }
  }
  const form = e.target.closest("form[data-draft-scope]");
  if (form) {
    if (form.id === "answer") updateAnswerProgress();
    scheduleDraftSave(form);
  }
});

window.addEventListener("online", () => {
  updateNetBar();
  toast("校园网已恢复连接");
  flushRetryQueue(true).catch(() => {});
});
window.addEventListener("offline", () => {
  updateNetBar();
  toast("网络已断开，填写内容将自动暂存");
});

root.addEventListener("keydown", (e) => {
  if (
    e.key === "Enter" &&
    !e.shiftKey &&
    !e.isComposing &&
    e.target &&
    e.target.closest("#admin-chat-form") &&
    e.target.tagName === "TEXTAREA"
  ) {
    e.preventDefault();
    const form = e.target.closest("#admin-chat-form");
    if (form) form.requestSubmit();
  }
});

window.addEventListener("scroll", updateTopbarScroll, { passive: true });
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeLightbox();
});
window.addEventListener("hashchange", () =>
  render().catch((e) => toast(e.message)),
);

window.addEventListener("message", (e) => {
  if (
    demo &&
    e.origin === location.origin &&
    e.source === parent &&
    Object.keys(role).includes(e.data?.login)
  ) {
    login({ username: e.data.login, password: "DemoOnly2026" }).catch((err) =>
      toast(err.message),
    );
  }
});

window.addEventListener("storage", (e) => {
  if (e.key === MODE_KEY || e.key === null) {
    applyModePref(getSavedModePref(), { persist: false, notify: false });
  }
  if (e.key === THEME_KEY || e.key === null) {
    applyTheme(getSavedTheme(), { persist: false, notify: false });
  }
  if (e.key === BACKDROP_KEY || e.key === null) setBackdrop(e.newValue, false);
  if (e.key === MOUNTAINS_KEY || e.key === null) {
    applyMountains(getSavedMountains(), { persist: false, notify: false });
  }
  if (e.key === MOOD_KEY || e.key === null) {
    applyMood(getSavedMood(), { persist: false, notify: false });
  }
  for (const id of ["transparency", "motion"]) {
    if (e.key === "hly_" + id || e.key === null) {
      FEATURE_SWITCHES.find(s => s.id === id).set(e.newValue === "reduce", { persist: false });
    }
  }
  if (e.key === window.pomeGlass.levelKey || e.key === null) {
    setGlassLevel(/^[1234]$/.test(e.newValue) ? e.newValue : window.pomeGlass.defaultLevel, false);
  }
  if (e.key === GLASS_KEY || e.key === null) {
    applyGlass(getSavedGlass(), { persist: false, notify: false });
  }
});

function initStableViewportLock() {
  const rootEl = document.documentElement;
  let stableW = window.innerWidth;
  let stableH = window.innerHeight;
  let blurTimer = null;
  let dismissTimer = null;
  let wasKbdOpen = false;
  let dismissingKbd = false;

  const isTextEditable = (el) => {
    if (!el) return false;
    if (el.isContentEditable) return true;
    const tag = el.tagName;
    if (tag === "TEXTAREA") return !el.readOnly && !el.disabled;
    if (tag === "INPUT") {
      const t = (el.type || "text").toLowerCase();
      return (
        !["checkbox", "radio", "button", "submit", "reset", "file", "range", "color"].includes(t) &&
        !el.readOnly &&
        !el.disabled
      );
    }
    return false;
  };

  const apply = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const vvH = window.visualViewport ? window.visualViewport.height : h;
    const editing = isTextEditable(document.activeElement);
    if (Math.abs(w - stableW) > 40) {
      stableW = w;
      stableH = h;
      dismissingKbd = false;
    } else if (h > stableH) {
      stableH = h;
    } else if (!editing && !dismissingKbd) {
      stableH = h;
    }
    rootEl.style.setProperty("--stable-vh", Math.round(stableH) + "px");
    const kbdOpen = editing && (h < stableH - 120 || vvH < stableH - 120);
    wasKbdOpen = kbdOpen;
    rootEl.classList.toggle("kbd-open", kbdOpen);
  };

  apply();
  window.addEventListener("resize", apply, { passive: true });
  window.addEventListener("orientationchange", () => setTimeout(apply, 120), { passive: true });
  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", apply, { passive: true });
  }
  document.addEventListener("focusin", () => {
    clearTimeout(blurTimer);
    clearTimeout(dismissTimer);
    dismissingKbd = false;
    setTimeout(apply, 60);
  });
  document.addEventListener("focusout", () => {
    clearTimeout(blurTimer);
    if (wasKbdOpen) {
      dismissingKbd = true;
      clearTimeout(dismissTimer);
      dismissTimer = setTimeout(() => {
        dismissingKbd = false;
        apply();
      }, 320);
    }
    blurTimer = setTimeout(apply, 100);
  });
}

async function start() {
  initStableViewportLock();
  applyTheme(getSavedTheme(), { persist: false, notify: false });
  applyMountains(getSavedMountains(), { persist: false, notify: false });
  applyMood(getSavedMood(), { persist: false, notify: false });
  applyGlass(getSavedGlass(), { persist: false, notify: false });
  applyModePref(getSavedModePref(), { persist: false, notify: false });
  if (location.protocol !== "file:" && "serviceWorker" in navigator) {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  }
  const cfg = await api("config");
  demo = Boolean(cfg && cfg.demo);
  if (cfg && cfg.version) appVersion = String(cfg.version);
  try {
    me = await api("me");
  } catch (e) {
    me = null;
    if (location.hash !== "#login") {
      history.replaceState(null, "", "#login");
    }
  }
  startWeatherAutoRefresh();
  await render();
  if (me) {
    connectLiveSocket();
    if (navigator.onLine !== false) {
      flushRetryQueue(true).catch(() => {});
    }
  }
}

start().catch((e) => toast(e.message));
