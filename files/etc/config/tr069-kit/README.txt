TR-069 拦截版 easycwmp —— 已内建在固件 rootfs（files/ overlay）中

随固件提供的文件：
  /usr/sbin/easycwmp, /usr/sbin/easycwmpd
  /etc/init.d/easycwmpd
  /usr/share/easycwmp/{defaults,functions/*,tr069/udhcpc.default.script}
  /usr/share/udhcpc/default.script
  /usr/local/bin/tr069-{up,on,off,boot,lease,check}.sh
  /etc/config/easycwmp（个人字段已清空）
  /etc/rc.local（开机钩子）
  /etc/uci-defaults/85_reasuna_tr069（补 network.tr069、firewall.blk7547、hosts 拦截行）

首次刷机后需自行填写（本仓库不含任何个人 / 运营商凭据）：
  easycwmp.@device[0].serial_number       本机序列号
  easycwmp.@local[0].username/password    ConnectionRequest 认证
  easycwmp.@acs[0].username/password      ACS 认证
  （ACS URL 为拦截目标，按需修改；/etc/hosts 中 10.200.1.9 指向假地址用于拦截）

自检：sh /usr/local/bin/tr069-check.sh
铁律：enable 平时保持 0，开机由 /usr/local/bin/tr069-up.sh 动态置 1 后启动 easycwmpd；
      拦截层计数应为 7，自检不通过前不要手工启动 easycwmpd。
