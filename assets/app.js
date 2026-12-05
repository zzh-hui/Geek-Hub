/* Geek-Hub SPA 导航 + 跨页面音乐底座
 * 站内页面无刷新切换：音频 / 音符按钮 / 福字 / 横幅为常驻节点，切页不销毁，音乐持续播放。
 * 用法：所有页面在 body 末尾引入本脚本（放在 cny.js 之后）。
 */
(function () {
    'use strict';

    /* ---- 1. 定时器统一管理：切页时清理上一页脚本注册的定时器，防止残留 ---- */
    var nativeSetInterval = window.setInterval;
    var pageTimers = [];
    window.setInterval = function () {
        var id = nativeSetInterval.apply(window, arguments);
        pageTimers.push(id);
        return id;
    };
    window.__ghClearPageTimers = function () {
        pageTimers.forEach(function (id) { try { clearInterval(id); } catch (e) {} });
        pageTimers = [];
    };

    /* ---- 2. 常驻节点标记 ---- */
    function markPersistent() {
        ['cnyMusic', 'musicBtn'].forEach(function (id) {
            var el = document.getElementById(id);
            if (el) el.setAttribute('data-spa-persist', '1');
        });
        var deco = document.querySelectorAll('.cny-fu, .cny-banner');
        Array.prototype.forEach.call(deco, function (el) { el.setAttribute('data-spa-persist', '1'); });
    }

    /* ---- 3. 执行脚本（innerHTML / importNode 插入的 script 不会自动运行） ---- */
    function runScripts(scope) {
        var scripts = scope.querySelectorAll('script');
        Array.prototype.forEach.call(scripts, function (s) {
            if (s.getAttribute('data-spa-executed')) return;
            var ns = document.createElement('script');
            Array.prototype.forEach.call(s.attributes, function (a) { ns.setAttribute(a.name, a.value); });
            ns.textContent = s.textContent;
            ns.setAttribute('data-spa-executed', '1');
            if (s.parentNode) s.parentNode.replaceChild(ns, s);
        });
    }

    /* ---- 4. 页面交换：保留常驻节点，替换其余内容 ---- */
    function swapPage(html, url, pushState) {
        var doc = new DOMParser().parseFromString(html, 'text/html');
        if (pushState) history.pushState({ spa: true }, '', url);
        document.title = doc.title;
        if (window.__ghClearPageTimers) window.__ghClearPageTimers();

        var body = document.body;
        var toRemove = [];
        Array.prototype.forEach.call(body.children, function (c) {
            if (!c.hasAttribute('data-spa-persist')) toRemove.push(c);
        });
        toRemove.forEach(function (c) { body.removeChild(c); });

        /* 新页里自带的常驻节点（audio/按钮/福字/横幅）一律跳过，防止与常驻副本重复 */
        Array.prototype.forEach.call(doc.body.children, function (c) {
            if (c.hasAttribute('data-spa-persist')) return;
            if (c.id === 'cnyMusic' || c.id === 'musicBtn' ||
                c.classList.contains('cny-fu') || c.classList.contains('cny-banner') ||
                (c.tagName === 'AUDIO' && c.loop)) return;
            body.appendChild(document.importNode(c, true));
        });

        markPersistent();
        runScripts(body);
        /* 切页后：audio/button 若来自新页则补绑；春节主题保持一致 */
        bindMusic();
        if (window.__ghCheckFest) window.__ghCheckFest();
        window.scrollTo(0, 0);
    }

    function load(url, pushState) {
        fetch(url, { cache: 'no-cache' })
            .then(function (r) { return r.text(); })
            .then(function (html) { swapPage(html, url, pushState); })
            .catch(function () { location.href = url; });
    }

    /* ---- 5. 站内链接拦截 ---- */
    document.addEventListener('click', function (e) {
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        var a = e.target.closest ? e.target.closest('a') : null;
        if (!a || a.target === '_blank' || a.hasAttribute('download')) return;
        var href = a.getAttribute('href');
        if (!href || href.charAt(0) === '#') return;
        var url = new URL(href, location.href);
        if (url.origin !== location.origin) return;
        if (url.pathname.indexOf('/pan/') === 0) return;   /* 网盘是独立应用，不接管 */
        if (/\/HL5board\.html$/i.test(url.pathname)) return; /* HL5 白板是独立应用页，整页加载以保住其自带样式与脚本 */
        if (/\.(css|js|json|xml|txt|png|jpe?g|gif|svg|ico|mp3|zip|pdf)(\?|$)/i.test(url.pathname)) return;
        e.preventDefault();
        load(url.href, true);
    });

    window.addEventListener('popstate', function () { load(location.href, false); });

    /* ---- 6. 音乐控制单例（audio + 音符按钮常驻，切页不重建） ---- */
    var musicBound = false;
    var userPaused = false;
    var festActive = false;

    function bindMusic() {
        var audio = document.getElementById('cnyMusic');
        var btn = document.getElementById('musicBtn');
        if (!audio || !btn || musicBound) return;
        musicBound = true;

        function tryPlay() {
            var p = audio.play();
            if (p && p.catch) p.catch(function () { btn.classList.add('idle-hint'); });
        }
        btn.addEventListener('click', function (e) {
            e.stopPropagation();
            if (audio.paused) { userPaused = false; tryPlay(); }
            else { userPaused = true; audio.pause(); }
        });
        audio.addEventListener('play', function () {
            btn.classList.add('playing'); btn.classList.remove('idle-hint');
            try { sessionStorage.setItem('gh_music_playing', '1'); } catch (e) {}
        });
        audio.addEventListener('pause', function () {
            btn.classList.remove('playing');
            try { sessionStorage.setItem('gh_music_playing', '0'); } catch (e) {}
        });
        audio.addEventListener('timeupdate', function () {
            try { sessionStorage.setItem('gh_music_time', String(audio.currentTime)); } catch (e) {}
        });
        /* 首次交互兜底：自动播放被拦时，用户首次点击页面任意处即响起 */
        function firstInteract(ev) {
            if (ev && ev.target && ev.target.closest && ev.target.closest('#musicBtn')) return;
            if (!userPaused && audio.paused && festActive) tryPlay();
        }
        document.addEventListener('pointerdown', firstInteract);
        document.addEventListener('keydown', firstInteract);

        /* 刷新/新开页面：若上次在播放则断点续播 */
        var wasPlaying = false, savedTime = 0;
        try {
            wasPlaying = sessionStorage.getItem('gh_music_playing') === '1';
            savedTime = parseFloat(sessionStorage.getItem('gh_music_time')) || 0;
        } catch (e) {}
        function applyResumeTime() {
            if (savedTime > 1) {
                try { audio.currentTime = savedTime; } catch (e) {
                    /* 元数据未加载时设置会失败，等 loadedmetadata 再试 */
                    audio.addEventListener('loadedmetadata', function () {
                        try { audio.currentTime = savedTime; } catch (e2) {}
                    }, { once: true });
                }
            }
        }
        window.__ghResumeMusic = function () {
            festActive = true;
            applyResumeTime();
            if (wasPlaying && !userPaused) tryPlay();
        };
    }

    /* 春节状态感知：监听 body.cny-mode 出现（首页内联脚本或 cny.js 设置） */
    function watchFest() {
        var check = function () {
            if (document.body.classList.contains('cny-mode') && !festActive) {
                bindMusic();
                if (window.__ghResumeMusic) window.__ghResumeMusic();
            }
        };
        check();
        /* SPA 切页后 body 类可能变化，页面交换后也会调用 */
        window.__ghCheckFest = check;
    }

    /* ---- 7. 初始化 ---- */
    markPersistent();
    bindMusic();
    watchFest();
})();
