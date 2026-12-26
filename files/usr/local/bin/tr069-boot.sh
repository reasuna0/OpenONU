#!/bin/sh
# 开机一次性 TR-069 上报：拉起管理承载 -> 启服务 -> 等会话 -> 停服务 -> 拆承载
LOG=/tmp/tr069-boot.log
IF=$(uci -q get network.tr069dev.name 2>/dev/null)
[ -n "$IF" ] || IF=pon0-tr069
echo "$(date) boot-report start" >> $LOG
i=0; while [ $i -lt 24 ]; do ip link show pon0 >/dev/null 2>&1 && break; sleep 5; i=$((i+1)); done
[ -e /tmp/tr069-boot.lock ] && { echo "already running, skip" >> $LOG; exit 0; }
touch /tmp/tr069-boot.lock
ip -4 -o addr show $IF >/dev/null 2>&1 || sh /usr/local/bin/tr069-on.sh >> $LOG 2>&1
sleep 3
uci set easycwmp.@local[0].enable='1'; uci commit easycwmp
/etc/init.d/easycwmpd start >> $LOG 2>&1
sleep 75
/etc/init.d/easycwmpd stop >> $LOG 2>&1
sleep 2
uci set easycwmp.@local[0].enable='0'; uci commit easycwmp
sh /usr/local/bin/tr069-off.sh >> $LOG 2>&1
rm -f /tmp/tr069-boot.lock
echo "$(date) boot-report done" >> $LOG
