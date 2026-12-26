'use strict';

'require view';
'require fs';
'require uci';
'require rpc';
'require ui';

var LOG = '/tmp/tr069-boot.log';
var HELPER = '/usr/local/bin/tr069-web.sh';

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
			fs.exec(HELPER, [ 'status' ]).catch(function() { return null; })
		]);
	},

	render: function(data) {
		var logText = data[2] || '';
		var statusText = outText(data[3]).trim();

		var vid = uciStr(uci.get('network', 'tr069dev', 'vid')) || '46';
		var devName = uciStr(uci.get('network', 'tr069dev', 'name')) || 'pon0-tr069';
		var proto = uciStr(uci.get('network', 'tr069', 'proto')) || 'dhcp';
		var auto = uciStr(uci.get('network', 'tr069', 'auto'));

		var sn = uciStr(uci.get_first('easycwmp', 'device', 'serial_number'));
		var acsUrl = uciStr(uci.get_first('easycwmp', 'acs', 'url'));
		var acsUser = uciStr(uci.get_first('easycwmp', 'acs', 'username'));
		var acsPass = uciStr(uci.get_first('easycwmp', 'acs', 'password'));
		var crUser = uciStr(uci.get_first('easycwmp', 'local', 'username'));
		var crPass = uciStr(uci.get_first('easycwmp', 'local', 'password'));
		var provision = uciStr(uci.get_first('easycwmp', 'local', 'provisioning_code'));
		var enable = uciStr(uci.get_first('easycwmp', 'local', 'enable'));

		var up = statusText.indexOf(' inet ') >= 0;

		function notify(msg, type) {
			ui.addNotification(null, E('p', {}, msg), type || 'info');
		}

		// 唯一授给 Web 的执行入口就是 HELPER，参数固定为子命令
		function call(args) {
			return fs.exec(HELPER, args);
		}

		var outPre = E('pre', {
			style: 'white-space:pre-wrap;word-break:break-all;max-height:420px;overflow:auto;background:#111;color:#ddd;padding:8px;border-radius:4px;font-size:12px'
		}, '（点上面的按钮执行，结果会显示在这里）');

		function run(args, title, thenReload) {
			outPre.textContent = '### ' + title + '\n执行中…';
			return call(args).then(function(r) {
				outPre.textContent = '### ' + title + '\n' + (outText(r) || '（无输出）');
				notify('已执行：' + title, 'info');
				if (thenReload)
					window.setTimeout(function() { location.reload(); }, 1500);
			}).catch(function(err) {
				outPre.textContent = '### ' + title + '\n失败：' + err;
				notify('执行失败：' + err, 'danger');
			});
		}

		function textInput(value, placeholder, width) {
			var el = E('input', {
				type: 'text',
				class: 'cbi-input-text',
				style: 'width:' + (width || '100%'),
				placeholder: placeholder || ''
			});
			el.value = value || '';
			return el;
		}

		function passInput(value, placeholder) {
			var el = E('input', {
				type: 'text',
				class: 'cbi-input-text',
				style: 'width:100%;max-width:420px',
				placeholder: placeholder || ''
			});
			el.value = value || '';
			return el;
		}

		var vidInput = textInput(vid, '46', '90px');
		var snInput = textInput(sn, '本机序列号（SN）', '100%;max-width:420px');
		var urlInput = textInput(acsUrl, 'http://<ACS域名或IP>:9090/ACS-server/ACS', '100%;max-width:620px');
		var acsUserInput = textInput(acsUser, 'ACS 用户名', '100%;max-width:300px');
		var acsPassInput = passInput(acsPass, 'ACS 密码');
		var crUserInput = textInput(crUser, 'ConnectionRequest 用户名', '100%;max-width:300px');
		var crPassInput = passInput(crPass, 'ConnectionRequest 密码');
		var provInput = textInput(provision, 'provisioning_code（可留空）', '100%;max-width:300px');

		function saveVid() {
			var v = vidInput.value.trim();
			if (!/^\d+$/.test(v) || parseInt(v) < 1 || parseInt(v) > 4094) {
				notify('VLAN ID 必须是 1-4094 之间的整数', 'danger');
				return Promise.resolve();
			}
			outPre.textContent = '### 保存 VLAN\n写入 uci 中…';
			return call([ 'vid', v ]).then(function(r) {
				outPre.textContent = '### 保存 VLAN\n' + (outText(r) || '（无输出）')
					+ '\n（接口名仍为 ' + devName + '；点「保存并重建」才会重新获取 DHCP）';
				notify('VLAN 已保存为 ' + v + '，点「保存并重建」生效', 'info');
			}).catch(function(err) {
				outPre.textContent = '### 保存 VLAN\n失败：' + err;
				notify('写入失败：' + err, 'danger');
			});
		}

		function saveVidApply() {
			var v = vidInput.value.trim();
			if (!/^\d+$/.test(v) || parseInt(v) < 1 || parseInt(v) > 4094) {
				notify('VLAN ID 必须是 1-4094 之间的整数', 'danger');
				return Promise.resolve();
			}
			outPre.textContent = '### 保存并重建承载\n写入 uci 并拆/建 ' + devName + '…（约 10-20 秒）';
			return call([ 'vidapply', v ]).then(function(r) {
				outPre.textContent = '### 保存并重建承载\n' + (outText(r) || '（无输出）');
				notify('VLAN 已改为 ' + v + ' 并重建承载', 'info');
				window.setTimeout(function() { location.reload(); }, 1500);
			}).catch(function(err) {
				outPre.textContent = '### 保存并重建承载\n失败：' + err;
				notify('重建失败：' + err, 'danger');
			});
		}

		function saveConf() {
			var url = urlInput.value.trim();
			if (url && !/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(url)) {
				notify('ACS 地址需要以 http:// 或 https:// 开头', 'danger');
				return Promise.resolve();
			}
			var args = [
				'conf',
				'sn=' + snInput.value.trim(),
				'acs_url=' + url,
				'acs_user=' + acsUserInput.value.trim(),
				'acs_pass=' + acsPassInput.value,
				'cr_user=' + crUserInput.value.trim(),
				'cr_pass=' + crPassInput.value,
				'provision=' + provInput.value.trim()
			];
			outPre.textContent = '### 保存 ACS / 设备标识\n写入 uci 中…';
			return call(args).then(function(r) {
				outPre.textContent = '### 保存 ACS / 设备标识\n' + (outText(r) || '（无输出）');
				notify('已保存并提交 easycwmp 配置', 'info');
			}).catch(function(err) {
				outPre.textContent = '### 保存 ACS / 设备标识\n失败：' + err;
				notify('写入失败：' + err, 'danger');
			});
		}

		return E('div', { class: 'cbi-map' }, [
			E('h2', {}, 'TR-069 拦截套件'),
			E('div', { class: 'cbi-map-descr' }, [
				'本页把原先「EasyCwmp (TR-069)」的配置一起收进来了：承载 VLAN、ACS 参数、设备标识、自检与承载控制都在这一页。',
				' 不碰 WAN、不抢默认路由。'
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
							up ? '● 已拿到地址' : '○ 无地址/未 up')
					])
				]),
				E('div', { class: 'cbi-value' }, [
					E('label', { class: 'cbi-value-title' }, '地址与路由'),
					E('div', { class: 'cbi-value-field' }, [
						E('pre', {
							style: 'white-space:pre-wrap;word-break:break-all;max-height:160px;overflow:auto;background:#111;color:#ddd;padding:8px;border-radius:4px;font-size:12px'
						}, statusText || '（无输出）')
					])
				]),
				E('div', { class: 'cbi-value' }, [
					E('label', { class: 'cbi-value-title' }, 'easycwmp enable'),
					E('div', { class: 'cbi-value-field' }, [
						E('strong', {}, enable === '1' ? '1（上报中）' : '0（平时应为 0）'),
						E('div', { class: 'cbi-value-description' },
							'开机由 tr069-up.sh 动态置 1 再启 easycwmpd；不要在自检不通过时手工常开。')
					])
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
				E('h3', {}, '① 承载 VLAN（先设 VLAN，才有 DHCP 地址可上报）'),
				E('div', { class: 'cbi-value' }, [
					E('label', { class: 'cbi-value-title' }, 'VLAN ID'),
					E('div', { class: 'cbi-value-field' }, [
						vidInput,
						' ',
						E('button', {
							class: 'cbi-button cbi-button-save',
							click: function() { saveVid(); }
						}, '只保存'),
						' ',
						E('button', {
							class: 'cbi-button cbi-button-apply',
							click: function() { saveVidApply(); }
						}, '保存并重建（取 DHCP）'),
						E('div', { class: 'cbi-value-description' },
							'写入 network.tr069dev.vid；承载接口名固定为 ' + devName
							+ '（取自 network.tr069dev.name，不再随 VLAN 号变化）。「保存并重建」= 写入后拆掉旧承载、重建该 VLAN 并立刻 udhcpc 取地址（约 10-20 秒）。')
					])
				])
			]),

			E('div', { class: 'cbi-section' }, [
				E('h3', {}, '② ACS 与设备标识'),
				E('div', { class: 'cbi-value' }, [
					E('label', { class: 'cbi-value-title' }, '序列号 SN'),
					E('div', { class: 'cbi-value-field' }, [
						snInput,
						E('div', { class: 'cbi-value-description' }, '写入 easycwmp.@device[0].serial_number')
					])
				]),
				E('div', { class: 'cbi-value' }, [
					E('label', { class: 'cbi-value-title' }, 'ACS 地址'),
					E('div', { class: 'cbi-value-field' }, [
						urlInput,
						E('div', { class: 'cbi-value-description' }, '写入 easycwmp.@acs[0].url；各省不同，主机名部分会用于自动取 ACS 网段路由')
					])
				]),
				E('div', { class: 'cbi-value' }, [
					E('label', { class: 'cbi-value-title' }, 'ACS 认证'),
					E('div', { class: 'cbi-value-field' }, [
						acsUserInput,
						' ',
						acsPassInput,
						E('div', { class: 'cbi-value-description' }, '对应 easycwmp.@acs[0].username / password')
					])
				]),
				E('div', { class: 'cbi-value' }, [
					E('label', { class: 'cbi-value-title' }, '反向连接'),
					E('div', { class: 'cbi-value-field' }, [
						crUserInput,
						' ',
						crPassInput,
						E('div', { class: 'cbi-value-description' }, 'ConnectionRequest 认证，对应 easycwmp.@local[0].username / password')
					])
				]),
				E('div', { class: 'cbi-value' }, [
					E('label', { class: 'cbi-value-title' }, 'provisioning_code'),
					E('div', { class: 'cbi-value-field' }, [
						provInput,
						E('div', { class: 'cbi-value-description' }, '一般由 ACS 下发，可留空')
					])
				]),
				E('div', { class: 'cbi-value' }, [
					E('label', { class: 'cbi-value-title' }, ''),
					E('div', { class: 'cbi-value-field' }, [
						E('button', {
							class: 'cbi-button cbi-button-save',
							click: function() { saveConf(); }
						}, '保存 ACS / 设备标识')
					])
				])
			]),

			E('div', { class: 'cbi-section' }, [
				E('h3', {}, '③ 操作'),
				E('div', { class: 'cbi-value' }, [
					E('label', { class: 'cbi-value-title' }, '自检'),
					E('div', { class: 'cbi-value-field' }, [
						E('button', {
							class: 'cbi-button cbi-button-action',
							click: function() { run([ 'check' ], '自检 tr069-check.sh'); }
						}, '运行 tr069-check.sh'),
						E('div', { class: 'cbi-value-description' }, '拦截层计数应 = 7；enable 平时应为 0。')
					])
				]),
				E('div', { class: 'cbi-value' }, [
					E('label', { class: 'cbi-value-title' }, '承载控制'),
					E('div', { class: 'cbi-value-field' }, [
						E('button', {
							class: 'cbi-button cbi-button-apply',
							click: function() { run([ 'on' ], '拉起承载 tr069-on.sh'); }
						}, '拉起承载'),
						' ',
						E('button', {
							class: 'cbi-button cbi-button-reset',
							click: function() { run([ 'off' ], '关闭承载 tr069-off.sh'); }
						}, '关闭承载'),
						' ',
						E('button', {
							class: 'cbi-button cbi-button-action',
							click: function() { run([ 'rebuild' ], '重建承载(off→on)', true); }
						}, '重建承载(off→on)'),
						E('div', { class: 'cbi-value-description' },
							'改完 VLAN 直接点上方的「保存并重建」；「关闭承载」会拆掉 ' + devName + ' 并还原 /etc/resolv.conf。')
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
					E('p', {}, '① 承载接口名固定为 ' + devName + '：取自 network.tr069dev.name，改 VLAN 只改 vid，名字不变；各脚本与 easycwmp 都按 uci 里的名字取地址，不再写死。'),
					E('p', {}, '② 网段路由不写死：tr069-up.sh / tr069-on.sh 按实际拿到的 DNS 和 ACS 解析地址各补一条 /24；解析不到时读 /etc/hosts 里手工写的映射行。'),
					E('p', {}, '③ hosts 拦截模式：给 /etc/hosts 加一行「<管理网地址> <ACS域名>」即可，不用再配网段路由。'),
					E('p', {}, '④ 若 ACS 与 DHCP 段跨 /24：可手工加静态路由并写进 /etc/rc.local，例如 ip route add <本省管理网段> via <DHCP网关> dev ' + devName + '。'),
					E('p', {}, '⑤ 原先「EasyCwmp (TR-069)」的独立菜单与页面已删除（不是隐藏）：menu.d / acl.d / view 三个文件都不在镜像里，由 uci-defaults 的 86_reasuna_no_easycwmp_ui 首启兜底清理；EasyCwmp 本体与配置照常工作，界面只剩本页。')
				])
			])
		]);
	}
});
