'use strict';

'require view';
'require fs';
'require uci';
'require rpc';
'require ui';

var callServiceList = rpc.declare({
	object: 'service',
	method: 'list',
	params: [ 'name' ],
	expect: { '': {} }
});

var callRcInit = rpc.declare({
	object: 'rc',
	method: 'init',
	params: [ 'name', 'action' ]
});

function serviceState(map) {
	var svc = (map && map.cloudsim) || null;
	var out = { running: false, pid: '' };
	if (svc && svc.instances) {
		for (var k in svc.instances) {
			var inst = svc.instances[k];
			if (inst && inst.running) {
				out.running = true;
				if (inst.pid)
					out.pid = inst.pid;
			}
		}
	}
	return out;
}

function parseUciValues(text) {
	var out = {};
	if (!text)
		return out;
	text.split(/\r?\n/).forEach(function(line) {
		var m = line.match(/^\s*option\s+(devtoken|devid)\s+(.+?)\s*$/i);
		if (!m)
			return;
		var v = m[2].trim().replace(/^['"]|['"]$/g, '');
		out[m[1].toLowerCase()] = v;
	});
	return out;
}

function parseKV(text) {
	var out = {};
	if (!text)
		return out;
	text.split(/\r?\n/).forEach(function(line) {
		line = line.trim();
		if (!line || line.charAt(0) == '#')
			return;
		var i = line.indexOf('=');
		if (i <= 0)
			return;
		var k = line.substring(0, i).trim().toUpperCase();
		var v = line.substring(i + 1).trim().replace(/^['"]|['"]$/g, '');
		out[k] = v;
	});
	return out;
}

function uciStr(v) {
	if (Array.isArray(v))
		v = v[0];
	return (v == null) ? '' : String(v);
}

function tailText(text, n) {
	if (!text)
		return '';
	var lines = text.replace(/\s+$/, '').split(/\r?\n/);
	return lines.slice(-n).join('\n');
}

function infoRow(label, value) {
	return E('tr', {}, [
		E('td', { style: 'width:170px;color:#666' }, label),
		E('td', {}, value || '（未读取到）')
	]);
}

return view.extend({
	load: function() {
		return Promise.all([
			uci.load('pon').catch(function() { return null; }),
			uci.load('network').catch(function() { return null; }),
			uci.load('easycwmp').catch(function() { return null; }),
			fs.read('/etc/config/cloudsim').catch(function() { return null; }),
			fs.read('/etc/cloudsim.conf').catch(function() { return null; }),
			fs.read('/tmp/cloudsim.log').catch(function() { return null; }),
			callServiceList('cloudsim').catch(function() { return {}; })
		]);
	},

	render: function(data) {
		var self = this;
		var uciCloudsim = data[3];
		var kvText = data[4];
		var logText = data[5] || '';
		var svc = serviceState(data[6]);

		var uciVals = parseUciValues(uciCloudsim);
		var kvVals = parseKV(kvText);
		var devtoken = uciVals.devtoken || kvVals.DEVTOKEN || '';
		var devid = uciVals.devid || kvVals.DEVID || '';

		var mac = uciStr(uci.get('pon', 'line0', 'macaddr'));
		var loid = uciStr(uci.get('pon', 'line0_omci', 'loid'));
		var model = uciStr(uci.get('pon', 'line0_omci', 'equipment_id'));
		var hwver = uciStr(uci.get('pon', 'line0_omci', 'hardware_version'));
		var fwver = uciStr(uci.get('pon', 'line0_omci', 'software_version'));
		var lanip = uciStr(uci.get('network', 'lan', 'ipaddr')).replace(/\/.*$/, '');
		var sn = uciStr(uci.get_first('easycwmp', 'device', 'serial_number'));
		var oui = uciStr(uci.get_first('easycwmp', 'device', 'oui'));

		var statusText;
		if (svc.running)
			statusText = '运行中' + (svc.pid ? '（PID ' + svc.pid + '）' : '');
		else
			statusText = '已停止';

		var tokenInput = E('input', {
			type: 'text',
			class: 'cbi-input-text',
			style: 'width:100%;max-width:560px',
			placeholder: '32 位十六进制 DevToken'
		});
		tokenInput.value = devtoken;

		var idInput = E('input', {
			type: 'text',
			class: 'cbi-input-text',
			style: 'width:100%;max-width:560px',
			placeholder: '16 位十六进制 DevID'
		});
		idInput.value = devid;

		var logPre = E('pre', {
			style: 'white-space:pre-wrap;word-break:break-all;max-height:340px;overflow:auto;background:#111;color:#ddd;padding:8px;border-radius:4px;font-size:12px'
		}, tailText(logText, 80) || '（暂无日志）');

		function notify(msg, type) {
			ui.addNotification(null, E('p', {}, msg), type || 'info');
		}

		function reloadSoon() {
			window.setTimeout(function() { location.reload(); }, 1000);
		}

		function doAction(action) {
			return callRcInit('cloudsim', action).then(function() {
				notify('已执行：' + action + '，1 秒后刷新页面…', 'info');
				reloadSoon();
			}).catch(function(err) {
				notify('操作失败：' + err, 'danger');
			});
		}

		function saveConfig() {
			var t = tokenInput.value.trim();
			var d = idInput.value.trim();
			if (t && !/^[0-9A-Fa-f]+$/.test(t)) {
				notify('DevToken 只能包含十六进制字符（0-9 a-f）', 'danger');
				return Promise.resolve();
			}
			if (d && !/^[0-9A-Fa-f]+$/.test(d)) {
				notify('DevID 只能包含十六进制字符（0-9 a-f）', 'danger');
				return Promise.resolve();
			}
			if (t && t.length != 32)
				notify('注意：DevToken 长度不是 32 位，已按输入值保存', 'warning');
			if (d && d.length != 16)
				notify('注意：DevID 长度不是 16 位，已按输入值保存', 'warning');

			var content = "config device 'device'\n\toption devtoken '" + t + "'\n\toption devid '" + d + "'\n";
			return fs.write('/etc/config/cloudsim', content).then(function() {
				if (!t || !d) {
					notify('配置已保存，但 DevToken/DevID 还未填完整，补齐后才能连上云端', 'warning');
					return;
				}
				return callRcInit('cloudsim', 'restart').then(function() {
					notify('配置已保存并重启 CloudSim，1 秒后刷新页面…', 'info');
					reloadSoon();
				}).catch(function(err) {
					notify('配置已保存，但重启服务失败：' + err, 'danger');
				});
			}).catch(function(err) {
				notify('写入 /etc/config/cloudsim 失败：' + err, 'danger');
			});
		}

		function refreshLog() {
			return Promise.all([
				fs.read('/tmp/cloudsim.log').catch(function() { return ''; }),
				callServiceList('cloudsim').catch(function() { return {}; })
			]).then(function(r) {
				logPre.textContent = tailText(r[0] || '', 80) || '（暂无日志）';
				notify('日志已刷新', 'info');
			});
		}

		var warn = '';
		if (!uciCloudsim && (kvVals.DEVTOKEN || kvVals.DEVID))
			warn = '当前值来自 /etc/cloudsim.conf；保存后会写入 /etc/config/cloudsim，但 /etc/cloudsim.conf 中的同名项会优先生效，注意不要两处不一致。';
		else if (kvVals.DEVTOKEN || kvVals.DEVID)
			warn = '检测到 /etc/cloudsim.conf 中也配置了 DevToken/DevID，它的优先级高于本页写入的 /etc/config/cloudsim，请留意。';

		return E('div', { class: 'cbi-map' }, [
			E('h2', {}, 'CloudSim · 小翼管家'),
			E('div', { class: 'cbi-map-descr' }, [
				'本页用于配置小翼管家模拟客户端 cloudsim 的设备身份。',
				'DevToken / DevID 属于本机设备专属值，不随 apk 分发；其余 MAC、LOID、型号、版本、LAN IP、SN、OUI 由系统现有配置自动读取。'
			]),

			E('div', { class: 'cbi-section' }, [
				E('h3', {}, '服务状态'),
				E('div', { class: 'cbi-value' }, [
					E('label', { class: 'cbi-value-title' }, '当前状态'),
					E('div', { class: 'cbi-value-field' }, [
						E('strong', { style: svc.running ? 'color:#2e7d32' : 'color:#c62828' }, statusText),
						' ',
						E('button', {
							class: 'cbi-button cbi-button-action',
							click: function() { doAction('start'); }
						}, '启动'),
						' ',
						E('button', {
							class: 'cbi-button cbi-button-reset',
							click: function() { doAction('stop'); }
						}, '停止'),
						' ',
						E('button', {
							class: 'cbi-button cbi-button-apply',
							click: function() { doAction('restart'); }
						}, '重启')
					])
				])
			]),

			E('div', { class: 'cbi-section' }, [
				E('h3', {}, '设备身份（填入后保存）'),
				warn ? E('div', { class: 'alert-message warning', style: 'margin-bottom:10px' }, warn) : '',
				E('div', { class: 'cbi-value' }, [
					E('label', { class: 'cbi-value-title' }, 'DevToken'),
					E('div', { class: 'cbi-value-field' }, [
						tokenInput,
						E('div', { class: 'cbi-value-description' }, '对应 /etc/config/cloudsim 的 option devtoken')
					])
				]),
				E('div', { class: 'cbi-value' }, [
					E('label', { class: 'cbi-value-title' }, 'DevID'),
					E('div', { class: 'cbi-value-field' }, [
						idInput,
						E('div', { class: 'cbi-value-description' }, '对应 /etc/config/cloudsim 的 option devid')
					])
				]),
				E('div', { class: 'cbi-value' }, [
					E('label', { class: 'cbi-value-title' }, ''),
					E('div', { class: 'cbi-value-field' }, [
						E('button', {
							class: 'cbi-button cbi-button-save',
							click: function() { saveConfig(); }
						}, '保存并重启 CloudSim')
					])
				])
			]),

			E('div', { class: 'cbi-section' }, [
				E('h3', {}, '当前设备信息（自动读取，不改动）'),
				E('table', { class: 'table' }, [
					infoRow('MAC', mac),
					infoRow('LOID', loid),
					infoRow('型号', model),
					infoRow('硬件版本', hwver),
					infoRow('软件版本', fwver),
					infoRow('LAN IP', lanip),
					infoRow('SN', sn),
					infoRow('OUI', oui)
				])
			]),

			E('div', { class: 'cbi-section' }, [
				E('h3', {}, '运行日志（/tmp/cloudsim.log）'),
				logPre,
				E('div', { style: 'margin-top:8px' }, [
					E('button', {
						class: 'cbi-button cbi-button-action',
						click: function() { refreshLog(); }
					}, '刷新日志')
				])
			])
		]);
	}
});
