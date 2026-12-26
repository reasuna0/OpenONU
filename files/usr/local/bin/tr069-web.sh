#!/bin/sh
# /usr/local/bin/tr069-web.sh —— LuCI「TR-069 拦截套件」页的唯一执行入口
# 用法：tr069-web.sh status|check|on|off|rebuild|vid <1-4094>|vidapply <1-4094>
#       tr069-web.sh conf sn=<SN> acs_url=<URL> acs_user=.. acs_pass=.. cr_user=.. cr_pass=.. provision=..
# 只把这一条路径授给 Web（ACL 只 grant 本脚本），不放开任意命令执行。
# 承载接口名统一取自 uci network.tr069dev.name（默认 pon0-tr069），改 VLAN 只动 vid，不动名字。

TRIF=$(uci -q get network.tr069dev.name 2>/dev/null)
[ -n "$TRIF" ] || TRIF=pon0-tr069

set_vid() {
	v="$1"
	case "$v" in
	''|*[!0-9]*) echo "VLAN 必须是整数"; return 2 ;;
	esac
	[ "$v" -ge 1 ] && [ "$v" -le 4094 ] || { echo "VLAN 超出 1-4094"; return 2; }
	uci set network.tr069dev.vid="$v" && uci commit network || { echo "写入 uci 失败"; return 2; }
	echo "已写入 network.tr069dev.vid=$v（接口名仍为 $TRIF）"
	return 0
}

case "$1" in
status)
	ip -4 -o addr show "$TRIF" 2>/dev/null || echo "$TRIF 不存在"
	ip route show dev "$TRIF" 2>/dev/null
	;;
vid)
	set_vid "$2" || exit $?
	;;
vidapply)
	set_vid "$2" || exit $?
	echo "--- 重建承载 ---"
	/usr/local/bin/tr069-off.sh
	echo
	/usr/local/bin/tr069-on.sh
	;;
conf)
	shift
	for kv in "$@"; do
		k="${kv%%=*}"
		v="${kv#*=}"
		case "$k" in
		sn)        p='easycwmp.@device[0].serial_number' ;;
		acs_url)   p='easycwmp.@acs[0].url' ;;
		acs_user)  p='easycwmp.@acs[0].username' ;;
		acs_pass)  p='easycwmp.@acs[0].password' ;;
		cr_user)   p='easycwmp.@local[0].username' ;;
		cr_pass)   p='easycwmp.@local[0].password' ;;
		provision) p='easycwmp.@local[0].provisioning_code' ;;
		*)         echo "未知字段：$k"; continue ;;
		esac
		if uci set "$p=$v"; then
			echo "已写入 $k"
		else
			echo "写入失败：$k"
		fi
	done
	uci commit easycwmp && echo "已提交 easycwmp 配置（下次开机/服务重启后上报生效）"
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
	echo "用法：tr069-web.sh status|check|on|off|rebuild|vid <1-4094>|vidapply <1-4094>|conf <k=v ...>"
	exit 1
	;;
esac
