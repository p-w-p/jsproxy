# jsproxy

基于 Service Worker 的轻量 Web 代理，配合 Cloudflare Worker 节点可实现自定义线路代理。

## 文件结构

```text
.
├── 404.html                 # 入口页：注册 Service Worker 并刷新进入代理
├── sw.js                    # Service Worker 入口，加载配置与核心 bundle
├── conf.js                  # 站点配置（节点、默认线路、CDN、白名单）
├── cfworker.js              # Cloudflare Worker 代理节点（单文件部署）
├── assets/
│   ├── bundle.c33e24c5.js   # 核心代理逻辑（预构建，勿直接修改）
│   ├── cors_v1.txt          # CORS 直连白名单
│   ├── index_v3.html        # 首页（自包含样式与脚本）
│   └── ico/                 # 站点图标
└── .gitignore
```

## 部署

### 主站

将仓库文件部署到支持 HTTPS 的静态站点（如 GitHub Pages、Cloudflare Pages）。

访问任意路径时会返回 `404.html`，由它注册 `sw.js` 并自动刷新进入首页。

### Cloudflare Worker 节点

在 Cloudflare Workers Dashboard 新建 Worker，将 `cfworker.js` 的内容整体粘贴并部署。
随后可在 `conf.js` 的 `node_map` 中添加该 Worker 域名作为线路。

## 配置

编辑 `conf.js`：

| 字段 | 说明 |
| --- | --- |
| `node_map` | 代理节点映射，包含 `label`、`hidden`、`lines`（线路与权重） |
| `node_default` | 默认节点 ID |
| `assets_cdn` | 静态资源目录，默认为 `assets/` |
| `index_path` | 首页文件名，位于 `assets_cdn` 下 |
| `direct_host_list` | CORS 直连白名单文件名 |
| `static_boost` | 常用站点静态资源 CDN 加速配置 |

## 开发说明

- `index_v3.html` 通过 `postMessage` 与 Service Worker 通信（配置读取与切换线路），
  协议常量定义在页面脚本的 `CMD` 对象中，与 bundle 保持一一对应。
- `bundle.c33e24c5.js` 为预构建产物，升级核心逻辑时需同步更新 `sw.js` 中的文件名与协议版本。
- 首页与启动页均为自包含单文件，不依赖外部字体或脚本，可离线缓存。
