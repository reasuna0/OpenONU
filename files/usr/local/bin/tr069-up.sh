#!/bin/sh
# /usr/local/bin/tr069-up.sh
# 开机拉起 TR-069 承载（接口名取自 uci network.tr069dev.name，默认 pon0-tr069）+ 启 easycwmpd；不碰 wan、不 reload。
LOG=/tmp/tr069-boot.log
IF=$(uci -q get network.tr069dev.name 2>/dev/null)
[ -n "$IF" ] || IF=pon0-tr069
echo "$(date) tr069-up start ($IF)" >> $LOG

# 0) 包内补丁文件同步（apk 重装/换固件后自动恢复，无需手工 restore）
[ -f /usr/share/easycwmp/tr069/udhcpc.default.script ] && \
	cp -f /usr/share/easycwmp/tr069/udhcpc.default.script /usr/share/udhcpc/default.script 2>/dev/null

# 0.1) easycwmpd 的旧 soname 兼容软链（libubox/libubus 升级后按现存 .so 自动重建）
fixlib() {
	want="$1"; prefix="$2"; real=""
	for x in /lib/${prefix}.so.*; do
		[ -e "$x" ] || continue
		[ "$x" = "/lib/$want" ] && continue
		real="$x"
	done
	if [ ! -e "/lib/$want" ] && [ -n "$real" ]; then
		ln -sf "$(basename "$real")" "/lib/$want" && echo "$(date) symlink $want -> $(basename "$real")" >> $LOG
	fi
}
fixlib libubox.so.20260721 libubox
fixlib libubus.so.20260925 libubus

# 1) 等 PON 就绪，再只拉起 tr069 承载（不碰 wan、不 reload）
i=0; while [ $i -lt 24 ]; do ip link show pon0 >/dev/null 2>&1 && break; sleep 5; i=$((i+1)); done
ip link show $IF >/dev/null 2>&1 || ifup tr069 >> $LOG 2>&1
i=0; while [ $i -lt 20 ]; do ip -4 -o addr show $IF 2>/dev/null | grep -q inet && break; sleep 2; i=$((i+1)); done

# 2) 从 netifd 状态动态取网关与 DNS（不加默认路由）
ST="$(ifstatus tr069 2>/dev/null)"
GW=$(echo "$ST" | jsonfilter -e "@.inactive.route[0].nexthop" 2>/dev/null)
[ -z "$GW" ] && GW=$(echo "$ST" | jsonfilter -e "@.route[0].nexthop" 2>/dev/null)
DNS=$(echo "$ST" | jsonfilter -e "@[\"dns-server\"][0]" 2>/dev/null)
echo "$(date) gw=$GW dns=$DNS" >> $LOG
r24() {
	n=$(echo "$1" | awk -F. "{print \$1\".\"\$2\".\"\$3\".0/24\"}")
	[ -n "$n" ] && [ -n "$GW" ] && ip route show "$n" | grep -q . || { [ -n "$n" ] && [ -n "$GW" ] && ip route add "$n" via "$GW" dev "$IF" >> $LOG 2>&1; }
}
[ -n "$DNS" ] && r24 "$DNS"

# 3) 从 uci 的 ACS URL 取域名（不写死运营商域名），解析后按实际地址补路由
ACSURL=$(uci -q get easycwmp.@acs[0].url 2>/dev/null)
ACSHOST=$(echo "$ACSURL" | sed -e 's|^[A-Za-z][A-Za-z0-9+.-]*://||' -e 's|/.*$||' -e 's|:.*$||')
ACSIP=""
if [ -n "$ACSHOST" ] && [ -n "$DNS" ]; then
	ACSIP=$(nslookup "$ACSHOST" "$DNS" 2>/dev/null | sed -n "s/.*Address: //p" | tail -1)
fi
# 解析不到就用 /etc/hosts 里手工映射的地址（拦截模式），据此补 /24 路由，不写死管理网段
if [ -z "$ACSIP" ] && [ -n "$ACSHOST" ]; then
	ACSIP=$(awk -v h="$ACSHOST" '$0 ~ h && $1 !~ /^(127\.|0\.0\.0\.0|#)/ {print $1; exit}' /etc/hosts 2>/dev/null)
fi
echo "$(date) acs=$ACSIP host=$ACSHOST" >> $LOG
[ -n "$ACSIP" ] && r24 "$ACSIP"

# 4) 起服务
uci set easycwmp.@local[0].enable="1"; uci commit easycwmp
/etc/init.d/easycwmpd restart >> $LOG 2>&1
echo "$(date) tr069-up done" >> $LOG
