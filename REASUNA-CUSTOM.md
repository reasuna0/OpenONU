# reasuna 分支自定义内容（刷机/更新后免手工恢复）

本分支基于上游 `OpenONU/OpenONU`（当前 `cea63ed`），在仓库根目录新增 `files/`（OpenWrt rootfs overlay，构建时由 `include/image.mk` 的 `prepare_rootfs` 自动拷入固件），把以下三块内容直接烧进固件，刷机/更新后无需再手工恢复：

1. **TR-069 拦截套件**（`tr069` / `tr069d`，含 LuCI 页面）
2. **小翼管家 cloudsim 25 + LuCI 管理页**
3. **Aurora 主题 + hub 配置/资产（不含个人自定义图片）**

> `files/` 对所有矩阵设备生效（AN7581 / AN7583，均为 aarch64）；cloudsim / tr069d 二进制为 aarch64。
> 本分支把上游 `.gitignore` 里的 `/files` 这一行去掉了，以便 git 跟踪 overlay 文件。
> 构建配置（`configs/*.config`）不选装独立的 TR-069 客户端包，镜像里只有本套件这一套 TR-069 组件，因此没有「首启删旧文件」之类的清理脚本。

---

## 1. TR-069 拦截套件（tr069 1.8.6-r2 补丁版）

烧入固件的文件：

- `/usr/sbin/tr069`（7 处 `tr069_guard_log` 拦截补丁）、`/usr/sbin/tr069d`（守护进程）
- `/etc/init.d/tr069d`（屏蔽 `init_device_info` 身份覆盖；`boot()` 改为不启动，交给 `tr069-up.sh`）
- `/usr/share/tr069/{defaults,functions/*,scripts/udhcpc.default.script}`
- `/usr/share/udhcpc/default.script`（承载口（`network.tr069dev.name`，默认 `pon0-tr069`）上**不抢默认路由**，也不再写死任何管理网段；路由由 `tr069-up.sh` / `tr069-on.sh` 按实际 DNS 与 ACS 地址补 `/24`）
- `/usr/local/bin/tr069-{up,on,off,boot,lease,check}.sh`、`/usr/local/bin/tr069-web.sh`（Web 页唯一执行入口，只放行这一条路径）
- `/etc/rc.local`（开机钩子：`tr069-up.sh`）
- `/etc/config/tr069`（**个人字段已清空**；唯一真配置）
- `/etc/config/tr069cfg`（首启由 `85_reasuna_tr069` 建成指向 `tr069` 的软链，只给 cloudsim 用：它读 OUI/SN 的字符串是等长二进制补丁，名字必须是 8 字符）
- `/etc/config/tr069-kit/README.txt`（说明）
- `/etc/uci-defaults/85_reasuna_tr069`（首次启动补 `network.tr069` / `tr069dev`、`firewall.blk7547`，建 `tr069cfg` 软链并写 `sysupgrade` 保留清单；已有配置不动）
- `/usr/share/luci/menu.d/luci-app-tr069kit.json`、`/usr/share/rpcd/acl.d/luci-app-tr069kit.json`、`/www/luci-static/resources/view/tr069kit/overview.js`（「服务 → TR-069 拦截套件」页，顺序为「当前状态 → ① 承载 VLAN → ② ACS 与设备标识 → ③ 操作 → 说明」；VLAN 段支持「只保存」和「保存并重建（取 DHCP）」。**本页是 TR-069 的唯一管理界面**，其配置项全部集中在这里）

### 承载接口名与 VLAN（名字不跟 VLAN 号走）

承载接口固定叫 `pon0-tr069`（`network.tr069dev.name`），跑在 `network.tr069dev.vid` 指定的 VLAN 上。各脚本、udhcpc 脚本、tr069 的 `management_server`/`wan_device` 全部**从 uci 读名字**（读不到才回退 `pon0-tr069`），所以：

- 日常改 VLAN：只动 `vid`（或直接用「TR-069 拦截套件」页的「① 承载 VLAN」）
- 真要改名字：只动下面两行，脚本不用改

```sh
uci set network.tr069dev.name='pon0-tr069'
uci set network.tr069.device='pon0-tr069'   # 与上面 name 保持一致（接口段按名字引用设备）
uci commit network
```

- 路由：`pon0-tr069` 永远不抢默认路由。`tr069-up.sh`（开机）和 `tr069-on.sh`（手工）会按**实际拿到的 DNS** 和**ACS 解析结果**各补一条 `/24`；解析不到时回退读 `/etc/hosts` 里手工映射的地址。所以 hosts 拦截模式下不用另外配网段路由。
- 如果 ACS 与 DHCP 段**跨 `/24`**（不在同一网段），脚本补的 `/24` 不够，请自己加静态路由，例如：
  `ip route add <本省管理网段> via <DHCP 下发的网关> dev pon0-tr069`（写进 `/etc/rc.local` 可在开机自动生效）。

### 不含的个人参数（公开仓库不存放）

以下字段在 `files/etc/config/tr069` 里为空字符串，**需要在光猫上自行填写**：

| 字段 | 用途 |
|---|---|
| `tr069.@device[0].serial_number` | 本机序列号 |
| `tr069.@acs[0].url` | 本省运营商 ACS URL（各省不同，已留空） |
| `tr069.@local[0].username` / `password` | ConnectionRequest 认证 |
| `tr069.@acs[0].username` / `password` | ACS 认证 |
| `tr069.@local[0].provisioning_code` | 如有则填 |

- 仓库里**不含任何 ACS 地址/域名或 hosts 拦截映射**（ACS URL 与域名各省不同）；只保留通用机型标识 `manufacturer=FiberHome` / `oui=64B2B4` / `product_class=HG5582A`（如与你省份不符可自行改）。
- 代码里不含 SN / ACS URL / 账号密码 / PPPoE / LOID / MAC 等个人、设备或运营商参数（`tr069-up.sh`、`tr069-on.sh` 从 uci 的 `tr069.@acs[0].url` 动态取 ACS 域名与解析地址；需要 hosts 拦截时请在光猫上自行添加 `<假地址> <ACS域名>` 一行）。
- `sysupgrade` 保留配置时，设备上已有的 `/etc/config/tr069`（带你的个人参数）会原样保留；只有全新刷机（如 `-n`）才会用清空版，需要重新填写。

自检：`sh /usr/local/bin/tr069-check.sh`
铁律：`tr069.@local[0].enable` 平时保持 0，开机由 `tr069-up.sh` 动态设 1 再 `restart tr069d`。

---

## 2. 小翼管家 cloudsim 25 + LuCI 管理页

- `/usr/local/bin/cloudsim`（v25，3342488 B，md5 `efa43a573698c2fe8980f9b5ff1ddf90`）
- `/etc/init.d/cloudsim`（procd，START=98，日志 `/tmp/cloudsim.log`，首次构建自动 enable）
- LuCI 管理页：`/usr/share/luci/menu.d/luci-app-cloudsim.json`、`/usr/share/rpcd/acl.d/luci-app-cloudsim.json`、`/www/luci-static/resources/view/cloudsim/overview.js`（服务 → CloudSim（小翼管家））
- `/etc/config/cloudsim`（**DevToken / DevID 已清空**）

### 不含的个人参数

- `option devtoken ''`、`option devid ''` 为空（不含任何个人令牌/设备 ID）。
- `sysupgrade` 保留配置时设备上已有 `/etc/config/cloudsim` 会保留；全新刷机后请到 LuCI「服务 → CloudSim（小翼管家）」页面填入自己的 DevToken / DevID（或写入 `/etc/cloudsim.conf`）。

---

## 3. Aurora 主题 + 自定义配置

- 主题本体 `luci-theme-aurora 1.4.4`：`/www/luci-static/aurora/**`（CSS/fonts/images/patches）、`/usr/share/ucode/luci/template/themes/aurora/*`、`/www/luci-static/resources/{menu-aurora.js,router-aurora.js}`
- `luci-app-aurora-config 1.2.5` + 中文包：`/usr/libexec/rpcd/luci.aurora`、`/usr/share/aurora/**`、`/usr/share/luci/menu.d/luci-app-aurora.json`、`/usr/share/rpcd/acl.d/luci-app-aurora.json`、`/www/luci-static/resources/{aurora,preload,utils,view/aurora}/**`、`/usr/lib/lua/luci/i18n/aurora-config.zh-cn.lmo`
- `/etc/config/aurora`：保留原 hub 配置（`hub:krjyw9fx` / amber-sand / hub logo、PWA 图标、工具栏 `hub-tb-*` 图标），仅去掉指向个人自定义图片的引用：
  - `logo_svg` → `hub-logo-71c0f50d9e97.svg`
  - `pwa_apple_touch` → `apple-touch-icon.png`，`pwa_icon_192/512` → `hub-app192/512-*.png`，`favicon_png` → `hub-favicon-*.png`
  - 两张个人背景 `struct_main_bg` / `struct_login_bg` 及其 `lqip` 行已去掉
- `/etc/aurora/pre-hub-backup.conf`（旧配置备份）与 `/etc/sysupgrade.conf.d/aurora-device`（升级时保留设备身份）保留；`/etc/aurora/device.key` / `device.hash` **不进仓库**（device.key 是 hub 账号凭据，首次用到 hub 功能时由 `luci.aurora` 自动生成 0600 新身份）。
- `/www/luci-static/aurora/images/**`：保留主题默认图 + 10 个 `hub-*` 资产；**只移除个人自定义图片**：`aurora-main-bg.png`、`aurora-login-bg.png`、`shengya.png`、`shengya.svg`、`whiteday-school.png`、`whiteday-school.svg`。个人图片单独放在私人素材包里，需要时自行拷回。
- `/www/luci-static/aurora/patches/admin.css`（遥测卡片 `--onu-*` 兜底样式）保留。
- `/etc/uci-defaults/86_reasuna_aurora`：首次启动把 LuCI 主题设为 Aurora（`luci.main.mediaurlbase=/luci-static/aurora` + `luci.themes.Aurora`）。
  - 不走覆盖整份 `/etc/config/luci` 的方式，避免冲掉上游以后新增的字段。
---

## 首次刷机后需要做的事（仅全新刷机时）

1. 进入 LuCI（已默认 Aurora 主题）
2. 「服务 → CloudSim（小翼管家）」填 DevToken / DevID 并启动
3. 在「服务 → TR-069 拦截套件」页 / uci 填 `tr069` 的序列号、本省 ACS URL、ACS 与 ConnectionRequest 认证字段；如本省需要 hosts 拦截，加 `<假地址> <ACS域名>`；`sh /usr/local/bin/tr069-check.sh` 自检（拦截层应 = 7）
4. 如需恢复自定义 Aurora 背景/图标或 hub 主题配置，按个人素材包（`reasuna-私人配置与素材-20261226`）里的 README 覆盖对应文件并重启 `rpcd`
5. （按需）配置其它个人网络参数（PPPoE、WAN MAC、端口转发/DMZ 等，本仓库不含）

## 云编译

在 GitHub 仓库 `reasuna0/OpenONU` 的 **`reasuna`** 分支上运行 Actions → `Build OpenONU AN7581 & AN7583 Firmware (Linux 7.4)` 即可，构建出的固件自动带上以上三块内容（TR-069/cloudsim 不含个人参数与 ACS URL；Aurora 不含个人自定义背景图和 shengya/whiteday-school 图标，其余 hub 配置与资产保留）。
