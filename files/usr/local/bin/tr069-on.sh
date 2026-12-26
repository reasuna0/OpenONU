#!/bin/sh
# 手工拉起 TR-069 承载：pon0 上 VLAN + DHCP，不经过 netifd
# 说明：VLAN 取 uci network.tr069dev.vid（默认 46），接口名取 network.tr069dev.name（默认 pon0-tr069）；
#       路由全部按实际拿到的 DNS / ACS 地址推导，
#       不写死任何运营商管理网段（本省管理网段请自行按需配，或走 /etc/hosts 拦截）
IF=$(uci -q get network.tr069dev.name 2>/dev/null)
[ -n "$IF" ] || IF=pon0-tr069
PHY=$(uci -q get network.tr069dev.ifname 2>/dev/null)
[ -n "$PHY" ] || PHY=pon0
VID=$(uci -q get network.tr069dev.vid 2>/dev/null)
[ -n "$VID" ] || VID=46
ip link show $IF >/dev/null 2>&1 || ip link add link "$PHY" name "$IF" type vlan id "$VID"
ip link set $IF up
udhcpc -i $IF -s /usr/local/bin/tr069-lease.sh -n -t 6 -T 3 >/tmp/tr069-udhcpc.log 2>&1
GW=$(cat /tmp/tr069-gw 2>/dev/null)
[ -z "$GW" ] && GW=$(ip route show default dev $IF 2>/dev/null | awk '{print $3}' | head -1)
DNS=$(cat /tmp/tr069-dns 2>/dev/null)

# 按目标地址实际所在 /24 补路由（只补要访问的地址，不加默认路由、不写死网段）
r24() {
	n=$(echo "$1" | awk -F. '{print $1"."$2"."$3".0/24"}')
	[ -n "$n" ] && [ -n "$GW" ] && ip route replace "$n" via "$GW" dev $IF 2>/dev/null
}
[ -n "$DNS" ] && r24 "$DNS"

[ -f /tmp/resolv.conf.orig ] || cp /etc/resolv.conf /tmp/resolv.conf.orig
{ for d in $DNS; do echo "nameserver $d"; done; echo "nameserver 223.5.5.5"; } > /etc/resolv.conf
echo "--- addr ---"; ip -4 addr show $IF | grep inet
echo "--- dns ---"; cat /etc/resolv.conf
ACSURL=$(uci -q get easycwmp.@acs[0].url 2>/dev/null)
ACSHOST=$(echo "$ACSURL" | sed -e 's|^[A-Za-z][A-Za-z0-9+.-]*://||' -e 's|/.*$||' -e 's|:.*$||')
echo "--- resolve ---"
if [ -n "$ACSHOST" ]; then
	nslookup "$ACSHOST" 2>&1 | tail -3
	ACSIP=$(nslookup "$ACSHOST" 2>/dev/null | sed -n 's/.*Address: //p' | tail -1)
	if [ -z "$ACSIP" ]; then
		ACSIP=$(awk -v h="$ACSHOST" '$0 ~ h && $1 !~ /^(127\.|0\.0\.0\.0|#)/ {print $1; exit}' /etc/hosts 2>/dev/null)
		[ -n "$ACSIP" ] && echo "--- acs (from /etc/hosts) $ACSIP ---"
	fi
	[ -n "$ACSIP" ] && { r24 "$ACSIP"; ip route show | grep "${ACSIP%.*}"; }
fi
