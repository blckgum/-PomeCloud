# 金中石榴云

上海市金山中学新疆籍学生智慧管理系统（当前版本：**v1.7.13**）。

后端采用 FastAPI + SQLite，前端为轻量原生 HTML / CSS / JavaScript（含 PWA Service Worker 离线资源缓存与 Android WebView 客户端封装）。

## 主要功能

- **多角色协同**：学生端、教师端、管理员端权限隔离，支持通知发布、定时发布、回执统计、问卷调查、意见反馈与内容审核。
- **管理员隐私隔离**：发给管理员的反馈仅对管理员可见，对普通教师及带审核权限的教师均不可见。
- **校历与待办**：支持日历视图、年份/月份快捷跳转（`1927–2035`）、自定义时间与日程管理。
- **6 套昼夜主题**：支持浅色 / 深色二态切换与独立主题色及水墨底图（`web/` 目录下全部为 WebP/PNG 优化资源）：
  - 金山绛红（天山远山）
  - 赛里木蓝（天山净海）
  - 薰衣草紫（伊犁花海）
  - 秋日胡杨（塔里木金秋）
  - 夏日草原（那拉提雪山）
  - **魔都之夜（陆家嘴昼夜）**（`web/theme-modu-light.webp`、`web/theme-modu-dark.webp`）
- **本地缓存与会话**：30 天滑动续期免登录、ETag / 304 协商缓存及按用户隔离的本地 API 缓存；支持在「设置 → 功能开关」（`#settings/features`）按需切换界面开关。
- **附件与图表**：内置 `pdf.js` 文档预览、`charts.min.js` 统计图表及图片 WebP 压缩上传，可选接入阿里云 OSS。

## Android 客户端

- 已签名的正式安装包：[`releases/金中石榴云.apk`](releases/金中石榴云.apk)（`v1.7.13` / `versionCode 16`）。

## 目录结构

```text
.
├── main.py / accounts.py / publishing.py / ...  # FastAPI 后端模块
├── web/                                          # 前端页面、样式、脚本与主题底图
├── assets/                                       # 内置 pdf.js 与图表静态资源
├── releases/金中石榴云.apk                        # 已签名 Android APK
├── deploy/                                       # 部署参考配置
├── docs/                                         # 内部设计、部署、打包与交接文档
├── tests/                                        # 后端与接口单元测试
├── start-web.cmd / start-web.command             # Windows / macOS 一键启动脚本
└── CHANGELOG.md                                  # 版本变更记录
```

## 在电脑上启动

- **Windows**：双击 [`start-web.cmd`](start-web.cmd)（自动检测 `runtime\python.exe` 或本机 Python 3.12+ 并启动浏览器）。
- **macOS**：运行 `start-web.command`。
- **命令行**：
  ```bash
  python -m venv .venv
  # Windows: .venv\Scripts\python.exe -m pip install -r requirements.txt
  .venv/Scripts/pip install -r requirements.txt
  .venv/Scripts/python main.py --demo --open-browser
  ```

演示模式使用独立 `demo-data/` 目录（账号 `student` / `teacher` / `admin` / `teacher2`，口令 `DemoOnly2026`）；当检测到 `data/school.sqlite3` 时自动切换为本机正式库 `--local`。

## 测试

```bash
.venv/Scripts/python -m unittest discover -s tests
```

Windows PowerShell：

```powershell
.venv\Scripts\python.exe -m unittest discover -s tests
```

## 相关文档

- 版本记录：[CHANGELOG.md](CHANGELOG.md)
- 部署、前端对接、打包与历史交接文档已归档至 [`docs/`](docs/)。
