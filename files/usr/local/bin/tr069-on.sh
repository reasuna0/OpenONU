#!/bin/sh
# 手工拉起 TR-069 承载：pon0 上 VLAN46 + DHCP，不经过 netifd
IF=pon0.46
ip link show $IF >/dev/null 2>&1 || ip link add link pon0 name $IF type vlan id 46
ip link set $IF up
udhcpc -i $IF -s /usr/local/bin/tr069-lease.sh -n -t 6 -T 3 >/tmp/tr069-udhcpc.log 2>&1
GW=$(cat /tmp/tr069-gw 2>/dev/null)
[ -z "$GW" ] && GW=$(ip route show default dev $IF 2>/dev/null | awk '{print $3}' | head -1)
[ -n "$GW" ] && ip route replace 10.200.1.0/24 via "$GW" dev $IF 2>/dev/null
DNS=$(cat /tmp/tr069-dns 2>/dev/null)
[ -n "$DNS" ] || DNS=10.200.1.5
[ -f /tmp/resolv.conf.orig ] || cp /etc/resolv.conf /tmp/resolv.conf.orig
{ for d in $DNS; do echo "nameserver $d"; done; echo "nameserver 223.5.5.5"; } > /etc/resolv.conf
echo "--- addr ---"; ip -4 addr show $IF | grep inet
echo "--- dns ---"; cat /etc/resolv.conf
ACSURL=$(uci -q get easycwmp.@acs[0].url 2>/dev/null)
ACSHOST=$(echo "$ACSURL" | sed -e 's|^[A-Za-z][A-Za-z0-9+.-]*://||' -e 's|/.*$||' -e 's|:.*$||')
echo "--- resolve ---"
[ -n "$ACSHOST" ] && nslookup "$ACSHOST" 2>&1 | tail -3
