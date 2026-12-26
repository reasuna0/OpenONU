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
    如本省需要 hosts 拦截映射，请自行在 /etc/hosts 加一行 <假地址> <ACS域名>）

自检：sh /usr/local/bin/tr069-check.sh
铁律：enable 平时保持 0，开机由 /usr/local/bin/tr069-up.sh 动态置 1 后启动 easycwmpd；
      拦截层计数应为 7，自检不通过前不要手工启动 easycwmpd。
