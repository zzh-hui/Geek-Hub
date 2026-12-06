/* ============================================================
 * HL5 自研 PPTX 渲染引擎 · pptx-engine.js
 * 纯前端解析 .pptx（zip+XML），把幻灯片直接绘制到 Canvas：
 * 背景 / 纯色与渐变填充 / 图片 / 基本形状 / 连接线 / 表格 /
 * 文字（字号·加粗·斜体·颜色·字体·对齐·换行·项目符号·层级缩进）
 * 不上传任何数据，全部在浏览器本地完成。
 * ============================================================ */
window.PPTXEngine = (function () {
    'use strict';

    /* ---------- 基础工具 ---------- */
    function childrenOf(el, local) {
        var out = [];
        if (!el) return out;
        for (var n = el.firstElementChild; n; n = n.nextElementSibling) {
            if (n.localName === local) out.push(n);
        }
        return out;
    }
    function firstDeep(el, local) {
        if (!el) return null;
        var allEls = el.getElementsByTagName('*');
        for (var i = 0; i < allEls.length; i++) if (allEls[i].localName === local) return allEls[i];
        return null;
    }
    function allDeep(el, local) {
        if (!el) return [];
        var allEls = el.getElementsByTagName('*'), out = [];
        for (var i = 0; i < allEls.length; i++) if (allEls[i].localName === local) out.push(allEls[i]);
        return out;
    }
    function attr(el, name) { return el ? el.getAttribute(name) : null; }

    function resolvePath(baseDir, target) {
        if (/^https?:/i.test(target) || target.indexOf('/') === 0) return target;
        var parts = (baseDir + '/' + target).split('/'), out = [];
        for (var i = 0; i < parts.length; i++) {
            var p = parts[i];
            if (p === '' || p === '.') continue;
            if (p === '..') out.pop(); else out.push(p);
        }
        return out.join('/');
    }

    function dirOf(path) { var i = path.lastIndexOf('/'); return i < 0 ? '' : path.slice(0, i); }

    /* ---------- 颜色解析 ---------- */
    var PRST_COLORS = {
        black: '#000000', white: '#FFFFFF', red: '#FF0000', green: '#008000', blue: '#0000FF',
        yellow: '#FFFF00', cyan: '#00FFFF', magenta: '#FF00FF', gray: '#808080', ltGray: '#C0C0C0',
        dkGray: '#404040', orange: '#FFA500', brown: '#A52A2A', dkRed: '#8B0000', dkGreen: '#006400',
        dkBlue: '#00008B', ltBlue: '#ADD8E6', ltGreen: '#90EE90', ltYellow: '#FFFFE0', ltRed: '#FFB6C1'
    };

    function rgbToHsl(r, g, b) {
        r /= 255; g /= 255; b /= 255;
        var max = Math.max(r, g, b), min = Math.min(r, g, b), h, s, l = (max + min) / 2;
        if (max === min) { h = s = 0; }
        else {
            var d = max - min;
            s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
            if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
            else if (max === g) h = (b - r) / d + 2;
            else h = (r - g) / d + 4;
            h /= 6;
        }
        return [h, s, l];
    }
    function hslToRgb(h, s, l) {
        function f(n) {
            var k = (n + h * 12) % 12;
            return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
        }
        return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255)];
    }
    function hexToRgb(hex) {
        hex = hex.replace('#', '');
        return [parseInt(hex.slice(0, 2), 16) || 0, parseInt(hex.slice(2, 4), 16) || 0, parseInt(hex.slice(4, 6), 16) || 0];
    }
    function rgbToHex(r, g, b) {
        function h(x) { return ('0' + Math.max(0, Math.min(255, Math.round(x))).toString(16)).slice(-2); }
        return '#' + h(r) + h(g) + h(b);
    }

    // 对颜色节点应用 lumMod / lumOff / alpha 等修饰
    function applyColorMods(node, col) {
        var mods = childrenOf(node, 'lumMod')[0];
        var offs = childrenOf(node, 'lumOff')[0];
        var alphaEl = childrenOf(node, 'alpha')[0];
        var rgb = hexToRgb(col.color);
        var hsl = rgbToHsl(rgb[0], rgb[1], rgb[2]);
        if (mods) {
            var m = (+attr(mods, 'val') || 100000) / 100000;
            hsl[2] = hsl[2] * m;
        }
        if (offs) {
            var o = (+attr(offs, 'val') || 0) / 100000;
            hsl[2] = hsl[2] + o;
        }
        hsl[2] = Math.max(0, Math.min(1, hsl[2]));
        var back = hslToRgb(hsl[0], hsl[1], hsl[2]);
        col.color = rgbToHex(back[0], back[1], back[2]);
        if (alphaEl) col.alpha = Math.max(0, Math.min(1, (+attr(alphaEl, 'val') || 100000) / 100000));
        return col;
    }

    // el 为 a:solidFill / a:gradFill 的 gs 等包含颜色子节点的容器
    function pickColor(el, theme) {
        if (!el) return null;
        var kids = el.children;
        for (var i = 0; i < kids.length; i++) {
            var n = kids[i], ln = n.localName, hex = null;
            if (ln === 'srgbClr') hex = '#' + (attr(n, 'val') || '000000');
            else if (ln === 'sysClr') hex = '#' + (attr(n, 'lastClr') || (attr(n, 'val') === 'window' ? 'FFFFFF' : '000000'));
            else if (ln === 'schemeClr') {
                var key = attr(n, 'val');
                hex = (theme && theme[key]) || '#000000';
                if (key === 'phClr') hex = '#000000';
            }
            else if (ln === 'prstClr') hex = PRST_COLORS[attr(n, 'val')] || '#000000';
            else continue;
            return applyColorMods(n, { color: hex, alpha: 1 });
        }
        return null;
    }

    function cssColor(col) {
        if (!col) return null;
        if (col.alpha >= 1) return col.color;
        var rgb = hexToRgb(col.color);
        return 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + col.alpha + ')';
    }

    /* ---------- 主题色 ---------- */
    function parseTheme(xml) {
        try {
            var doc = new DOMParser().parseFromString(xml, 'text/xml');
            var scheme = firstDeep(doc.documentElement, 'clrScheme');
            if (!scheme) return {};
            var map = {};
            var names = ['dk1', 'lt1', 'dk2', 'lt2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6', 'hlink', 'folHlink'];
            for (var i = 0; i < names.length; i++) {
                var slot = childrenOf(scheme, names[i])[0];
                if (!slot) continue;
                var col = pickColor(slot, null);
                if (col) map[names[i]] = col.color;
            }
            // PowerPoint 里 tx1/tx2/bg1/bg2 是别名
            map.tx1 = map.dk1; map.tx2 = map.dk2; map.bg1 = map.lt1; map.bg2 = map.lt2;
            return map;
        } catch (e) { return {}; }
    }

    /* ---------- 关系文件 (.rels) ---------- */
    function parseRels(xml, baseDir) {
        var map = {};
        try {
            var doc = new DOMParser().parseFromString(xml, 'text/xml');
            var rels = allDeep(doc.documentElement, 'Relationship');
            for (var i = 0; i < rels.length; i++) {
                var id = attr(rels[i], 'Id');
                var target = attr(rels[i], 'Target');
                if (!id || !target) continue;
                var external = attr(rels[i], 'TargetMode') === 'External';
                map[id] = { target: external ? target : resolvePath(baseDir, target), external: external };
            }
        } catch (e) {}
        return map;
    }

    /* ---------- 填充解析 ---------- */
    function parseFill(spPr, theme) {
        if (!spPr) return null;
        var kids = spPr.children;
        for (var i = 0; i < kids.length; i++) {
            var n = kids[i], ln = n.localName;
            if (ln === 'noFill') return null;
            if (ln === 'solidFill') return { type: 'solid', color: pickColor(n, theme) };
            if (ln === 'gradFill') {
                var stops = allDeep(n, 'gs');
                if (!stops.length) continue;
                stops.sort(function (a, b) { return (+attr(a, 'pos') || 0) - (+attr(b, 'pos') || 0); });
                var first = pickColor(stops[0], theme), last = pickColor(stops[stops.length - 1], theme);
                var lin = firstDeep(n, 'lin');
                var ang = lin ? (+attr(lin, 'ang') || 5400000) : 5400000;
                return { type: 'gradient', from: first, to: last, angle: ang / 60000 };
            }
            if (ln === 'blipFill') return { type: 'blip', embed: attr(firstDeep(n, 'blip'), 'r:embed') || attr(firstDeep(n, 'blip'), 'embed') };            if (ln === 'grpFill') return { type: 'solid', color: { color: '#FFFFFF', alpha: 0 } };
            if (ln === 'pattFill') return { type: 'solid', color: pickColor(n, theme) || { color: '#CCCCCC', alpha: 1 } };
        }
        return null;
    }

    function parseLine(spPr, theme) {
        var ln = null, kids = spPr ? spPr.children : [];
        for (var i = 0; i < kids.length; i++) if (kids[i].localName === 'ln') { ln = kids[i]; break; }
        if (!ln) return null;
        if (childrenOf(ln, 'noFill')[0]) return null;
        var col = pickColor(ln, theme);
        if (!col) return null;
        var wEmu = +attr(ln, 'w') || 12700;
        return { color: col, widthEmu: wEmu, dash: !!firstDeep(ln, 'prstDash') };
    }

    /* ---------- 文本解析 ---------- */
    function parseParas(txBody, theme) {
        var paras = [];
        if (!txBody) return paras;
        var ps = childrenOf(txBody, 'p');
        for (var i = 0; i < ps.length; i++) {
            var p = ps[i];
            var pPr = childrenOf(p, 'pPr')[0];
            var para = {
                algn: attr(pPr, 'algn') || null, // null 时由占位符继承或默认左对齐
                level: Math.max(0, +attr(pPr, 'lvl') || 0),
                bullet: null, runs: [], defRPr: null
            };
            if (pPr) {
                var buChar = childrenOf(pPr, 'buChar')[0];
                var buAuto = childrenOf(pPr, 'buAutoNum')[0];
                var buNone = childrenOf(pPr, 'buNone')[0];
                if (buChar) para.bullet = { type: 'char', ch: attr(buChar, 'char') || '•' };
                else if (buAuto) para.bullet = { type: 'num', ch: '' };
                else if (!buNone) para.bullet = null;
                var defR = childrenOf(pPr, 'defRPr')[0];
                if (defR) para.defRPr = parseRunProps(defR, theme);
            }
            var kids = p.children;
            for (var k = 0; k < kids.length; k++) {
                var node = kids[k], nln = node.localName;
                if (nln === 'br') { para.runs.push({ br: true }); continue; }
                var txtEl = null, rPrEl = null;
                if (nln === 'r') { txtEl = childrenOf(node, 't')[0]; rPrEl = childrenOf(node, 'rPr')[0]; }
                else if (nln === 'fld') { txtEl = childrenOf(node, 't')[0]; rPrEl = childrenOf(node, 'rPr')[0]; }
                else continue;
                var text = txtEl ? txtEl.textContent : '';
                var run = parseRunProps(rPrEl, theme);
                run.text = text;
                para.runs.push(run);
            }
            if (!para.runs.length) para.runs.push({ text: '', sz: null, color: null, b: false, i: false, font: null });
            paras.push(para);
        }
        return paras;
    }

    function parseRunProps(rPr, theme) {
        var run = { sz: null, color: null, b: false, i: false, font: null };
        if (!rPr) return run;
        run.sz = attr(rPr, 'sz') ? (+attr(rPr, 'sz')) / 100 : null;
        run.b = attr(rPr, 'b') === '1';
        run.i = attr(rPr, 'i') === '1';
        var fill = null, kids = rPr.children;
        for (var i = 0; i < kids.length; i++) if (kids[i].localName === 'solidFill') { fill = kids[i]; break; }
        if (fill) {
            var col = pickColor(fill, theme);
            if (col) run.color = col.color;
        }
        var latin = childrenOf(rPr, 'latin')[0] || childrenOf(rPr, 'ea')[0];
        if (latin) run.font = attr(latin, 'typeface');
        return run;
    }

    /* ---------- 形状几何 ---------- */
    function parseXfrm(parent) {
        var xfrm = firstDeep(parent, 'xfrm'); // 可能是 a:xfrm 或 p:xfrm
        if (!xfrm) return null;
        var off = childrenOf(xfrm, 'off')[0], ext = childrenOf(xfrm, 'ext')[0];
        return {
            x: +attr(off, 'x') || 0,
            y: +attr(off, 'y') || 0,
            w: +attr(ext, 'cx') || 0,
            h: +attr(ext, 'cy') || 0,
            rot: (+attr(xfrm, 'rot') || 0) / 60000,
            flipH: attr(xfrm, 'flipH') === '1',
            flipV: attr(xfrm, 'flipV') === '1'
        };
    }

    // 占位符信息（type / idx）
    function getPhInfo(sp) {
        var nvSpPr = childrenOf(sp, 'nvSpPr')[0];
        var nvPr = nvSpPr ? childrenOf(nvSpPr, 'nvPr')[0] : null;
        var ph = nvPr ? childrenOf(nvPr, 'ph')[0] : null;
        if (!ph) return null;
        return { type: attr(ph, 'type') || 'body', idx: attr(ph, 'idx') || '' };
    }

    // 在版式/母版里找匹配的占位符（先按 idx，再按 type；subTitle/ctrTitle 映射到 body/title）
    function findPhMatch(doc, phInfo) {
        if (!doc || !phInfo) return null;
        var aliases = { subTitle: 'body', ctrTitle: 'title' };
        var wantType = aliases[phInfo.type] || phInfo.type;
        var wantIdx = phInfo.idx && phInfo.idx !== '0' ? phInfo.idx : '';
        var sps = allDeep(doc.documentElement, 'sp');
        var byType = null;
        for (var i = 0; i < sps.length; i++) {
            var ph = getPhInfo(sps[i]);
            if (!ph) continue;
            var idx = ph.idx && ph.idx !== '0' ? ph.idx : '';
            if (wantIdx && idx === wantIdx) return sps[i];
            var t = aliases[ph.type] || ph.type;
            if (t === wantType && !byType) byType = sps[i];
        }
        return byType;
    }

    // 从版式/母版占位符继承：坐标、默认字号、默认颜色、对齐、锚点
    function inheritPlaceholder(lm, phInfo, theme) {
        var out = { xfrm: null, basePt: null, baseColor: null, algn: null, anchor: null };
        if (!lm) return out;
        var layoutMatch = findPhMatch(lm.layoutDoc, phInfo);
        var masterMatch = findPhMatch(lm.masterDoc, phInfo);
        // 坐标：版式没有就继续向母版要
        if (layoutMatch) out.xfrm = parseXfrm(layoutMatch);
        if (!out.xfrm && masterMatch) out.xfrm = parseXfrm(masterMatch);
        // 样式优先读版式占位符；版式没有该占位符时读母版
        var match = layoutMatch || masterMatch;
        if (!match) return out;
        // 版式占位符的 lstStyle（lvl1pPr）
        var ls = firstDeep(match, 'lstStyle');
        if (ls) {
            var lvl1 = childrenOf(ls, 'lvl1pPr')[0];
            if (lvl1) {
                out.algn = attr(lvl1, 'algn') || null;
                var defR = childrenOf(lvl1, 'defRPr')[0];
                if (defR) {
                    if (attr(defR, 'sz')) out.basePt = (+attr(defR, 'sz')) / 100;
                    var sf = childrenOf(defR, 'solidFill')[0];
                    if (sf) { var c = pickColor(sf, theme); if (c) out.baseColor = c.color; }
                }
            }
        }
        var bodyPr = firstDeep(match, 'bodyPr');
        if (bodyPr) out.anchor = attr(bodyPr, 'anchor') || null;
        // 母版 txStyles 兜底（titleStyle / bodyStyle）
        if (out.basePt === null && lm.masterDoc) {
            var styleName = (phInfo.type === 'title' || phInfo.type === 'ctrTitle') ? 'titleStyle' : 'bodyStyle';
            var ts = firstDeep(lm.masterDoc.documentElement, styleName);
            if (ts) {
                var lvl1m = childrenOf(ts, 'lvl1pPr')[0];
                var defRm = lvl1m ? childrenOf(lvl1m, 'defRPr')[0] : null;
                if (defRm && attr(defRm, 'sz')) out.basePt = (+attr(defRm, 'sz')) / 100;
            }
        }
        return out;
    }

    function parseShape(node, theme, lm) {
        var spPr = childrenOf(node, 'spPr')[0];
        var xfrm = spPr ? parseXfrm(spPr) : null;
        var phInfo = getPhInfo(node);
        var inh = null;
        if (!xfrm && phInfo) {
            inh = inheritPlaceholder(lm, phInfo, theme);
            if (inh.xfrm) xfrm = inh.xfrm;
        }
        var geomEl = spPr ? childrenOf(spPr, 'prstGeom')[0] : null;
        var geom = attr(geomEl, 'prst') || 'rect';
        var txBody = childrenOf(node, 'txBody')[0];
        var bodyPr = childrenOf(txBody, 'bodyPr')[0];
        var autofit = firstDeep(txBody, 'normAutofit');
        var basePt = (inh && inh.basePt) || null;
        var text = {
            paras: parseParas(txBody, theme),
            anchor: (attr(bodyPr, 'anchor') || (inh && inh.anchor) || 't'),
            fontScale: autofit ? (+attr(autofit, 'fontScale') || 100) / 100 : 1,
            wrap: attr(bodyPr, 'wrap') !== 'none',
            basePt: basePt,
            baseColor: inh ? inh.baseColor : null,
            defAlgn: inh ? inh.algn : null
        };
        // adj 圆角参数
        var adj = geomEl ? firstDeep(geomEl, 'adj') : null;
        var item = {
            kind: 'shape',
            x: xfrm ? xfrm.x : 0, y: xfrm ? xfrm.y : 0,
            w: xfrm ? xfrm.w : 0, h: xfrm ? xfrm.h : 0,
            rot: xfrm ? xfrm.rot : 0, flipH: xfrm ? xfrm.flipH : false, flipV: xfrm ? xfrm.flipV : false,
            geom: geom,
            fill: parseFill(spPr, theme),
            line: parseLine(spPr, theme),
            text: text
        };
        item.adj = adj ? (+attr(adj, 'fmla') || 0) : null;
        return item;
    }

    function parsePic(node, theme, rels) {
        var spPr = childrenOf(node, 'spPr')[0];
        var xfrm = spPr ? parseXfrm(spPr) : null;
        var blip = firstDeep(node, 'blip');
        var rid = attr(blip, 'r:embed') || attr(blip, 'embed');
        var mediaPath = (rid && rels[rid] && !rels[rid].external) ? rels[rid].target : null;
        var srcRect = firstDeep(node, 'srcRect');
        var crop = null;
        if (srcRect) {
            crop = {
                l: (+attr(srcRect, 'l') || 0) / 100000, t: (+attr(srcRect, 't') || 0) / 100000,
                r: (+attr(srcRect, 'r') || 0) / 100000, b: (+attr(srcRect, 'b') || 0) / 100000
            };
        }
        return {
            kind: 'image',
            x: xfrm ? xfrm.x : 0, y: xfrm ? xfrm.y : 0,
            w: xfrm ? xfrm.w : 0, h: xfrm ? xfrm.h : 0,
            rot: xfrm ? xfrm.rot : 0,
            img: null,
            unsupported: false,
            crop: crop,
            _mediaPath: mediaPath
        };
    }

    function parseTable(node, theme) {
        var tbl = firstDeep(node, 'tbl');
        if (!tbl) return null;
        var xfrm = parseXfrm(node);
        var cols = childrenOf(firstDeep(tbl, 'tblGrid') || tbl, 'gridCol').map(function (c) { return +attr(c, 'w') || 0; });
        var rows = [];
        var trs = childrenOf(tbl, 'tr');
        for (var i = 0; i < trs.length; i++) {
            var cells = [];
            var tcs = childrenOf(trs[i], 'tc');
            for (var j = 0; j < tcs.length; j++) {
                var tcPr = childrenOf(tcs[j], 'tcPr')[0];
                cells.push({
                    text: { paras: parseParas(childrenOf(tcs[j], 'txBody')[0], theme), anchor: attr(tcPr, 'anchor') || 't', fontScale: 1, wrap: true },
                    fill: parseFill(tcPr, theme),
                    span: (+attr(tcs[j], 'gridSpan') || 1)
                });
            }
            rows.push({ h: +attr(trs[i], 'h') || 0, cells: cells });
        }
        return {
            kind: 'table',
            x: xfrm ? xfrm.x : 0, y: xfrm ? xfrm.y : 0,
            w: xfrm ? xfrm.w : cols.reduce(function (a, b) { return a + b; }, 0),
            h: xfrm ? xfrm.h : rows.reduce(function (a, r) { return a + r.h; }, 0),
            cols: cols, rows: rows
        };
    }

    function parseCxn(node, theme) {
        var spPr = childrenOf(node, 'spPr')[0];
        var xfrm = spPr ? parseXfrm(spPr) : null;
        return {
            kind: 'connector',
            x: xfrm ? xfrm.x : 0, y: xfrm ? xfrm.y : 0,
            w: xfrm ? xfrm.w : 0, h: xfrm ? xfrm.h : 0,
            flipH: xfrm ? xfrm.flipH : false, flipV: xfrm ? xfrm.flipV : false,
            line: parseLine(spPr, theme) || { color: { color: '#000000', alpha: 1 }, widthEmu: 12700 }
        };
    }

    // 组合形状：递归展开，子元素坐标按 chOff/chExt 映射到组坐标
    function parseGroup(node, theme, rels, lm) {
        var spPr = childrenOf(node, 'grpSpPr')[0];
        var xfrm = spPr ? parseXfrm(spPr) : null;
        if (!xfrm) return [];
        var chOff = childrenOf(xfrm, 'chOff')[0] || { getAttribute: function () { return '0'; } };
        var chExt = childrenOf(xfrm, 'chExt')[0];
        var chOffX = +attr(chOff, 'x') || 0, chOffY = +attr(chOff, 'y') || 0;
        var chW = (+attr(chExt, 'cx')) || xfrm.w || 1, chH = (+attr(chExt, 'cy')) || xfrm.h || 1;
        var sx = xfrm.w / chW, sy = xfrm.h / chH;
        var out = [];
        var kids = node.children;
        for (var i = 0; i < kids.length; i++) {
            var n = kids[i], ln = n.localName, inner = null;
            if (ln === 'sp') inner = [parseShape(n, theme, lm)];
            else if (ln === 'pic') inner = [parsePic(n, theme, rels)];
            else if (ln === 'graphicFrame') inner = [parseTable(n, theme)].filter(Boolean);
            else if (ln === 'cxnSp') inner = [parseCxn(n, theme)];
            else if (ln === 'grpSp') inner = parseGroup(n, theme, rels, lm);
            if (!inner) continue;
            for (var j = 0; j < inner.length; j++) {
                var it = inner[j];
                it.x = xfrm.x + (it.x - chOffX) * sx;
                it.y = xfrm.y + (it.y - chOffY) * sy;
                it.w *= sx; it.h *= sy;
                out.push(it);
            }
        }
        return out;
    }

    /* ---------- 背景 ---------- */
    function parseBg(rootEl, theme, rels) {
        var bg = firstDeep(rootEl, 'bg');
        if (!bg) return null;
        var bgPr = childrenOf(bg, 'bgPr')[0];
        var bgRef = childrenOf(bg, 'bgRef')[0];
        if (bgPr) {
            var fill = parseFill(bgPr, theme);
            if (fill && fill.type === 'blip') {
                var bgPath = fill.embed && rels[fill.embed] && !rels[fill.embed].external ? rels[fill.embed].target : null;
                return { type: 'image', img: null, _mediaPath: bgPath };
            }
            if (fill) return { type: 'color', fill: fill };
        }
        if (bgRef) {
            var col = pickColor(bgRef, theme);
            if (col) return { type: 'color', fill: { type: 'solid', color: col } };
        }
        return null;
    }

    /* ---------- 绘制 ---------- */
    function pxRect(it, s, ox, oy) {
        return { x: ox + it.x * s, y: oy + it.y * s, w: it.w * s, h: it.h * s };
    }

    function fontString(run, para, basePt, s, scale) {
        var pt = (run && run.sz) || (para && para.defRPr && para.defRPr.sz) || basePt;
        var px = pt * (scale || 1) * 12700 * s; // 1pt = 12700 EMU，统一用 EMU→px 比例
        var fam = (run && run.font) || 'Microsoft YaHei';
        return ((run && run.i) ? 'italic ' : '') + ((run && run.b) ? 'bold ' : '') + px + 'px "' + fam + '", "Microsoft YaHei", "PingFang SC", sans-serif';
    }

    // 把文本按盒宽折行，返回行数组（行高与字号均为像素）
    function layoutText(c, textItem, boxW, boxH, s, basePt, insets) {
        var scale = textItem.fontScale || 1;
        var pxPerPt = 12700 * s;
        var lines = [];
        var paras = textItem.paras || [];
        for (var pi = 0; pi < paras.length; pi++) {
            var para = paras[pi];
            var lineAlgn = para.algn || textItem.defAlgn || 'l';
            var indent = para.level * 18 * pxPerPt * scale; // 层级缩进
            var bullet = para.bullet ? (para.bullet.ch || '•') : null;
            var maxW = boxW - insets.l - insets.r - indent;
            if (maxW < 10) maxW = 10;
            // 段落展开为 run 分段（br 分行）
            var segs = [];
            for (var ri = 0; ri < para.runs.length; ri++) {
                var run = para.runs[ri];
                if (run.br) { segs.push({ br: true, run: run }); continue; }
                if (run.text) segs.push({ run: run, text: run.text });
            }
            if (!segs.length) segs.push({ run: { text: '', sz: null, b: false, i: false, font: null, color: null }, text: '' });
            // 当前物理行
            var curLine = { runs: [], width: 0, algn: lineAlgn, indent: indent, bullet: bullet, size: 0 };
            for (var si = 0; si < segs.length; si++) {
                var seg = segs[si];
                if (seg.br) {
                    lines.push(curLine);
                    curLine = { runs: [], width: 0, algn: lineAlgn, indent: indent, bullet: null, size: 0 };
                    continue;
                }
                var run = seg.run;
                c.font = fontString(run, para, basePt, s, scale);
                var szPx = ((run.sz || (para.defRPr && para.defRPr.sz) || basePt) * scale) * pxPerPt;
                var chars = seg.text.split('');
                var buf = '';
                var bufW = 0;
                for (var ci = 0; ci < chars.length; ci++) {
                    var ch = chars[ci];
                    var chW = c.measureText(buf + ch).width;
                    if (buf && chW > maxW) {
                        curLine.runs.push({ text: buf, run: run, w: bufW });
                        curLine.width += bufW;
                        if (szPx > curLine.size) curLine.size = szPx;
                        lines.push(curLine);
                        curLine = { runs: [], width: 0, algn: para.algn, indent: indent, bullet: null, size: 0 };
                        buf = ch; bufW = c.measureText(ch).width;
                    } else {
                        buf += ch; bufW = chW;
                    }
                }
                if (buf) {
                    curLine.runs.push({ text: buf, run: run, w: bufW });
                    curLine.width += bufW;
                    if (szPx > curLine.size) curLine.size = szPx;
                }
            }
            lines.push(curLine);
        }
        return lines;
    }

    function drawTextBlock(c, textItem, box, s, basePt) {
        var paras = textItem.paras;
        if (!paras || !paras.length) return;
        var scale = textItem.fontScale || 1;
        var insets = { l: 91440 * s, r: 91440 * s, t: 45720 * s, b: 45720 * s };
        var innerW = box.w - insets.l - insets.r;
        var innerH = box.h - insets.t - insets.b;
        if (innerW <= 0 || innerH <= 0) return;
        var lines = layoutText(c, textItem, box.w, box.h, s, basePt, insets);
        if (!lines.length) return;
        var lineHFactor = 1.22;
        var defLinePx = basePt * scale * 12700 * s;
        var totalH = 0;
        for (var i = 0; i < lines.length; i++) totalH += (lines[i].size || defLinePx) * lineHFactor;
        var startY = box.y + insets.t;
        if (textItem.anchor === 'ctr') startY = box.y + insets.t + Math.max(0, (innerH - totalH) / 2);
        else if (textItem.anchor === 'b') startY = box.y + box.h - insets.b - totalH;
        var y = startY;
        c.textBaseline = 'alphabetic';
        for (var li = 0; li < lines.length; li++) {
            var line = lines[li];
            var lh = (line.size || defLinePx) * lineHFactor;
            if (lh <= 0.5) lh = defLinePx;
            var x0;
            if (line.algn === 'ctr') x0 = box.x + insets.l + (innerW - line.width) / 2;
            else if (line.algn === 'r') x0 = box.x + box.w - insets.r - line.width;
            else x0 = box.x + insets.l + (line.indent || 0);
            if (line.bullet && line.runs.length) {
                var bulletRun = line.runs[0].run;
                c.font = fontString(bulletRun, null, basePt, s, scale);
                c.fillStyle = bulletRun.color || textItem.baseColor || '#333333';
                c.fillText(line.bullet, box.x + insets.l + (line.indent || 0), y + lh * 0.78);
            }
            var x = x0;
            for (var ri = 0; ri < line.runs.length; ri++) {
                var seg = line.runs[ri];
                c.font = fontString(seg.run, null, basePt, s, scale);
                c.fillStyle = (seg.run && seg.run.color) || textItem.baseColor || '#1a1a1a';
                c.fillText(seg.text, x, y + lh * 0.78);
                x += seg.w;
            }
            y += lh;
        }
    }

    function pathForGeom(c, geom, r, adj) {
        c.beginPath();
        switch (geom) {
            case 'ellipse':
                c.ellipse(r.x + r.w / 2, r.y + r.h / 2, Math.max(0, r.w / 2), Math.max(0, r.h / 2), 0, 0, Math.PI * 2);
                break;
            case 'roundRect': {
                var frac = adj ? (adj / 100000) : 0.16667;
                var rad = Math.min(Math.abs(r.w), Math.abs(r.h)) * Math.min(frac, 0.5);
                if (c.roundRect) c.roundRect(r.x, r.y, r.w, r.h, rad);
                else c.rect(r.x, r.y, r.w, r.h);
                break;
            }
            case 'triangle':
                c.moveTo(r.x + r.w / 2, r.y);
                c.lineTo(r.x + r.w, r.y + r.h);
                c.lineTo(r.x, r.y + r.h);
                c.closePath();
                break;
            case 'line':
                break;
            case 'chevron':
            case 'rightArrow':
            case 'downArrow':
            case 'star5':
            case 'diamond':
                c.moveTo(r.x + r.w / 2, r.y);
                c.lineTo(r.x + r.w, r.y + r.h / 2);
                c.lineTo(r.x + r.w / 2, r.y + r.h);
                c.lineTo(r.x, r.y + r.h / 2);
                c.closePath();
                break;
            default:
                c.rect(r.x, r.y, r.w, r.h);
        }
    }

    function drawFill(c, fill, r, s) {
        if (!fill) return;
        if (fill.type === 'solid') {
            var col = cssColor(fill.color);
            if (!col) return;
            c.fillStyle = col;
            c.fill();
        } else if (fill.type === 'gradient') {
            var rad = fill.angle * Math.PI / 180;
            var cx = r.x + r.w / 2, cy = r.y + r.h / 2;
            var len = Math.max(r.w, r.h) / 2;
            var g = c.createLinearGradient(cx - Math.cos(rad) * len, cy - Math.sin(rad) * len, cx + Math.cos(rad) * len, cy + Math.sin(rad) * len);
            g.addColorStop(0, cssColor(fill.from) || '#FFFFFF');
            g.addColorStop(1, cssColor(fill.to) || '#FFFFFF');
            c.fillStyle = g;
            c.fill();
        }
        void s;
    }

    function drawImageItem(c, it, s, ox, oy) {
        var r = pxRect(it, s, ox, oy);
        if (!it.img) {
            if (it.unsupported || (it.w && it.h)) {
                c.fillStyle = 'rgba(120,120,120,0.35)';
                c.fillRect(r.x, r.y, r.w, r.h);
            }
            return;
        }
        c.save();
        if (it.rot) {
            c.translate(r.x + r.w / 2, r.y + r.h / 2);
            c.rotate(it.rot * Math.PI / 180);
            c.translate(-(r.x + r.w / 2), -(r.y + r.h / 2));
        }
        try {
            if (it.crop) {
                var iw = it.img.naturalWidth || it.img.width, ih = it.img.naturalHeight || it.img.height;
                var sx0 = iw * it.crop.l, sy0 = ih * it.crop.t;
                var sw = iw * (1 - it.crop.l - it.crop.r), sh = ih * (1 - it.crop.t - it.crop.b);
                if (sw > 0 && sh > 0) c.drawImage(it.img, sx0, sy0, sw, sh, r.x, r.y, r.w, r.h);
            } else {
                c.drawImage(it.img, r.x, r.y, r.w, r.h);
            }
        } catch (e) {}
        c.restore();
    }

    function drawShapeItem(c, it, s, ox, oy, basePt) {
        var r = pxRect(it, s, ox, oy);
        c.save();
        if (it.rot) {
            c.translate(r.x + r.w / 2, r.y + r.h / 2);
            c.rotate(it.rot * Math.PI / 180);
            c.translate(-(r.x + r.w / 2), -(r.y + r.h / 2));
        }
        if (it.geom === 'line') {
            if (it.line) {
                c.strokeStyle = cssColor(it.line.color) || '#000';
                c.lineWidth = Math.max(0.5, it.line.widthEmu * s);
                c.beginPath();
                c.moveTo(r.x, r.y);
                c.lineTo(r.x + r.w, r.y + r.h);
                c.stroke();
            }
            c.restore();
            return;
        }
        pathForGeom(c, it.geom, r, it.adj);
        if (it.fill && it.fill.type === 'blip') {
            // 图片填充的形状：先裁剪再画图
            c.save();
            c.clip();
            if (it.fill._img) c.drawImage(it.fill._img, r.x, r.y, r.w, r.h);
            c.restore();
        } else {
            drawFill(c, it.fill, r, s);
        }
        if (it.line) {
            c.strokeStyle = cssColor(it.line.color) || '#000';
            c.lineWidth = Math.max(0.5, it.line.widthEmu * s);
            c.stroke();
        }
        c.restore();
        if (it.text && it.text.paras && it.text.paras.length) {
            drawTextBlock(c, it.text, { x: r.x, y: r.y, w: r.w, h: r.h }, s, it.text.basePt || 18);
        }
    }

    function drawConnectorItem(c, it, s, ox, oy) {
        var r = pxRect(it, s, ox, oy);
        c.save();
        c.strokeStyle = cssColor(it.line.color) || '#000';
        c.lineWidth = Math.max(0.5, it.line.widthEmu * s);
        c.beginPath();
        var x1 = it.flipH ? r.x + r.w : r.x;
        var y1 = it.flipV ? r.y + r.h : r.y;
        var x2 = it.flipH ? r.x : r.x + r.w;
        var y2 = it.flipV ? r.y : r.y + r.h;
        c.moveTo(x1, y1);
        c.lineTo(x2, y2);
        c.stroke();
        c.restore();
    }

    function drawTableItem(c, it, s, ox, oy, basePt) {
        var r = pxRect(it, s, ox, oy);
        var totalW = it.cols.reduce(function (a, b) { return a + b; }, 0) || 1;
        var totalH = it.rows.reduce(function (a, row) { return a + row.h; }, 0) || 1;
        var x = r.x, y = r.y;
        // 行高按比例填满表格区域
        var yCur = y;
        for (var ri = 0; ri < it.rows.length; ri++) {
            var row = it.rows[ri];
            var rowH = row.h / totalH * r.h;
            var xCur = x;
            for (var ci = 0; ci < row.cells.length; ci++) {
                var cell = row.cells[ci];
                var colSpan = Math.max(1, cell.span);
                var cellW = 0;
                for (var k = 0; k < colSpan && (ci + k) < it.cols.length; k++) cellW += it.cols[ci + k];
                cellW = cellW / totalW * r.w;
                c.fillStyle = cell.fill ? (cssColor(cell.fill.color) || '#FFFFFF') : '#FFFFFF';
                c.fillRect(xCur, yCur, cellW, rowH);
                c.strokeStyle = '#BBBBBB';
                c.lineWidth = Math.max(0.5, 1 * s);
                c.strokeRect(xCur, yCur, cellW, rowH);
                if (cell.text.paras && cell.text.paras.length) {
                    drawTextBlock(c, cell.text, { x: xCur, y: yCur, w: cellW, h: rowH }, s, 14);
                }
                xCur += cellW;
                ci += colSpan - 1;
            }
            yCur += rowH;
        }
        void basePt;
    }

    function drawSlide(deck, index, c, dx, dy, dw, dh) {
        var slide = deck.slides[index];
        if (!slide) return;
        var s = Math.min(dw / deck.width, dh / deck.height);
        var ox = dx + (dw - deck.width * s) / 2;
        var oy = dy + (dh - deck.height * s) / 2;
        var basePt = 18;
        // 背景
        if (slide.bg && slide.bg.type === 'color') {
            var rr = { x: ox, y: oy, w: deck.width * s, h: deck.height * s };
            c.save();
            c.beginPath();
            c.rect(rr.x, rr.y, rr.w, rr.h);
            if (slide.bg.fill && slide.bg.fill.type === 'blip') {
                if (slide.bg.fill._img) { c.clip(); c.drawImage(slide.bg.fill._img, rr.x, rr.y, rr.w, rr.h); }
                else { c.fillStyle = '#FFFFFF'; c.fill(); }
            } else {
                drawFill(c, slide.bg.fill, rr, s);
            }
            c.restore();
        } else {
            c.fillStyle = slide.bg && slide.bg.type === 'image' && slide.bg.img ? '#FFFFFF' : '#FFFFFF';
            c.fillRect(ox, oy, deck.width * s, deck.height * s);
            if (slide.bg && slide.bg.type === 'image' && slide.bg.img) {
                c.drawImage(slide.bg.img, ox, oy, deck.width * s, deck.height * s);
            }
        }
        // 内容（XML 顺序即 z 序）
        var items = slide.items || [];
        for (var i = 0; i < items.length; i++) {
            var it = items[i];
            try {
                if (it.kind === 'shape') drawShapeItem(c, it, s, ox, oy, basePt);
                else if (it.kind === 'image') drawImageItem(c, it, s, ox, oy);
                else if (it.kind === 'table') drawTableItem(c, it, s, ox, oy, basePt);
                else if (it.kind === 'connector') drawConnectorItem(c, it, s, ox, oy);
            } catch (e) { /* 单个形状失败不影响整页 */ }
        }
    }

    /* ---------- 主入口：解析 ---------- */
    function readText(zip, path) {
        var f = zip.file(path);
        if (!f) return Promise.resolve(null);
        return f.async('string');
    }
    function readBlob(zip, path) {
        var f = zip.file(path);
        if (!f) return Promise.resolve(null);
        return f.async('blob');
    }

    // 部分 iOS/Safari 对 Blob Object URL 的画布绘制不稳定，统一转 Data URL 并等待解码
    function decodeMediaImage(blob, path) {
        return new Promise(function (resolve) {
            var reader = new FileReader();
            reader.onerror = function () { resolve({ path: path, img: null, unsupported: true }); };
            reader.onload = function () {
                var img = new Image();
                var settled = false;
                var finish = function (ok) {
                    if (settled) return;
                    settled = true;
                    if (!ok) console.warn('[PPTX] 图片解码失败:', path);
                    resolve({ path: path, img: ok ? img : null, unsupported: !ok });
                };
                img.onload = function () {
                    if (typeof img.decode === 'function') img.decode().then(function () { finish(true); }).catch(function () { finish(true); });
                    else finish(true);
                };
                img.onerror = function () { finish(false); };
                img.src = String(reader.result);
            };
            reader.readAsDataURL(blob);
        });
    }

    function parse(buffer) {
        if (!window.JSZip) return Promise.reject(new Error('JSZip 未加载'));
        return JSZip.loadAsync(buffer).then(function (zip) {
            var files = Object.keys(zip.files);
            // 演示文稿主题
            var themePath = files.filter(function (f) { return /^ppt\/theme\/theme\d+\.xml$/i.test(f); })[0];
            var themeP = themePath ? readText(zip, themePath).then(parseTheme) : Promise.resolve({});
            return themeP.then(function (theme) {
                return readText(zip, 'ppt/presentation.xml').then(function (presXml) {
                    if (!presXml) throw new Error('不是有效的 .pptx 文件（缺少 presentation.xml）');
                    var doc = new DOMParser().parseFromString(presXml, 'text/xml');
                    var sldSz = firstDeep(doc.documentElement, 'sldSz');
                    var deck = {
                        width: +attr(sldSz, 'cx') || 12192000,
                        height: +attr(sldSz, 'cy') || 6858000,
                        slides: [], count: 0
                    };
                    var presRelsXml = null;
                    return readText(zip, 'ppt/_rels/presentation.xml.rels').then(function (x) {
                        presRelsXml = x || '';
                        // rels 里的 Target 相对的是源部件（ppt/presentation.xml）所在目录，而不是 _rels 目录
                        var rels = parseRels(presRelsXml, 'ppt');
                        var sldIds = allDeep(doc.documentElement, 'sldId');
                        var slidePaths = [];
                        for (var i = 0; i < sldIds.length; i++) {
                            var rid = attr(sldIds[i], 'r:id') || attr(sldIds[i], 'id');
                            var rel = rid && rels[rid];
                            if (rel && !rel.external && /slide\d*\.xml$/i.test(rel.target)) slidePaths.push(rel.target);
                        }
                        if (!slidePaths.length) throw new Error('没找到幻灯片');
                        // 逐页解析
                        var chain = Promise.resolve();
                        slidePaths.forEach(function (sp) {
                            chain = chain.then(function () {
                                return parseOneSlide(zip, sp, theme);
                            }).then(function (slide) { deck.slides.push(slide); });
                        });
                        return chain.then(function () {
                            deck.count = deck.slides.length;
                            // 预载所有媒体图片
                            var imgJobs = [];
                            files.forEach(function (path) {
                                if (!/^ppt\/media\//i.test(path)) return;
                                if (/\.(png|jpe?g|gif|bmp|webp|svg)$/i.test(path)) {
                                    imgJobs.push(readBlob(zip, path).then(function (blob) {
                                        return blob ? decodeMediaImage(blob, path) : { path: path, img: null, unsupported: true };
                                    }).catch(function () { return { path: path, img: null, unsupported: true }; }));
                                } else {
                                    // emf/wmf 等浏览器不支持的格式：登记为占位
                                    imgJobs.push(Promise.resolve({ path: path, img: null, unsupported: true }));
                                }
                            });
                            return Promise.all(imgJobs).then(function (loaded) {
                                var media = {};
                                loaded.forEach(function (m) { media[m.path] = m; });
                                // 把媒体图片挂到各形状上
                                deck.slides.forEach(function (slide) {
                                    slide.items.forEach(function (it) {
                                        if (it.kind === 'image' && it._mediaPath) {
                                            var m = media[it._mediaPath];
                                            it.img = m ? m.img : null;
                                            it.unsupported = m ? m.unsupported : false;
                                        }
                                        if (it.fill && it.fill.type === 'blip' && it.fill._mediaPath) {
                                            var m2 = media[it.fill._mediaPath];
                                            it.fill._img = m2 ? m2.img : null;
                                        }
                                    });
                                    if (slide.bg && slide.bg.type === 'image' && slide.bg._mediaPath) {
                                        var m3 = media[slide.bg._mediaPath];
                                        slide.bg.img = m3 ? m3.img : null;
                                    }
                                });
                                return deck;
                            });
                        });
                    });
                });
            });
        });
    }

    // 单页解析：背景取 本页→版式→母版；占位符坐标/字号同样从版式/母版继承
    function parseOneSlide(zip, slidePath, theme) {
        return readText(zip, slidePath).then(function (xml) {
            if (!xml) return { bg: null, items: [] };
            var doc = new DOMParser().parseFromString(xml, 'text/xml');
            var root = doc.documentElement;
            var baseDir = dirOf(slidePath);
            var relsPath = baseDir + '/_rels/' + slidePath.split('/').pop() + '.rels';
            return readText(zip, relsPath).then(function (relsXml) {
                var rels = parseRels(relsXml || '', baseDir);
                return resolveLayoutMaster(zip, rels).then(function (lm) {
                    // 背景：本页 → 版式 → 母版
                    var bg = parseBg(root, theme, rels)
                        || (lm.layoutDoc ? parseBg(lm.layoutDoc.documentElement, theme, lm.layoutRels || {}) : null)
                        || (lm.masterDoc ? parseBg(lm.masterDoc.documentElement, theme, lm.masterRels || {}) : null)
                        || { type: 'color', fill: { type: 'solid', color: { color: '#FFFFFF', alpha: 1 } } };
                    var spTree = firstDeep(root, 'spTree');
                    var items = [];
                    if (spTree) {
                        var kids = spTree.children;
                        for (var i = 0; i < kids.length; i++) {
                            var n = kids[i], ln = n.localName;
                            try {
                                if (ln === 'sp') items.push(parseShape(n, theme, lm));
                                else if (ln === 'pic') items.push(parsePic(n, theme, rels));
                                else if (ln === 'graphicFrame') { var t = parseTable(n, theme); if (t) items.push(t); }
                                else if (ln === 'cxnSp') items.push(parseCxn(n, theme));
                                else if (ln === 'grpSp') items = items.concat(parseGroup(n, theme, rels, lm));
                            } catch (e) {}
                        }
                    }
                    // 形状上的图片填充：补记媒体路径
                    items.forEach(function (it) {
                        if (it.fill && it.fill.type === 'blip' && it.fill.embed) {
                            var rel = rels[it.fill.embed];
                            it.fill._mediaPath = (rel && !rel.external) ? rel.target : null;
                        }
                    });
                    return { bg: bg, items: items };
                });
            });
        });
    }

    // 读取版式与母版文档（及母版 rels），供背景链与占位符继承使用
    function resolveLayoutMaster(zip, rels) {
        var layoutRel = null;
        Object.keys(rels).forEach(function (k) {
            if (rels[k].target && /slideLayout\d+\.xml$/i.test(rels[k].target) && !layoutRel) layoutRel = rels[k];
        });
        if (!layoutRel || layoutRel.external) return Promise.resolve({});
        return readText(zip, layoutRel.target).then(function (lxml) {
            if (!lxml) return {};
            var lbase = dirOf(layoutRel.target);
            var lname = layoutRel.target.split('/').pop();
            var layoutDoc = new DOMParser().parseFromString(lxml, 'text/xml');
            return readText(zip, lbase + '/_rels/' + lname + '.rels').then(function (lrx) {
                var lr = parseRels(lrx || '', lbase);
                var masterRel = null;
                Object.keys(lr).forEach(function (k) {
                    if (lr[k].target && /slideMaster\d+\.xml$/i.test(lr[k].target) && !masterRel) masterRel = lr[k];
                });
                if (!masterRel || masterRel.external) return { layoutDoc: layoutDoc, layoutRels: lr };
                var mbase = dirOf(masterRel.target);
                var mname = masterRel.target.split('/').pop();
                return Promise.all([
                    readText(zip, masterRel.target),
                    readText(zip, mbase + '/_rels/' + mname + '.rels')
                ]).then(function (arr) {
                    return {
                        layoutDoc: layoutDoc,
                        layoutRels: lr,
                        masterDoc: arr[0] ? new DOMParser().parseFromString(arr[0], 'text/xml') : null,
                        masterRels: parseRels(arr[1] || '', mbase)
                    };
                });
            });
        });
    }

    /* ---------- 导出 ---------- */
    return {
        parse: parse,
        drawSlide: drawSlide,
        version: '1.0.0'
    };
})();
