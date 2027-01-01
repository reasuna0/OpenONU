# reasuna 分支自定义内容（刷机/更新后免手工恢复）

本分支基于上游 `OpenONU/OpenONU`，在仓库根目录新增 `files/`（OpenWrt rootfs overlay，构建时由 `include/image.mk` 的 `prepare_rootfs` 自动拷入固件），把以下内容直接集成进固件，刷机/更新后无需再手工恢复：

1. **TR-069 拦截套件**（`tr069` / `tr069d`，含 LuCI 页面）
2. **小翼管家 cloudsim 25 + LuCI 管理页**
3. **Aurora 主题**
4. **iStore 应用商店（仅 XG-040G-MD 构建）**（通过固定 commit 的 iStore feed 提供本体与依赖，并用配置启用）
5. **内核补丁：EN8811H 二次初始化重载 MD32 固件（Linux 7.4）**
6. **iStore 已安装应用随固件升级自动恢复**

> `files/` 对矩阵内设备生效（当前工作流仅编译 Nokia XG-040G-MD / `nokia_xg-040g-md-ubi`，AN7581，aarch64）；cloudsim / tr069d 二进制为 aarch64。
> 本分支把上游 `.gitignore` 里的 `/files` 这一行去掉了，以便 git 跟踪 overlay 文件。
> 构建配置（`configs/*.config`）不选装独立的 TR-069 客户端包，镜像里只有本套件这一套 TR-069 组件，因此没有「首启删旧文件」之类的清理脚本。
> 仓库不存放任何设备标识、运营商参数、DevToken/DevID、个人主题配置、个人图片或密钥，相关字段均为空白/默认值，刷机后按下方说明自行填写。

---

## 1. TR-069 拦截套件（tr069 1.8.6-r2 补丁版）

烧入固件的文件：

- `/usr/sbin/tr069`（7 处 `tr069_guard_log` 拦截补丁）、`/usr/sbin/tr069d`（守护进程）
- `/etc/init.d/tr069d`（屏蔽 `init_device_info` 身份覆盖；`boot()` 改为不启动，交给 `tr069-up.sh`）
- `/usr/share/tr069/{defaults,functions/*,scripts/udhcpc.default.script}`
- `/usr/share/udhcpc/default.script`（承载口（`network.tr069dev.name`，默认 `pon0-tr069`）上**不抢默认路由**，也不再写死任何管理网段；路由由 `tr069-up.sh` / `tr069-on.sh` 按实际 DNS 与 ACS 地址补 `/24`）
- `/usr/local/bin/tr069-{up,on,off,boot,lease,check}.sh`、`/usr/local/bin/tr069-web.sh`（Web 页唯一执行入口，只放行这一条路径）
- `/etc/rc.local`（开机钩子：`tr069-up.sh`）
- `/etc/config/tr069`（**设备标识与个人字段均为空**；唯一真配置）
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

### 首次使用前需要填写的字段（公开仓库不存放）

以下字段在 `files/etc/config/tr069` 里均为空，**需要在光猫上自行填写**（也可在 LuCI「服务 → TR-069 拦截套件」的「② ACS 与设备标识」中填写）：

| 字段 | 用途 |
|---|---|
| `tr069.@device[0].manufacturer` / `oui` / `product_class` / `hardware_version` / `software_version` | 设备标识，按本省运营商 ACS 登记的信息填写 |
| `tr069.@device[0].serial_number` | 本机序列号 |
| `tr069.@acs[0].url` | 本省运营商 ACS URL（各省不同） |
| `tr069.@local[0].username` / `password` | ConnectionRequest 认证 |
| `tr069.@acs[0].username` / `password` | ACS 认证 |
| `tr069.@local[0].provisioning_code` | 如有则填 |

- 仓库里**不含任何 ACS 地址/域名或 hosts 拦截映射**（ACS URL 与域名各省不同）。
- 代码里不含 SN / ACS URL / 账号密码 / PPPoE / LOID / MAC 等个人、设备或运营商参数（`tr069-up.sh`、`tr069-on.sh` 从 uci 的 `tr069.@acs[0].url` 动态取 ACS 域名与解析地址；需要 hosts 拦截时请在光猫上自行添加 `<假地址> <ACS域名>` 一行）。
- `sysupgrade` 保留配置时，设备上已有的 `/etc/config/tr069`（带你的个人参数）会原样保留；只有全新刷机（如 `-n`）才会用清空版，需要重新填写。

自检：`sh /usr/local/bin/tr069-check.sh`
铁律：`tr069.@local[0].enable` 平时保持 0，开机由 `tr069-up.sh` 动态设 1 再 `restart tr069d`。

---

## 2. 小翼管家 cloudsim 25 + LuCI 管理页

> **注意**：cloudsim 功能不全，仅用于在小翼管家绑定后让设备显示正常信息。

- `/usr/local/bin/cloudsim`（v25，3342488 B，md5 `efa43a573698c2fe8980f9b5ff1ddf90`）
- `/etc/init.d/cloudsim`（procd，START=98，日志 `/tmp/cloudsim.log`，首次构建自动 enable）
- LuCI 管理页：`/usr/share/luci/menu.d/luci-app-cloudsim.json`、`/usr/share/rpcd/acl.d/luci-app-cloudsim.json`、`/www/luci-static/resources/view/cloudsim/overview.js`（服务 → CloudSim（小翼管家））
- `/etc/config/cloudsim`（**DevToken / DevID 已清空**）

### 首次使用前需要填写的字段

- `option devtoken ''`、`option devid ''` 为空（不含任何个人令牌/设备 ID）。
- `sysupgrade` 保留配置时设备上已有 `/etc/config/cloudsim` 会保留；全新刷机后请到 LuCI「服务 → CloudSim（小翼管家）」页面填入自己的 DevToken / DevID（或写入 `/etc/config/cloudsim` 的 `option devtoken` / `option devid`）。

### 旧光猫读取 DevToken / DevID

cloudsim 需要的两个 ID（DevToken / DevID）来自**旧光猫**的 cloudclient 配置。只有旧光猫接好光纤、正常联网并用「小翼管家」App 成功绑定后，云端才会把这两个值回填到光猫里；未绑定/解绑/恢复出厂后它们为空或失效。

1. 旧光猫接好光纤正常上网，用手机「小翼管家」App 绑定这台旧光猫。
2. 以 root 登录旧光猫（Telnet/SSH）。
3. 读取 cloudclient 配置（cloudclient 在 `saf` 容器 overlay 里，不在主系统 `/etc/config`）：

   ```sh
   cat /opt/upt/apps/apps/etc/config/cloudclient
   # 或
   uci -c /opt/upt/apps/apps/etc/config show cloudclient
   ```

   输出中的 `info 'dev'` 段格式如下（值请替换成你自己的）：

   ```text
   config info 'dev'
       option loid  '<LOID>'
       option token '<32 位十六进制，即 DevToken>'   ← DevToken
       option id    '<16 位十六进制，即 DevID>'      ← DevID
   ```

4. 把 `option token` 填入新光猫 LuCI「服务 → CloudSim（小翼管家）」的 **DevToken**，`option id` 填 **DevID**（或写入 `/etc/config/cloudsim` 的 `option devtoken` / `option devid`）。
5. 不要重新走激活/重新绑定：只用原 token 让云端把新光猫当作旧设备重新上线，重新激活换新 token 可能把旧光猫的绑定顶掉。
6. 如果路径找不到，可在旧光猫上搜：`find / -name cloudclient 2>/dev/null`。

---

## 3. Aurora 主题

- 主题本体 `luci-theme-aurora 1.4.4`：`/www/luci-static/aurora/**`（CSS/fonts/images/patches）、`/usr/share/ucode/luci/template/themes/aurora/*`、`/www/luci-static/resources/{menu-aurora.js,router-aurora.js}`
- `luci-app-aurora-config 1.2.5` + 中文包：`/usr/libexec/rpcd/luci.aurora`、`/usr/share/aurora/**`、`/usr/share/luci/menu.d/luci-app-aurora.json`、`/usr/share/rpcd/acl.d/luci-app-aurora.json`、`/www/luci-static/resources/{aurora,preload,utils,view/aurora}/**`、`/usr/lib/lua/luci/i18n/aurora-config.zh-cn.lmo`
- `/www/luci-static/aurora/patches/admin.css`（OpenONU 三栏状态中心 / 遥测的 `--onu-*` 暗亮兜底样式）
- `/etc/uci-defaults/86_reasuna_aurora`：首次启动把 LuCI 主题设为 Aurora（`luci.main.mediaurlbase=/luci-static/aurora` + `luci.themes.Aurora`）。
  - 不走覆盖整份 `/etc/config/luci` 的方式，避免冲掉上游以后新增的字段。
- `/etc/uci-defaults/88_reasuna_aurora_overlay_cleanup`：升级后首启清理 `/overlay` 里与固件内置版本不一致的旧 Aurora 文件（`/www/luci-static/aurora` 在 `/etc/sysupgrade.conf` 保留名单里，旧主题文件会盖住新固件内置的 `patches/admin.css` / `main.css`），只删被固件接管的旧副本，用户自己加的图片、预设与 `/etc/aurora` 配置不动。
- 仅包含主题本体与默认资源，不含个人主题配置、自定义图片与设备密钥；外观可在 LuCI 中自行调整。

---

## 4. iStore 应用商店（仅 XG-040G-MD）

- `feeds.conf.default` 固定 iStore commit `326d21c5a9246f7828db4314349fb2483faf10b0`；该 feed 同时提供 `taskd`、`luci-lib-taskd`、`luci-lib-xterm` 依赖包
- `configs/common.config` 启用 `luci-compat`、`luci-app-store` 及上述依赖；工作流带配置硬断言
- 商店本体随 `nokia_xg-040g-md-ubi` 单机型固件编译；带内核模块的商店插件仍可能因 Linux 7.4 / AN7581 兼容性无法安装

---

## 5. 内核补丁：EN8811H 二次初始化重载 MD32 固件

- 文件：`target/linux/airoha/patches-7.4/953-net-phy-airoha-en8811h-reload-md32-firmware-on-reinit.patch`
- 改动：`drivers/net/phy/air_en8811h.c` 的 `en8811h_config_init()` 在 probe 之后的再次初始化路径中，原本只写 `FW_CTRL_1 START` 做 MCU 软重启；补丁改为调用 `en8811h_load_firmware()` 重载 MD32 固件，与 probe 流程一致。
- 作用：避免二次初始化后 2500BASE-X / HSGMII 链路出现「链路 up 但只发不收、SoC PCS RX CDR 无法锁定」的问题。仅改 EN8811H，不影响 AN8811HB。
- 配套：`949-net-pcs-airoha-recover-hsgmii-rx-lock.patch` 保留，作为 SoC 侧 PCS RX CDR 的兜底恢复逻辑。

---

## 6. iStore 已安装应用随固件升级自动恢复

- 新增文件：
  - `/usr/libexec/istore-app-sync`：同步与恢复逻辑
  - `/etc/init.d/istore-app-sync`：procd 服务（`START=99`）
  - `/etc/uci-defaults/89_reasuna_istore_sync`：首次启动把 `/etc/istore/` 追加进 `/etc/sysupgrade.conf`，并启用/启动服务
- 机制：
  - `/etc/istore/app.list` 保存 iStore 已安装的 `app-meta-*` 应用列表，并由 sysupgrade 保留；
  - 服务运行期间每 30 秒对比 `/lib/apk/packages/app-meta-*.list`，仅在列表变化时更新 `/etc/istore/app.list`；
  - sysupgrade 后首次开机若发现清单中的应用缺失，等 WAN 可用后执行 `is-opkg update`，并逐个 `is-opkg install app-meta-*` 自动重装；
  - Lucky 额外保留 `sysupgrade` 恢复出来的 `/usr/bin/lucky` 与 `/etc/init.d/lucky`，避免被 iStore feed 里的旧版 lucky 覆盖导致配置无法解密；恢复后自动重启服务；
  - 失败与安装日志写入 `logread -t istore-app-sync` 与 `/tmp/istore-app-sync-install.log`。
- 限制：只恢复 iStore 的 apk 轻量备份清单（应用包与依赖）；应用数据仍由各应用自身配置决定（`/etc/config/` 默认随 sysupgrade 保留，外置数据盘不受影响）。

---

## 首次刷机后需要做的事（仅全新刷机时）

1. 进入 LuCI（已默认 Aurora 主题）
2. 「服务 → CloudSim（小翼管家）」填 DevToken / DevID 并启动
3. 在「服务 → TR-069 拦截套件」页 / uci 填 `tr069` 的设备标识、序列号、本省 ACS URL、ACS 与 ConnectionRequest 认证字段；如本省需要 hosts 拦截，加 `<假地址> <ACS域名>`；`sh /usr/local/bin/tr069-check.sh` 自检（拦截层应 = 7）
4. （按需）配置其它网络参数（PPPoE、WAN MAC、端口转发/DMZ 等，本仓库不含）

## 云编译

在 GitHub 仓库 `reasuna0/OpenONU` 的 **`reasuna`** 分支上运行 Actions → `Build OpenONU Nokia XG-040G-MD Firmware (Linux 7.4)` 即可，工作流只编译 `nokia_xg-040g-md-ubi` 这一个 profile，构建出的固件自动带上以上内容。
