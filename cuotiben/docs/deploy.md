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
- 安装 `pm2-logrotate`：`pm2 install pm2-logrotate`
- nginx 日志按发行版默认轮转
- 建议加磁盘告警；2G 机器上 `dist` 和图片是主要占用

## 7. 注意

- 上传限制：nginx `client_max_body_size 12m`，应用预签名限制 10MB
- SQLite 已开 WAL；不要多实例同时写
- 反向代理必须保留 Cookie 和 `X-Forwarded-Proto`
- 不要暴露 `data/` 目录
