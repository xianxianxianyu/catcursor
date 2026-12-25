# catcursor 🐾

> **高性能、多平台、程序化 3D→2D 贴纸风萌宠光标伴侣与化身**  
> High-performance, multi-platform procedural pet cursor companion & avatar across Web, Chrome/Edge MV3, and Ubuntu GNOME Shell Wayland.

---

## 致谢 / Acknowledgements

- **中文**：本项目创意与视觉原型致敬原创作者 **Bitan Paul**（[https://www.behance.net/bitanpaul](https://www.behance.net/bitanpaul)）。
- **English**: Original concept & visual inspiration attributed to **Bitan Paul** ([https://www.behance.net/bitanpaul](https://www.behance.net/bitanpaul)).

---

## 核心特性 / Highlights

### 1. 真实 OS / App 光标双模式（零遮挡、零延迟热区）
- **贴身随行模式（`companion`，默认）**：保留零延迟的原生系统硬件光标热区；萌宠以弹簧阻尼物理紧随热点后侧 12–18px，双眼实时盯住指针热点，点击时 ≤120ms 轻拍热点并伴随利落光环。
- **沉浸化身模式（`avatar`，可选）**：隐藏原生光标，在萌宠鼻尖/耳尖热点绘制 1px 高对比精准锚点，配合 **Smart Yield（智能让位）** 在文本输入（`I-Beam`）、精密十字（`crosshair`）或极速甩鼠时自动缩小/淡出让位。

### 2. 6 只 `.petpack` 数据驱动 3D→2D 贴纸萌宠
采用极轻量、零重型贴图的 **3D 骨骼投影 2D 矢量渲染**，统一使用自适应浅色贴纸外描边（`#F6F6F3` + 外缘微对比边），在纯白文档与深色 IDE 下都同样清晰锐利：

| ID | 名称 | 风格与物理特征 |
| --- | --- | --- |
| `black-cat` | **黑猫 · Black Cat** | 墨黑毛色、琥珀眼眸、灵动 S 形长尾 |
| `orange-tabby` | **橘猫 · Orange Tabby** | 暖橘虎斑与额头 M 纹、奶油眼眸、圆润腮帮 |
| `shiba-corgi` | **柴犬 / 柯基 · Shiba Corgi** | 赤金毛色、白肚皮与小豆眉、蓬松卷尾轻快小跑 |
| `lop-bunny` | **垂耳兔 · Lop Bunny** | 奶白粉晕、二次物理摇摆长垂耳、圆球尾跳跳步 |
| `red-fox` | **小狐狸 · Red Fox** | 赤橙毛色、白胸白尾尖、黑尖高耳与蓬松扫尾 |
| `capybara` | **水豚卡皮巴拉 · Capybara** | 暖棕圆滚身体、半眯淡定眼、头顶微晃小橘子、低刚度佛系慢跟 |

### 3. 9 种真实光标语义 + 静置/打盹/翻滚生命周期
- `default`：沿速度向量小跑 / 警觉站立，弹簧尾随动
- `pointer`：压低蓄力 / 抬爪预备；左键点击 ≤120ms 轻拍 + 细环反馈
- `text`（`I-Beam`）：自动缩小约 25% 并退避至右下方，绝不遮挡打字，偶有轻微抖耳
- `wait`：追尾巴打转 + 小型贴纸旋转环
- `grab` / `grabbing`：张爪贴靠 → 抱紧拖拽，随拖拽加速度挤压与拉伸
- `resize`：沿水平 / 垂直 / 对角缩放轴实时拉长身体
- `not-allowed`：毛发炸起、前爪捂眼、快速摇头
- `crosshair`：自动淡化至 ~25% 透明度并后退 32px，零干扰精密操作
- **Idle / Sleep / Shake**：静置 20s 坐下理毛 → 60s 蜷缩入睡（飘浮 `Zzz`），移动鼠标即秒醒；快速摇晃鼠标触发开心翻滚与呼噜星光。

### 4. 极致性能与跨端配置同步
- **紧致包围盒渲染（`144×144` 逻辑像素）**：避免全屏重绘，通过 GPU `translate3d` / Wayland actor 定位移动。
- **自适应帧率（Adaptive FPS）**：活跃移动 60–120fps → 静坐 24fps → 入睡 10fps → 隐藏 0 重绘。
- **快捷键一键秒隐**：`Alt+Shift+P` 随时隐藏/恢复。
- **统一配置协议**：Web、浏览器扩展与 GNOME 扩展共用 `UserSettings` v1 JSON 结构。

---

## 仓库结构 / Monorepo Layout

```text
catcursor/
├── packages/
│   ├── pet-core/          # 零依赖 TypeScript 引擎：.petpack schema、物理状态机、3D→2D 贴纸渲染器、单元测试
│   ├── extension/         # Chrome / Edge Manifest V3 浏览器扩展（Shadow DOM 144×144 覆盖层 + Sync Popup）
│   └── gnome-extension/   # 原生 Ubuntu GNOME Shell 45–50 Wayland 扩展（St.DrawingArea + Cairo）
├── apps/
│   └── web/               # Vite + TypeScript 交互体验实验室（亮/暗主题、全 9 种语义测试区、托盘浮窗、FPS HUD）
├── scripts/
│   ├── install-gnome-extension.sh
│   └── verify-gnome-extension.mjs
└── docs/
    └── ARCHITECTURE.md    # 多平台架构、硬件光标混合体验与原生平台适配设计
```

---

## 快速开始 / Quickstart

### 环境要求 / Prerequisites
- Node.js `>= 22`（当前验证版本 `v24.18.0`）
- `pnpm`（当前验证版本 `11.9.0`）

```bash
pnpm install
pnpm test        # 运行 @catcursor/pet-core 全部单元测试
pnpm typecheck   # 全仓 TypeScript + GNOME 扩展校验
pnpm build       # 构建 pet-core、Web Playground 与 Chrome/Edge MV3 扩展
```

### 1. 启动 Web Playground 交互体验
```bash
pnpm dev
# 打开终端提示的 http://localhost:5173 即可体验双模式、6 只萌宠与 9 种光标语义
```

### 2. 安装 Chrome / Edge (MV3) 浏览器扩展
```bash
pnpm --filter @catcursor/extension build
```
1. 在 Chrome 打开 `chrome://extensions`（或在 Edge 打开 `edge://extensions`）。
2. 打开右上角 **开发者模式（Developer mode）**。
3. 点击 **加载已解压的扩展程序（Load unpacked）**，选择 `packages/extension/dist`。
4. 点击浏览器工具栏的 `catcursor` 图标即可切换萌宠、模式与 Smart Yield，并在设备间通过 `chrome.storage.sync` 自动同步。

### 3. 安装 Ubuntu GNOME Shell 45–50 (Wayland) 原生桌面扩展
```bash
./scripts/install-gnome-extension.sh
gnome-extensions enable catcursor@xianxianxianyu.github.io
```
- 首次安装后若 Wayland 会话尚未扫描到新扩展 UUID，注销并重新登录一次 GNOME 会话即可在顶栏看到 `🐾` 托盘菜单。
- 可通过 `~/.config/catcursor/settings.json` 与 Web 导出的 JSON 配置无缝同步。

---

## 跨平台演进路线图 / Multi-Platform Roadmap

- [x] **Core Engine (`@catcursor/pet-core`)**：零依赖 3D→2D 程序化骨骼、`.petpack` v1、Smart Yield、Adaptive FPS
- [x] **Web Playground (`apps/web`)**：全 9 种语义实时交互区 + 托盘控制台 + JSON 导入导出
- [x] **Chrome / Edge MV3 (`packages/extension`)**：任意网页 `144×144` 穿透叠层 + `chrome.storage.sync`
- [x] **Linux GNOME Shell 45–50 Wayland (`packages/gnome-extension`)**：原生 `St.DrawingArea` + `Cairo` 渲染 + 顶栏菜单
- [ ] **Windows Native Shell (Planned)**：`DirectComposition` + `WS_EX_TRANSPARENT | WS_EX_LAYERED` 紧致穿透窗口 + `GetCursorInfo` 语义映射
- [ ] **macOS Native Shell (Planned)**：无焦点透明 `NSPanel`（`ignoresMouseEvents = true`）+ `CGEventTap` + `NSCursor` 语义映射
- [ ] **Community `.petpack` Gallery**：支持用户导入自定义 `.petpack` JSON 角色包

---

## License

MIT License — see [LICENSE](./LICENSE).  
Original creator attribution: **Bitan Paul** ([https://www.behance.net/bitanpaul](https://www.behance.net/bitanpaul)).
