# Geek-Hub

🛠️ Geek-Hub | 极客工坊。这里是个人开发者的创意试验田，持续分享 Apple 快捷指令、AI 黑科技、Web 小工具及各种提升效率的奇思妙想。

官网：https://geekhub.dpdns.org

---

## 在线工具与项目

### 🏃 躲鬼 v1.0.0 · 跑回家挑战
`ghost-chase.html` · [在线体验](https://geekhub.dpdns.org/ghost-chase.html)

把运动变成一场「被鬼追着跑回家」：先选出发位置和家的位置（两者直线距离不得小于 200 米），按步行 / 骑行 / 驾车模式调高德规划路线；点开始后先有 60 秒准备期（可正常活动、不计分不刷鬼），随后 1~8 只虚拟鬼在玩家附近刷出追击，12 米内贴近 1.2 秒算被抓（3 条命）。**抢在鬼之前跑回家即胜，回家前被抓住即败**，结算得分与段位。

- 防刷分：近 6 秒滑动平均速度，步行 > 13.7 km/h、骑行 > 34 km/h、驾车 > 130 km/h 连续两次超阈值即自动终止、成绩作废
- 已内置高德 JS API Key 与安全密钥（域名白名单 `geekhub.dpdns.org`），访客打开即自动加载真实底图，无需自己申请 Key；路线规划经本站 Cloudflare Worker 代理转发，Web 服务 Key 只留在云端，附带来源校验与限流
- 成绩与得分只存本机；起终点坐标仅在开局时用于实时路线规划，不落库、不记录轨迹（浏览器 WGS84 坐标本地转换至 GCJ-02）

### 🔍 拆链 v1.0.0 · 分享口令翻译机
`chailian.html` · [在线体验](https://geekhub.dpdns.org/chailian.html)

把 B 站分享口令、短链、带追踪参数的链接拆成看得懂的大白话：还原真实目标、来源渠道与追踪参数，标出安装包下载 / App 唤起 / 短链等风险，附一句给长辈看的结论。纯前端本地解析，不跳转、不拉起 App、内容不出浏览器。

### ⚛️ 声核反应堆 v1.0.0 · 3D 音频可视化
`reactor.html` · [在线体验](https://geekhub.dpdns.org/reactor.html)

把音乐变成一座 3D 反应堆。同心环反应柱从外到内分 4 环（低频在外、高频在内），随频谱上下跳动并发光，中心核心随节拍脉动，配有辉光后期与粒子火花。

- 声源：本地音频文件（点击或拖拽）、麦克风实时输入、无音频时演示节拍
- 可调：反应灵敏度、跳动脉冲、回弹平滑、辉光强度、旋转速度；四套配色
- 交互：OrbitControls 拖拽旋转、自动巡航、全屏、空格播放/暂停
- 技术：Three.js + EffectComposer/UnrealBloom + Web Audio API，引擎本地托管，音频只在浏览器内解码、不上传

### 🤖 AI 手机管家
`ai-assistant.html` · 敲两下手机背面召唤 AI 管家，基于智谱大模型与快捷指令。

### 🔒 USB_safely · U盘锁
`usb-safely.html` · Windows 安全工具，插上即锁，屏幕键盘、错误递进惩罚、注册表零残留。

### 窥镜 PeekScope
`peekscope.html` · 安卓隐私透视镜，33 项设备信息、8 类特殊权限、7 个真实演示，无 INTERNET 权限。

### HL5 白板 · 授课器
`hl5.html` · 纯前端互动白板，多指书写、无限画布、PPTX 批注（自研渲染引擎）、展台联动。

### 🖥️ HitWin11Deploy
`hitwin11deploy.html` · 教学一体机重装 Win11 后的部署工具，勾选式清单，只下载官方直链。

### 🕒 GlassClock v1.1.0
`glassclock.html` · 桌面毛玻璃时钟，逐像素透明、事件穿透、时间格式与 NTP 校准。

### 📦 Git Drive 网盘
`pan/` · 基于云端 D1 的轻量文件存储。

### 💬 留言 / 反馈
首页内建留言板，基于 Cloudflare D1，满 5000 条自动覆盖最早留言，管理员公告永久置顶。

---

## 技术说明

- 站点为静态站，托管于 GitHub Pages，自定义域名 `geekhub.dpdns.org`
- 3D 工具引擎位于 `assets/vendor/three/`，为本库本地副本，无外部 CDN 依赖
- 更新记录见 [changelog.html](https://geekhub.dpdns.org/changelog.html)
- 支持安装为 PWA 应用（manifest + 图标 + 应用模式启动动画）

## 版权

本站所有原创工具及快捷指令受《著作权法》保护，严禁非法倒卖。内容仅供个人学习交流；如有侵权，请联系ineedhelpofweb@163.com，核实后即删。
