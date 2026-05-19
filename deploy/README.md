# 部署到阿里云（或任意 Ubuntu/Debian VPS）

把 hanzi-cast 装到一台公网服务器上，用自己的二级域名公开访问 + 自动 HTTPS。

## 一图概览

```
家人手机 / iPad ─── HTTPS ───▶ Caddy (80/443)
                                  │
                                  ▼
                              Bun + hanzi-cast (127.0.0.1:3000)
                                  │
                                  ▼
                              data/ cache/  ai-notes/  rooms/
```

- **Caddy** 反代 + 自动 Let's Encrypt 证书
- **systemd** 守护 bun 进程
- **数据持久化** 在 `/opt/hanzi-cast/data/`（rooms.json / study.json / ai-notes.json）

## 部署 checklist

> 假设域名 `hanzi.shaojianyi.cn`，阿里云 ECS（Ubuntu/Debian）。
> CentOS / 阿里云 Linux 系参考末尾 _Centos/RHEL 备注_。

### 1. DNS：阿里云控制台 → 云解析 DNS

进入 `shaojianyi.cn` 域名，添加一条记录：

| 记录类型 | 主机记录 | 解析线路 | 记录值 | TTL |
|---|---|---|---|---|
| A | `hanzi` | 默认 | _你的 ECS 公网 IP_ | 600 |

保存。通常 1–5 分钟生效。

### 2. ECS 安全组：放行 80 + 443

阿里云控制台 → ECS → 安全组 → 配置规则。入方向加：

| 协议 | 端口 | 授权对象 | 备注 |
|---|---|---|---|
| TCP | 80   | 0.0.0.0/0 | HTTP（用于 ACME challenge + 跳转 HTTPS） |
| TCP | 443  | 0.0.0.0/0 | HTTPS |

如果用 ssh 进 ECS，22 端口默认已经开了。

### 3. 服务器上一键安装

ssh 进 ECS，下载并执行：

```bash
curl -fsSL https://raw.githubusercontent.com/isS/hanzi-cast/main/deploy/install.sh -o install.sh
sudo bash install.sh hanzi.shaojianyi.cn
```

脚本会自动：
- 装 Caddy（带自动 HTTPS）
- 装 Bun（用专属 `hanzicast` 用户）
- `git clone` 代码到 `/opt/hanzi-cast`
- 写 Caddyfile + systemd 服务，全部 enable

完成后访问 `https://hanzi.shaojianyi.cn/display`（iPad）和 `https://hanzi.shaojianyi.cn/`（手机）。

### 4. 开启 AI 通识贴士（可选）

```bash
sudo -u hanzicast vim /opt/hanzi-cast/.env
```

去掉前面的 `#`，填入：

```
LLM_API_KEY=sk-...
LLM_BASE_URL=https://coding.dashscope.aliyuncs.com/v1
LLM_MODEL=qwen3-coder-plus
```

应用：

```bash
sudo systemctl restart hanzi-cast
```

## 运维速查

```bash
# 看实时日志
sudo journalctl -u hanzi-cast -f

# 看 Caddy / HTTPS 状态
sudo journalctl -u caddy -f
sudo tail -f /var/log/caddy/hanzi-cast.log

# 服务管理
sudo systemctl restart hanzi-cast
sudo systemctl status  hanzi-cast

# 更新代码（GitHub 上有新 commit 时）
cd /opt/hanzi-cast
sudo -u hanzicast git pull
sudo -u hanzicast /home/hanzicast/.bun/bin/bun install --frozen-lockfile
sudo systemctl restart hanzi-cast
```

## 安全说明

公网部署后，凭证只是 **6 位数字房间码**（1,000,000 组合）。理论上有人扫码进入你的房间，能：

- 给 iPad 推任意汉字（影响：让屏幕显示随机字）
- 触发 LLM 调用（影响：消耗 token，~¥0.01/次）

建议任一项：

1. **生产够用，不动**：影响很小，反正暴露的不是隐私
2. **Caddy basic auth 套整站**：手机 / iPad 每次都要输用户名密码（不友好）
3. **限 IP**：Caddyfile 加 `@trusted { remote_ip 你的家庭公网IP/24 } handle @trusted { reverse_proxy ... }`，其他 IP 拒绝（家里 IP 变就要改）
4. **加防火墙规则**：阿里云安全组只放行家庭公网 IP（同 3）
5. **加自定义 token query**：改 server.ts 让所有 `/api/*` 校验 `?t=xxx`（小工程量）

家用建议 1。

## CentOS / 阿里云 Linux 备注

`install.sh` 用 `apt-get` 装 Caddy。在 CentOS / 阿里云 Linux / Alibaba Cloud Linux 上要换：

```bash
# Caddy
sudo dnf install 'dnf-command(copr)' -y
sudo dnf copr enable @caddy/caddy -y
sudo dnf install caddy -y

# Bun 一样 curl 安装
# git/curl 用 dnf 装

# 其他步骤一致（用户、Caddyfile、systemd unit）
```

如果你需要，我可以再写一个 `install-rhel.sh`。
