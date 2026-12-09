# Halo Lite Writer

为 [Halo](https://halo.run) 博客打造的轻量写作客户端。移动端优先、离线优先，专注高频排版、媒体与发布流程。

## 功能特性

- **编辑器**：H1–H6、行内排版、颜色与高亮、字号与行高、查找替换、表格、代码块（语言选择与语法高亮）、`/` 斜杠命令、块操作、右侧标题目录。
- **媒体块**：图片、音频、视频、图片集与嵌入网页；支持尺寸、对齐、播放配置，图片集按 Halo 原生结构输出并支持拖拽排序。
- **附件库**：搜索、分页、上传、预览、复制链接与删除；自动读取 Halo 存储策略，兼容本地存储、S3 协议（腾讯云 COS、MinIO 等）与阿里云 OSS。
- **分类与标签**：独立管理页，支持名称、别名（Slug 自动生成拼音）、上级分类、描述与颜色。
- **草稿与回收站**：草稿保存在 IndexedDB，可推送到 Halo 或拉取其它设备的草稿；删除进入回收站。
- **账号云同步**：配置与草稿以 AES-GCM 密文同步到数据服务；同一账号在其它设备登录后可继续编辑。
- **文章发布**：支持 slug、封面、可见范围、置顶、评论、摘要、发布时间与定时发布。
- **瞬间**：检测到 `plugin-moments` 时自动启用，支持九宫格图片、发布时间与公开/私有切换。
- **外观与 PWA**：浅色、深色、跟随系统、跟随时间四种模式；支持安装到桌面或主屏幕。

> 目标版本：Halo 2.27+（Console API `v1alpha1`）。本应用不提供主题预览。

## 技术栈

| 领域 | 选型 |
| --- | --- |
| 框架 | Vue 3 + TypeScript + Vite |
| 状态管理 | Pinia |
| 编辑器 | Tiptap 2（ProseMirror） |
| 本地存储 | Dexie.js（IndexedDB） |
| UI 组件 | Vant 4 |
| 样式 | TailwindCSS |
| PWA | vite-plugin-pwa + Workbox |
| 数据服务 | Node 24 + 内置 `node:sqlite` |

## 环境要求

- Node.js 22+（数据服务需要 Node 24+）
- Halo 2.27+，已创建个人访问令牌（PAT）

## 部署

前端构建产物为静态文件，加密令牌与账号数据由内置数据服务（`server/index.mjs` + SQLite）提供。容器内的 Node 进程同时托管静态页面与 `/app-api`，`/halo-api` 的 Halo 转发由外层网关负责。

### Docker

镜像由 GitHub Actions 构建并推送至 GHCR：

```text
ghcr.io/sunny-335/halo-lite-writer
```

```bash
docker run -d \
  --name halo-lite-writer \
  --restart unless-stopped \
  -p 8080:80 \
  -v halo-lite-writer-data:/app/data \
  ghcr.io/sunny-335/halo-lite-writer:latest
```

- 容器监听 `80`，内置 `/healthz` 健康检查。
- `/app/data` 存放令牌数据库 `pat-store.db`，必须挂载卷，否则重建容器会丢失服务器端记录。
- 内置数据服务默认使用 `DATA_DIR=/app/data`。

镜像支持 `linux/amd64` 与 `linux/arm64`，标签包括 `latest`、`sha-xxxxxxx` 与 `v1.0.0`。若 GHCR 包为私有，需先登录：

```bash
echo "$GITHUB_TOKEN" | docker login ghcr.io -u sunny-335 --password-stdin
```

### Docker Compose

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

`gateway.conf`：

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

```bash
docker compose up -d
```

### 自定义构建

```bash
git clone git@github.com:sunny-335/Halo-Lite-Writer.git
cd Halo-Lite-Writer

docker build -t halo-lite-writer:local .
docker run -d --name halo-lite-writer -p 8080:80 -v halo-lite-writer-data:/app/data halo-lite-writer:local
```

### `/halo-api` 反向代理

前端所有 Halo 请求使用相对前缀 `/halo-api`，凭据不会发送给第三方服务。部署时必须在外层网关将 `/halo-api/*` 转发到真实 Halo 地址。

```nginx
location /halo-api/ {
    proxy_pass https://exp.com/;
    proxy_set_header Host exp.com;
    proxy_ssl_server_name on;
    client_max_body_size 100m;
    proxy_request_buffering off;
}
```

**`proxy_pass` 末尾的 `/` 不能省略**（Halo 部署在域名根路径时）。`location /halo-api/` 会把前缀替换为 `proxy_pass` 中的 `/`，若漏写，请求会变成 `https://exp.com/halo-api/apis/...`，Halo 返回 HTML 页面，登录时会提示“Halo 接口返回了 HTML 页面”。

## 首次使用

1. 打开应用进入登录页，填写 Halo 站点域名、用户名和密码。密码通过 Halo 表单登录校验（RSA 加密提交），仅在内存中短暂使用。
2. 登录成功后若服务器尚未保存令牌，会弹出 PAT 配置窗口；在 Halo 控制台「个人中心 → 个人令牌」创建 PAT，授予文章、分类、标签、附件与存储策略权限后粘贴保存。
3. PAT 先调用 Halo 接口校验，再使用 PBKDF2 派生的 AES-GCM 密钥加密，分别写入本机 `localStorage` 与服务器 SQLite（`pat-store.db`）。
4. 在 **设置 → 存储策略** 中选择默认上传策略，留空则自动使用列表第一项。
5. 返回首页开始写作。

> 本机不保存明文 PAT 或密码。登录派生的不可导出 `CryptoKey` 保存在 IndexedDB，刷新后可直接恢复会话；退出登录会清除该会话密钥。

### 令牌与账号数据

- 数据文件：`data/pat-store.db`（WAL 模式），目录可用 `DATA_DIR` 覆盖，Docker 中默认 `/app/data`。
- `pat_store` 表保存加密令牌；`account_data` 表保存配置与草稿密文。
- 记录定位键由站点、用户名与密码经 PBKDF2 派生，服务器只保存密文、盐与 IV。
- 未部署数据服务或 `/app-api` 未代理时，登录仍可继续，令牌只加密保存在本机。

数据服务接口：

```text
GET    /app-api/pat/{fingerprint}
PUT    /app-api/pat/{fingerprint}
DELETE /app-api/pat/{fingerprint}
GET    /app-api/account/{fingerprint}
PUT    /app-api/account/{fingerprint}
DELETE /app-api/account/{fingerprint}
GET    /healthz
```

## 开发

```bash
npm ci
npm run dev        # 开发服务器 http://localhost:5173
npm run serve      # 数据服务 http://127.0.0.1:8787（Node 24+）
```

`vite.config.ts` 内置 `/app-api` 代理；本地调试 Halo API 时可设置环境变量 `HALO_PROXY_TARGET` 启用 `/halo-api` 代理。

| 命令 | 说明 |
| --- | --- |
| `npm run dev` | 启动开发服务器 |
| `npm run build` | 类型检查 + 生产构建，输出 `dist/` |
| `npm run typecheck` | 仅执行 `vue-tsc` 类型检查 |
| `npm run test` | Vitest 单元测试 |
| `npm run serve` | 启动数据服务 |
| `npm run preview` | 预览生产构建 |

## 目录结构

```text
server/index.mjs          # 静态文件 + /app-api 数据服务
src/
├─ assets/                # 全局样式与示例文章
├─ components/            # 工具栏、附件库、设置弹窗等
├─ editor/                # Tiptap 扩展与媒体块
├─ lib/                   # Halo API、加密、上传、Markdown
├─ stores/                # Pinia（账号、草稿、设置）
└─ views/                 # 页面
```

## 常见问题

**登录提示“Halo 接口返回了 HTML 页面”**

通常是 `proxy_pass` 末尾缺少 `/`，或 `/halo-api` 被其它 `location` 抢先匹配。用浏览器开发者工具确认该请求的状态码与响应内容。

**返回 401 / 403**

PAT 权限不足或已失效，请确认账号具备文章、分类、标签、附件与存储策略权限。

**上传提示没有可用存储策略**

先在 Halo 后台创建存储策略；使用 S3 或阿里云 OSS 时需安装并启用对应插件。

**上传大附件失败**

调大外层网关与 Halo 的上传体积限制，并保持 `proxy_request_buffering off`。

**刷新后 404**

静态服务缺少 SPA 回退，Nginx 使用 `try_files $uri $uri/ /index.html;`。

## License

本项目基于 [GNU General Public License v3.0](LICENSE) 发布。
