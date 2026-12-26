#!/bin/sh
# /usr/local/bin/tr069-web.sh —— LuCI「TR-069 拦截套件」页的唯一执行入口
# 用法：tr069-web.sh status|check|on|off|rebuild|vid <1-4094>
# 只把这一条路径授给 Web（ACL 只 grant 本脚本），不放开任意命令执行。

case "$1" in
status)
	ip -4 -o addr show pon0.46 2>/dev/null || echo "pon0.46 不存在"
	ip route show dev pon0.46 2>/dev/null
	;;
vid)
	v="$2"
	case "$v" in
	''|*[!0-9]*) echo "VLAN 必须是整数"; exit 2 ;;
	esac
	[ "$v" -ge 1 ] && [ "$v" -le 4094 ] || { echo "VLAN 超出 1-4094"; exit 2; }
	uci set network.tr069dev.vid="$v" && uci commit network || { echo "写入 uci 失败"; exit 2; }
	echo "已写入 network.tr069dev.vid=$v（点『重建承载』后生效）"
	;;
check) exec /usr/local/bin/tr069-check.sh ;;
on) exec /usr/local/bin/tr069-on.sh ;;
off) exec /usr/local/bin/tr069-off.sh ;;
rebuild)
	/usr/local/bin/tr069-off.sh
	echo
	/usr/local/bin/tr069-on.sh
	;;
*)
	echo "用法：tr069-web.sh status|check|on|off|rebuild|vid <1-4094>"
	exit 1
	;;
esac
