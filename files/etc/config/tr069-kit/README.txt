TR-069 拦截版 easycwmp —— 已内建在固件 rootfs（files/ overlay）中

随固件提供的文件：
  /usr/sbin/easycwmp, /usr/sbin/easycwmpd
  /etc/init.d/easycwmpd
  /usr/share/easycwmp/{defaults,functions/*,tr069/udhcpc.default.script}
  /usr/share/udhcpc/default.script
  /usr/local/bin/tr069-{up,on,off,boot,lease,check}.sh
  /etc/config/easycwmp（个人字段已清空）
  /etc/rc.local（开机钩子）
  /etc/uci-defaults/85_reasuna_tr069（补 network.tr069、firewall.blk7547）

首次刷机后需自行填写（本仓库不含任何个人 / 运营商参数）：
  easycwmp.@device[0].serial_number       本机序列号
  easycwmp.@acs[0].url                    本省 ACS URL（各省不同，已留空）
  easycwmp.@local[0].username/password    ConnectionRequest 认证
  easycwmp.@acs[0].username/password      ACS 认证
  （tr069-up.sh / tr069-on.sh 会从 easycwmp.@acs[0].url 动态取 ACS 域名；
    如本省需要 hosts 拦截映射，请自行在 /etc/hosts 加一行 <假地址> <ACS域名>，
    路由不用另外配：脚本会解析或读 hosts 得到 ACS 地址后自动补该地址的 /24）

承载接口名：pon0-tr069（不随 VLAN 号变化；各脚本与 easycwmp 都直接读 uci 里的 name，改名只动这两行）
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
铁律：enable 平时保持 0，开机由 /usr/local/bin/tr069-up.sh 动态置 1 后启动 easycwmpd；
      拦截层计数应为 7，自检不通过前不要手工启动 easycwmpd。
