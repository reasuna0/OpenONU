#!/bin/sh
# 包一层 udhcpc 的 lease 脚本：照常执行默认脚本，同时记录 DHCP 下发的 DNS
/usr/share/udhcpc/default.script "$@"
case "$1" in
	bound|renew)
		echo "$dns" > /tmp/tr069-dns
		echo "$router" > /tmp/tr069-gw
		;;
esac
