TR-069 拦截版 —— 已内建在固件 rootfs（files/ overlay）中

命名（已全量去 easycwmp 品牌，目录/二进制/配置/路径/UA 全部改名）：
  uci 配置名          tr069（/etc/config/tr069，唯一真配置）
  别名                /etc/config/tr069cfg → tr069（软链，只给 cloudsim 用：它读 OUI/SN 的字符串是
                      等长二进制补丁，名字必须还是 8 字符；软链让两个名字指向同一份内容）
  CLI                 /usr/sbin/tr069（原 easycwmp）
  守护进程            /usr/sbin/tr069d（原 easycwmpd）
  init                /etc/init.d/tr069d
  协议栈数据          /usr/share/tr069/{defaults,functions/*,scripts/udhcpc.default.script}
  备份 XML            /etc/tr069/.backup.xml
  临时/pid/UA/realm   /tmp/tr069_*、/var/run/tr069.pid、User-Agent: tr069、realm@tr069
  说明：easycwmp 字样只剩在 tr069d 的 DWARF 调试符号里（不参与运行）；
        tr069d 全部 uci 模板已是 tr069.@xxx，cloudsim 走 tr069cfg 软链。
        apk 层面的 easycwmp 包已 del，旧文件由 87_reasuna_debrand_easycwmp 首启清理。

随固件提供的文件：
  /usr/sbin/tr069, /usr/sbin/tr069d
  /etc/init.d/tr069d
  /usr/share/tr069/{defaults,functions/*,scripts/udhcpc.default.script}
  /usr/share/udhcpc/default.script
  /usr/local/bin/tr069-{up,on,off,boot,lease,check}.sh
  /etc/config/tr069（个人字段已清空；tr069cfg 由 87 脚本软链出来）
  /etc/rc.local（开机钩子）
  /etc/uci-defaults/85_reasuna_tr069（补 network.tr069、firewall.blk7547）
  /etc/uci-defaults/86_reasuna_no_easycwmp_ui（删旧 LuCI 界面文件）
  /etc/uci-defaults/87_reasuna_debrand_easycwmp（删旧 easycwmp 品牌文件、迁移配置、软链 tr069cfg、修 sysupgrade 清单）

首次刷机后需自行填写（本仓库不含任何个人 / 运营商参数）：
  tr069.@device[0].serial_number       本机序列号
  tr069.@acs[0].url                    本省 ACS URL（各省不同，已留空）
  tr069.@local[0].username/password    ConnectionRequest 认证
  tr069.@acs[0].username/password      ACS 认证
  （tr069-up.sh / tr069-on.sh 会从 tr069.@acs[0].url 动态取 ACS 域名；
    如本省需要 hosts 拦截映射，请自行在 /etc/hosts 加一行 <假地址> <ACS域名>，
    路由不用另外配：脚本会解析或读 hosts 得到 ACS 地址后自动补该地址的 /24）

承载接口名：pon0-tr069（不随 VLAN 号变化；各脚本与 tr069 都直接读 uci 里的 name，改名只动这两行）
  uci set network.tr069dev.name='pon0-tr069'
  uci set network.tr069.device='pon0-tr069'
  uci commit network

承载 VLAN（日常只改这一处，也可用 LuCI「TR-069 拦截套件」页的「① 承载 VLAN」）：
  uci set network.tr069dev.vid='46'
  uci commit network

路由说明：pon0-tr069 永不抢默认路由；网段路由全部按实际 DNS / ACS 地址推导，仓库不写死任何管理网段。
  若本省 ACS 与 DHCP 段跨 /24，请自行加静态路由并写进 /etc/rc.local：
  ip route add <本省管理网段> via <DHCP 下发的网关> dev pon0-tr069

自检：sh /usr/local/bin/tr069-check.sh
铁律：enable 平时保持 0，开机由 /usr/local/bin/tr069-up.sh 动态置 1 后启动 tr069d；
      拦截层计数应为 7，自检不通过前不要手工启动 tr069d。
