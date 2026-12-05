/* Geek-Hub 春节喜庆模式（所有子页面共用）
 * 逻辑：初一~正月十五期间（或 ?cnytest=1 调试）启用喜庆主题、福字、横幅、恭喜发财音乐。
 * 装饰节点预先注入但隐藏，靠 body.cny-mode 控制显隐；
 * 每秒检测日期，子页面开着跨过零点时也能自动进入喜庆（带平滑过渡）。 */
(function () {
    'use strict';
    var CNY = [
        [2026,1,17],[2027,1,6],[2028,0,26],[2029,1,13],[2030,1,3],
        [2031,0,23],[2032,1,11],[2033,0,31],[2034,1,19],[2035,1,8]
    ];
    var MUSIC_URL = 'https://cdn.jsdelivr.net/gh/zzh-hui/Geek-Hub@main/assets/gongxifacai.mp3';
    var MEME_URL  = 'assets/jiedong.png';
    var FESTIVAL_MS = 15 * 86400 * 1000;
    var force = /[?&]cnytest=1/.test(location.search);

    /* 当前是否处于春节期 */
    function isFest() {
        if (force) return true;
        var now = new Date();
        var prev = null;
        for (var i = CNY.length - 1; i >= 0; i--) {
            var d = new Date(CNY[i][0], CNY[i][1], CNY[i][2]);
            if (d.getTime() <= now.getTime()) { prev = d; break; }
        }
        return !!(prev && now.getTime() - prev.getTime() < FESTIVAL_MS);
    }

    /* 跨零点切换的平滑过渡类，1.25s 后撤掉，平时不挂避免首屏闪烁 */
    var transTimer = null;
    function beginTransition() {
        document.body.classList.add('cny-transition');
        if (transTimer) clearTimeout(transTimer);
        transTimer = setTimeout(function () {
            document.body.classList.remove('cny-transition');
            transTimer = null;
        }, 1250);
    }

    function setDecorVisible(on) {
        var banner = document.querySelector('.cny-banner');
        var btn = document.getElementById('musicBtn');
        if (banner) banner.hidden = !on;
        if (btn) btn.hidden = !on;
        /* 横幅与福字的入场淡入动画只在进入时播放，退出后移除以便下次重放 */
        var fu = document.querySelectorAll('.cny-fu');
        if (!on) {
            if (banner) banner.style.animation = 'none';
            Array.prototype.forEach.call(fu, function (e) { e.style.animation = 'none'; });
        } else {
            if (banner) banner.style.animation = '';
            Array.prototype.forEach.call(fu, function (e) { e.style.animation = ''; });
        }
    }
    function enterFest() {
        if (document.body.classList.contains('cny-mode')) return;
        beginTransition();
        document.body.classList.add('cny-mode');
        setDecorVisible(true);
        /* 通知 app.js 的 watchFest 去激活音乐 */
        if (window.__ghCheckFest) window.__ghCheckFest();
    }
    function exitFest() {
        if (!document.body.classList.contains('cny-mode')) return;
        beginTransition();
        document.body.classList.remove('cny-mode');
        setDecorVisible(false);
    }

    /* ---- 注入装饰节点（幂等：SPA 切页重跑不重复注入） ---- */
    function make(tag, cls, html) {
        var e = document.createElement(tag);
        if (cls) e.className = cls;
        if (html) e.innerHTML = html;
        return e;
    }
    function ensureNodes() {
        if (document.getElementById('cnyMusic')) return;   /* 常驻节点已存在 */

        var banner = make('div', 'cny-banner');
        banner.hidden = true;   /* 默认隐藏，进入春节时再显示 */
        banner.innerHTML = '<p class="cny-banner-title">Geek-Hub 祝大家春节快乐！(˶╹ꇴ╹˶)🧨</p>' +
                           '<img class="cny-banner-meme" src="' + MEME_URL + '" alt="刘德华解冻100%" draggable="false">';
        document.body.insertBefore(banner, document.body.firstChild);

        var fuL = make('div', 'cny-fu cny-fu-l', '<span>福</span>');
        var fuR = make('div', 'cny-fu cny-fu-r', '<span>福</span>');
        fuL.setAttribute('aria-hidden','true'); fuR.setAttribute('aria-hidden','true');
        document.body.insertBefore(fuL, banner.nextSibling);
        document.body.insertBefore(fuR, fuL.nextSibling);

        var btn = make('button', 'cny-music');
        btn.id = 'musicBtn';
        btn.hidden = true;   /* 默认隐藏 */
        btn.type = 'button';
        btn.setAttribute('aria-label', '开关春节音乐');
        btn.innerHTML = '<svg class="cny-note" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
            '<path d="M9 18V5l12-2v13"></path><circle cx="6" cy="18" r="3"></circle><circle cx="18" cy="16" r="3"></circle></svg>';
        document.body.appendChild(btn);

        var audio = make('audio');
        audio.id = 'cnyMusic';
        audio.src = MUSIC_URL; audio.loop = true; audio.preload = 'auto';
        document.body.appendChild(audio);
    }

    /* ---- 启动：先保证节点存在，再按当前日期进入/退出 ---- */
    ensureNodes();
    if (isFest()) enterFest(); else exitFest();

    /* ---- 运行时跨零点检测：子页面开着不刷新也能自动切换 ---- */
    if (!window.__ghCnyTicking) {
        window.__ghCnyTicking = true;
        setInterval(function () {
            if (isFest() !== document.body.classList.contains('cny-mode')) {
                if (isFest()) enterFest(); else exitFest();
            }
        }, 1000);
    }

})();
