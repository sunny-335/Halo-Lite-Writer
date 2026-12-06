# Halo Lite Writer

为 [Halo](https://halo.run) 博客定制的轻量写作客户端。移动端优先、离线优先，只保留真正高频的写作功能。

- **极度轻量**：编辑器工具栏只有标题、加粗、斜体、图片、附件、撤回、重做七项，没有颜色、字号、对齐、表格等面板。
- **离线优先**：草稿写入 IndexedDB，输入防抖 800ms 自动保存，页面关闭前强制落盘，断网可继续写作。
- **Halo 集成**：复用 Halo 的账号（PAT / Basic Auth）、文章、分类、标签，支持保存草稿、发布、读取已有文章。
- **主题预览**：嵌入 `iframe` 并注入当前激活主题的 `main.css`，接近站点真实排版。
- **响应式**：移动端全屏编辑 + 底部 Tab，桌面端左侧导航 + 右侧内容。

> 目标版本：Halo 2.27+（使用 Console API `v1alpha1`）

---

## 技术栈

| 领域 | 选型 |
| --- | --- |
| 框架 | Vue 3 + TypeScript + Vite |
| 状态管理 | Pinia |
| 路由 | Vue Router（History 模式） |
| 编辑器 | Tiptap（ProseMirror） |
| 文件上传 | Uppy（XHRUpload，带重试） |
| 本地存储 | Dexie.js（IndexedDB） |
| UI 组件 | Vant 4（按需引入，CSS 变量定制为白/灰） |
| 样式 | TailwindCSS（移动端优先） |

构建产物为纯静态文件，运行时不需要 Node 服务。镜像中的 Nginx 可选地承担 `/halo-api` 转发（由 `HALO_UPSTREAM` 开启），本身不存储任何数据。

---

## 关键设计：`/halo-api` 反向代理

前端所有 Halo 请求的固定前缀是相对路径 `/halo-api`：

```
/halo-api/apis/api.console.halo.run/v1alpha1/posts
        └────────────── 转发到 Halo 根路径 ──────────────┘
```

这样做的原因：浏览器不直连 Halo，避免跨域与凭据暴露。`/halo-api/*` 必须被转发到真实 Halo 地址，有两种方式：

| 方式 | 做法 | 适用场景 |
| --- | --- | --- |
| **容器内置反代**（推荐） | 启动容器时设置 `HALO_UPSTREAM`，容器启动脚本据此生成 `/halo-api` 转发规则 | 单容器即可跑通，无需额外配置 Web 服务器 |
| **外部反代** | 由宿主机 Nginx / Caddy / 宝塔把 `/halo-api/*` 转给 Halo，容器不设 `HALO_UPSTREAM` | 已有统一网关，或需要复用现成证书与鉴权策略 |

两者都不做时，容器会对 `/halo-api/*` 返回 `502` 与 `Halo reverse proxy is not configured`，这是**预期行为**，不是崩溃。

推荐的拓扑：`writer.example.com` 托管本应用，`/halo-api` 转发到 `https://blog.example.com`。

### 环境变量

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `HALO_UPSTREAM` | 空 | Halo 站点地址，如 `https://blog.example.com`。设置后容器内 Nginx 把 `/halo-api/*` 转发到该地址；留空则返回 502 |

`HALO_UPSTREAM` 的解析发生在容器启动时（静态 `proxy_pass`）。若 Halo 的 IP 发生变化，重启容器即可重新解析。也支持带子路径的地址，例如 `https://example.com/halo`，此时 `/halo-api/x` 会被转发到 `https://example.com/halo/x`。

---

## 部署方式

### 方式一：Docker Run（推荐）

镜像由 GitHub Actions 自动构建并推送到 GHCR：

```
ghcr.io/sunny-335/halo-lite-writer
```

```bash
docker run -d \
  --name halo-lite-writer \
  --restart unless-stopped \
  -p 8080:80 \
  -e HALO_UPSTREAM=https://nxxy335.top \
  ghcr.io/sunny-335/halo-lite-writer:latest
```

`HALO_UPSTREAM` 换成你自己的 Halo 站点地址即可，容器内会自动生成 `/halo-api` 转发规则，这是最省事的跑通方式。省略该变量则只托管静态页面，Halo 相关功能会返回 502。

容器内是 Nginx，监听 `80`，自带 `/healthz` 健康检查。启动后访问 `http://服务器IP:8080` 即可写作。

可用标签：

| 标签 | 说明 |
| --- | --- |
| `latest` | `main` 分支最新构建 |
| `sha-xxxxxxx` | 对应提交的短哈希 |
| `v1.0.0` | 推送 `v*` 标签时生成 |

镜像支持 `linux/amd64` 与 `linux/arm64`。

如果拉取时报 `unauthorized`，说明 GHCR 包默认是私有的：到 GitHub 仓库的 **Packages → halo-lite-writer → Package settings** 将可见性改为 Public，或先登录再拉取：

```bash
echo "$GITHUB_TOKEN" | docker login ghcr.io -u sunny-335 --password-stdin
```

### 方式二：外部反向代理（不设置 HALO_UPSTREAM）

已有统一网关时使用：容器保持纯净，只托管静态文件，`/halo-api` 由外层转发。宿主机 Nginx 示例：

```nginx
server {
    listen 443 ssl http2;
    server_name writer.example.com;

    ssl_certificate     /etc/letsencrypt/live/writer.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/writer.example.com/privkey.pem;

    # 写作客户端
    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    # Halo API：注意 proxy_pass 结尾不要带路径，保留原始 URI
    location /halo-api/ {
        proxy_pass https://blog.example.com/;
        proxy_set_header Host blog.example.com;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_ssl_server_name on;

        # 附件上传可能较大
        client_max_body_size 100m;
        proxy_request_buffering off;
    }
}
```

Caddy 等价配置：

```caddyfile
writer.example.com {
    handle /halo-api/* {
        uri strip_prefix /halo-api
        reverse_proxy https://blog.example.com {
            header_up Host blog.example.com
        }
    }
    reverse_proxy 127.0.0.1:8080
}
```

> 若 Halo 与本应用部署在同一台机器，也可以把 `proxy_pass` 指向 `http://127.0.0.1:8090`（Halo 默认端口）。

> 外部反代与 `HALO_UPSTREAM` 同时存在也不会冲突：外层先命中 `/halo-api/`，请求不会到达容器。两者只需保留一个。

### 方式三：Docker Compose

把应用、Nginx 反代和 Halo 放在同一网络，无需暴露宿主机端口：

```yaml
services:
  writer:
    image: ghcr.io/sunny-335/halo-lite-writer:latest
    container_name: halo-lite-writer
    restart: unless-stopped
    expose:
      - "80"

  gateway:
    image: nginx:1.27-alpine
    container_name: halo-lite-writer-gateway
    restart: unless-stopped
    depends_on:
      - writer
    ports:
      - "8080:80"
    volumes:
      - ./gateway.conf:/etc/nginx/conf.d/default.conf:ro

  # 若你已有 Halo，可删掉这一段，把下面的 halo 改成你的服务名或地址
  halo:
    image: halohub/halo:2.27
    container_name: halo
    restart: unless-stopped
    command: --spring.r2dbc.url=r2dbc:pool:mysql://db:3306/halo ...
```

`gateway.conf`：

```nginx
server {
    listen 80;
    server_name _;
    client_max_body_size 100m;

    location /halo-api/ {
        proxy_pass http://halo:8090/;
        proxy_set_header Host $host;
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

如果不想额外维护一个 gateway 容器，可以只保留 `writer` 并直接指定上游（容器内的 Nginx 同时负责静态文件与 `/halo-api` 转发）：

```yaml
services:
  writer:
    image: ghcr.io/sunny-335/halo-lite-writer:latest
    container_name: halo-lite-writer
    restart: unless-stopped
    ports:
      - "8080:80"
    environment:
      HALO_UPSTREAM: https://nxxy335.top
```

此时无需 `gateway.conf`，访问 `http://服务器IP:8080` 即可。

### 方式四：源码自行构建镜像

```bash
git clone git@github.com:sunny-335/Halo-Lite-Writer.git
cd Halo-Lite-Writer

docker build -t halo-lite-writer:local .
docker run -d --name halo-lite-writer -p 8080:80 halo-lite-writer:local
```

Dockerfile 为多阶段构建：Node 22 中执行 `npm ci` → `npm run test` → `npm run build`，再把 `dist` 复制进 `nginx:1.27-alpine`。构建失败会直接终止，不会产出坏镜像。运行时由 `/docker-entrypoint.d/50-halo-upstream.sh` 根据 `HALO_UPSTREAM` 生成 `/halo-api` 配置，并用 `nginx -t` 校验后启动。

### 方式五：静态托管（Vercel / Netlify / 对象存储 / 自有 Nginx）

```bash
npm ci
npm run build   # 产物在 dist/
```

把 `dist/` 上传到任意静态服务器，并满足两点：

1. **SPA 回退**：所有未知路径返回 `index.html`（应用使用 History 路由）。
2. **`/halo-api/*` 反代**到 Halo 根地址。

Nginx 最小配置：

```nginx
server {
    listen 80;
    root /var/www/halo-lite-writer;
    index index.html;

    location /halo-api/ {
        proxy_pass https://blog.example.com/;
        proxy_set_header Host blog.example.com;
        client_max_body_size 100m;
    }

    location / {
        try_files $uri $uri/ /index.html;
    }
}
```

> 请使用**独立子域名**部署（如 `writer.example.com`）。应用当前未内置子路径（`/writer/`）部署所需的 `base` 配置，挂在子路径下会导致静态资源 404。

### 方式六：本地开发

需要 Node.js 22+。

```bash
npm ci
npm run dev        # http://localhost:5173
```

开发环境同样使用 `/halo-api`，需要在 Vite 中配置代理（不要在代码里写死 Halo 地址）。新增 `vite.config.ts` 的 `server.proxy`：

```ts
server: {
  host: '0.0.0.0',
  port: 5173,
  proxy: {
    '/halo-api': {
      target: 'https://blog.example.com',
      changeOrigin: true,
      secure: true,
      rewrite: (path) => path.replace(/^\/halo-api/, ''),
    },
  },
}
```

---

## 首次使用

1. 打开应用 → **设置**。
2. 填写 **Halo 站点地址**，例如 `https://blog.example.com`。
3. 选择认证方式：
   - **个人访问令牌（PAT）**：Halo 后台「个人中心 → 个人令牌」创建，需具备文章、附件、分类、标签、主题的读取与写入权限。
   - **Basic Auth**：填写 Halo 用户名与密码。
4. 点击 **测试连接**，成功后会提示「连接成功」。
5. 回到 **编辑** 开始写作。

> 凭据只保存在当前浏览器的 `localStorage`，草稿保存在 `IndexedDB`。换浏览器或换设备不会同步，请以 Halo 上的文章为准。

---

## 功能说明

### 编辑器

底部常驻工具栏（点击区 ≥ 48px，点击不丢失光标焦点）：

| 按钮 | 行为 |
| --- | --- |
| 标题 | 弹出 ActionSheet 选择正文 / H1–H6，对当前行生效，当前级别高亮 |
| 加粗 / 斜体 | 行内标记，选中态高亮 |
| 图片 | 相册多选或拍照，上传后插入正文 |
| 附件 | 上传后以文件名链接插入 |
| 撤回 / 重做 | ProseMirror 历史栈 |

`StarterKit` 保留 H1–H6 与基础文本能力；不包含字体颜色、字号、对齐、表格、代码高亮。

### 离线与恢复

- 输入防抖 **800ms** 自动保存；`visibilitychange` 与 `beforeunload` 时强制保存。
- 启动时若检测到未同步草稿，用 Vant Dialog 提示恢复。
- 保存并恢复**光标位置**与**滚动位置**。
- 每个草稿保留最近 **20 个**内容快照（仅内容/分类/标签变化时新增，光标移动不产生快照），可在草稿箱「更多 → 查看版本记录」中恢复。
- 网络恢复（`online` 事件）时自动重试此前失败的同步。

### 同步状态

`本地草稿` → `同步中` → `已保存` / `已发布`；失败时标记 `同步失败` 并保留失败原因与待重试动作。同步请求对 `408 / 425 / 429 / 5xx` 做最多 3 次指数退避重试，`401 / 403` 等鉴权错误不重试。

同步期间继续输入不会被旧请求结果覆盖：若草稿在请求返回前已更新，状态会回到「本地草稿」。

### 文章管理

- **草稿箱**：本地草稿列表（含状态、摘要、时间）+ Halo 远程文章列表；可把远程文章导入为本地副本继续编辑。
- **文章设置**：固定链接（slug）、分类、标签，均从 Halo 实时读取。
- **发布**：二次确认后保存并调用 Halo 发布接口，成功后记录 `permalink`。

---

## 附件上传

默认走 Halo 原生接口：

```
POST /halo-api/apis/api.console.halo.run/v1alpha1/attachments/upload
```

若在设置中填写了 **S3 预签名接口**，则优先直传对象存储；任意一步失败都会自动回退原生上传，并提示「S3 直传不可用，改用 Halo 原生上传」。

预签名接口约定（`POST`，路径以 `/` 开头，相对 `/halo-api`）：

```jsonc
// 请求
{
  "fileName": "cover.png",
  "filename": "cover.png",
  "contentType": "image/png",
  "size": 204800
}

// 响应（uploadUrl 必填）
{
  "uploadUrl": "https://bucket.oss-cn-hangzhou.aliyuncs.com/2026/12/cover.png?X-Amz-...",
  "permalink": "https://cdn.example.com/2026/12/cover.png",  // 可选，缺省取 uploadUrl 去掉查询串
  "headers": { "Content-Type": "image/png" }                 // 可选，PUT 时需要携带的请求头
}
```

拿到 `uploadUrl` 后由 Uppy 以 `PUT` 直传，成功后把 `permalink`（或 `uri` / `publicUrl` / `downloadUrl`）插入编辑器。

> Halo 官方 S3 插件并未提供稳定的公开预签名接口。如果你的插件不兼容上述契约，请**留空**该配置，使用原生上传即可。

---

## 主题预览

预览页通过 `iframe` 渲染标题与正文，并：

1. 调用 `GET /halo-api/apis/api.console.halo.run/v1alpha1/themes/-/activation` 获取当前激活主题；
2. 尝试拉取 `/halo-api/themes/<name>/assets/main.css` 与 `/halo-api/themes/<name>/assets/dist/main.css`；
3. 注入 `iframe`，并把 `base` 指向 Halo 站点，使相对图片路径可解析。

主题未提供 `main.css` 时自动回退到内置基础样式，并提示原因。

---

## CI/CD

工作流：[.github/workflows/docker.yml](.github/workflows/docker.yml)

- **触发**：推送到 `main`、推送 `v*` 标签、Pull Request、手动 `workflow_dispatch`。
- **verify**：`npm ci` → `npm run typecheck` → `npm run test` → `npm run build`。
- **docker**（非 PR）：Buildx + QEMU 构建 `linux/amd64,linux/arm64`，推送 GHCR，使用 GitHub Actions 缓存。

镜像名会自动小写化（`GITHUB_REPOSITORY` 中的大写字母会破坏镜像标签）。发布版本：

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
| `npm run test` | Vitest：IndexedDB 快照与 Halo API 契约测试 |
| `npm run preview` | 预览生产构建 |

---

## 目录结构

```
src/
├─ App.vue                  # 响应式外壳：桌面侧栏 / 移动底栏、启动恢复
├─ assets/main.css          # Tailwind 入口、Vant CSS 变量、编辑器排版
├─ components/
│  ├─ EditorToolbar.vue     # 七项底部工具栏
│  ├─ PostSettingsDialog.vue# slug / 分类 / 标签
│  ├─ DraftHistory.vue      # 20 个本地快照
│  └─ SyncStatus.vue        # 状态徽标
├─ db/index.ts              # Dexie：drafts / snapshots
├─ lib/
│  ├─ halo.ts               # Halo API 客户端、重试、文章保存/发布
│  ├─ uploader.ts           # Uppy 直传 + 原生上传回退
│  └─ utils.ts              # slug、摘要、时间格式化
├─ stores/
│  ├─ drafts.ts             # 草稿、同步状态、快照恢复
│  └─ settings.ts           # 连接配置（localStorage）
└─ views/                   # 编辑 / 预览 / 草稿箱 / 设置
```

---

## 常见问题

**附件或文章操作返回 502，提示 `Halo reverse proxy is not configured`**

`/halo-api/*` 没有被转发到 Halo。二选一：

1. 容器启动时加上 `-e HALO_UPSTREAM=https://你的Halo地址`，然后重启容器；
2. 或按「方式二」在外部 Web 服务器反代 `/halo-api/*`。

如果是改了 `HALO_UPSTREAM` 之后仍报错，检查 `docker logs halo-lite-writer` 首行是否输出 `/halo-api -> ...`，以及 Halo 地址是否可从容器内访问（`docker exec halo-lite-writer wget -qO- https://你的Halo地址/actuator/health`）。

**测试连接失败：`无法连接 Halo，请检查网络与反向代理配置`**

依次确认：`/halo-api` 反代是否生效、Halo 是否可从服务器访问、HTTPS 证书是否有效、`proxy_pass` 结尾是否误加了路径。

**返回 401 / 403**

PAT 权限不足或已失效。到 Halo 个人中心重新创建令牌，确认包含文章、附件、分类、标签与主题的读写权限。

**上传大附件失败**

调大反代与 Halo 侧的上传体积限制（示例中为 `client_max_body_size 100m`），并保持 `proxy_request_buffering off`。

**刷新后 404**

静态服务器缺少 SPA 回退（`try_files $uri $uri/ /index.html`）。容器镜像已内置该配置。

**预览没有主题样式**

主题未提供 `assets/main.css`，或反代禁止访问 `/themes/...` 静态资源。此时预览回退为基础样式，不影响写作与发布。

---

## License

未指定许可证。如需开源授权，请自行补充 `LICENSE` 文件。
