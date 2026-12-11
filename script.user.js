// ==UserScript==
// @name         JAVLibrary - 自动更新 & 帖子增强 (全帖聚合无缝版)
// @namespace    http://tampermonkey.net/
// @version      3.7.119
// @description  支持全贴跨分页只看该作者合并至第一页（完美渲染图文/引用/链接）、自动插图、搜索跳转及原生右键兼容
// @author       manxyf
// @match        *://www.e100k.com/cn/*
// @grant        GM_xmlhttpRequest
// @run-at       document-end
// @updateURL    https://raw.githubusercontent.com/manxyf/autojav/main/script.user.js
// @downloadURL  https://raw.githubusercontent.com/manxyf/autojav/main/script.user.js
// ==/UserScript==

(function() {
    'use strict';

    // ====================== 配置区：在这里修改你的账号密码 ======================
    const AUTO_FILL_USERNAME = "manxyf";
    const AUTO_FILL_PASSWORD = "";
    // =========================================================================

    const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

    // 1. 创建划词搜索按钮容器
    const searchContainer = document.createElement('div');
    searchContainer.style.cssText = `
        position: absolute;
        background: #fff;
        border: 1px solid #ccc;
        border-radius: 4px;
        padding: 4px;
        z-index: 999999;
        display: none;
        box-shadow: 0 2px 8px rgba(0,0,0,0.1);
        user-select: none;
        -webkit-user-select: none;
    `;

    const siteSearchBtn = document.createElement('button');
    siteSearchBtn.innerText = '站内搜索';
    siteSearchBtn.style.cssText = `padding: 4px 8px; margin: 0 4px; border: none; background: #409eff; color: #fff; border-radius: 2px; cursor: pointer; font-size: 12px; line-height: 1;`;

    const magnetSearchBtn = document.createElement('button');
    magnetSearchBtn.innerText = '磁力搜索';
    magnetSearchBtn.style.cssText = `padding: 4px 8px; margin: 0 4px; border: none; background: #67c23a; color: #fff; border-radius: 2px; cursor: pointer; font-size: 12px; line-height: 1;`;

    const missavSearchBtn = document.createElement('button');
    missavSearchBtn.innerText = 'MissAV搜索';
    missavSearchBtn.style.cssText = `padding: 4px 8px; margin: 0 4px; border: none; background: #ff4757; color: #fff; border-radius: 2px; cursor: pointer; font-size: 12px; line-height: 1;`;

    const insertSelectionBtn = document.createElement('button');
    insertSelectionBtn.innerText = '插图';
    insertSelectionBtn.style.cssText = `padding: 4px 8px; margin: 0 4px; border: none; background: #e6a23c; color: #fff; border-radius: 2px; cursor: pointer; font-size: 12px; line-height: 1;`;

    searchContainer.appendChild(siteSearchBtn);
    searchContainer.appendChild(magnetSearchBtn);
    searchContainer.appendChild(missavSearchBtn);
    searchContainer.appendChild(insertSelectionBtn);
    document.body.appendChild(searchContainer);

    // 登录自动填充
    function autoFillLogin() {
        const usernameInput = document.getElementById('userid');
        const passwordInput = document.getElementById('password');
        if (usernameInput && passwordInput) {
            usernameInput.value = AUTO_FILL_USERNAME;
            passwordInput.value = AUTO_FILL_PASSWORD;
            console.log('✅ 账号密码已自动填充');
        }
    }
    autoFillLogin();

    function utf8ToBase64(str) {
        return btoa(unescape(encodeURIComponent(str))).replace(/=+$/, '');
    }

    let selectedText = '';
    document.addEventListener('mouseup', (e) => {
        selectedText = window.getSelection().toString().trim();
        if (selectedText) {
            searchContainer.style.left = `${e.pageX + 10}px`;
            searchContainer.style.top = `${e.pageY + 10}px`;
            searchContainer.style.display = 'block';
        } else {
            searchContainer.style.display = 'none';
        }
    });

    document.addEventListener('mousedown', (e) => {
        if (!searchContainer.contains(e.target)) {
            searchContainer.style.display = 'none';
        }
    });

    siteSearchBtn.addEventListener('click', () => {
        if (selectedText) {
            window.open(`${window.location.origin}/cn/vl_searchbyid.php?keyword=${encodeURIComponent(selectedText)}`, '_blank');
            searchContainer.style.display = 'none';
        }
    });

    magnetSearchBtn.addEventListener('click', () => {
        if (selectedText) {
            window.open(`https://clm.cc/search?word=${utf8ToBase64(selectedText)}`, '_blank');
            searchContainer.style.display = 'none';
        }
    });

    missavSearchBtn.addEventListener('click', () => {
        if (selectedText) {
            window.open(`https://missav.ws/search/${encodeURIComponent(selectedText)}`, '_blank');
            searchContainer.style.display = 'none';
        }
    });


    // ====================== 底层请求引擎 (穿透 Cloudflare) ======================
    function requestHtml(url) {
        return new Promise((resolve) => {
            if (typeof GM_xmlhttpRequest !== 'undefined') {
                GM_xmlhttpRequest({
                    method: 'GET',
                    url: url,
                    headers: {
                        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
                        'Cache-Control': 'no-cache'
                    },
                    onload: (res) => {
                        if (res.status >= 200 && res.status < 300) {
                            resolve(res.responseText);
                        } else {
                            resolve(null);
                        }
                    },
                    onerror: () => resolve(null)
                });
            } else {
                fetch(url)
                    .then(res => res.ok ? res.text() : null)
                    .then(resolve)
                    .catch(() => resolve(null));
            }
        });
    }


    // ====================== BBCode 渲染引擎 (还原跨页未渲染的正文) ======================
    function renderBBCodeToHtml(bbtext) {
        if (!bbtext) return '';
        let html = bbtext;

        // 1. 递归处理引用 [quote=xxx]...[/quote]
        html = html.replace(/\[quote=(.*?)\]([\s\S]*?)\[\/quote\]/gi, (match, author, content) => {
            return `<div class="quote" style="display: block; position: relative; border: 1px dotted #dddddd; margin: 3px; padding: 1.5em 0px 0px 0px; text-align: left;"><div class="quotetitle" style="position: absolute; top: 0px; color: #777777; background: #ffffff; font-family: Serif;">${author}</div>${content}</div>`;
        });

        // 2. 处理图片 [img]url[/img]
        html = html.replace(/\[img\]\s*(https?:\/\/[^\s\[\]]+)\s*\[\/img\]/gi, (match, src) => {
            return `<img style="border: 0px; max-width: 100%; display: block; margin: 6px 0;" class="CodeIMG" src="${src}" title="${src}" alt="${src}"><div>(<a href="${src}" target="_blank" style="font-size:11px; color:#888;">${src}</a>)</div>`;
        });

        // 3. 处理超链接 [url=xxx]yyy[/url] 和 [url]xxx[/url]
        html = html.replace(/\[url=(.*?)\](.*?)\[\/url\]/gi, '<a href="$1" target="_blank">$2</a>');
        html = html.replace(/\[url\](.*?)\[\/url\]/gi, '<a href="$1" target="_blank">$1</a>');

        // 4. 处理基础格式标签 [b], [i], [u], [color]
        html = html.replace(/\[b\]([\s\S]*?)\[\/b\]/gi, '<strong>$1</strong>');
        html = html.replace(/\[i\]([\s\S]*?)\[\/i\]/gi, '<em>$1</em>');
        html = html.replace(/\[u\]([\s\S]*?)\[\/u\]/gi, '<u>$1</u>');
        html = html.replace(/\[color=(.*?)\]([\s\S]*?)\[\/color\]/gi, '<span style="color: $1;">$2</span>');

        // 5. 换行符转为 <br>
        html = html.replace(/\r?\n/g, '<br>');

        return html;
    }


    // ====================== 右键菜单与跨页只看作者聚合逻辑 ======================

    const customCtxMenu = document.createElement('div');
    customCtxMenu.style.cssText = `
        position: absolute;
        background: #ffffff;
        border: 1px solid #dddddd;
        border-radius: 6px;
        padding: 5px 0;
        z-index: 999999;
        display: none;
        box-shadow: 0 4px 14px rgba(0,0,0,0.18);
        font-size: 13px;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        min-width: 190px;
        user-select: none;
        -webkit-user-select: none;
    `;

    function createMenuItem(text, icon) {
        const item = document.createElement('div');
        item.style.cssText = `
            padding: 7px 14px;
            cursor: pointer;
            color: #333333;
            display: flex;
            align-items: center;
            gap: 8px;
            transition: background 0.15s;
        `;
        item.innerHTML = `<span>${icon}</span><span>${text}</span>`;
        item.addEventListener('mouseenter', () => item.style.backgroundColor = '#f0f5ff');
        item.addEventListener('mouseleave', () => item.style.backgroundColor = 'transparent');
        return item;
    }

    const insertImgItem = createMenuItem('本楼自动插图', '🖼️');
    const filterAuthorItem = createMenuItem('只看该作者 (全贴汇集)', '👤');
    const resetFilterItem = createMenuItem('恢复查看全贴', '👥');

    const hintItem = document.createElement('div');
    hintItem.style.cssText = `padding: 4px 14px 2px; font-size: 11px; color: #999; border-top: 1px solid #eee; margin-top: 4px;`;
    hintItem.innerText = '💡 按住 Shift+右键 呼出原生菜单';

    customCtxMenu.appendChild(insertImgItem);
    customCtxMenu.appendChild(filterAuthorItem);
    customCtxMenu.appendChild(resetFilterItem);
    customCtxMenu.appendChild(hintItem);
    document.body.appendChild(customCtxMenu);

    let activePostTable = null;
    let isFetchingAbort = false;

    // 顶部状态提示栏
    const filterNoticeBar = document.createElement('div');
    filterNoticeBar.style.cssText = `
        position: fixed;
        top: 15px;
        left: 50%;
        transform: translateX(-50%);
        background: #2c3e50;
        color: #fff;
        padding: 8px 18px;
        border-radius: 20px;
        font-size: 13px;
        z-index: 999999;
        display: none;
        box-shadow: 0 4px 15px rgba(0,0,0,0.3);
        align-items: center;
        gap: 12px;
    `;
    filterNoticeBar.innerHTML = `
        <span id="filter-author-desc">正在聚合内容...</span>
        <button id="filter-author-reset-btn" style="background:#e6a23c; border:none; color:#fff; border-radius:12px; padding:3px 10px; cursor:pointer; font-size:12px; font-weight:bold;">恢复全贴</button>
    `;
    document.body.appendChild(filterNoticeBar);

    filterNoticeBar.querySelector('#filter-author-reset-btn').addEventListener('click', () => {
        restoreOriginalView();
    });

    function getAuthorUserId(postEl) {
        if (!postEl) return '';
        const userLink = postEl.querySelector('.userid a[href*="u="]');
        if (userLink) {
            const m = userLink.getAttribute('href').match(/[?&]u=([^&#]+)/i);
            if (m) return decodeURIComponent(m[1]).trim().toLowerCase();
        }
        const userEl = postEl.querySelector('.userid');
        return userEl ? userEl.textContent.replace(/[\s\uFEFF\xA0]+/g, '').toLowerCase() : '';
    }

    function getAuthorDisplayName(postEl) {
        if (!postEl) return '';
        const userEl = postEl.querySelector('.userid');
        return userEl ? userEl.textContent.trim() : '该作者';
    }

    function getTotalPages() {
        const pageSelector = document.querySelector('.page_selector');
        if (!pageSelector) return 1;

        const lastLink = pageSelector.querySelector('a.page.last');
        if (lastLink && lastLink.href) {
            const m = lastLink.href.match(/[?&]page=(\d+)/i);
            if (m) return parseInt(m[1], 10);
        }

        const pageLinks = pageSelector.querySelectorAll('a.page');
        let maxPage = 1;
        pageLinks.forEach(link => {
            const m = link.href.match(/[?&]page=(\d+)/i);
            if (m) {
                const p = parseInt(m[1], 10);
                if (p > maxPage) maxPage = p;
            }
        });

        const currentSpan = pageSelector.querySelector('span.page.current');
        if (currentSpan) {
            const cur = parseInt(currentSpan.textContent.trim(), 10);
            if (cur > maxPage) maxPage = cur;
        }

        return maxPage;
    }

    function getCurrentPageNum() {
        const currentSpan = document.querySelector('.page_selector span.page.current');
        if (currentSpan) {
            const cur = parseInt(currentSpan.textContent.trim(), 10);
            if (!isNaN(cur)) return cur;
        }
        const m = window.location.href.match(/[?&]page=(\d+)/i);
        return m ? parseInt(m[1], 10) : 1;
    }

    function getPageUrl(pageNum) {
        const pageLink = document.querySelector(`.page_selector a.page[href*="page=${pageNum}"]`);
        if (pageLink && pageLink.href) {
            return pageLink.href;
        }
        const url = new URL(window.location.href);
        url.searchParams.set('page', pageNum);
        url.hash = '';
        return url.href;
    }

    // 🌟 修复与激活楼层内部的所有媒体资源
    function fixAndRenderPost(postEl) {
        if (!postEl) return;

        // 1. 如果 .posttext 是空的（跨页拉取未被网站前端渲染），直接将 textarea.bbtext 源码解析后注入！
        const postTextEl = postEl.querySelector('.posttext');
        const textareaEl = postEl.querySelector('textarea.bbtext');

        if (postTextEl) {
            const currentHtml = postTextEl.innerHTML.trim();
            // 如果 posttext 为空或只含有空白，或者全为空文本
            if (!currentHtml || postTextEl.textContent.trim() === '') {
                if (textareaEl) {
                    const rawBbcode = (textareaEl.textContent || textareaEl.value || textareaEl.innerHTML || '').trim();
                    if (rawBbcode) {
                        postTextEl.innerHTML = renderBBCodeToHtml(rawBbcode);
                    }
                }
            }
        }

        // 2. 修复所有帖内的图片真实地址（防 noimage.gif 占位）
        const imgs = postEl.querySelectorAll('img');
        imgs.forEach(img => {
            const titleSrc = img.getAttribute('title');
            const altSrc = img.getAttribute('alt');
            const realSrc = (titleSrc && titleSrc.startsWith('http')) ? titleSrc :
                            ((altSrc && altSrc.startsWith('http')) ? altSrc : null);

            if (realSrc) {
                img.src = realSrc;
                img.removeAttribute('onerror');
            } else {
                const rawSrc = img.getAttribute('src');
                if (rawSrc) {
                    if (rawSrc.startsWith('../')) {
                        img.src = window.location.origin + rawSrc.replace(/^\.\./, '');
                    } else if (rawSrc.startsWith('/')) {
                        img.src = window.location.origin + rawSrc;
                    }
                }
            }
        });

        // 3. 修复相对超链接
        const links = postEl.querySelectorAll('a[href]');
        links.forEach(a => {
            const href = a.getAttribute('href');
            if (href && !href.startsWith('http') && !href.startsWith('javascript:') && !href.startsWith('#')) {
                a.href = new URL(href, window.location.origin + '/cn/').href;
            }
        });
    }

    // 从 DOM 提取符合作者的楼层
    function extractPostsByAuthor(docOrElement, targetUserId) {
        const posts = docOrElement.querySelectorAll('table.post');
        const matches = [];
        posts.forEach(post => {
            const uid = getAuthorUserId(post);
            if (uid && targetUserId && uid === targetUserId) {
                matches.push(post);
            }
        });
        return matches;
    }

    // 🌟 核心：全帖跨页汇集至当前页
    async function startAuthorOnlyAggregation(targetUserId, targetDisplayName) {
        isFetchingAbort = false;
        const publicPosts = document.getElementById('publicposts');
        if (!publicPosts) {
            alert('未能在当前页面找到帖子主体容器 #publicposts');
            return;
        }

        // 隐藏分页选择器
        document.querySelectorAll('.page_selector').forEach(el => el.style.display = 'none');

        // 显示顶部进度条
        filterNoticeBar.style.display = 'flex';
        const descEl = filterNoticeBar.querySelector('#filter-author-desc');

        const totalPages = getTotalPages();
        const currentPage = getCurrentPageNum();
        let totalFoundCount = 0;

        // 1. 处理当前页面的原生帖子：属于作者的保留并修复，不属于的隐藏
        const originalPosts = publicPosts.querySelectorAll('table.post');
        originalPosts.forEach(post => {
            post.dataset.isOriginalPost = "true";
            const uid = getAuthorUserId(post);
            if (uid === targetUserId) {
                post.style.display = '';
                fixAndRenderPost(post);
                totalFoundCount++;
            } else {
                post.style.display = 'none';
            }
        });

        descEl.innerText = `⏳ 正在检查第 ${currentPage}/${totalPages} 页 (当前页已汇集 ${totalFoundCount} 楼)...`;

        // 2. 跨页依次异步拉取其余所有页面并渲染追加
        for (let p = 1; p <= totalPages; p++) {
            if (isFetchingAbort) break;
            if (p === currentPage) continue;

            descEl.innerText = `⏳ 正在扫描第 ${p}/${totalPages} 页... (已汇集 ${totalFoundCount} 楼)`;

            // 安全防频控间隔
            await sleep(400 + Math.random() * 200);
            if (isFetchingAbort) break;

            const targetUrl = getPageUrl(p);
            const htmlText = await requestHtml(targetUrl);

            if (htmlText) {
                const parser = new DOMParser();
                const doc = parser.parseFromString(htmlText, 'text/html');

                const pageMatches = extractPostsByAuthor(doc, targetUserId);
                pageMatches.forEach(post => {
                    const importedPost = document.importNode(post, true);
                    importedPost.dataset.isAggregatedPost = "true";
                    importedPost.style.display = ''; // 确保可见

                    // 🌟 核心：自动补全未渲染的 BBCode 正文、图片、引用与链接
                    fixAndRenderPost(importedPost);

                    // 楼层左上方增加精美页码来源角标
                    const postIdDiv = importedPost.querySelector('.postid');
                    if (postIdDiv) {
                        const pageTag = document.createElement('span');
                        pageTag.style.cssText = 'background:#409eff; color:#fff; padding:1px 6px; border-radius:3px; font-size:10px; margin-right:6px; font-weight:bold;';
                        pageTag.innerText = `第 ${p} 页`;
                        postIdDiv.prepend(pageTag);
                    }

                    // 追加进原生 #publicposts 容器，完美继承论坛全部 CSS 样式
                    publicPosts.appendChild(importedPost);
                    totalFoundCount++;
                });
            }
        }

        if (!isFetchingAbort) {
            descEl.innerHTML = `✅ 已汇集 <strong>${targetDisplayName}</strong> 的全帖发言 (全帖 ${totalPages} 页，共找到 <strong>${totalFoundCount}</strong> 楼)`;
        }
    }

    // 恢复全贴原始显示
    function restoreOriginalView() {
        isFetchingAbort = true;
        const publicPosts = document.getElementById('publicposts');
        if (publicPosts) {
            // 移除跨页动态拉取追加的楼层
            publicPosts.querySelectorAll('table.post[data-is-aggregated-post="true"]').forEach(el => el.remove());
            // 恢复原生属于本页的全部楼层
            publicPosts.querySelectorAll('table.post[data-is-original-post="true"]').forEach(el => {
                el.style.display = '';
            });
        }
        document.querySelectorAll('.page_selector').forEach(el => el.style.display = '');
        filterNoticeBar.style.display = 'none';
    }


    // ====================== 右键交互事件 ======================

    document.addEventListener('contextmenu', (e) => {
        // Shift 或 Ctrl 放行原生菜单
        if (e.shiftKey || e.ctrlKey) {
            customCtxMenu.style.display = 'none';
            return;
        }

        const postTable = e.target.closest('table.post');
        if (postTable) {
            e.preventDefault();
            activePostTable = postTable;

            const targetUserId = getAuthorUserId(postTable);
            const targetDisplayName = getAuthorDisplayName(postTable);

            filterAuthorItem.querySelector('span:last-child').innerText = `只看此作者: ${targetDisplayName} (全贴汇集)`;
            filterAuthorItem.dataset.userId = targetUserId;
            filterAuthorItem.dataset.displayName = targetDisplayName;

            customCtxMenu.style.left = `${e.pageX}px`;
            customCtxMenu.style.top = `${e.pageY}px`;
            customCtxMenu.style.display = 'block';
        } else {
            customCtxMenu.style.display = 'none';
        }
    });

    document.addEventListener('mousedown', (e) => {
        if (!customCtxMenu.contains(e.target)) {
            customCtxMenu.style.display = 'none';
        }
    });

    // 右键点击：只看该作者全贴汇集
    filterAuthorItem.addEventListener('click', () => {
        customCtxMenu.style.display = 'none';
        const userId = filterAuthorItem.dataset.userId;
        const displayName = filterAuthorItem.dataset.displayName;
        if (userId) {
            startAuthorOnlyAggregation(userId, displayName);
        }
    });

    // 右键点击：恢复全贴
    resetFilterItem.addEventListener('click', () => {
        customCtxMenu.style.display = 'none';
        restoreOriginalView();
    });


    // ====================== 插图底层核心算法与请求队列 ======================

    async function fetchWithRetry(url, retries = 2, delay = 800) {
        for (let i = 0; i <= retries; i++) {
            try {
                const response = await fetch(url);
                if (response.ok) return response;
                if (response.status === 503 || response.status === 429) {
                    await sleep(delay * 2);
                }
            } catch (e) {
                if (i === retries) throw e;
            }
            if (i < retries) await sleep(delay);
        }
        return null;
    }

    let matchCounter = 0;
    function walkAndReplace(node, matchesToFetch) {
        if (node.nodeType === Node.TEXT_NODE) {
            const text = node.nodeValue;
            const regex = /\b[a-zA-Z0-9]*[a-zA-Z]+[a-zA-Z0-9]*-[a-zA-Z0-9]+\b/gi;

            const matches = [];
            let match;
            while ((match = regex.exec(text)) !== null) {
                matches.push({
                    text: match[0],
                    index: match.index,
                    length: match[0].length
                });
            }

            if (matches.length > 0) {
                const fragments = [];

                if (matches[0].index > 0) {
                    fragments.push(document.createTextNode(text.substring(0, matches[0].index)));
                }

                for (let i = 0; i < matches.length; i++) {
                    const currentMatch = matches[i];
                    const upperMatchText = currentMatch.text.toUpperCase();
                    const blockEndIndex = (i + 1 < matches.length) ? matches[i+1].index : text.length;

                    const blockText = text.substring(currentMatch.index, blockEndIndex);
                    fragments.push(document.createTextNode(blockText));

                    const container = document.createElement('div');
                    container.className = 'inserted-jacket-container';
                    container.style.cssText = 'margin: 8px 0; display: block;';

                    const placeholder = document.createElement('span');
                    const matchId = `jacket-placeholder-${matchCounter++}`;
                    placeholder.id = matchId;
                    placeholder.className = 'inserted-jacket-placeholder';
                    placeholder.style.cssText = 'color: #888; font-size: 11px; display: block; margin: 4px 0; font-style: italic;';
                    placeholder.innerText = `[🔍 正在获取 ${upperMatchText} 的插图...]`;

                    container.appendChild(placeholder);
                    fragments.push(container);

                    matchesToFetch.push({
                        code: upperMatchText,
                        placeholderId: matchId
                    });
                }

                const parent = node.parentNode;
                fragments.forEach(frag => {
                    parent.insertBefore(frag, node);
                });
                parent.removeChild(node);
            }
        } else {
            if (
                node.nodeName !== 'SCRIPT' &&
                node.nodeName !== 'STYLE' &&
                node.nodeName !== 'TEXTAREA' &&
                !node.classList?.contains('inserted-jacket-container')
            ) {
                const children = Array.from(node.childNodes);
                children.forEach(child => walkAndReplace(child, matchesToFetch));
            }
        }
    }

    function walkAndReplaceNodes(textNodes, matchesToFetch) {
        textNodes.forEach(node => {
            const text = node.nodeValue;
            const regex = /\b[a-zA-Z0-9]*[a-zA-Z]+[a-zA-Z0-9]*-[a-zA-Z0-9]+\b/gi;

            const matches = [];
            let match;
            while ((match = regex.exec(text)) !== null) {
                matches.push({
                    text: match[0],
                    index: match.index,
                    length: match[0].length
                });
            }

            if (matches.length > 0) {
                const fragments = [];

                if (matches[0].index > 0) {
                    fragments.push(document.createTextNode(text.substring(0, matches[0].index)));
                }

                for (let i = 0; i < matches.length; i++) {
                    const currentMatch = matches[i];
                    const upperMatchText = currentMatch.text.toUpperCase();
                    const blockEndIndex = (i + 1 < matches.length) ? matches[i+1].index : text.length;

                    const blockText = text.substring(currentMatch.index, blockEndIndex);
                    fragments.push(document.createTextNode(blockText));

                    const container = document.createElement('div');
                    container.className = 'inserted-jacket-container';
                    container.style.cssText = 'margin: 8px 0; display: block;';

                    const placeholder = document.createElement('span');
                    const matchId = `jacket-placeholder-${matchCounter++}`;
                    placeholder.id = matchId;
                    placeholder.className = 'inserted-jacket-placeholder';
                    placeholder.style.cssText = 'color: #888; font-size: 11px; display: block; margin: 4px 0; font-style: italic;';
                    placeholder.innerText = `[🔍 正在获取 ${upperMatchText} 的插图...]`;

                    container.appendChild(placeholder);
                    fragments.push(container);

                    matchesToFetch.push({
                        code: upperMatchText,
                        placeholderId: matchId
                    });
                }

                const parent = node.parentNode;
                if (parent) {
                    fragments.forEach(frag => {
                        parent.insertBefore(frag, node);
                    });
                    parent.removeChild(node);
                }
            }
        });
    }

    async function fetchSingleImage(code) {
        const searchBaseUrl = `${window.location.origin}/cn/vl_searchbyid.php?keyword=${encodeURIComponent(code)}`;
        const response = await fetchWithRetry(searchBaseUrl, 2, 800);
        if (!response) return null;
        const htmlText = await response.text();

        const parser = new DOMParser();
        let doc = parser.parseFromString(htmlText, 'text/html');
        let imgEl = doc.querySelector('#video_jacket_img');

        if (!imgEl) {
            const videoEls = doc.querySelectorAll('.videos .video');
            let targetHref = null;

            for (const videoEl of videoEls) {
                const idEl = videoEl.querySelector('.id');
                if (idEl) {
                    const videoIdText = idEl.textContent.trim().toUpperCase();
                    if (videoIdText === code.toUpperCase()) {
                        const anchor = videoEl.querySelector('a');
                        if (anchor) {
                            targetHref = anchor.getAttribute('href');
                            break;
                        }
                    }
                }
            }

            if (targetHref) {
                const nextUrl = new URL(targetHref, searchBaseUrl).href;
                await sleep(500);
                const nextResponse = await fetchWithRetry(nextUrl, 2, 800);
                if (nextResponse) {
                    const nextHtmlText = await nextResponse.text();
                    const nextDoc = parser.parseFromString(nextHtmlText, 'text/html');
                    imgEl = nextDoc.querySelector('#video_jacket_img');
                }
            }
        }

        if (imgEl) {
            let src = imgEl.getAttribute('src');
            if (src) {
                if (src.startsWith('//')) {
                    src = 'https:' + src;
                } else if (src.startsWith('/')) {
                    src = window.location.origin + src;
                }
                return src;
            }
        }
        return null;
    }

    function setupImageInteraction(img, code) {
        let clickTimeout = null;

        img.addEventListener('click', () => {
            clearTimeout(clickTimeout);
            clickTimeout = setTimeout(() => {
                toggleImageZoom(img);
            }, 250);
        });

        img.addEventListener('dblclick', (e) => {
            clearTimeout(clickTimeout);
            e.preventDefault();
            const base64Str = utf8ToBase64(code);
            const magnetUrl = `https://clm.cc/search?word=${base64Str}`;
            window.open(magnetUrl, '_blank');
        });
    }

    function toggleImageZoom(img) {
        let overlay = document.getElementById('jacket-zoom-overlay');
        if (overlay) {
            overlay.remove();
            return;
        }

        overlay = document.createElement('div');
        overlay.id = 'jacket-zoom-overlay';
        overlay.style.cssText = `
            position: fixed;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            background: rgba(0,0,0,0.85);
            z-index: 10000000;
            display: flex;
            align-items: center;
            justify-content: center;
            cursor: zoom-out;
        `;

        const zoomImg = document.createElement('img');
        zoomImg.src = img.src;
        zoomImg.style.cssText = `
            width: 75vw;
            height: 85vh;
            object-fit: contain;
            border-radius: 4px;
            box-shadow: 0 4px 20px rgba(0,0,0,0.5);
        `;

        overlay.appendChild(zoomImg);
        document.body.appendChild(overlay);

        overlay.addEventListener('click', () => {
            overlay.remove();
        });
    }

    async function startImageFetchQueue(matchesToFetch) {
        const queue = [...matchesToFetch];
        const imgCache = {};

        while (queue.length > 0) {
            const task = queue.shift();
            if (!task) continue;

            const { code, placeholderId } = task;
            const placeholderEl = document.getElementById(placeholderId);

            try {
                let imgUrl = imgCache[code];
                if (imgUrl === undefined) {
                    await sleep(1500 + Math.random() * 1000);
                    imgUrl = await fetchSingleImage(code);
                    imgCache[code] = imgUrl;
                }

                if (placeholderEl) {
                    if (imgUrl) {
                        const img = document.createElement('img');
                        img.src = imgUrl;
                        img.className = 'inserted-jacket-img';
                        img.style.cssText = 'max-width: 100%; max-height: 400px; display: block; border-radius: 4px; box-shadow: 0 1px 5px rgba(0,0,0,0.15); cursor: zoom-in; transition: transform 0.2s, opacity 0.3s;';

                        setupImageInteraction(img, code);
                        placeholderEl.parentNode.replaceChild(img, placeholderEl);
                    } else {
                        placeholderEl.style.color = '#ff4d4f';
                        placeholderEl.style.fontWeight = 'bold';
                        placeholderEl.innerText = `[❌ 未找到 ${code} 的封面图片]`;
                    }
                }
            } catch (e) {
                console.error(`[插图失败] 代码: ${code}`, e);
                if (placeholderEl) {
                    placeholderEl.style.color = '#ff4d4f';
                    placeholderEl.style.fontWeight = 'bold';
                    placeholderEl.innerText = `[⚠️ 获取 ${code} 出错]`;
                }
            }
        }
    }

    insertImgItem.addEventListener('click', () => {
        customCtxMenu.style.display = 'none';
        if (!activePostTable) return;

        activePostTable.querySelectorAll('.inserted-jacket-container').forEach(el => el.remove());

        const postTextEl = activePostTable.querySelector('.posttext');
        if (!postTextEl) {
            alert('未能在该帖子内定位到正文容器！');
            return;
        }

        const matchesToFetch = [];
        walkAndReplace(postTextEl, matchesToFetch);

        if (matchesToFetch.length > 0) {
            startImageFetchQueue(matchesToFetch);
        } else {
            alert('未在此帖子中找到符合规则的代码。');
        }
    });

    insertSelectionBtn.addEventListener('click', () => {
        const selection = window.getSelection();
        if (selection && selection.rangeCount > 0) {
            const range = selection.getRangeAt(0);

            let startNode = range.startContainer;
            let startOffset = range.startOffset;
            let endNode = range.endContainer;
            let endOffset = range.endOffset;

            if (startNode.nodeType === Node.TEXT_NODE && startOffset > 0) {
                const nextNode = startNode.splitText(startOffset);
                if (endNode === startNode) {
                    endNode = nextNode;
                    endOffset = endOffset - startOffset;
                }
                startNode = nextNode;
                startOffset = 0;
            }
            if (endNode.nodeType === Node.TEXT_NODE && endOffset < endNode.nodeValue.length) {
                endNode.splitText(endOffset);
            }

            const newRange = document.createRange();
            newRange.setStart(startNode, 0);
            if (endNode.nodeType === Node.TEXT_NODE) {
                newRange.setEnd(endNode, endNode.nodeValue.length);
            } else {
                newRange.setEnd(endNode, endOffset);
            }

            const textNodes = [];
            const commonAncestor = newRange.commonAncestorContainer;

            if (commonAncestor.nodeType === Node.TEXT_NODE) {
                textNodes.push(commonAncestor);
            } else {
                const walker = document.createTreeWalker(
                    commonAncestor,
                    NodeFilter.SHOW_TEXT,
                    {
                        acceptNode: function(node) {
                            if (newRange.intersectsNode(node)) {
                                return NodeFilter.FILTER_ACCEPT;
                            }
                            return NodeFilter.FILTER_REJECT;
                        }
                    }
                );

                let currentNode = walker.nextNode();
                while (currentNode) {
                    textNodes.push(currentNode);
                    currentNode = walker.nextNode();
                }
            }

            const matchesToFetch = [];
            walkAndReplaceNodes(textNodes, matchesToFetch);

            if (matchesToFetch.length > 0) {
                startImageFetchQueue(matchesToFetch);
            } else {
                alert('未在选中的文本中找到符合规则的代码。');
            }

            selection.removeAllRanges();
        }
        searchContainer.style.display = 'none';
    });

})();
