/* Geek-Hub 春节喜庆模式（所有页面共用）
 * 逻辑：仅初一~正月十五期间（或 ?cnytest=1 调试）启用喜庆主题、福字、横幅、恭喜发财音乐。
 * 非春节期间不注入任何可见元素，避免误显播放按钮。 */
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
    var now = new Date();
    var prev = null;
    for (var i = CNY.length - 1; i >= 0; i--) {
        var d = new Date(CNY[i][0], CNY[i][1], CNY[i][2]);
        if (d.getTime() <= now.getTime()) { prev = d; break; }
    }
    var inFest = force || !!(prev && now.getTime() - prev.getTime() < FESTIVAL_MS);
    if (!inFest) return;   /* 非春节：什么都不做，页面保持原样 */

    document.body.classList.add('cny-mode');

    function make(tag, cls, html) {
        var e = document.createElement(tag);
        if (cls) e.className = cls;
        if (html) e.innerHTML = html;
        return e;
    }

    /* 顶部横幅（标题 + 解冻梗图），插到 body 最前 */
    var banner = make('div', 'cny-banner');
    banner.innerHTML = '<p class="cny-banner-title">Geek-Hub 祝大家春节快乐！(˶╹ꇴ╹˶)🧨</p>' +
                       '<img class="cny-banner-meme" src="' + MEME_URL + '" alt="刘德华解冻100%" draggable="false">';
    document.body.insertBefore(banner, document.body.firstChild);

    /* 左右倒福挂件 */
    var fuL = make('div', 'cny-fu cny-fu-l', '<span>福</span>');
    var fuR = make('div', 'cny-fu cny-fu-r', '<span>福</span>');
    fuL.setAttribute('aria-hidden','true'); fuR.setAttribute('aria-hidden','true');
    document.body.insertBefore(fuL, banner.nextSibling);
    document.body.insertBefore(fuR, fuL.nextSibling);

    /* 悬浮音符按钮 */
    var btn = make('button', 'cny-music');
    btn.type = 'button';
    btn.setAttribute('aria-label', '开关春节音乐');
    btn.innerHTML = '<svg class="cny-note" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<path d="M9 18V5l12-2v13"></path><circle cx="6" cy="18" r="3"></circle><circle cx="18" cy="16" r="3"></circle></svg>';
    document.body.appendChild(btn);

    var audio = make('audio');
    audio.src = MUSIC_URL; audio.loop = true; audio.preload = 'auto';
    document.body.appendChild(audio);

    var userPaused = false;
    function play() {
        var p = audio.play();
        if (p && p.catch) p.catch(function () { btn.classList.add('idle-hint'); });
    }
    audio.addEventListener('play', function () { btn.classList.add('playing'); btn.classList.remove('idle-hint'); });
    audio.addEventListener('pause', function () { btn.classList.remove('playing'); });
    btn.addEventListener('click', function (e) {
        e.stopPropagation();
        if (audio.paused) play(); else { userPaused = true; audio.pause(); }
    });
    function firstInteract(e) {
        if (e && e.target && e.target.closest && e.target.closest('.cny-music')) return;
        if (!userPaused && audio.paused) play();
    }
    document.addEventListener('pointerdown', firstInteract);
    document.addEventListener('keydown', firstInteract);
    play();   /* 默认开启（浏览器拦截时由首次交互兜底） */
})();
