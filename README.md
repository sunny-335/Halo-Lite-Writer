# Halo Lite Writer

为 [Halo](https://halo.run) 博客定制的轻量写作客户端。移动端优先、离线优先，提供完整的高频排版、附件库和对象存储策略支持。

- **编辑器**：H1–H6、完整行内排版、自定义颜色与高亮、查找替换、自定义行列表格、块快捷操作和右侧标题目录。
- **媒体块**：图片、音频、视频、图片集、嵌入网页；支持尺寸、对齐和播放配置，图片集支持布局、列数、间距及长按拖动排序。
- **附件与对象存储**：搜索、上传、选择、预览、复制链接和删除附件；自动读取 Halo 存储策略，支持本地存储、S3 兼容存储及阿里云 OSS 插件。
- **分类标签**：文章设置内直接新建分类/标签；独立管理页支持编辑名称、别名（Slug）、上级分类、描述与标签颜色。
- **草稿与回收站**：有效草稿写入 IndexedDB，可一键推送到 Halo 并拉取其它设备的草稿；删除后进入回收站，Halo 文章支持编辑、发布、取消发布与删除。已发布的本地草稿会自动从「本地草稿」移出，统一在「Halo 文章」中管理。标题留空时自动以《无标题文章》保存。
- **账号云同步**：登录后配置（存储策略、快捷键）与本地草稿会以 AES-GCM 密文同步到程序服务器；在其它设备用同一站点、用户名、密码登录即可直接继续编辑。
- **外观**：支持跟随系统、浅色、暗色与跟随时间（19:00–07:00 自动暗色）四种模式。
- **瞬间**：检测到站点安装并启用 `plugin-moments` 时自动出现「瞬间」菜单；支持最多 9 张图片的九宫格（可拖拽排序、已选图片在附件库中显示为「已选择」并加灰色蒙版）、自定义发布时间、公开/仅自己可见、卡片点击预览大图、编辑与删除已发布瞬间。未启用插件时该入口完全隐藏。
- **媒体配置**：图片/视频/音频的尺寸与对齐以**内联样式写在媒体元素自身**上（`display:block;width:75%;margin:0 auto` 等），Halo 重新解析文章、以及主题渲染时都不会丢失；音视频描述默认留空不显示，勾选自动播放的视频会自动补 `muted` 与 `playsinline` 以满足浏览器自动播放策略。
- **PWA**：电脑与移动设备均可安装到桌面或主屏幕，离线缓存应用外壳与图片；检测到未安装时自动唤起浏览器原生安装提示。
- **Halo 集成**：登录后所有操作只使用个人访问令牌（PAT），支持文章、分类、标签和附件，保存草稿、发布和读取已有文章。
- **登录与令牌安全**：首次进入需要输入站点域名、用户名和密码，随后配置 PAT；PAT 使用 AES-GCM 加密后保存在本机与服务器 SQLite 数据库，界面只显示脱敏结果。
- **文章配置**：slug、封面、可见范围、优先级、发布时间、置顶、评论、摘要、分类和标签。
- **可配置快捷键**：默认提供 Alt+1–6、Alt+B、Alt+I、Alt+P 等组合键。
- **响应式**：移动端全屏编辑 + 底部导航，桌面端左侧导航 + 右侧内容。

> 目标版本：Halo 2.27+（使用 Console API `v1alpha1`）。本应用不包含主题预览功能。

---

## 技术栈

| 领域 | 选型 |
| --- | --- |
| 框架 | Vue 3 + TypeScript + Vite |
| 状态管理 | Pinia |
| 路由 | Vue Router（History 模式） |
| 编辑器 | Tiptap 2（ProseMirror） |
| 文件上传 | Uppy（XHRUpload，带重试与进度） |
| 本地存储 | Dexie.js（IndexedDB） |
| UI 组件 | Vant 4 |
| 样式 | TailwindCSS（移动端优先） |
| PWA | vite-plugin-pwa + Workbox |
| 数据服务 | Node 24 + 内置 `node:sqlite`（无额外依赖） |

前端构建产物为静态文件；加密令牌的服务器存储由内置数据服务（`server/index.mjs` + SQLite）提供。Docker 镜像中的 Node 进程同时托管静态页面与 `/app-api`，**不包含 `/halo-api` 反向代理**，Halo 转发仍由外层 Nginx、Caddy、宝塔或其他网关负责。

---

## 关键设计：`/halo-api` 反向代理

前端所有 Halo 请求使用固定相对前缀 `/halo-api`，例如：

```text
/halo-api/apis/api.console.halo.run/v1alpha1/posts
```

这样浏览器只需访问当前站点，凭据不会发送给第三方服务。部署时必须在外层 Web 服务器配置 Halo API 转发。

按需求加入以下 Nginx 配置（将 `exp.com` 换成实际上游域名）：

```nginx
location /halo-api/ {
    proxy_pass https://exp.com/;
    proxy_set_header Host exp.com;
    proxy_ssl_server_name on;
    client_max_body_size 100m;
    proxy_request_buffering off;
}
```

**`proxy_pass` 末尾的 `/` 不能省略**（当 Halo 直接部署在域名根路径时）。`location /halo-api/` 会把请求前缀 `/halo-api/` 替换为 `proxy_pass` 中的 URI `/`，因此 `/halo-api/apis/...` 会被转发为 `https://exp.com/apis/...`。

如果漏写末尾的 `/`，请求会变成 `https://exp.com/halo-api/apis/...`，Halo 找不到对应路由并返回 HTML 页面，登录时就会提示“Halo 接口返回了 HTML 页面”。只有当 Halo 本身确实部署在 `/halo-api` 子路径下时才保留原始前缀：

```nginx
# 仅当上游 Halo 也运行在 /halo-api 子路径时使用
location /halo-api/ {
    proxy_pass https://exp.com;
}
```

推荐拓扑：`writer.example.com` 托管本应用，`writer.example.com/halo-api/*` 由外层网关转发到真实 Halo 地址。

---

## 部署方式

### 方式一：Docker Run + 外层 Nginx

镜像由 GitHub Actions 自动构建并推送到 GHCR：

```text
ghcr.io/sunny-335/halo-lite-writer
```

启动应用容器（内置静态文件服务与 SQLite 数据服务）：

```bash
docker run -d \
  --name halo-lite-writer \
  --restart unless-stopped \
  -p 8080:80 \
  -v halo-lite-writer-data:/app/data \
  ghcr.io/sunny-335/halo-lite-writer:latest
```

容器监听 `80`，自带 `/healthz` 健康检查。`/app/data` 是加密令牌数据库（`pat-store.db`）所在目录，**必须挂载卷**，否则重建容器会丢失服务器端令牌记录。随后在外层 Nginx 同时配置应用和 API：

```nginx
server {
    listen 443 ssl http2;
    server_name writer.example.com;

    ssl_certificate     /etc/letsencrypt/live/writer.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/writer.example.com/privkey.pem;

    location /halo-api/ {
        proxy_pass https://exp.com/;
        proxy_set_header Host exp.com;
        proxy_ssl_server_name on;
        client_max_body_size 100m;
        proxy_request_buffering off;
    }

    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

`proxy_pass` 必须带末尾 `/` 以剥离 `/halo-api` 前缀，详见上一节说明。

可用镜像标签：

| 标签 | 说明 |
| --- | --- |
| `latest` | `main` 分支最新构建 |
| `sha-xxxxxxx` | 对应提交的短哈希 |
| `v1.0.0` | 推送 `v*` 标签时生成 |

镜像支持 `linux/amd64` 与 `linux/arm64`。如果 GHCR 包为私有，需要先登录：

```bash
echo "$GITHUB_TOKEN" | docker login ghcr.io -u sunny-335 --password-stdin
```

### 方式二：Docker Compose + 独立网关

适合把应用、网关和 Halo 放在同一 Docker 网络：

```yaml
services:
  writer:
    image: ghcr.io/sunny-335/halo-lite-writer:latest
    container_name: halo-lite-writer
    restart: unless-stopped
    expose:
      - "80"
    volumes:
      - writer-data:/app/data

  gateway:
    image: nginx:1.27-alpine
    container_name: halo-lite-writer-gateway
    restart: unless-stopped
    depends_on:
      - writer
      - halo
    ports:
      - "8080:80"
    volumes:
      - ./gateway.conf:/etc/nginx/conf.d/default.conf:ro

  # 已有 Halo 时删除本段，并把 gateway.conf 中的 halo:8090 换成实际地址。
  halo:
    image: halohub/halo:2.27
    container_name: halo
    restart: unless-stopped

volumes:
  writer-data:
```

`gateway.conf` 示例（这里使用末尾 `/`，把 `/halo-api` 前缀剥离后转发给 Halo 根路径）：

```nginx
server {
    listen 80;
    server_name _;

    location /halo-api/ {
        proxy_pass http://halo:8090/;
        proxy_set_header Host $host;
        client_max_body_size 100m;
        proxy_request_buffering off;
    }

    location / {
        proxy_pass http://writer:80;
        proxy_set_header Host $host;
    }
}
```

启动：

```bash
docker compose up -d
```

### 方式三：源码自行构建镜像

```bash
git clone git@github.com:sunny-335/Halo-Lite-Writer.git
cd Halo-Lite-Writer

docker build -t halo-lite-writer:local .
docker run -d --name halo-lite-writer -p 8080:80 -v halo-lite-writer-data:/app/data halo-lite-writer:local
```

Dockerfile 为多阶段构建：Node 22 中执行 `npm ci`、测试和生产构建，再交给 Node 24 运行时执行 `server/index.mjs`，同时提供静态文件与 SQLite 数据服务。运行时仍须自行配置外层 `/halo-api` 反代。

### 方式四：静态托管 + 独立数据服务

适合 Vercel、Netlify、对象存储静态网站或自有 Nginx。静态托管只能提供前端，**加密令牌需要由数据服务写入 SQLite**，因此还需单独运行 `server/index.mjs`：

```bash
npm ci
npm run build

# 在能持久化 data/ 的机器上运行数据服务（默认 0.0.0.0:8787）
DATA_DIR=/var/lib/halo-lite-writer/data PORT=8787 npm run serve
```

> `npm run serve` 需要 Node 24+；Node 22.5–23.3 请使用 `node --experimental-sqlite server/index.mjs`。

将 `dist/` 上传到静态服务器，并满足：

1. **SPA 回退**：未知页面路径返回 `index.html`。
2. **Halo 反代**：将 `/halo-api/*` 转发到 Halo。
3. **数据服务反代**：将 `/app-api/*` 转发到 `server/index.mjs`。

自有 Nginx 示例：

```nginx
server {
    listen 80;
    server_name writer.example.com;
    root /var/www/halo-lite-writer;
    index index.html;

    location /halo-api/ {
        proxy_pass https://exp.com/;
        proxy_set_header Host exp.com;
        proxy_ssl_server_name on;
        client_max_body_size 100m;
        proxy_request_buffering off;
    }

    location /app-api/ {
        proxy_pass http://127.0.0.1:8787/;
        proxy_set_header Host $host;
    }

    location / {
        try_files $uri $uri/ /index.html;
    }
}
```

请使用独立子域名部署，例如 `writer.example.com`。当前工程未配置 `/writer/` 子路径部署所需的 Vite `base`。

> 如果数据服务未启动或 `/app-api` 未代理，前端仍可正常使用，但加密令牌只会加密保存在本机，保存时会提示“无法连接 Lite Writer 数据服务”。

### 方式五：本地开发

需要 Node.js 22+：

```bash
npm ci
npm run dev
```

另开一个终端启动数据服务（Node 24+ 直接执行）：

```bash
npm run serve
```

访问 `http://localhost:5173`。`vite.config.ts` 已内置 `/app-api` → `http://127.0.0.1:8787` 的代理；Halo 的 `/halo-api` 需按需加入：

```ts
proxy: {
  '/halo-api': {
    target: 'https://exp.com',
    changeOrigin: true,
    secure: true,
    rewrite: (path) => path.replace(/^\/halo-api/, ''),
  },
}
```

---

## 首次使用

1. 打开应用会自动进入 **登录** 页，填写 Halo 站点域名、用户名和密码。Halo 不支持 HTTP Basic Auth，因此登录通过 Halo 自身的表单登录（`GET /login` 取 CSRF 与 RSA 公钥 → `POST /login`）校验；密码会先用页面公钥做 RSA 加密再提交，且只在这台设备内存中短暂使用，不会保存。
2. 登录成功后，如果服务器尚未保存过令牌，会弹出不可跳过的 **PAT 配置** 弹窗；未配置令牌前无法进行任何操作。
3. 在 Halo 控制台「个人中心 → 个人令牌」创建 PAT，授予文章、分类、标签、附件与存储策略的读写权限，粘贴到弹窗中保存。
4. 令牌会先调用 Halo 接口校验，再使用 PBKDF2 派生的 AES-GCM 密钥加密，分别写入本机 `localStorage` 与服务器的 SQLite 数据库（`data/pat-store.db`）。
5. 在 **设置 → 附件与对象存储** 中选择默认上传策略，选择后立即保存；留空则自动使用策略列表中的第一项。
6. 回到 **编辑** 开始写作。

> 本机不保存明文 PAT 或密码。登录时派生的不可导出 AES-GCM `CryptoKey` 会保存在 IndexedDB，刷新或重新打开页面后可直接恢复会话并解密本机 PAT，无需重复输入密码；主动退出登录会清除该会话密钥。

### 令牌的服务器存储（SQLite）

Halo 自身没有可供第三方写入的通用存储接口（写 `ConfigMap` 会返回 `No static resource`），因此加密令牌改由本项目的轻量数据服务保存：

- 数据库文件：`data/pat-store.db`（WAL 模式），目录可用环境变量 `DATA_DIR` 覆盖；Docker 中默认 `/app/data`。
- 数据表 `pat_store`：`fingerprint`（主键）、`username`、`salt`、`iv`、`data`（密文）、`updated_at`。
- 记录定位键使用 PBKDF2（210,000 次，SHA-256）从密码派生，盐由站点和用户名组成，**密码参与计算**：不知道密码就无法定位服务器上的密文记录，也无法解密。
- 服务器只保存密文、盐和 IV，不保存密码与明文 PAT。
- 不同用户、不同站点各自一条记录，互不覆盖。
- 若数据服务未启动或 `/app-api` 未代理，登录仍可继续，令牌只加密保存在本机，保存时会提示“无法连接 Lite Writer 数据服务”。

数据服务由 [server/index.mjs](server/index.mjs) 提供（Node 内置 `http` + `node:sqlite`，无额外依赖）：

```text
GET    /app-api/pat/{fingerprint}       # 读取加密令牌，不存在返回 404
PUT    /app-api/pat/{fingerprint}       # 写入或更新加密令牌
DELETE /app-api/pat/{fingerprint}       # 删除
GET    /app-api/account/{fingerprint}   # 读取账号级配置与草稿密文
PUT    /app-api/account/{fingerprint}   # 增量写入/删除配置与草稿密文
DELETE /app-api/account/{fingerprint}   # 清空该账号的服务器数据
GET    /healthz                         # 健康检查
```

### 账号级数据同步（配置 + 草稿）

除加密令牌外，账号的**配置（存储策略、快捷键）与全部本地草稿**也会同步到服务器，记录保存在同一 SQLite 文件的 `account_data` 表中：

- 主键 `(fingerprint, kind, item_key)`：`kind` 为 `config` 或 `draft`，`item_key` 为 `config` 或草稿 id。
- 每条记录的正文都是浏览器用会话密钥（PBKDF2 派生，与加密 PAT 使用同一把）加密后的 AES-GCM 密文，服务器只能看到密文、IV 与更新时间，无法还原文章内容。
- 客户端按「相对上次推送是否有变化」做增量推送（编辑停止 4 秒后触发），页面隐藏时立即冲刷；拉取时仅在远端更新更晚、且本地没有未同步修改时才覆盖本地草稿。
- 换设备登录同一账号（相同站点、用户名与密码）后会自动拉取并合并云端草稿与配置，实现跨设备续编。
- 未部署数据服务时，以上逻辑静默退化为纯本地模式，写作功能不受影响。


登录密码校验仍然走 Halo 自身接口（Halo 不支持 HTTP Basic Auth）：

```text
GET  /halo-api/login                                     # 登录页：CSRF 令牌与 RSA 公钥
POST /halo-api/login                                     # 表单登录（密码 RSA 加密后提交）
GET  /halo-api/apis/uc.api.halo.run/v1alpha1/users/-     # 确认登录成功
```

> 所有 Halo 请求都会携带 `X-Requested-With: XMLHttpRequest`，让 Halo 在未认证时返回 401 JSON，而不是 302 跳转到它的登录页。

---

## 编辑器

底部工具栏支持横向滚动，按钮不会抢占编辑器光标：

| 分类 | 功能 |
| --- | --- |
| 历史 | 撤回、重做（位于工具栏最前） |
| 标题 | 正文与 H1–H6 |
| 行内格式 | 加粗、倾斜、下划线、删除线、高亮、字体颜色、字号、上标、下标、行高、行内代码、链接 |
| 段落 | 列表（无序/有序/任务，二级弹窗选择）、引用块、代码块、对齐方式（左/居中/右/两端，二级弹窗选择） |
| 插入 | 图片块、音频、视频、图片集、嵌入网页、附件、自定义行列表格、分割线 |
| 辅助 | 查找替换、清除格式、格式刷、块快捷菜单、右侧标题目录 |
| 表格编辑 | 在表格内插入/删除行列、合并/拆分单元格、切换表头、删除整个表格 |

桌面端工具栏自动换行显示全部按钮；移动端横向滚动。二级菜单按钮的展开箭头位于图标右侧，字号与行高按钮只显示图标。代码块使用等宽字体和深色容器；表格支持横向滚动，避免挤破移动端布局。

### `/` 斜杠命令

- 在空行或空格后输入 `/`，会弹出组件选择面板，包含 H1–H6、图片、图片集、视频、音频、表格、引用、列表、分割线、附件等。
- 继续输入关键字可过滤，例如 `/图`、`/p`、`/ph` 会匹配图片与图片集；支持中文、拼音与英文关键字。
- 使用方向键上下选择，回车或 Tab 确认，Esc 关闭；代码块与嵌入块内不会触发。

### 图片与媒体块

1. 点击工具栏图片按钮，正文插入一个空图片块。
2. 点击图片块中的 **添加图片**，选择本地文件并上传（块内显示上传进度）。
3. 或点击 **选择图片**，打开 Halo 附件库并选择已有图片。
4. 插入后可填写 **图片描述**（显示在图下方）和 **跳转链接**，也可修改 alt 文本、替换图片或删除。
5. 通过 **插入媒体** 可添加音频、视频、图片集和嵌入网页块。
6. 视频块与图片集块使用和图片块一致的空状态与操作栏；视频块既可以在块内上传，也可以 **从附件库选择** 已有视频。
7. 图片集按 Halo 富文本的官方结构输出（`div[data-type="gallery"]` + `gallery-group` + `gallery-image`），可配置每行 1–10 张、自适应/等比矩形布局及间距，并支持桌面拖动和移动端长按排序。
8. 图片支持大/中/小尺寸；音频和视频支持自动播放、循环与对齐，视频还可配置控制面板和尺寸。附件选择器会按图片、视频或音频过滤，并识别 HEIF/HEIC 图片。

### 快捷键

在 **设置 → 编辑器快捷键** 中点击输入框并按下新组合键即可修改，Delete/Backspace 可清除，重复组合键会在保存时被拒绝。

| 操作 | 默认快捷键 |
| --- | --- |
| H1–H6 | Alt+1 – Alt+6 |
| 加粗 | Alt+B |
| 倾斜 | Alt+I |
| 插入图片块 | Alt+P |
| 无序列表 | Alt+U |
| 有序列表 | Alt+O |
| 任务列表 | Alt+T |
| 引用块 | Alt+Q |
| 代码块 | Alt+E |
| 保存文章 | Ctrl+S |
| 查找替换 | Ctrl+F |
| 撤销 | Ctrl+Z |
| 重做 | Ctrl+Shift+Z |

「保存文章」在页面任意位置生效（包括标题输入框），其余快捷键在编辑器获得焦点时生效。

---

## 附件库与 S3／阿里云 OSS

附件库支持：

- 按文件名搜索、分页加载（每页 24 项）、仅图片筛选；
- 上传一个或多个文件；
- 从编辑器选择已有图片、视频或音频；
- 点击图片或视频卡片弹出预览弹窗，支持复制链接与打开原文件；关闭弹窗会立即停止视频播放；
- 查看原文件、复制永久链接、删除附件；
- 显示文件类型和大小；
- 列表使用轻量视图模型、骨架屏与 `content-visibility`，只加载缩略图，滚动和翻页更流畅。

复制链接在非 HTTPS 环境会自动回退到兼容方案，不再出现“复制失败，请打开附件后复制地址”。

编辑器内上传的文件会写入 Halo 附件库，因此再次打开附件库或刷新后即可看到。

使用的 Halo API：

```text
GET    /halo-api/apis/api.console.halo.run/v1alpha1/attachments
POST   /halo-api/apis/api.console.halo.run/v1alpha1/attachments/upload
GET    /halo-api/apis/storage.halo.run/v1alpha1/policies
DELETE /halo-api/apis/storage.halo.run/v1alpha1/attachments/{name}
```

上传表单包含 `file` 和 `policyName`。Halo 根据策略把文件交给本地存储、S3 插件、阿里云 OSS 插件或其他存储实现。

**无需在 Lite Writer 中填写 Bucket、AccessKey 或 Secret。** 这些敏感配置仍由 Halo 后台和存储插件管理，浏览器只读取策略名称及附件公开地址。请先在 Halo 后台安装并配置相应对象存储插件、创建存储策略，再回到本应用刷新策略列表。

> **关于浏览器直传 OSS**：当前实现通过 Halo 上传接口写入所选存储策略，Halo 会把文件直接交给 S3/OSS 插件保存。浏览器直接 PUT 到 OSS 需要存储侧提供预签名 URL 或允许携带密钥并开启 CORS；Halo 核心接口不提供预签名，因此本版本不把 AccessKey/Secret 暴露到浏览器，也不提供不可靠的直传。若你的对象存储已有预签名服务，可在后续版本中接入。

---

## 分类与标签管理

- 顶部导航进入 **分类标签**，可在分类/标签之间切换、刷新、快速新建和删除。
- 每一行提供 **编辑** 按钮，可修改名称、别名（Slug）、描述；分类额外支持 **上级分类**（Halo 2.26+ 的 `spec.parent`），标签额外支持颜色。
- 编辑时自动排除自身及其子孙分类，避免形成循环层级；列表会显示别名、上级分类、描述与标签色块。
- 文章设置弹窗内也可以直接输入名称创建分类或标签，创建后自动勾选。
- 创建使用 Halo Console API，若站点版本不支持会回退到内容 API；更新与删除使用内容 API 并回退兼容。
- 删除已被文章引用的分类/标签时，Halo 可能拒绝操作，界面会显示具体原因。

---

## 离线草稿与恢复

- 仅打开编辑页或点击新建时，只创建内存中的草稿，不写入 IndexedDB。
- 产生标题、正文、图片块或文章配置后才真正落盘。
- 启动时清理此前遗留的“从未同步且完全空白”的本地草稿；已同步或有实际内容的草稿不受影响。
- 输入防抖 **1200ms** 自动保存，光标与滚动位置用 3000ms 的较长延迟单独落盘，页面隐藏和关闭前尝试落盘。
- 保存光标位置、滚动位置和最近 **20 个**内容快照；自动快照之间至少间隔 **5 分钟**，避免高频保存把历史版本挤光（手动保存/发布会强制记录一版）。
- 网络恢复时自动重试此前失败的同步。
- 草稿箱的一键同步会先推送本地修改，再拉取 Halo 上其它设备编辑的未发布草稿；按文章名或相同别名匹配，正文与文章设置都会更新。
- 本地存在未同步修改或同步失败时不会被远端自动覆盖，避免丢失正在写作的内容。

同步状态：`本地草稿` → `同步中` → `已保存` / `已发布`。失败时保留原因和待重试动作；同步期间继续输入不会被旧请求结果覆盖。

### 回收站

- 草稿箱新增 **回收站** 标签页。
- 删除草稿只标记删除时间，可随时 **恢复**。
- **彻底删除** 会同时清除草稿内容和历史快照，不可撤销。

---

## PWA 与离线缓存

生产构建会生成 Web App Manifest 与 Service Worker，可将应用安装到电脑桌面或手机主屏幕：

- 应用外壳（HTML、JS、CSS、SVG）预缓存，断网后仍能打开界面并继续编辑本地草稿；
- 图片资源使用 CacheFirst 缓存；
- `/halo-api/*` 明确使用 NetworkOnly，避免把带认证的响应缓存到本地；
- 草稿与历史版本保存在 IndexedDB，与 Service Worker 缓存相互独立。

桌面端与移动端均无需手动点击安装按钮：浏览器触发 `beforeinstallprompt` 后，应用会在页面加载完成约 1.5 秒后自动唤起原生「安装为应用」弹窗；用户取消后写入本地标记，之后不再打扰。也可使用浏览器菜单中的“安装应用 / 添加到主屏幕”。iOS Safari 不支持该事件，请使用分享 → 添加到主屏幕。

---

## 文章设置与发布

文章设置包括：

- 固定链接（slug）；
- 封面地址，可直接填写或从附件库选择；
- 公开、站点内可见、私密三种可见范围；
- 排序优先级和发布时间；
- 置顶、允许评论；
- 自动生成摘要或自定义摘要；
- 分类和标签。

点击 **保存** 将文章保存为 Halo 草稿；点击 **发布** 会在确认后保存并调用 Halo 发布接口。未手动填写别名时，会读取 Halo `/actuator/globalinfo` 中的 `postSlugGenerationStrategy`，按照站点配置的“根据标题 / 时间戳 / Short UUID / UUID”策略生成。

**草稿箱 → Halo 文章** 支持完整的文章管理：

- 读取 Halo 文章列表，自动过滤已在 Halo 中删除的文章；
- **在 Lite Writer 中编辑**：导入为本地副本继续编辑；
- 三点菜单中可 **发布**、**取消发布**、**删除**（软删除，移到 Halo 回收站），并可直接打开已发布文章；
- 操作后自动刷新列表，删除的文章会立即从列表消失。

草稿卡片右侧的三点菜单提供 **文章设置**、**查看版本记录** 和 **删除本地草稿**。删除会先移入回收站，不会立即丢失内容。

---

## CI/CD

工作流：[.github/workflows/docker.yml](.github/workflows/docker.yml)

- **触发**：推送到 `main`、推送 `v*` 标签、Pull Request、手动 `workflow_dispatch`。
- **verify**：`npm ci` → 类型检查 → 测试 → 生产构建。
- **docker**（非 PR）：Buildx + QEMU 构建 `linux/amd64,linux/arm64` 并推送 GHCR。

发布版本：

```bash
git tag v1.0.0
git push origin v1.0.0
```

---

## 本地脚本

| 命令 | 说明 |
| --- | --- |
| `npm run dev` | 启动开发服务器（5173） |
| `npm run build` | 类型检查 + 生产构建，输出 `dist/` |
| `npm run typecheck` | 仅 `vue-tsc` 类型检查 |
| `npm run test` | Vitest：IndexedDB、空白草稿与 Halo API 契约测试 |
| `npm run serve` | 启动 Node 数据服务（默认 `0.0.0.0:8787`，含静态文件） |
| `npm run preview` | 本地查看生产构建，不是文章主题预览 |

## 目录结构

```text
server/
└─ index.mjs               # 静态文件 + /app-api 数据服务（node:sqlite）
data/                      # 运行时生成，pat-store.db（已 gitignore）
src/
├─ App.vue
├─ assets/main.css
├─ components/
│  ├─ AttachmentLibrary.vue
│  ├─ EditorToolbar.vue
│  ├─ PatDialog.vue
│  ├─ PostSettingsDialog.vue
│  ├─ DraftHistory.vue
│  └─ SyncStatus.vue
├─ editor/
│  ├─ ImageBlock.ts
│  ├─ ImageBlockNode.vue
│  ├─ MediaBlocks.ts
│  ├─ MediaBlockNode.vue
│  ├─ GalleryBlockNode.vue
│  └─ typography.ts
├─ db/index.ts
├─ lib/
│  ├─ crypto.ts
│  ├─ halo.ts
│  ├─ picker.ts
│  ├─ shortcuts.ts
│  ├─ uploader.ts
│  └─ utils.ts
├─ stores/
│  ├─ auth.ts
│  ├─ drafts.ts
│  └─ settings.ts
└─ views/
   ├─ LoginView.vue
   ├─ EditorView.vue
   ├─ AttachmentsView.vue
   ├─ DraftsView.vue
   ├─ TaxonomyView.vue
   └─ SettingsView.vue
```

## 常见问题

**登录提示“Halo 接口返回了 HTML 页面”**

99% 是 `proxy_pass` 末尾少了 `/`：请求被转发到 `https://exp.com/halo-api/apis/...`，Halo 找不到路由而返回站点页面。改成 `proxy_pass https://exp.com/;` 即可（Halo 部署在根路径时）。另一个原因是 `/halo-api` 被其它 `location` 抢先匹配，可用浏览器开发者工具确认该请求的实际响应状态与 `Location`。

**登录提示“用户名或密码错误”**

密码确实不正确，或站点开启了二次验证 / 登录验证码。本应用通过 Halo 表单登录校验密码，若站点启用了验证码（登录页出现 `captcha` 字段）将无法自动登录，需要先在 Halo 关闭验证码。

**测试连接失败，或返回 HTML 而不是 JSON**

`/halo-api/*` 没有被正确转发。检查外层反代是否生效、`proxy_pass` 是否按上游要求保留或去除 `/halo-api` 前缀，以及 HTTPS 证书和 `Host` 请求头。

**返回 401 / 403**

PAT 权限不足或已失效。确认账号具备文章、分类、标签、附件和存储策略权限。

**保存令牌提示“无法连接 Lite Writer 数据服务”**

加密令牌由 `server/index.mjs` 写入 SQLite，而不是 Halo。请确认数据服务已启动（`npm run serve` 或 Docker 容器），并且 `/app-api/*` 已反代到该服务；静态托管只部署 `dist` 时不会包含数据服务。

**同步到服务器失败 / 换设备后仍需重新输入 PAT**

- 检查 `data/` 目录是否可写、是否有持久化卷（Docker 需挂载 `/app/data`，否则重建容器会丢失记录）。
- 换设备时必须使用**与保存令牌时完全相同的站点域名、用户名和密码**：记录定位键包含密码，密码变更后旧记录无法命中。
- 同步失败时令牌仍加密保存在本机，不影响当前浏览器写作。

**上传提示没有存储策略**

先在 Halo 后台的附件存储策略中创建可用策略；使用 S3 或阿里云 OSS 时，还需安装并启用对应插件。

**上传大附件失败**

调大外层反代与 Halo 的上传体积限制，并保持 `proxy_request_buffering off`。

**刷新后 404**

静态服务器缺少 SPA 回退。Nginx 使用 `try_files $uri $uri/ /index.html;`。

## License

未指定许可证。如需开源授权，请自行补充 `LICENSE` 文件。
