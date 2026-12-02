# 部署

目标：2 核 2G 单机，nginx + PM2 + SQLite + 本地图片。适合自用/家庭。

## 1. 准备

```bash
cd /srv/cuotiben
npm ci
cp .env.example .env
# 填 SESSION_SECRET、DASHSCOPE_API_KEY、OCR_PROVIDER=qwen 等
npm run build
```

`.env` 至少确认：

- `SESSION_SECRET` 换成随机长串
- `NODE_ENV=production`（PM2 配置已设）
- `HOST=127.0.0.1`（只让 nginx 访问）
- `DATABASE_PATH` / `UPLOAD_DIR` 指向持久磁盘

## 2. 启动 API

```bash
mkdir -p /var/log/cuotiben
npm install -g pm2
pm2 start deploy/ecosystem.config.cjs
pm2 save
pm2 startup
```

健康检查：`curl http://127.0.0.1:8787/healthz`

## 3. nginx

把 `deploy/nginx.conf` 放到 `/etc/nginx/sites-available/cuotiben`，软链到 `sites-enabled`，然后：

```bash
nginx -t && systemctl reload nginx
```

`dist/` 是前端静态文件；`/api`、`/files`、`/healthz` 反代到 8787。

## 4. HTTPS

用 certbot：

```bash
certbot --nginx -d your.domain
```

生产 Cookie 带 `secure`，必须 HTTPS，否则登录态存不住。

## 5. 备份

```bash
chmod +x tools/backup.sh
crontab -e
# 每天 03:20
20 3 * * * cd /srv/cuotiben && ./tools/backup.sh >> /var/log/cuotiben/backup.log 2>&1
```

备份含 SQLite 一致性快照和 `data/uploads`，保留 30 天。每季度做一次恢复演练。

## 6. 日志

- PM2 日志：`/var/log/cuotiben/{out,error}.log`
- 安装日志轮转配置：

```bash
sudo cp deploy/logrotate-cuotiben /etc/logrotate.d/cuotiben
sudo logrotate -d /etc/logrotate.d/cuotiben   # 干跑检查
```

每天轮转、保留 14 天、压缩；`copytruncate` 避免 PM2 需要重开文件。
也可以额外安装 `pm2-logrotate`，但二选一即可。

- nginx 日志按发行版默认轮转
- 建议加磁盘告警；2G 机器上 `dist` 和图片是主要占用

## 7. Pad 怎么访问

### 正式环境（推荐）

1. 域名解析到服务器 IP。
2. 按上面步骤跑 nginx + HTTPS。
3. Pad 用 Safari/Chrome 打开 `https://your.domain`。
4. 登录后：
   - iPad Safari：分享按钮 → **添加到主屏幕**
   - 安卓 Chrome：右上角菜单 → **安装应用 / 添加到主屏幕**
5. 以后从桌面图标进入，接近全屏，没有地址栏。

注意：

- PWA 和 `secure` Cookie 都要求 HTTPS；不要用 `http://服务器IP` 直接访问。
- iOS 拍照/上传图片在 HTTPS 下最稳；如果相机不弹，检查 Safari 站点权限。
- 反向代理要保留 Cookie 和 `X-Forwarded-Proto`，否则登录会反复跳回。

### 局域网临时试用（不部署）

Mac 和 Pad 连同一个 Wi-Fi：

```bash
# 终端 1
npm run dev:server

# 终端 2（让 Vite 监听所有网卡）
npm run dev:web -- --host 0.0.0.0
```

查 Mac 的局域网 IP：

```bash
ipconfig getifaddr en0
```

Pad 打开 `http://<Mac的IP>:5173`，手机号 + 至少 6 位密码登录（首次登录自动注册）。

局域网 HTTP 下可以登录、拍题、手写，但 **不能安装 PWA**（Service Worker 要求 HTTPS 或 localhost）；正式使用请走上面的 HTTPS 部署。

### 没有域名，直接用公网 IP

可以临时跑，但只能 HTTP，**不能安装 PWA**，且手机号/Cookie 在公网明文传输，建议只用于验收。

服务器 `.env` 增加：

```bash
COOKIE_SECURE=false
```

否则生产模式下 `secure` Cookie 在 HTTP 下不会被浏览器发送，表现为登录后又回登录页。
nginx 只监听 80，`server_name _;`，把 `PUBLIC_BASE_URL` 改成 `http://公网IP`。
Pad 打开 `http://公网IP` 即可；验收完尽快换域名 + HTTPS。

### 上线前检查

- `curl https://your.domain/healthz` 返回 `{"ok":true,...}`
- 登录后拍一页，确认 Qwen 切题、调框、入库
- Pad 横竖屏、手写掌托、拍照方向各试一次
- `tools/backup.sh` 手动跑一次，确认 `backups/` 有 DB 和 uploads

## 8. 注意

- 上传限制：nginx `client_max_body_size 12m`，应用预签名限制 10MB
- SQLite 已开 WAL；不要多实例同时写
- 反向代理必须保留 Cookie 和 `X-Forwarded-Proto`
- 不要暴露 `data/` 目录
- `.env` 不要提交；百炼 key 泄露后立即在控制台删除重建

## 9. 无 SSH：打包上传部署（IP + 8080）

已在 `8.138.161.122:8080` 实际部署通过（2026-11-30）。服务器只有 1.6G 内存，**不要在服务器上编译 native 模块**：用官方 Node 22.23.5，`better-sqlite3` 13.x 自带 linux-x64 预编译二进制，`npm ci` 约 30 秒完成。

### 本机打包

```bash
cd cuotiben
npm run build

cd ..
tar -czf cuotiben-ip-deploy.tar.gz \
  --exclude='cuotiben/node_modules' \
  --exclude='cuotiben/data' \
  --exclude='cuotiben/.env' \
  --exclude='cuotiben/.git' \
  --exclude='cuotiben/e2e' \
  --exclude='cuotiben/server/test' \
  --exclude='cuotiben/src/**/*.test.ts' \
  --exclude='.DS_Store' \
  cuotiben
```

压缩包里已带 `dist/`，服务器不需要再构建。

### 服务器准备

Ubuntu 22.04：

```bash
apt-get update
apt-get install -y nginx sqlite3 curl xz-utils
mkdir -p /srv/cuotiben /var/log/cuotiben

# 系统自带 Node 12、旧版 22.11 都可能让 better-sqlite3 段错误；
# 统一用官方 Node 22.23.5，装在 /opt，不动系统 node。
cd /tmp
curl -fsSLO https://nodejs.org/dist/v22.23.5/node-v22.23.5-linux-x64.tar.xz
tar -xJf node-v22.23.5-linux-x64.tar.xz -C /opt
ln -sfn /opt/node-v22.23.5-linux-x64 /opt/node-v22.23.5
export PATH=/opt/node-v22.23.5-linux-x64/bin:$PATH
node -v    # v22.23.5
npm install -g pm2
```

如果 `cat /etc/os-release` 显示不是 Ubuntu，把 apt 换成 dnf/yum。

### 上传并启动

用 Workbench 文件管理把 `cuotiben-ip-deploy.tar.gz` 上传到 `/srv/`，然后：

```bash
cd /srv
tar -xzf cuotiben-ip-deploy.tar.gz
cd cuotiben

cp deploy/env.ip.example .env
nano .env
# 必填：DASHSCOPE_API_KEY、SESSION_SECRET（openssl rand -hex 32）
# 确认 PUBLIC_BASE_URL=http://8.138.161.122:8080
# 确认 COOKIE_SECURE=false
# 建议改掉 DEV_INVITE_CODE=FAMILY

export PATH=/opt/node-v22.23.5-linux-x64/bin:$PATH
npm ci --no-audit --no-fund
# 不应出现 node-gyp / cc1plus；若出现立即 Ctrl-C，说明 Node 选错了

# 先验证 native 模块
node -e "const D=require('better-sqlite3'); new D(':memory:').close(); console.log('SQLITE_OK')"

pm2 start deploy/ecosystem-ip.config.json
pm2 save
pm2 startup systemd -u root --hp /root
systemctl is-enabled pm2-root
# 确认 /etc/systemd/system/pm2-root.service 的 PATH 含 /opt/node-v22.23.5-linux-x64/bin

cp deploy/nginx-ip-8080.conf /etc/nginx/sites-available/cuotiben
ln -sf /etc/nginx/sites-available/cuotiben /etc/nginx/sites-enabled/cuotiben
nginx -t && systemctl reload nginx

curl http://127.0.0.1:8790/healthz
curl -I http://127.0.0.1:8080/
```

外网再验一次：

```bash
curl http://8.138.161.122:8080/healthz
```

Pad 打开 `http://8.138.161.122:8080`，用手机号 + 至少 6 位密码登录。HTTP 下 PWA 不能安装，但登录、拍题、手写、AI 都能用；Cookie 在公网明文传输，验收后尽快上 HTTPS，并把 `COOKIE_SECURE` 改回 `true`。

### 已知坑

- `better-sqlite3` 13.2.0 的 npm 包里已带 `prebuilds/linux-x64.node`。不要 `npm rebuild --build-from-source`，也不要在 1.6G 机器上编译，会 OOM 到 SSH 超时。
- PM2 不把 `.cjs` 当配置文件，会把它当脚本执行（进程名变成 `ecosystem-ip` 且 8790 不监听）。用 `deploy/ecosystem-ip.config.json`。
- 如果 `pm2 list` 里名字不是 `cuotiben`，`pm2 delete all` 后用 JSON 配置重来。
