# 金中石榴云 · 液态玻璃与交互优化交接文档（`v1.7.13-side24`）

- **日期**：2027-01-02
- **分支**：`codex/pome-liquid-glass`（远端 `origin/codex/pome-liquid-glass`，基线提交 `95b6ce4`）
- **前端资源版本**：`v=1.7.13-side24`（`web/index.html` 与 `web/sw.js` 同步）
- **本地演示命令**：`.venv\Scripts\python.exe -X utf8 main.py --demo --port 3188`（访问 `http://127.0.0.1:3188/`，浏览器按 `Ctrl + F5` 强制刷新）
- **演示账号**：沿用仓库默认演示配置（本文不记录生产口令）
- **保留未改动的队友文件**：`web/countdown.js`、`web/etles-silk.webp`、`web/glass-tokens.css`、`web/glass-effects.js`、`web/theme.js`

---

## 1. 核心改动总览（逐文件清单）

### 1.1 `web/motion.js`（液态玻璃引擎 + 物理色散 + 去抖动）
- **独立动态效果开关**：引入 `sideReduced = () => root.dataset.motion === "reduce"`，不再受 Windows 系统关闭动画（`prefers-reduced-motion: reduce === true`）静默锁死；减少动态模式下拖到两项中缝放手也会强制吸附归位，不会卡在中间。
- **全站统一 3 振子液态玻璃滑块引擎**：
  - 覆盖左侧栏 `.side-nav`（含底部「设置」按钮 `[data-nav-key="settings"]`）以及全站横向轨道 `.bottom-nav`、`.daily-seg`、`.tabs`、`.mode-segmented`、`.timer-modes`（已解锁 `.timer-panel.is-clock` 时钟模式，仅全屏 `.timer-focus` 跳过）。
  - 点击切换采用**严格临界阻尼**（`k = 340, d = 37`），零过冲、零抖动。
  - 开始拖动瞬间触发**单次 Q 弹浮起**（`vSwell = 2.2`，峰值 `~1.16x`，按住保持 `~1.12x`）。
  - 滑到尽头时**外层导航栏 100% 静止不动**，仅**液态玻璃水滴胶囊本体**做阻尼探出（`rubberBand(overshoot, 16)` + 顺拉向微拉伸），松手后欠阻尼弹性收回（`k = 420, d = 28`）。
  - 跨 `innerHTML` 重渲染通过 `lastTrackBox` 保留 `x/y/w/h/vx/vw`，切换流畅不断裂。
- **Alpha 守恒三通道物理 RGB 色散 SVG 滤镜**：
  - 管线为三路 `<feDisplacementMap>`（`-dmap-r/g/b`，`dispersion = 0.14`）在 `A' = 1` 下 screen 重组后再用 `operator="in"` 还原原始 Alpha——空底 100% 干净通透，无浅色发灰、无假彩虹边框、无刺眼黄边。
  - 侧栏 `#hly-kube-pill`、各横向轨道按精确像素生成的 `#hly-khp-<slug>`，以及顶栏专属 `#hly-kube-topbar`。
  - `generateKubeGlassMaps()` 升级为**真实 CSS 像素坐标各向同性 SDF**（支持 `maxCanvasW: 512`），解决宽条 `.topbar` 圆角被拉伸变扁的问题。
  - `MutationObserver` 监听 `data-glass`、`data-transparency`、`data-motion`、`data-glass-level`，档位切换即时联动 `#hly-kube-topbar`（2 档 `stdDeviation = 2.2` 柔和磨砂折射，3 档 `stdDeviation = 0` 零模糊清透折射，1 档/减少透明度关闭）。
- **去抖动与性能优化**：
  - 移除 `page()` 中的 `translateY(5px)` 整页上下跳动与 `.metric-card strong` 闪烁；
  - 落位与运动统一使用 `.toFixed(2)` 亚像素坐标，去掉 `Math.round()` 导致的末尾 0.5–1px 跳变；
  - 新增 `setHPillSize()`，等宽拖动/滑动期间不每帧重复写入 `width/height`，纯走合成器 `transform`；
  - 点击监听改为只同步当前轨道。

### 1.2 `web/glass.css`（透明玻璃边框 + 三档玻璃分层 + 固定折射顶栏）
- **全站通透玻璃边框**：在 `glass.css` 内覆盖 `--glass-border`、`--glass-highlight`、`--glass-edge-light`、`--glass-shadow`、`--lens`、`--clear-rim` 及 `::after` 描边环，浅/深色下均告别硬粉笔白边，呈细腻 `0.5px` 透光玻璃边缘。
- **三档玻璃强度清晰分层**：
  - **1 档（轻透）**：静态透色，无模糊、无折射，时钟面板为干净表面（无 `#000`）。
  - **2 档（柔光 / 中档）**：深色模式下所有外层面板、卡片与时钟面板统一为**单层 GPU 磨砂玻璃**（`16px–22px` blur）；内部子控件（`.sidebar-profile`、顶栏按钮、`.hero-weather-rail`、`.tabs`、`.timer-modes` 等）**禁止嵌套 `backdrop-filter`**，改用半透明烟熏玻璃填充。
  - **3 档（清透折射 / 最透明档）**：全站面板、卡片、底栏、时钟面板改为**零 blur 全透明清透玻璃**，移除旧 `#pome-lens` 全宽畸变叠加，仅小水滴胶囊和顶栏保留精确像素物理折射。
- **时钟面板去纯黑**：`.timer-panel.is-clock` 移除写死的 `#000` / `#171717` 接入 2/3 档玻璃材质，全屏 `.timer-focus` 改为烟熏磨砂玻璃，翻页数字卡保持半透明高光质感。
- **顶栏全断点固定 + 物理折射**：`.topbar` 在桌面、平板、手机及无玻璃模式下全部改为 `position: fixed`，`.workspace` 补齐对应 `padding-top`（兼容 `#admin-chat` 全高布局）；`.topbar.has-liquid-svg` 绑定 `#hly-kube-topbar` 折射。
- **冲突修复**：
  - `.has-h-pill:not(.bottom-nav) { position: relative }` 保护手机底栏 `position: fixed`；
  - `.daily-seg` 旧高光与 `::after` 增加 `:not(.has-h-pill)`，彻底修复深色 3 档下「倒计时」白底白字；
  - 屏蔽 `.nav-btn` / `.bnav-btn` / `.back-btn` / `.tabs` / `.daily-seg` / `.timer-modes` / `.metric-card` / `.quick-tile` 等 `:active` 缩放抖动；
  - 移除 `.sidebar .nav-btn:not(.nav-btn-subtle).active::before` 限制，设置按钮接入液态玻璃胶囊后无双重底色。

### 1.3 `web/motion.css`
- 移除全局 `button:active { transform: scale(.98) }`、`button { transition: transform 105ms }` 及日历选中缩放动画，消除点击微颤。

### 1.4 `web/app.js`
- **返回直达一级页面**：新增 `TOP_LEVEL_PAGES` 与 `resolveTopLevelPage()`，`goBack()` 不再逐级弹出历史栈 `navHistory`，点击左上角「返回」一律直达对应一级侧栏页面。
- **切页去抖**：`syncNavActive()` 仅在激活项变化或胶囊未挂载时触发 `syncSidePill()`；移除 `render()` 内重复 `syncNavActive()`；`window.scrollTo(0, 0)` 仅在跨一级页面且 `scrollY > 0` 时执行。
- **时钟滑块挂载时序**：`countdownView()` 在 `PomeTimer.mount()` 之后补调 `pomeMotion.syncHorizontalPills(false)`。
- **反馈回复角标修复**：`message()` 主回复卡片动态显示「管理员回复 / 老师回复」（附带实际回复人与时间），学生端等待空状态同步区分「等待管理员回复 / 等待老师回复」。

### 1.5 `publishing.py`
- `GET /api/messages/{fid}` 新增 `LEFT JOIN users pa ON pa.id=p.author`，纯增量返回 `reply_author_role`、`reply_author_name`、`reply_created`，向后兼容。

### 1.6 `web/index.html` & `web/sw.js`
- 全部 11 个静态资源查询参数与 Service Worker `CODE_CACHE` 统一升至 `1.7.13-side24`。

---

## 2. 测试与实机验收汇总

### 2.1 自动化检查
- JS 语法检查：`node --check web/app.js` / `web/motion.js` / `web/sw.js` 全部通过。
- Python 编译：`py_compile publishing.py` 通过。
- 后端全量测试：`python -m unittest discover -s tests -p "test_*.py"` — **65 项全部通过（1 skipped，74.14s）**。

### 2.2 实机浏览器验收（Edge/Chromium，桌面 `1280×800` + 手机 `390×844`）
- **资源与报错**：全部 11 个 `?v=1.7.13-side24` 资源返回 HTTP `200`，全程 `0` console/page error。
- **返回直达一级页面**（4 条链路均一次直达）：`#countdown → #home`、`#detail/8/notice → #notice`、`#settings/features → #settings`、`#password → #home`。
- **外层栏静止 + 胶囊弹性探出与收回**：
  - 桌面 `.side-nav`（「设置」向下 `+70px`）：`.side-nav` `style` 始终 `null`（纹丝不动），胶囊探出 `y = 589.58px, scale(1.0354, 1.2665)`，松手收回 `y = 576px, scale(1, 1)`。
  - 桌面 `#notice .tabs`（向右 `+80px`）：`.tabs` `style` 始终 `null`，胶囊探出 `x = 115px, scale(1.2741, 1.0328)`，松手收回 `x = 100px, scale(1, 1)`。
  - 手机 `390×844` `.bottom-nav`（向左 `-70px`）：`.bottom-nav` `style` 始终 `null`，胶囊探出 `x = -5.89px, scale(1.2596, 1.0411)`，松手收回 `x = 6px, scale(1, 1)`。
- **顶栏固定与物理折射**：
  - 桌面滚动前后 `.topbar` 均固定在 `y = 10px`（`deltaY = 0px`）；手机滚动前后 `.topbar` 均固定在 `y = 6px`、`.bottom-nav` 固定在 `y = 770px`。
  - `#hly-kube-topbar` 三通道位移 `R/G/B = 11.18 / 13.00 / 14.82`；`#glass-level` 切 `2` 档 `stdDeviation = 2.2`，切 `3` 档 `stdDeviation = 0`。
- **玻璃档位与时钟页**：深色 2 档磨砂均匀细腻；深色 3 档全透明零模糊、东方明珠夜景清晰穿透；`.daily-seg`「倒计时」白底白字已修复；`.timer-modes` 拖动滑块正常响应。
- **性能体检**：`#home` 283 DOM（`.card` 2），`#countdown` 232 DOM（`.card` 1）；`#hly-liquid-svg` 按需挂载 1–3 个滤镜，零嵌套模糊，无空闲 `rAF`。

---

## 3. 后续交接注意事项与架构红线

1. **切勿恢复用 `window.matchMedia("(prefers-reduced-motion: reduce)")` 门控液态玻璃动效**：本机/部分 Windows 系统关闭客户端动画时该媒体查询恒为 `true`，会导致动画全部静默锁死。
2. **严禁嵌套 `backdrop-filter`**：外层容器已开 `blur` 时，内部子框只能用半透明填充 + 细边框，避免 Chromium 多重渲染通道掉帧。
3. **坚持真实物理三通道色散**：不要改回写死的 CSS `conic-gradient` 假彩虹边框；也不要把 `saturate` 调过高（如 `5.5` 会在暖浅底上产生刺眼黄边）。
4. **手机 3 档底栏权衡**：3 档（全透明）下底栏背景透明度为 `0.08`，列表卡片滚到底栏正下方时底字会透过显示；切到 2 档磨砂可柔化遮挡。后续若想兼顾 3 档手机底栏可读性，只需微调 `.bottom-nav.has-h-pill` 背景不透明度。
5. **合入 `main` 前待办**：同步更新 `CHANGELOG.md`、确定正式版本号并按需构建新版本 APK；本次修改仅推送至 `codex/pome-liquid-glass` 分支，未合入 `main`。
