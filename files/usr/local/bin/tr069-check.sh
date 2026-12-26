#!/bin/sh
# TR-069 拦截版自检（不写死个人数据，只检查补丁是否到位）
IF=$(uci -q get network.tr069dev.name 2>/dev/null)
[ -n "$IF" ] || IF=pon0-tr069
echo "== tr069 自检（承载接口 $IF）=="
printf "easycwmpd 版本: "; /usr/sbin/easycwmpd --version 2>/dev/null || echo "MISSING"
printf "拦截层出现次数(应=7): "; grep -c tr069_guard_log /usr/sbin/easycwmp 2>/dev/null
printf "身份覆盖补丁(应=1): "; grep -c 'return 0' /etc/init.d/easycwmpd 2>/dev/null
printf "management_server 补丁(应>=2): "; grep -c 'ip -4 -o addr show' /usr/share/easycwmp/functions/management_server 2>/dev/null
printf "wan_device 补丁(应>=1): "; grep -c 'tr069dev.name' /usr/share/easycwmp/functions/wan_device 2>/dev/null
printf "udhcpc 路由补丁(应=1): "; grep -c 'itms route via' /usr/share/udhcpc/default.script 2>/dev/null
printf "承载/开机脚本(应OK): "; for f in tr069-up.sh tr069-on.sh tr069-off.sh tr069-lease.sh tr069-boot.sh; do [ -x /usr/local/bin/$f ] || { echo "MISSING:$f"; continue; }; done; echo OK
printf "soname 软链(应OK): "; [ -e /lib/libubox.so.20260721 ] && [ -e /lib/libubus.so.20260925 ] && echo OK || echo CHECK
printf "serial_number: "; uci -q get easycwmp.@device[0].serial_number
printf "provisioning_code: "; uci -q get easycwmp.@local[0].provisioning_code
printf "反向连接用户名: "; uci -q get easycwmp.@local[0].username
printf "enable(平时0/上报时1): "; uci -q get easycwmp.@local[0].enable
printf "ACS URL: "; uci -q get easycwmp.@acs[0].url
printf "7547封禁: "; uci -q get firewall.blk7547
printf "开机钩子(应=1): "; grep -c tr069-up.sh /etc/rc.local 2>/dev/null
printf "cloudsim: "; [ -x /usr/local/bin/cloudsim ] && echo OK || echo "未装(可选)"
echo "== 完 =="
