#!/bin/sh
# 拆掉 TR-069 承载：接口名取自 uci network.tr069dev.name（默认 pon0-tr069）
IF=$(uci -q get network.tr069dev.name 2>/dev/null)
[ -n "$IF" ] || IF=pon0-tr069
pkill -f "udhcpc -i $IF" 2>/dev/null
ip link del "$IF" 2>/dev/null
[ -f /tmp/resolv.conf.orig ] && cp /tmp/resolv.conf.orig /etc/resolv.conf && rm -f /tmp/resolv.conf.orig
echo "tr069 vlan down ($IF)"
