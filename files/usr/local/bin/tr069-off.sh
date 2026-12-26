#!/bin/sh
pkill -f "udhcpc -i pon0.46" 2>/dev/null
ip link del pon0.46 2>/dev/null
[ -f /tmp/resolv.conf.orig ] && cp /tmp/resolv.conf.orig /etc/resolv.conf && rm -f /tmp/resolv.conf.orig
echo "tr069 vlan down"
