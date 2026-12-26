'use strict';

'require view';
'require fs';
'require uci';
'require rpc';
'require ui';

var LOG = '/tmp/tr069-boot.log';

function uciStr(v) {
	if (Array.isArray(v))
		v = v[0];
	return (v == null) ? '' : String(v);
}

function outText(r) {
	if (!r)
		return '';
	if (typeof r == 'string')
		return r;
	return ((r.stdout || '') + (r.stderr || '')).replace(/\s+$/, '');
}

function tailText(text, n) {
	if (!text)
		return '';
	return text.replace(/\s+$/, '').split(/\r?\n/).slice(-n).join('\n');
}

return view.extend({
	load: function() {
		return Promise.all([
			uci.load('network').catch(function() { return null; }),
			uci.load('easycwmp').catch(function() { return null; }),
			fs.read(LOG).catch(function() { return ''; }),
			fs.exec('/sbin/ip', [ '-4', '-o', 'addr', 'show', 'pon0.46' ]).catch(function() { return null; })
		]);
	},

	render: function(data) {
		var logText = data[2] || '';
		var addrText = outText(data[3]).trim();

		var vid = uciStr(uci.get('network', 'tr069dev', 'vid')) || '46';
		var devName = uciStr(uci.get('network', 'tr069dev', 'name')) || 'pon0.46';
		var proto = uciStr(uci.get('network', 'tr069', 'proto')) || 'dhcp';
		var auto = uciStr(uci.get('network', 'tr069', 'auto'));
		var acsUrl = uciStr(uci.get_first('easycwmp', 'acs', 'url'));

		var up = addrText.indexOf(' inet ') >= 0;

		function notify(msg, type) {
			ui.addNotification(null, E('p', {}, msg), type || 'info');
		}

		function sh(cmd, args) {
			return fs.exec(cmd, args || []);
		}

		var outPre = E('pre', {
			style: 'white-space:pre-wrap;word-break:break-all;max-height:420px;overflow:auto;background:#111;color:#ddd;padding:8px;border-radius:4px;font-size:12px'
		}, '（点上面的按钮执行，结果会显示在这里）');

		function show(title, r) {
			var t = outText(r);
			outPre.textContent = '### ' + title + '\n' + (t || '（无输出）');
			notify('已执行：' + title, 'info');
		}

		function run(cmd, args, title) {
			outPre.textContent = '### ' + title + '\n执行中…';
			return sh(cmd, args).then(function(r) {
				show(title, r);
			}).catch(function(err) {
				outPre.textContent = '### ' + title + '\n失败：' + err;
				notify('执行失败：' + err, 'danger');
			});
		}

		var vidInput = E('input', {
			type: 'text',
			class: 'cbi-input-text',
			style: 'width:90px',
			placeholder: '46'
		});
		vidInput.value = vid;

		function saveVid() {
			var v = vidInput.value.trim();
			if (!/^\d+$/.test(v) || parseInt(v) < 1 || parseInt(v) > 4094) {
				notify('VLAN ID 必须是 1-4094 之间的整数', 'danger');
				return Promise.resolve();
			}
			outPre.textContent = '### 保存 VLAN\n写入 uci 中…';
			return sh('/sbin/uci', [ 'set', 'network.tr069dev.vid=' + v ]).then(function() {
				return sh('/sbin/uci', [ 'commit', 'network' ]);
			}).then(function() {
				outPre.textContent = '### 保存 VLAN\n已写入：network.tr069dev.vid = ' + v
					+ '\n（接口名保持 ' + devName + ' 不变；VID 改动要「重建承载(off→on)」后才生效）';
				notify('VLAN 已保存为 ' + v + '，点「重建承载(off→on)」生效', 'info');
			}).catch(function(err) {
				outPre.textContent = '### 保存 VLAN\n失败：' + err;
				notify('写入失败：' + err, 'danger');
			});
		}

		function rebuild() {
			outPre.textContent = '### 重建承载(off→on)\n先拆旧的…';
			return sh('/usr/local/bin/tr069-off.sh').then(function(r1) {
				outPre.textContent = '### 重建承载(off→on)\n[off]\n' + (outText(r1) || '（无输出）')
					+ '\n\n[on] 拉起中（最长约 20 秒）…';
				return sh('/usr/local/bin/tr069-on.sh');
			}).then(function(r2) {
				outPre.textContent += '\n' + (outText(r2) || '（无输出）');
				notify('承载已按当前 VLAN 重建，1.5 秒后刷新状态', 'info');
				window.setTimeout(function() { location.reload(); }, 1500);
			}).catch(function(err) {
				outPre.textContent += '\n失败：' + err;
				notify('重建失败：' + err, 'danger');
			});
		}

		return E('div', { class: 'cbi-map' }, [
			E('h2', {}, 'TR-069 拦截套件'),
			E('div', { class: 'cbi-map-descr' }, [
				'本页只管承载（pon0 上的 VLAN 子接口）与拦截套件的自检/拉起，不碰 WAN、不抢默认路由。',
				' ACS 地址、序列号、ACS / ConnectionRequest 账号密码请到「服务 → EasyCwmp (TR-069)」页填写。'
			]),

			E('div', { class: 'cbi-section' }, [
				E('h3', {}, '当前状态'),
				E('div', { class: 'cbi-value' }, [
					E('label', { class: 'cbi-value-title' }, '承载接口'),
					E('div', { class: 'cbi-value-field' }, [
						E('strong', {}, devName + '（VLAN ' + vid + '，' + proto
							+ (auto == '0' ? '，auto=0 不自动起' : '') + '）'),
						' ',
						E('span', { style: up ? 'color:#2e7d32' : 'color:#c62828' },
							up ? '● 已拿到地址' : '○ 无地址')
					])
				]),
				E('div', { class: 'cbi-value' }, [
					E('label', { class: 'cbi-value-title' }, '接口地址'),
					E('div', { class: 'cbi-value-field', style: 'font-family:monospace' },
						addrText || '（pon0.46 不存在或未 up）')
				]),
				E('div', { class: 'cbi-value' }, [
					E('label', { class: 'cbi-value-title' }, 'ACS 地址'),
					E('div', { class: 'cbi-value-field', style: 'font-family:monospace' },
						acsUrl || '（未填写，去 EasyCwmp 页填）')
				]),
				E('div', { class: 'cbi-value' }, [
					E('label', { class: 'cbi-value-title' }, '开机日志'),
					E('div', { class: 'cbi-value-field' }, [
						E('pre', {
							style: 'white-space:pre-wrap;word-break:break-all;max-height:200px;overflow:auto;background:#111;color:#ddd;padding:8px;border-radius:4px;font-size:12px'
						}, tailText(logText, 20) || '（暂无日志）')
					])
				])
			]),

			E('div', { class: 'cbi-section' }, [
				E('h3', {}, '承载 VLAN'),
				E('div', { class: 'cbi-value' }, [
					E('label', { class: 'cbi-value-title' }, 'VLAN ID'),
					E('div', { class: 'cbi-value-field' }, [
						vidInput,
						' ',
						E('button', {
							class: 'cbi-button cbi-button-save',
							click: function() { saveVid(); }
						}, '保存'),
						E('div', { class: 'cbi-value-description' },
							'写入 network.tr069dev.vid。接口名/设备名请保持 ' + devName + ' 不要改——'
							+ 'up/on/off/boot/lease 五个脚本和 easycwmp 的 management_server、wan_device 都按这个名字取地址。')
					])
				])
			]),

			E('div', { class: 'cbi-section' }, [
				E('h3', {}, '操作'),
				E('div', { class: 'cbi-value' }, [
					E('label', { class: 'cbi-value-title' }, '自检'),
					E('div', { class: 'cbi-value-field' }, [
						E('button', {
							class: 'cbi-button cbi-button-action',
							click: function() { run('/usr/local/bin/tr069-check.sh', [], '自检'); }
						}, '运行 tr069-check.sh'),
						E('div', { class: 'cbi-value-description' }, '拦截层计数应 = 7；enable 平时应为 0。')
					])
				]),
				E('div', { class: 'cbi-value' }, [
					E('label', { class: 'cbi-value-title' }, '承载控制'),
					E('div', { class: 'cbi-value-field' }, [
						E('button', {
							class: 'cbi-button cbi-button-apply',
							click: function() { run('/usr/local/bin/tr069-on.sh', [], '拉起承载 tr069-on.sh'); }
						}, '拉起承载'),
						' ',
						E('button', {
							class: 'cbi-button cbi-button-reset',
							click: function() { run('/usr/local/bin/tr069-off.sh', [], '关闭承载 tr069-off.sh'); }
						}, '关闭承载'),
						' ',
						E('button', {
							class: 'cbi-button cbi-button-action',
							click: function() { rebuild(); }
						}, '重建承载(off→on)'),
						E('div', { class: 'cbi-value-description' },
							'改完 VLAN 后点「重建承载」；「关闭承载」会把 pon0.46 拆掉并还原 /etc/resolv.conf。')
					])
				]),
				E('div', { class: 'cbi-value' }, [
					E('label', { class: 'cbi-value-title' }, '输出'),
					E('div', { class: 'cbi-value-field' }, outPre)
				])
			]),

			E('div', { class: 'cbi-section' }, [
				E('h3', {}, '说明'),
				E('div', { class: 'cbi-value-description' }, [
					E('p', {}, '① 网段路由不写死：tr069-up.sh / tr069-on.sh 按实际拿到的 DNS 和 ACS 解析地址各补一条 /24；解析不到时读 /etc/hosts 里手工写的映射行。'),
					E('p', {}, '② hosts 拦截模式：给 /etc/hosts 加一行「<管理网地址> <ACS域名>」即可，不用再配网段路由。'),
					E('p', {}, '③ 若 ACS 与 DHCP 段跨 /24：手工加静态路由并写进 /etc/rc.local，例如 ip route add <本省管理网段> via <DHCP网关> dev pon0.46。')
				])
			])
		]);
	}
});
