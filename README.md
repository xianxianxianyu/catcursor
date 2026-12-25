# catcursor 🐾

> **高性能、原生桌面端程序化 3D→2D 贴纸风萌宠光标伴侣与化身**  
> High-performance native desktop procedural pet cursor companion & avatar (Ubuntu GNOME Shell 45–50 Wayland, with cross-platform desktop architecture for Linux X11, Windows, and macOS).

---

## 致谢 / Acknowledgements

- **中文**：本项目创意与视觉原型致敬原创作者 **Bitan Paul**（[https://www.behance.net/bitanpaul](https://www.behance.net/bitanpaul)）。
- **English**: Original concept & visual inspiration attributed to **Bitan Paul** ([https://www.behance.net/bitanpaul](https://www.behance.net/bitanpaul)).

---

## 核心特性 / Highlights

### 1. 原生桌面真实光标双模式（零遮挡、零延迟热区）
- **贴身随行模式（`companion`，默认）**：保留零延迟的操作系统硬件光标平面；萌宠以弹簧阻尼物理紧随指针热点后侧 12–18px，双眼实时盯住指针热点，左键点击时 ≤120ms 轻拍热点并伴随利落光环。
- **沉浸化身模式（`avatar`，可选）**：以萌宠鼻尖/耳尖贴近系统热点并绘制高对比 1px 精准锚点，配合 **Smart Yield（智能让位）** 在高速甩鼠、文本输入（`I-Beam`）或精密十字（`crosshair`）场景下自动淡出/让位，避免误点与遮挡。

### 2. 6 只 `.petpack` 数据驱动 3D→2D 贴纸萌宠
采用极轻量、零重型贴图的 **3D 骨骼投影 2D 矢量渲染**（GNOME Shell 原生 `Cairo` 路径绘制），统一使用自适应浅色贴纸外描边（`#F6F6F3` + 外缘微对比边），在纯白文档、深色 IDE 与壁纸上都同样清晰锐利：

| ID | 名称 | 风格与物理特征 |
| --- | --- | --- |
| `black-cat` | **黑猫 · Black Cat** | 墨黑毛色、琥珀眼眸、灵动 S 形长尾 |
| `orange-tabby` | **橘猫 · Orange Tabby** | 暖橘虎斑与额头 M 纹、奶油眼眸、圆润腮帮 |
| `shiba-corgi` | **柴犬 / 柯基 · Shiba Corgi** | 赤金毛色、白肚皮与小豆眉、蓬松卷尾轻快小跑 |
| `lop-bunny` | **垂耳兔 · Lop Bunny** | 奶白粉晕、二次物理摇摆长垂耳、圆球尾跳跳步 |
| `red-fox` | **小狐狸 · Red Fox** | 赤橙毛色、白胸白尾尖、黑尖高耳与蓬松扫尾 |
| `capybara` | **水豚卡皮巴拉 · Capybara** | 暖棕圆滚身体、半眯淡定眼、头顶微晃小橘子、低刚度佛系慢跟 |

### 3. 9 种光标语义建模 + 静置/打盹/翻滚生命周期
- `default`：沿速度向量小跑 / 警觉站立，弹簧尾随动
- `pointer`：压低蓄力 / 抬爪预备；左键点击 ≤120ms 轻拍 + 细环反馈
- `text`（`I-Beam`）：自动缩小约 25% 并退避至右下方，绝不遮挡打字，偶有轻微抖耳
- `wait`：追尾巴打转 + 小型贴纸旋转环
- `grab` / `grabbing`：张爪贴靠 → 抱紧拖拽，随拖拽加速度挤压与拉伸
- `resize`：沿水平 / 垂直 / 对角缩放轴实时拉长身体
- `not-allowed`：毛发炸起、前爪捂眼、快速摇头
- `crosshair`：自动淡化至 ~25% 透明度并后退 32px，零干扰精密操作
- **Idle / Sleep / Shake**：静置 20s 坐下理毛 → 60s 蜷缩入睡（飘浮 `Zzz`），移动鼠标即秒醒；快速摇晃鼠标触发开心翻滚。

### 4. 极致桌面性能与本地 JSON 配置
- **紧致包围盒渲染（`144×144` 逻辑像素）**：使用 `St.DrawingArea`（`reactive: false`, `can_focus: false`）避免全屏透明覆盖重绘，支持 Wayland HiDPI 缩放自适应，无任何点击拦截。
- **自适应帧率（Adaptive FPS）**：活跃移动 60fps → 停驻 30fps → 静坐 24fps → 入睡 10fps → 暂停/隐藏 0 重绘。
- **顶栏原生托盘控制**：点击 GNOME 顶栏 `🐾` 图标可随时切换 6 只萌宠、切换 `companion` / `avatar` 模式、调整 `S / M / L` 尺寸、一键暂停/恢复、重载 `~/.config/catcursor/settings.json`。

---

## 仓库结构 / Repository Layout

```text
catcursor/
├── apps/
│   └── web/               # 本地交互式桌面光标预览实验室（Vite + TS，支持 6 宠、9 语义区、双模式、Smart Yield、明暗切换与 Alt+Shift+P）
├── packages/
│   ├── pet-core/          # 零依赖 TypeScript 核心引擎：.petpack schema、物理状态机、9 种光标语义、Smart Yield、Adaptive FPS、单元测试
│   └── gnome-extension/   # 原生 Ubuntu GNOME Shell 45–50 Wayland 桌面扩展（St.DrawingArea + Cairo + 顶栏菜单）
├── scripts/
│   ├── install-gnome-extension.sh   # 打包并安装 GNOME 桌面扩展（支持 pack+install / --copy / --symlink）
│   └── verify-gnome-extension.mjs   # 校验 metadata.json、GJS ESM 语法与 6 宠完整性
└── docs/
    └── ARCHITECTURE.md    # 原生桌面多平台架构（Linux GNOME Wayland、Linux X11、Windows、macOS）与本地 Web 预览实验室
```

---

## 快速开始 / Quickstart

### 1. 安装并启用 Ubuntu GNOME Shell 45–50 (Wayland) 桌面萌宠光标

```bash
./scripts/install-gnome-extension.sh
gnome-extensions enable catcursor@xianxianxianyu.github.io
gnome-extensions info catcursor@xianxianxianyu.github.io
```

- 脚本默认通过 `gnome-extensions pack --force` + `gnome-extensions install --force` 将扩展打包安装到 `~/.local/share/gnome-shell/extensions/catcursor@xianxianxianyu.github.io`（也支持 `./scripts/install-gnome-extension.sh --symlink` 开发模式与 `--copy` 模式）。
- 若 GNOME Shell Wayland 会话在首次安装时未立即扫描到新扩展 UUID，注销并重新登录一次 GNOME 会话即可生效；切勿手动强杀运行中的 `gnome-shell` 进程。
- 配置文件位于 `~/.config/catcursor/settings.json`，也可直接点击顶栏 `🐾` 托盘菜单实时切换。

### 2. 启动本地交互式 Web 桌面模拟器预览（无需注销 GNOME 即可立即体验）

环境要求：Node.js `>= 22`、`pnpm`

```bash
pnpm install
pnpm dev         # 启动本地交互式预览实验室 (apps/web，默认 http://localhost:5173)
```

在本地浏览器中即可即时试用全部 6 只萌宠、9 种光标语义区（`default` / `pointer` / `text` / `wait` / `grab` / `grabbing` / `resize` / `not-allowed` / `crosshair`）、`companion` / `avatar` 双模式、Smart Yield、明暗主题切换、JSON 配置导入导出与 `Alt+Shift+P` 一键隐藏。

### 3. 开发构建与测试验证

```bash
pnpm test        # 运行 @catcursor/pet-core 全部单元测试
pnpm typecheck   # 运行全部 workspace TypeScript 类型检查与 GNOME 扩展校验
pnpm build       # 构建 @catcursor/pet-core、@catcursor/web 并校验 @catcursor/gnome-extension
```

---

## 桌面跨平台路线图 / Desktop Multi-Platform Roadmap

- [x] **Core Engine (`@catcursor/pet-core`)**：零依赖 3D→2D 程序化骨骼、`.petpack` v1、9 种光标语义、Smart Yield、Adaptive FPS
- [x] **Linux GNOME Shell 45–50 Wayland (`packages/gnome-extension`)**：原生 `St.DrawingArea` + `Cairo` 紧致穿透渲染 + HiDPI 适配 + 顶栏菜单
- [ ] **Linux X11 Native Overlay (Planned)**：XComposite / ARGB32 `144×144` 无焦点穿透顶层窗 + `XFixes` 光标语义同步
- [ ] **Windows Native Shell (Planned)**：`DirectComposition` + `WS_EX_TRANSPARENT | WS_EX_LAYERED` 紧致穿透窗口 + `GetCursorInfo` 语义映射
- [ ] **macOS Native Shell (Planned)**：无焦点透明 `NSPanel`（`ignoresMouseEvents = true`）+ `CGEventTap` + `NSCursor` 语义映射
- [ ] **Community `.petpack` Gallery**：支持用户导入本地自定义 `.petpack` JSON 角色包

---

## License

MIT License — see [LICENSE](./LICENSE).  
Original creator attribution: **Bitan Paul** ([https://www.behance.net/bitanpaul](https://www.behance.net/bitanpaul)).
