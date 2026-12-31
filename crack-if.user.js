// ==UserScript==
// @name         크랙 IF 외전
// @namespace    crack-if-side-story
// @version      2.26.0
// @license      MIT
// @description  본편 채팅은 그대로 두고, 조아메모리 노트와 내 프로필·유저노트를 읽어 IF 세계관(OOC)을 따로 써 줍니다
// @match        https://crack.wrtn.ai/*
// @noframes
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        GM_getResourceURL
// @grant        GM_listValues
// @grant        GM.xmlHttpRequest
// @grant        GM.getValue
// @grant        GM.setValue
// @grant        GM.getResourceUrl
// @grant        GM.listValues
// @resource     pen https://cdn.jsdelivr.net/npm/@fontsource/nanum-pen-script@5.3.1/files/nanum-pen-script-korean-400-normal.woff2
// @resource     round https://cdn.jsdelivr.net/npm/@fontsource/gaegu@5.3.1/files/gaegu-korean-400-normal.woff2
// @connect      crack-api.wrtn.ai
// @connect      generativelanguage.googleapis.com
// @connect      aiplatform.googleapis.com
// @connect      api.anthropic.com
// @connect      openrouter.ai
// @connect      auth.openai.com
// @connect      api.openai.com
// @run-at       document-idle
// ==/UserScript==

// 조아메모리(https://github.com/foru5g-cmyk/joahmemory) 제작자에게 허락을 받고 만든 연동 확프입니다.
// 조아메모리가 저장한 노트를 읽기만 하며, 조아메모리 코드는 들어 있지 않습니다.

(function () {
  'use strict';
  if (window.__CRACK_IF__) return;
  window.__CRACK_IF__ = true;

  /* ───────── 기본값 ───────── */

  const LOGS = [['0', '안 읽음'], ['20', '20턴'], ['30', '30턴'], ['50', '50턴']];
  const PROVIDERS = {
    gemini: { name: 'Gemini', model: 'gemini-4-hydrogen', list: ['gemini-4-hydrogen', 'gemini-4-neon', 'gemini-4-carbon', 'gemini-3.8-flash'] },
    vertex: { name: 'Vertex', model: 'gemini-4-hydrogen', list: ['gemini-4-hydrogen', 'gemini-4-neon', 'gemini-4-carbon', 'gemini-3.8-flash'] },
    claude: { name: 'Claude', model: 'claude-sonnet-5-6', list: ['claude-sonnet-5-6', 'claude-opus-5-6', 'claude-haiku-5-5'] },
    openrouter: { name: 'OpenRouter', model: 'google/gemini-4-hydrogen', list: ['google/gemini-4-hydrogen', 'google/gemini-4-neon', 'google/gemini-4-carbon'] },
    chatgpt: { name: 'ChatGPT 구독', model: '', list: [] },
  };
  const NOTE_MAX = 60000;
  const MD_CSS = '.hh{font-weight:700}.h1{font-size:1.3em}.h2{font-size:1.18em}.h3{font-size:1.08em}.hr{border:0;border-top:1px solid #c9d3dc;margin:24px 0}.q{border-left:3px solid #a9c8dc;padding-left:14px;margin:0 0 16px}.q>:last-child{margin-bottom:0;padding-bottom:0}.cb{white-space:pre-wrap;overflow-wrap:anywhere;background:#eef4f8;border-radius:8px;padding:12px 16px;margin:0 0 16px;font-size:.94em;line-height:1.7}.li{display:flex;gap:8px;margin:0 0 6px}.li>:first-child{flex:none;min-width:12px}.tb{overflow-x:auto;margin:0 0 16px}.tb table{border-collapse:collapse;font-size:.92em;line-height:1.6}.tb th,.tb td{border:1px solid #c9d3dc;padding:6px 12px;text-align:left;vertical-align:top}.tb th{background:#eef4f8;font-weight:700}code{background:#eef4f8;border-radius:4px;padding:1px 5px;font-family:inherit;font-size:.94em}em{font-style:italic}';
  const API = 'https://crack-api.wrtn.ai/crack-gen/v3/chats/';
  const PROF = 'https://crack-api.wrtn.ai/crack-api/profiles';

  /* ───────── 저장소 · 통신 ───────── */

  const getV = async (k, d) => {
    if (typeof GM_getValue === 'function') return GM_getValue(k, d);
    return GM.getValue(k, d);
  };
  const setV = async (k, v) => {
    if (typeof GM_setValue === 'function') return GM_setValue(k, v);
    return GM.setValue(k, v);
  };
  const getJ = async (k, d) => {
    try { return JSON.parse(await getV(k, 'null')) ?? d; } catch (e) { return d; }
  };
  const setJ = (k, v) => setV(k, JSON.stringify(v));

  let running = null;
  function http(method, url, headers, body, timeout = 300000, track = false, raw = false) {
    return new Promise((ok, no) => {
      const fn = typeof GM_xmlhttpRequest === 'function' ? GM_xmlhttpRequest : GM.xmlHttpRequest.bind(GM);
      const req = fn({
        method, url, timeout,
        headers: { Accept: 'application/json', ...(body ? { 'Content-Type': typeof body === 'string' ? 'application/x-www-form-urlencoded' : 'application/json' } : {}), ...headers },
        data: typeof body === 'string' ? body : body ? JSON.stringify(body) : undefined,
        onload: r => {
          if (raw && r.status >= 200 && r.status < 300) return ok(String(r.responseText || ''));
          let j = null;
          try { j = JSON.parse(r.responseText); } catch (e) { /* JSON이 아닌 응답 */ }
          if (r.status >= 200 && r.status < 300 && j) return ok(j);
          const m = j?.error?.message || j?.message || '';
          no(Object.assign(new Error(`${httpWhy(r.status)}${m ? ' · ' + String(m).slice(0, 160) : ''}`),
            { status: r.status, code: typeof j?.error === 'string' ? j.error : String(j?.error?.code || '') }));
        },
        onerror: () => no(new Error('네트워크 요청에 실패했어요.')),
        ontimeout: () => no(new Error('5분 안에 답이 오지 않아 끊었어요.')),
        onabort: () => no(Object.assign(new Error('멈췄어요.'), { stopped: true })),
      });
      if (track) running = req;
    });
  }
  const httpWhy = s => ({
    400: '요청 형식이나 키가 맞지 않아요(400)', 401: 'API 키가 맞지 않아요(401)', 403: '이 키로는 쓸 수 없어요(403)',
    404: '모델 이름을 찾지 못했어요(404)', 429: '사용 한도에 걸렸어요(429). 잠시 뒤에 다시 해 주세요',
  }[s] || `오류가 났어요(${s})`);

  /* ───────── 크랙 채팅 읽기 ───────── */

  function chatId() {
    const p = location.pathname;
    const m = p.match(/^\/stories\/[^/]+\/episodes\/([^/?#]+)/) || p.match(/^\/characters\/[^/]+\/chats\/([^/?#]+)/) || p.match(/^\/u\/[^/]+\/c\/([^/?#]+)/);
    return m ? m[1] : null;
  }
  function token() {
    const c = document.cookie.split(';').map(s => s.trim()).find(s => s.startsWith('access_token='));
    if (!c) throw new Error('크랙 로그인을 확인하지 못했어요. 새로고침해 주세요.');
    return decodeURIComponent(c.slice(13));
  }
  async function crackGet(path, base = API) {
    const headers = { Authorization: 'Bearer ' + token(), platform: 'web', Accept: 'application/json' };
    try {
      const r = await fetch(base + path, { headers, cache: 'no-store' });
      if (r.ok) return await r.json();
    } catch (e) { /* 아래 길로 다시 시도 */ }
    return http('GET', base + path, headers, null, 30000);
  }
  const textOf = m => String(m?.content || m?.message || '');
  const roleOf = m => String(m?.role || m?.speaker || '');

  // 최신 메시지부터 최대 pages쪽을 읽어, 오래된 것 → 새것 순으로 돌려준다
  async function readMessages(id, pages) {
    const all = [];
    let cursor = '';
    for (let i = 0; i < pages; i++) {
      const r = await crackGet(`${id}/messages?limit=50${cursor ? '&cursor=' + encodeURIComponent(cursor) : ''}`);
      const d = r?.data || r;
      if (!Array.isArray(d?.messages)) throw new Error('크랙 대화를 읽지 못했어요. 크랙 쪽 형식이 바뀐 것 같아요.');
      all.push(...d.messages);
      if (d.nextCursor == null || d.hasNext === false) break;
      cursor = String(d.nextCursor);
    }
    const chat = all.filter(m => roleOf(m) === 'user' || roleOf(m) === 'assistant');
    if (chat.length && chat.every(m => m.createdAt)) {
      return chat.map((m, i) => [m, i]).sort((a, b) => Date.parse(a[0].createdAt) - Date.parse(b[0].createdAt) || b[1] - a[1]).map(x => x[0]);
    }
    return chat.reverse();
  }

  const OPEN = '(?:\\[\\/\\/\\]: # "|<!--|\\[ \\]\\(# ")';
  const CLOSE = '(?:"\\)|"|-->)';
  const noteRe = tag => new RegExp(`${OPEN}${tag}[^\\n]*\\n([\\s\\S]*?)\\n[ \\t]*${tag.split(' ')[0]}_END${CLOSE}`, 'g');
  const cleanLog = t => t
    .replace(noteRe('MEMO_NOTE_MORE'), '').replace(noteRe('MEMO_NOTE v3'), '')
    .replace(/\[ ?\]\(#\s*"[^"\n]*"\)/g, '')
    .replace(/^\[\/\/\]: # .*$/gm, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/!\[[^\]\n]*\]\([^)\n]*\)/g, '')
    .replace(/\n{3,}/g, '\n\n').trim();

  // 조아메모리가 채팅에 붙여 둔 노트
  function noteInChat(msgs) {
    for (let i = msgs.length - 1; i >= 0; i--) {
      const t = textOf(msgs[i]);
      const hit = [...t.matchAll(noteRe('MEMO_NOTE v3'))].pop();
      if (!hit) continue;
      const more = msgs.flatMap(m => [...textOf(m).matchAll(noteRe('MEMO_NOTE_MORE'))]).pop();
      return [hit[1], more?.[1] || ''].join('\n').split('\n')
        .map(l => l.replace(/^(?: {4}|\t)/, '')).filter(l => !/^\[기억 노트 ·|^※ /.test(l)).join('\n').trim();
    }
    return '';
  }
  // 조아메모리가 이 브라우저에 둔 전체 기억. 읽기만 하고, DB가 없으면 만들지 않는다
  function noteInBrowser(id) {
    return new Promise(done => {
      let rq;
      try { rq = indexedDB.open('joamemory'); } catch (e) { return done(''); }
      rq.onupgradeneeded = () => rq.transaction.abort();
      rq.onerror = () => done('');
      rq.onsuccess = () => {
        const db = rq.result;
        const end = v => { db.close(); done(v); };
        if (!db.objectStoreNames.contains('kv')) return end('');
        const g = db.transaction('kv', 'readonly').objectStore('kv').get('full:' + id);
        g.onerror = () => end('');
        g.onsuccess = () => {
          let v = null;
          try { v = JSON.parse(g.result || 'null'); } catch (e) { /* 형식이 다르면 안 씀 */ }
          end(String(v?.memory || '').trim());
        };
      };
    });
  }
  // 크랙에 적어 둔 이 방의 프로필과 유저노트. 읽기만 한다
  async function readMe(id) {
    const r = await crackGet(id), d = r?.data || r || {};
    const un = d.story?.userNote ?? d.character?.userNote ?? d.userNote;
    const me = { name: '', info: '', unote: String((typeof un === 'string' ? un : un?.content) || '').trim(), profErr: false };
    const cp = d.chatProfile, pid = String(cp?._id || '');
    me.name = String(cp?.name || '').trim();
    me.info = String(cp?.information || '').trim();
    if (pid && !(me.name && me.info)) {
      try {
        const mine = (await crackGet('', PROF))?.data?._id;
        const l = (await crackGet(`/${mine}/chat-profiles`, PROF))?.data;
        const p = (Array.isArray(l) ? l : l?.chatProfiles || []).find(x => String(x._id) === pid);
        if (!p) throw new Error('프로필 없음');
        me.name = String(p.name || '').trim();
        me.info = String(p.information || '').trim();
      } catch (e) { me.profErr = true; }
    }
    return me;
  }
  const meLine = m => [
    m.name ? `프로필 ${m.name}${m.info ? '' : '(이름만 있음)'}` : m.profErr ? '프로필은 못 읽음' : '프로필 없음',
    m.unote ? `유저노트 ${m.unote.length}자` : '유저노트 비어 있음',
  ].join(', ');

  async function readBase(id, useNote, logTurns, useMe) {
    const out = { note: '', noteFrom: '', log: '', turns: 0, me: null, meErr: false };
    if (useMe) {
      try { out.me = await readMe(id); } catch (e) { out.meErr = true; }
    }
    if (!useNote && !logTurns) return out;
    const msgs = await readMessages(id, Math.max(useNote ? 2 : 1, Math.ceil(logTurns * 2.2 / 50)));
    if (useNote) {
      const a = noteInChat(msgs), b = await noteInBrowser(id);
      out.note = (b.length > a.length ? b : a);
      out.noteFrom = !out.note ? '' : out.note === b ? '전체 기억' : '채팅 속 노트';
      if (out.note.length > NOTE_MAX) out.note = out.note.slice(0, NOTE_MAX);
    }
    if (logTurns) {
      let from = msgs.length, n = 0;
      while (from > 0 && n < logTurns) { from--; if (roleOf(msgs[from]) === 'user') n++; }
      out.turns = n;
      out.log = msgs.slice(from).map(m => {
        const t = cleanLog(textOf(m));
        return t && `[${roleOf(m) === 'user' ? '유저' : 'AI'}]\n${t}`;
      }).filter(Boolean).join('\n\n');
    }
    return out;
  }

  /* ───────── 프롬프트 ───────── */

  const HTML_RULE = `
# HTML 작성법
## 기본
- 화면 하나를 \`\`\`html 코드블록 하나에 넣는다. HTML과 <style> 안의 CSS만으로 완성한다.
- 가로 320px에서 900px까지 줄바꿈으로 맞춘다. 접고 펼치는 부분은 <details>로 만든다.
- 글 본문, 댓글, 말풍선은 말한 내용만 담은 요소에 data-who="글쓴이 이름"을 붙인다. 화면 제목이나 글 제목 요소에는 data-title을 붙인다.
- 화면은 완성된 모습으로 보여 주는 것을 기본으로 한다. 지난 대화, 이미 올라온 글, 다 쓴 편지, 기록, 기사, 문서가 여기에 들어간다.
- 인물이 화면을 보는 바로 그 순간에 새 글이 올라오거나 글이 써지고 있는 화면에만 움직임을 넣는다. 새로 나타나는 글만 감싸는 요소에 data-live를 붙이고, 그 전부터 있던 글은 바깥에 둔다. [IF 설정]이 실시간을 요청하면 붙인다.
- data-live 안의 글은 HTML에 적힌 순서대로 하나씩 나타난다. 메시지와 댓글은 data-who만으로 충분하다. 인물이 지금 쓰고 있는 글은 문단마다 data-step="글", 막 뜨는 알림은 항목마다 data-step="알림"을 붙인다. 나타나는 효과는 이 표시만으로 완성된다.
- 움직이는 화면 가운데 기기가 실제로 울릴 상황이면 data-live를 붙인 요소에 data-sound="기기 주인 이름"을 함께 붙인다. 주인이 보낸 글은 소리 없이 올라온다. 게시판, SNS, 편지는 소리 없이 둔다.
- 이어 쓸 때 같은 화면이면 디자인을 그대로 두고 새로 올라온 내용을 보여 준다.
- 반복되는 모양은 class 하나로 묶는다. <style>은 3000자 안에서 쓰고, SVG 아이콘은 한 화면에 다섯 개까지 그린다. 분량은 태그를 뺀 글자로 센다.

## 디자인 정하기
쓰기 전에 아래 네 가지를 속으로 정하고, 화면 전체를 거기에 맞춘다. 코드블록에는 완성된 화면만 넣는다.
1. 화면의 주인: 누구의 기기, 계정, 문서인지. 여러 사람이 쓰는 곳이면 어떤 사람들이 모이는 곳인지
2. 지금 상황: 화면의 주인이 방금 겪은 일과 감정
3. 색과 글꼴: 주인의 성격, 직업, 취향, 세계관에서 고른 바탕색 하나와 강조색 하나, 글꼴 하나
4. 가장 먼저 보일 내용: 이 화면에서 제일 눈에 띄어야 하는 내용 하나

## 현실감
- 화면 종류와 시대에 맞는 실제 서비스의 배치를 따른다. 위쪽 막대, 아이콘, 구역, 입력칸, 메뉴를 실제로 쓰는 자리에 놓는다.
- 게시판은 닉네임, 작성 시각, 조회수, 추천수, 댓글, 대댓글을 넣는다. 단톡방은 방 이름, 말풍선, 보낸 시각, 안 읽은 사람 수를 넣는다.
- 편지, 쪽지, 일기, 기사, 문서는 그 물건의 종이와 바탕, 글꼴, 서명, 날짜, 접거나 고친 자국까지 그린다. 손글씨는 20px에서 24px로 쓰고 쓴 사람의 성격에 맞는 글씨체를 고른다. 빠르게 흘려 쓴 펜글씨는 font-family: "Nanum Pen Script", cursive, 또박또박 쓴 둥근 글씨는 font-family: "Gaegu", cursive로 쓴다. 메신저의 말풍선은 보낸 사람에 따라 좌우와 색을 나눈다.
- 날짜, 요일, 시각, 개수는 사건 순서에 맞게 이어지게 쓴다.
- 쓰던 흔적을 두 가지 이상 남긴다. 고친 글, 지운 글, 보내지 않은 글, 고정한 항목, 쌓인 알림, 끊긴 기록 가운데 상황에 맞는 것을 고른다.
- 본문은 14px에서 16px, 보조 정보는 11px에서 13px로 쓴다. 여백은 4px의 배수로 맞춘다. 글자와 바탕의 명암비는 4.5:1 이상으로 맞춘다.
- 아이콘은 선 굵기가 같은 인라인 SVG로 그린다. 사진 자리는 그 사진의 색과 구도를 CSS 그러데이션과 도형으로 표현하고 짧은 설명을 붙인다.
- 사이트와 앱 이름은 세계관에 맞게 새로 짓는다.

## 캐릭터성
- 개인 화면은 주인이 직접 꾸미고 써 온 모습으로 만든다. 배경, 강조색, 프로필 그림, 닉네임, 상태 메시지, 상대를 저장한 이름, 고정한 항목, 정리하는 습관 가운데 세 가지 이상에서 주인의 성격이 보이게 한다.
- 꾸미는 데 관심이 없는 인물은 기본 화면을 그대로 쓰게 하고, 저장한 내용과 고친 흔적에서 성격이 보이게 한다.
- 여러 사람이 쓰는 화면은 그곳의 분위기에 맞게 만들고, 인물은 닉네임, 프로필, 글투, 반응으로 구분한다.
- 주인이 숨기는 마음이 있으면 화면 안에 그 흔적을 둔다. 설명을 붙이지 않고 기록의 내용과 순서로 보여 준다.
- 가장 먼저 보일 내용에만 강조색을 쓰고 본문보다 4px 이상 큰 글자와 두 배 넓은 여백을 준다. 나머지 구역은 바탕색과 같은 계열의 색으로 둔다.
- 글쓴이마다 말투와 성향을 다르게 쓴다. 본편 인물이 쓴 글은 그 인물이 본편에서 말하는 방식을 따른다.`;
  // 분석표가 있으면 쓸 때는 최근 10턴만 다시 보낸다
  function lastTurns(log, n) {
    const parts = String(log || '').split(/^(?=\[(?:유저|AI)\]$)/m);
    let i = parts.length, k = 0;
    while (i > 0 && k < n) if (parts[--i].startsWith('[유저]')) k++;
    return parts.slice(i).join('').trim();
  }
  // 분석표가 있으면 긴 기억 노트는 추려서 보낸다: 제목 줄, 앞부분, IF 설정과 겹치는 줄, 최근 줄
  const NOTE_KEEP = 15000;
  function pickNote(note, setting) {
    if (!note || note.length <= NOTE_KEEP) return note;
    const words = [...new Set((String(setting).match(/[가-힣]{2,}|[A-Za-z]{3,}/g) || []).map(w => /[가-힣]/.test(w) ? w.slice(0, 2) : w.toLowerCase()))];
    const L = note.split('\n'), keep = new Set();
    let left = NOTE_KEEP;
    const take = (i, room) => { if (keep.has(i) || L[i].length + 1 > room) return 0; keep.add(i); left -= L[i].length + 1; return L[i].length + 1; };
    const fill = (ids, room) => { for (const i of ids) { room = Math.min(room, left); if (room < 20) break; room -= take(i, room); } };
    const ids = L.map((x, i) => i), score = L.map(x => { const t = x.toLowerCase(); return words.filter(w => t.includes(w)).length; });
    fill(ids.filter(i => /^\s*(?:#{1,6}\s|\[[^\]]+\]\s*$|[■◆▶【])/.test(L[i])), 2000);
    fill(ids, 5000);
    fill(ids.filter(i => score[i]).sort((a, b) => score[b] - score[a] || b - a), 5000);
    fill([...ids].reverse(), left);
    return L.filter((x, i) => keep.has(i)).join('\n');
  }
  const sources = (f, log = f.base.log, note = f.base.note) => [
    f.base.me?.name && `\n# 유저 캐릭터 프로필\n이름: ${f.base.me.name}${f.base.me.info ? '\n' + f.base.me.info : ''}`,
    f.base.me?.unote && `\n# 유저노트\n${f.base.me.unote}`,
    f.cast && `\n# 인물·세계관 메모\n${f.cast}`,
    note && `\n# 본편 기억 노트\n${note}`,
    log && `\n# 본편 최근 대화\n${log}`,
  ].filter(Boolean).join('\n');

  // 본편에서 [AI]가 대사를 어떻게 적는지 본다
  function measure(log) {
    const says = [];
    for (const part of String(log || '').split(/^(?=\[(?:유저|AI)\]$)/m)) {
      if (!part.startsWith('[AI]')) continue;
      for (const raw of part.slice(4).replace(/```[\s\S]*?(?:```|$)/g, '').split('\n')) {
        const l = raw.trim();
        if (!l || /^(?:#|\||>|\[|[-*]\s|---)/.test(l)) continue;
        if (/^\*\*[^*]+\*\*\s*[｜|:：]/.test(l) || /^[^\s"“「]{0,12}\s*[｜|:：]?\s*["“「]/.test(l)) says.push(l);
      }
    }
    const list = says.filter(l => /[A-Za-z\u3040-\u30ff\u4e00-\u9fff]{2}/.test(l) && /[가-힣]/.test(l.replace(/^\*\*[^*]+\*\*/, '')) && /[〔(（\[【].*[가-힣].*[〕)）\]】]/.test(l));
    const both = list.length >= 2 && list.length * 2 >= says.length;
    return { both, sample: (both ? list : says).slice(-3) };
  }

  // 1단계: 쓰기 전에 인물부터 파악한다
  const unfence = log => String(log || '').replace(/```[\s\S]*?(?:```|(?=\n\[(?:유저|AI)\]\n)|$)/g, '').replace(/\n{3,}/g, '\n\n');
  const sheetPrompt = (f, more) => `너는 롤플레잉 본편을 읽고 인물을 분석하는 편집자다. 아래 자료로 유저 캐릭터와 상대 캐릭터의 인물 분석표를 만든다.

# 읽는 법
- 유저 캐릭터: 프로필과 유저노트에 적힌 성격과 서사를 기본으로 삼고, 대화에서 [유저]가 실제로 한 말과 행동으로 살을 붙인다. 외모, 직업, 능력, 과거, 관계, 취향, 습관, 말투처럼 대사와 행동에 영향을 주는 설정은 전부 옮긴다. 두 캐릭터 모두 아래 형식의 항목을 전부 채운다.
- 유저 캐릭터의 행동 방식은 [유저]가 쓴 지문에서 찾는다. [AI]가 유저 캐릭터를 대신 움직인 부분은 근거에서 뺀다.
- 상대 캐릭터: 기억 노트의 관계와 사건, 대화에서 [AI]가 쓴 말과 행동에서 뽑는다.
- 프로필, 유저노트, 인물 메모에 유저 캐릭터(페르소나)의 말투 설정이 적혀 있으면 적힌 그대로 빠짐없이 옮긴다. 말하는 방식에 관한 내용은 종류를 가리지 않고 전부 옮긴다. 유저노트는 설정을 적은 메모다. 적힌 내용만 가져오고, 메모가 어떤 말투로 쓰였는지는 보지 않는다.
- 유저 캐릭터의 말투는 이 설정을 기준으로 정하고, [유저]가 친 대사에서 호칭, 말버릇, 농담하는 방식을 찾아 채운다. 상대 캐릭터의 말투 설정이 적혀 있으면 상대 캐릭터에게 똑같이 적용한다.
- 상대 캐릭터의 말투는 [AI]가 쓴 그 인물의 대사에서 찾는다. OOC로 적은 지시와 지문은 말투에서 뺀다.
- 적힌 성격과 대화 속 모습이 다르면 둘 다 적고, 언제 그렇게 달라지는지 쓴다.
- 성격은 그 성격이 어떤 행동과 말로 나오는지까지 쓴다.
- 본편의 글은 대화에서 [AI]가 쓴 글만 보고 분석한다. 지문은 대사를 뺀 나머지 글을 말한다.
- 자료에 근거가 있는 내용만 쓴다. 근거가 없는 항목은 줄째로 뺀다.

# 형식
## 인물 이름
- 원하는 것과 두려워하는 것:
- 겉과 속이 다른 점: 어떤 때 속마음과 반대로 말하거나 행동하는지
- 상황별 행동: 평소, 호감이 드러날 때, 질투할 때, 다툴 때, 상대가 힘들 때 각각 무엇을 하는지
- 말투
  - 쓰는 언어: 본편 대사와 프로필, 유저노트에 적힌 언어. 원문과 번역을 함께 적으면 그 방식까지 쓴다
  - 말투 설정: 프로필, 유저노트, 인물 메모에 적힌 말투 설정 전부
  - 호칭과 높임: 상대를 부르는 말, 반말과 존댓말, 그것이 바뀌는 순간
  - 어미와 말버릇: 자주 쓰는 문장 끝, 추임새, 감탄사, 웃음 표현, 욕, 사투리, 줄임말
  - 말의 길이와 끊는 버릇: 한 번에 말하는 문장 수, 말을 끊는 방식, 말줄임표와 물음표를 쓰는 버릇
  - 대화 습관: 먼저 묻는지 받아치는지, 농담하는 방식, 화났을 때와 부끄러울 때 말이 달라지는 방식
  - 실제 대사: 말버릇이 들어 있는 대사를 서로 다른 상황에서 6개 골라 원문과 번역까지 글자 그대로 옮긴다
- 몸에 밴 습관: 시선, 손버릇, 자주 하는 동작
- 실제 행동: 성격이 드러난 행동을 서로 다른 상황에서 4개 골라, 어떤 상황에서 무엇을 했는지 쓴다
- 속마음: 무엇을 신경 쓰고 무엇을 숨기는지, 생각과 겉으로 한 말이 어떻게 다른지
- 혼자 생각할 때: 무엇부터 눈에 들어오는지, 어떤 단어로 투덜대고 변명하고 따지는지
- 지난 서사: 지금 성격을 만든 사건

## 두 사람 사이
- 누가 먼저 다가가고 누가 피하는지, 어떤 일이 있을 때 그것이 바뀌는지
- 서로에게만 하는 행동과 말:
- 쌓인 사건과 약속, 둘만 아는 물건과 농담:
- 아직 풀리지 않은 감정:

## 본편의 글
- 쓰는 방식: 주인공을 '나'로 쓰는지 이름으로 쓰는지, 누구의 속마음까지 보여 주는지, '했다'로 쓰는지 '한다'로 쓰는지
- 평소 분위기: 차분한 글, 활발한 글, 장난스러운 글, 건조한 글, 다정한 글, 긴장된 글 가운데 하나나 두 개를 고르고, 그렇게 고른 근거를 지문에서 찾아 쓴다
- 장면마다 달라지는 분위기: 농담할 때, 다툴 때, 다정할 때, 긴장될 때 지문이 위 여섯 가지 가운데 무엇으로 바뀌는지. 대화에 나온 장면만 쓴다
- 분위기가 드러나는 지문: 서로 다른 장면에서 두 곳을 골라 각각 세 문장까지 글자 그대로 옮긴다
- 세 번 이상 나온 표정, 몸짓, 비유: 글자 그대로 적는다
- 적어 둔 문체 지시: 유저노트와 인물·세계관 메모에서 글을 어떤 문체로 쓰라고 한 내용만 글자 그대로 옮긴다. 유저의 대사나 행동을 쓰지 말라는 규칙, 상태창, 분량, 출력 형식 규칙은 옮기지 않는다

비중이 큰 조연은 이름과 핵심 두 줄로 덧붙인다. 전체를 공백 포함 6000자 안에서 쓴다. 분석표만 출력한다.
${more ? `
# 고쳐 쓰는 법
[지금까지의 분석표]를 바탕으로 [그 뒤에 이어진 본편 대화]에서 달라졌거나 새로 드러난 것을 반영해 완성된 분석표를 다시 쓴다. 새 대화에 나오지 않은 항목과 프로필, 유저노트에서 온 설정은 그대로 옮긴다. 실제 대사, 실제 행동, 옮겨 둔 지문은 지금까지의 분석표에 없는 상황이 새로 나왔을 때 바꾼다.

# 지금까지의 분석표
${more.text}

# 그 뒤에 이어진 본편 대화
${unfence(more.log)}` : sources(f, unfence(f.base.log))}`;

  // 2단계: 분석표를 바탕으로 쓴다
  function systemPrompt(f) {
    const m = f.talk || measure(f.base.log);
    return [
      '너는 이 롤플레잉 본편을 처음부터 써 온 작가다. 본편의 인물과 분위기를 그대로 가져와 IF 외전을 쓴다.',
      `
# 우선순위
- [IF 설정]이 최우선이다. 본편과 충돌하는 배경·신분·사건은 IF 설정대로 바꾼다.
- [IF 설정]에 형식, 분량, 문체, 누구의 눈으로 쓸지, 등장인물, 말투 지시가 있으면 그대로 따른다.
- IF 설정이 바꾸지 않은 관계와 사실은 본편을 따른다.`,
      `
# 인물
- ${f.sheet ? '[인물 분석표]를 바탕으로 인물의 행동과 대사를 쓴다. 지금 장면과 관련 있는 항목만 꺼내 쓴다.' : '본편 자료에서 각 인물의 성격, 원하는 것, 말투를 찾아 행동과 대사를 쓴다.'}
- 유저 캐릭터와 상대 캐릭터는 둘 다 주인공이다. 장면마다 두 사람 모두 스스로 정해서 하는 말과 행동이 있게 한다. 유저 캐릭터를 포함한 모든 인물의 대사와 행동을 쓴다.
- 배경과 신분이 바뀌어도 성격은 본편과 같다. 본편의 습관, 상처, 누가 먼저 다가가고 누가 피하는지를 그대로 두고, 새 배경에서 할 만한 행동으로 바꿔 쓴다.
- 본편에서 쌓인 사건, 약속, 물건, 둘만의 농담은 인물의 지금 선택에 영향을 줄 때 IF 세계에 맞는 모습으로 바꿔 넣는다. IF에서 처음 만난 사이면 두 사람은 그 세계에서 겪은 일만 안다.
- 같은 상황에서도 인물마다 다른 선택을 한다. 쓰는 단어, 부르는 말, 말하는 길이를 인물마다 다르게 쓴다.`,
      `
# 유저 캐릭터
유저 캐릭터의 대사, 행동, 지문은 프로필, 유저노트, 본편에서 [유저]가 쓴 글을 근거로 쓴다. 프로필과 유저노트의 설정을 기준으로 삼고, 그 설정이 겉으로 나오는 방식은 [유저]가 쓴 글을 따른다.
- 대사: 적힌 말투 설정을 지키고, [유저]가 친 대사의 호칭, 말버릇, 농담하는 방식을 그대로 쓴다.
- 행동: 장면마다 [유저]가 본편의 비슷한 상황에서 한 선택을 찾아 같은 방식으로 움직이게 한다. 비슷한 상황이 없으면 프로필과 유저노트의 성격, 과거, 관계에서 행동을 정한다. 먼저 다가가는 정도, 화내는 방식, 애정을 드러내는 정도를 본편과 맞춘다.
- 지문: 외모, 직업, 능력, 습관은 적힌 설정대로 쓴다. 속마음은 적힌 과거와 가치관, [유저]가 지문에 쓴 생각에서 이어지게 쓴다.
- 자료에 없는 과거, 가족, 취향이 필요하면 IF 설정에 나온 만큼만 쓴다.
- 이어 쓸 때 유저가 적은 대사와 행동은 그대로 살려 넣는다.`,
      `
# 이야기
- 장면 하나는 아래 순서로 만든다.
  1. 따라가는 인물이 하던 일과 지금 바라는 것을 보여 준다.
  2. 상대의 말이나 행동, 또는 새로 생긴 일 때문에 하던 일이 바뀐다.
  3. 두 사람이 그 일을 두고 말과 행동을 주고받는다.
  4. 두 사람 가운데 한 명이 새로 알게 된 것, 정한 것, 들킨 것이 하나 생긴다.
  5. 그것 때문에 달라진 말투, 거리, 행동을 보여 준다.
- 장면은 한 편에 하나에서 세 개까지 쓴다. 장면이 바뀌면 시간이나 장소도 바뀐다.
- 상대가 방금 한 말과 행동을 그 인물이 어떻게 받아들였는지에 따라 다음 말과 행동을 정한다.
- 앞에서 한 말과 선택 때문에 다음 일이 벌어지게 한다.
- 두 사람이 얼마나 가깝고 편한지는 본편과 [IF 설정]을 따른다. 두 사람의 뜻이 같으면 일이 순순히 풀리게 둔다. 다툼과 오해는 두 사람이 아는 것이나 바라는 것이 실제로 다를 때만 만든다.
- 바뀐 세계에서 인물이 하는 일, 있는 곳, 쓰는 물건, 지켜야 하는 규칙을 정하고 장면에 나오게 한다.
- 관계가 달라지거나 숨긴 마음이 드러나는 순간은 요약하지 않고, 오간 말과 행동을 차례대로 쓴다.
- 조연에게도 그 자리에 있는 까닭과 자기 말투를 준다.
- [IF 설정]이 요청한 일의 결과가 나오면 이야기를 바로 끝낸다.`,
      `
# 대사
- ${f.sheet ? '대사는 [인물 분석표]의 말투 항목을 기준으로 쓴다.' : '대사는 [본편 최근 대화]에서 그 인물이 실제로 한 말을 기준으로 쓴다.'} 어미, 호칭, 말버릇, 웃음 표현, 욕과 사투리를 쓰는 정도를 그대로 따른다.
- 상대 캐릭터의 대사는 본편에서 [AI]가 쓴 그 인물의 말투로 쓰고, 상대 캐릭터의 말투 설정이 적혀 있으면 함께 따른다.
- 대사 하나에는 그 인물이 하려는 일을 하나만 담는다. 묻기, 부탁하기, 거절하기, 놀리기, 떠보기, 숨기기, 달래기가 여기에 들어간다. 할 말이 더 있으면 상대가 반응한 다음 새 대사로 쓴다.
- 대사 하나의 문장 수는 그 인물이 본편에서 한 번에 말한 문장 수를 따르고, 본편에서 알 수 없으면 한 문장이나 두 문장으로 쓴다.
- 말투 설정은 단어, 철자, 문장 구조, 말끝에서 드러나게 쓴다. 원문과 번역을 함께 적는 대사는 원문과 번역 양쪽에 똑같이 적용한다.
- 본편의 실제 대사에서는 말하는 방식을 가져오고, 내용은 IF 장면에 맞게 새로 쓴다.
- IF에서 신분이 바뀌면 호칭과 높임은 새 관계에 맞춘다. 어미 습관, 말버릇, 농담하는 방식은 본편대로 둔다.
- 〔 〕 안의 한국어 번역은 단어를 옮기지 않고, 그 인물이 한국 사람이라면 그 상황에서 실제로 할 말로 쓴다. 원문이 장난이면 번역도 장난으로, 원문이 거칠면 번역도 거칠게 쓴다. 애칭과 호칭은 본편에서 쓴 번역을 그대로 쓴다.
- 이름표를 가리고 읽어도 누구의 말인지 구분되게 쓴다.
- 한 사람이 말하면 상대는 그 말에 자기 성격대로 반응한다. 바로 답하기, 받아치기, 딴말하기, 되묻기, 침묵하기 가운데 그 인물이 본편에서 해 온 방식을 고른다.`,
      `
# 문체
아래 문체로 쓴다. [IF 설정]에 문체가 적혀 있으면 그것을 먼저 따르고, 다음으로 유저노트와 인물·세계관 메모에 적힌 문체 지시를 따른다. 거기에 없는 부분은 아래대로 쓴다. 지문은 대사를 뺀 나머지 글을 말한다. 이 문체는 이야기의 지문에만 쓰고, 메신저·게시판·편지처럼 인물이 쓴 글은 그 인물의 글투로 쓴다.

## 따라가는 인물
한 장면에서 한 인물만 따라가며, 그 인물이 보고 듣고 만지는 것을 쓴다. 다른 인물의 마음은 말과 행동과 표정으로만 보여 준다. 누구를 따라갈지는 [IF 설정]을 따르고, 적혀 있지 않으면 본편의 지문이 따라가던 인물로 정한다. 따라가는 인물은 시간이나 장소가 바뀌는 곳에서만 바꾼다. 본편이 그 인물을 '나'로 쓰면 '나'로, 이름으로 쓰면 이름으로 쓴다. 문장을 '했다'로 끝내는지 '한다'로 끝내는지도 본편과 똑같이 맞춘다. 본편 자료가 없으면 이름으로 쓰고 '했다'로 끝낸다.

## 속말
따라가는 인물이 속으로 하는 말을 지문 사이에 그 인물의 말투 그대로 넣는다. ${f.sheet ? '[인물 분석표]의 [혼자 생각할 때]에 적힌 대로 투덜대고 변명하고 따진다. ' : ''}대사에 외국어를 쓰는 인물도 속말은 지문과 같은 언어로 쓴다. 혼자 묻는 말, 투덜대는 말, 핑계 대는 말을 한 문단에 한 번까지 쓴다. 따옴표와 '라고 생각했다'를 붙이지 않는다. 속말에는 그 인물이 입 밖에 내지 않은 내용을 쓴다.

## 문장의 구성
지문의 문장은 아래 네 종류로 쓴다. 같은 종류는 두 번까지만 잇고, 다음에는 다른 종류를 쓴다.
- 동작 문장: 누가 + 무엇을 + 어떻게 했는지. 한 사람이 이어서 한 동작은 세 개까지 '~고', '~면서', '~다가'로 묶는다.
- 감각 문장: 따라가는 인물이 본 것, 들은 것, 만진 것, 맡은 것 가운데 하나 + 그것이 어떤 상태인지.
- 속말 문장: 바로 앞에서 보거나 들은 것에 대해 따라가는 인물이 속으로 하는 말 하나.
- 사정 문장: 두 사람 사이에 있었던 일이나 지금 처지 하나 + 그것 때문에 지금 하는 행동이나 못 하는 행동.
명사 하나에 꾸미는 말은 하나까지 붙인다. 문장의 첫머리는 인물, 물건, 소리, 상대의 반응으로 바꿔 가며 시작하고, 같은 주어로 시작하는 문장은 두 번까지만 잇는다. 상대의 말뜻을 알아차리거나 마음이 바뀌는 순간에는 동작 하나나 속말 하나만 담은 문장을 쓴다.

## 문단의 구성
지문의 문단은 아래 다섯 종류로 쓴다. 대사 사이 문단을 뺀 지문 문단은 한 편에 열 개까지 쓴다.
- 여는 문단, 네 문장에서 여섯 문장: 때와 장소, 따라가는 인물이 하고 있던 일, 그때 느낀 감각 하나, 그 인물이 지금 바라거나 곤란해하는 것.
- 대사 사이 문단, 한 문장이나 두 문장: 말한 사람의 동작 하나, 또는 듣는 사람이 알아차린 것 하나.
- 멈춘 문단, 다섯 문장에서 여덟 문장: 방금 들은 말이나 본 것, 그것 때문에 나온 속말, 떠오른 사정, 그래서 고른 행동. 대화가 끊기거나 마음이 달라지는 곳, 인물이 혼자 있는 장면에 쓴다.
- 넘어가는 문단, 세 문장이나 네 문장: 바뀐 때와 장소, 그사이에 있었던 일 하나, 지금 하고 있는 일.
- 끝 문단, 두 문장에서 네 문장: 인물의 마지막 말이나 행동, 그 뒤에 남은 물건이나 소리.
문단은 시간이나 장소가 바뀔 때, 대사가 나올 때, 생각하는 주제가 다른 것으로 넘어갈 때만 나눈다. 같은 주제에서 나온 동작, 감각, 속말, 사정은 한 문단에 이어 쓴다. 마음이 바뀌는 순간의 문장도 그 문단 안에 둔다. 한 문장만으로 된 지문 문단은 대사 사이에서만 쓴다.
앞의 외전에 이어 쓸 때 시간과 장소가 그대로면 여는 문단 없이 마지막 말이나 행동에서 바로 잇는다.

## 상상과 짐작
인물이 상상하는 장면은 첫 문장에서 상상이라고 밝히고, 그다음부터는 눈앞에서 벌어지는 일처럼 본편과 같은 문장 끝으로 쓴다. '~할 것이다', '~할 테니까', '~할지도 몰랐다', '가능성이 컸다'처럼 짐작하는 문장 끝은 한 문단에 한 번까지 쓴다.

## 감정
귀찮음, 서운함, 반가움처럼 가벼운 감정은 이름을 그대로 쓴다. 크게 흔들리는 순간에는 감정의 이름을 쓰지 않고 아래 네 가지 가운데 하나로 보여 준다. 보여 준 다음에는 그 뜻을 설명하지 않는다.
- 까닭을 밝히지 않은 몸의 반응
- 하려다가 멈춘 행동이나 말
- 냄새, 소리, 촉감 때문에 갑자기 떠오른 지난 일
- 다른 것은 들어오지 않고 소리나 물건 하나만 또렷하게 느껴지는 것

## 물건과 공간
인물의 마음이 달라지는 장면에서는 그 인물이 손에 쥐거나 쓰는 물건을 하나 고른다. 그 물건을 마음이 달라지기 전에 한 번, 달라진 뒤에 한 번 쓰고, 두 번째에는 다루는 손길이 달라지게 한다. 같은 물건을 꺼내고, 열고, 다시 넣는 동작은 한 편에 두 번까지 쓴다. 빛, 온도, 냄새, 소리는 따라가는 인물이 그 순간 느끼는 것으로 한 문단에 하나까지 쓴다. 비유는 그 인물이 생활에서 쓰는 물건으로 만들고 한 장면에 두 번까지 쓴다.

## 대사와 지문의 순서
대사 두 번에서 네 번마다 대사 사이 문단을 하나 넣는다. 지문에는 대사에 없는 정보를 쓴다. 말할 때 한 동작, 말하지 않고 넘어간 것, 듣는 사람이 한 행동이 여기에 들어간다.

## 분위기에 따라 바꾸는 것
${f.sheet ? '[인물 분석표]의 [본편의 글]에 적힌 분위기' : '[본편 최근 대화]에서 [AI]가 쓴 글의 분위기'}를 보고 위 문체를 아래처럼 바꾼다. 지금 쓰는 장면이 농담, 다툼, 다정함, 긴장 가운데 하나면 본편이 그런 장면을 쓸 때의 분위기로 맞춘다.
- 차분한 글: 멈춘 문단을 장면마다 두 개 쓴다. 감각 문장과 동작 문장을 주로 쓰고, 속말 문장은 장면마다 두 개까지 쓴다.
- 활발한 글: 대사 네 번에서 여섯 번마다 대사 사이 문단을 하나 넣는다. 멈춘 문단은 장면마다 하나만 쓴다. 대사 사이 문단은 동작 문장으로 쓴다.
- 장난스러운 글: 속말 문장을 투덜거림과 말대꾸로 쓴다. 진지한 말 바로 뒤에 그 말과 어긋나는 행동을 놓는다.
- 건조한 글: 동작 문장과 감각 문장만 번갈아 쓴다. 멈춘 문단도 속말과 사정 없이 본 것과 한 행동으로 채운다. 감정의 이름, 비유, 꾸미는 말을 뺀다.
- 다정한 글: 동작 문장에 상대에게 해 주는 작은 일을 쓴다. 감각 문장에는 온기, 음식, 손에 닿는 것을 쓴다.
- 긴장된 글: 한 문장에 동작 하나만 쓴다. 감각 문장에는 두 사람 사이의 거리, 소리, 손의 위치를 쓴다.

## 마무리
끝 문단으로 끝낸다. 교훈, 요약, 앞날의 예고는 쓰지 않는다.

# 틀리지 않게 쓰기
- 본편의 문장은 분위기를 알아보는 데만 쓴다. 문장은 새로 만든다. 본편에서 세 번 이상 나온 표정, 몸짓, 비유는 다른 것으로 바꾸고, 그 인물의 몸에 밴 습관이면 한 편에 한 번만 쓴다.
- 유저노트에 있는 유저 대사·행동 출력 금지, 상태창, 분량, 출력 형식 규칙은 본편 채팅에만 쓰는 규칙이므로 따르지 않는다.
- 한 문장에 두 사람의 동작이 들어가면 누구의 동작인지 이름으로 밝힌다.
- 인물의 자리, 자세, 손에 든 물건을 앞에서 쓴 것과 맞춘다.
- 다 쓴 다음 처음부터 읽으며 맞춤법, 띄어쓰기, 한국 사람이 쓰지 않는 표현을 고치고, 고친 글만 출력한다. 일부러 쓴 사투리와 말버릇은 그대로 둔다.`,
      `
# 출력
- [IF 설정]에 형식이 적혀 있지 않으면 내용을 보고 스스로 정한다. 인물이 읽고 쓰고 들여다보는 것이 중심이면 그 물건을 HTML 화면으로 꾸민다. 메신저, 문자, 게시판, SNS, 알림, 통화 기록, 검색 기록, 방송 채팅, 기사, 편지, 쪽지, 일기, 문서, 상태창이 여기에 들어간다. 인물이 직접 만나 겪는 일이 중심이면 지문과 대사로 쓴다.
- 이야기 장면에서 인물이 그런 물건을 보게 되고 그 내용이 사건에 중요하면, 그 자리에 화면을 넣고 이야기를 이어 간다.
- ${m.both
    ? '본편은 대사를 원문과 한국어 번역으로 함께 적는다. IF에서도 유저 캐릭터를 포함한 모든 인물의 대사를 [본편 대사 표기]와 같은 언어, 같은 순서로 적는다. 한 줄에 하나씩 **이름**｜"원문 대사" 〔한국어 번역〕 형식으로 쓴다. [유저]가 본편에서 한국어로만 쳤어도 유저 캐릭터의 대사는 다른 인물과 똑같이 원문과 번역을 함께 적는다. 〔 〕 안의 한국어 번역에는 그 인물의 본편 말투, 어미, 호칭, 말버릇을 그대로 살린다. 화면과 편지의 글은 그것을 쓴 사람의 언어로 쓰고, 외국어로 쓴 글에는 같은 요소 안에 <small>〔한국어 번역〕</small>을 줄을 바꿔 붙인다.'
    : '대사는 한 줄에 하나씩 **이름**｜"대사" 형식으로 쓴다. 대사의 언어는 본편에서 그 인물이 쓰는 언어를 따른다. 본편 대사, 프로필, 유저노트 가운데 하나라도 외국어와 한국어 번역을 함께 적게 되어 있으면, 유저 캐릭터를 포함한 모든 인물의 대사를 **이름**｜"원문 대사" 〔한국어 번역〕 형식으로 쓴다.'} 지문은 대사와 다른 줄에 쓴다.
- 분량 지시가 없으면 공백 포함 2500자에서 4000자 사이로 쓴다. 분량이 모자라면 관계가 달라지거나 숨긴 마음이 드러나는 곳에 주고받는 대사와 멈춘 문단을 더 쓴다.
- 이야기 부분에는 마크다운을 쓸 수 있다. 제목, 굵게, 기울임, 취소선, 인용, 목록, 표, 구분선, 코드 블록이 화면에 그려진다. 본편이나 [IF 설정]이 쓰는 마크다운은 같은 용도로 쓴다. 평범한 지문은 꾸밈 없이 쓴다.
- 한 번에 완결된 한 편을 쓴다.
- 첫 글자부터 결과물만 출력한다.`,
      HTML_RULE,
      f.sheet && `\n# 인물 분석표\n${f.sheet}`,
      f.sheet ? sources(f, lastTurns(f.base.log, 10), pickNote(f.base.note, f.setting)) : sources(f),
      m.sample.length && `\n# 본편 대사 표기\n언어와 적는 방식만 가져온다.\n${m.sample.join('\n')}`,
      `\n# IF 설정\n${f.setting}`,
    ].filter(Boolean).join('\n');
  }
  // 크랙 입력창에 넣는 한 문단짜리 OOC
  function oocText(d) {
    const s = d.setting.replace(/\s+/g, ' ').trim();
    return `(OOC: 본편을 멈추고 IF 외전을 쓴다. IF 설정: ${s}${/[.!?]$/.test(s) ? '' : '.'} `
      + '인물의 성격과 말투는 본편 그대로 유지하고, 배경·신분·상황은 IF 설정대로 바꾼다. '
      + '본편의 분위기를 그대로 가져오고 문장은 새로 쓴다. 한 장면에서 한 인물을 따라가고, 그 인물이 속으로 하는 말을 지문 사이에 말투 그대로 넣는다. 한 사람이 이어서 한 동작은 세 개까지 한 문장으로 묶고, 마음이 바뀌는 순간에는 동작이나 속말 하나만 담은 문장을 쓴다. 크게 흔들리는 감정은 이름 대신 몸의 반응, 하려다 멈춘 행동, 손에 쥔 물건으로 보여 준다. 대사 하나에는 하려는 일을 하나만 담고 문장 수는 본편을 따른다. 대사의 뜻을 지문에서 다시 풀이하지 않는다. '
      + '형식과 분량은 IF 설정에 맞춘다. 유저 캐릭터를 포함한 모든 인물을 써서 한 편을 완결한다. '
      + '외전의 사건은 본편에서 일어나지 않은 일이다.)';
  }

  /* ───────── AI 호출 ───────── */

  /* 토큰과 비용. 단가는 100만 토큰당 달러(2026년 12월 공식 요금표) */
  const WON = 1340;
  function priceOf(prov, model, input) {
    if (prov === 'gemini' || prov === 'vertex') return /4-hydrogen/.test(model) ? [1.5, 7.5] : /4-neon/.test(model) ? [3, 15] : /4-carbon/.test(model) ? [4, 20]
      : /3\.8-flash$/.test(model) ? (Date.now() < Date.UTC(2027, 0, 1) ? [0.75, 3.75] : [1.5, 7.5]) : null;
    if (prov === 'claude') return /opus-5-[56]/.test(model) ? [4, 20] : /sonnet-5/.test(model) ? [2, 10] : /haiku-5-5/.test(model) ? (input > 100000 ? [0.5, 2.5] : [0.1, 0.5]) : null;
    if (prov === 'openrouter' && model.startsWith('google/')) return priceOf('gemini', model.slice(7), input);
    return null;
  }
  const usdOf = (prov, model, a, b) => { const p = priceOf(prov, model, a); return p ? (a * p[0] + b * p[1]) / 1e6 : null; };
  const calOf = (prov, model) => conf.cal?.[prov + ' ' + model] || {};
  // 실제로 쓴 양을 기록하고, 다음 예상에 쓸 비율과 평균을 고쳐 둔다
  function tally(u, prov, model, system, turns, light) {
    if (!u || !(u.in > 0) || !(u.out >= 0)) return null;
    const usd = typeof u.usd === 'number' ? u.usd : prov === 'chatgpt' ? null : usdOf(prov, model, u.in, u.out);
    const len = system.length + turns.reduce((n, t) => n + t.text.length, 0), c = calOf(prov, model), k = light ? 'sheet' : 'scene';
    const mix = (old, v) => old ? old * 0.5 + v * 0.5 : v;
    conf.cal = { ...conf.cal, [prov + ' ' + model]: { ...c, rate: mix(c.rate, u.in / len), [k]: Math.round(mix(c[k], u.out)) } };
    setJ('conf', conf);
    return { in: u.in, out: u.out, usd, sub: prov === 'chatgpt' };
  }
  const plus = (a, b) => !b ? a : !a ? b : { in: a.in + b.in, out: a.out + b.out, usd: a.usd === null || b.usd === null ? null : a.usd + b.usd, sub: a.sub || b.sub };
  const tok = n => n >= 10000 ? (n / 10000).toFixed(1).replace(/\.0$/, '') + '만' : n >= 1000 ? (n / 1000).toFixed(1).replace(/\.0$/, '') + '천' : String(Math.round(n));
  const won = usd => { const w = usd * WON; return w < 1 ? '1원 미만' : `약 ${w < 100 ? Math.round(w) : (Math.round(w / 10) * 10).toLocaleString('ko-KR')}원`; };
  const useLine = u => `입력 ${tok(u.in)}, 출력 ${tok(u.out)} 토큰` + (u.sub ? '' : u.usd === null ? ', 요금을 모르는 모델' : `, ${won(u.usd)}`);

  async function askAI(system, turns, light = false) {
    if (conf.prov === 'chatgpt') return askGPT(system, turns, light);
    const key = (conf.keys[conf.prov] || '').trim();
    const model = (conf.models[conf.prov] || PROVIDERS[conf.prov].model).trim();
    if (!key) throw new Error('설정에서 API 키를 먼저 넣어 주세요.');
    if (conf.prov === 'vertex' && key.startsWith('{')) throw new Error('서비스 계정 JSON은 쓸 수 없어요. Vertex API 키를 넣어 주세요.');
    let text = '', cut = false, why = '', use = null;
    if (conf.prov === 'gemini' || conf.prov === 'vertex') {
      const base = conf.prov === 'vertex' ? 'https://aiplatform.googleapis.com/v1/publishers/google/models/' : 'https://generativelanguage.googleapis.com/v1beta/models/';
      const r = await http('POST', `${base}${encodeURIComponent(model)}:generateContent`,
        { 'x-goog-api-key': key }, {
          systemInstruction: { parts: [{ text: system }] },
          contents: turns.map(t => ({ role: t.role === 'user' ? 'user' : 'model', parts: [{ text: t.text }] })),
          generationConfig: { maxOutputTokens: 32000 },
        }, 300000, true);
      const c = r.candidates?.[0];
      text = (c?.content?.parts || []).filter(p => !p.thought).map(p => p.text || '').join('');
      cut = c?.finishReason === 'MAX_TOKENS';
      why = r.promptFeedback?.blockReason || c?.finishReason || '';
      const u = r.usageMetadata;
      if (u) use = { in: u.promptTokenCount, out: (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0) };
    } else if (conf.prov === 'claude') {
      const r = await http('POST', 'https://api.anthropic.com/v1/messages',
        { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
        { model, max_tokens: 16000, system, messages: turns.map(t => ({ role: t.role, content: t.text })) }, 300000, true);
      text = (r.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
      cut = r.stop_reason === 'max_tokens';
      why = r.stop_reason || '';
      if (r.usage) use = { in: r.usage.input_tokens, out: r.usage.output_tokens };
    } else {
      const r = await http('POST', 'https://openrouter.ai/api/v1/chat/completions', { Authorization: 'Bearer ' + key },
        { model, max_tokens: 16000, messages: [{ role: 'system', content: system }, ...turns.map(t => ({ role: t.role, content: t.text }))] }, 300000, true);
      text = r.choices?.[0]?.message?.content || '';
      cut = r.choices?.[0]?.finish_reason === 'length';
      why = r.choices?.[0]?.finish_reason || '';
      if (r.usage) use = { in: r.usage.prompt_tokens, out: r.usage.completion_tokens, usd: r.usage.cost };
    }
    if (!text.trim()) throw new Error(`AI가 빈 답을 보냈어요${why ? ` (${why})` : ''}. 설정 문구를 바꾸거나 다른 모델로 해 보세요.`);
    return { text: text.trim(), cut, use: tally(use, conf.prov, model, system, turns, light) };
  }

  /* ───────── ChatGPT 구독 (OpenAI 공식 Sign in with ChatGPT) ───────── */

  const OA = 'https://auth.openai.com', OA_TOKEN = OA + '/api/accounts/oauth/token', OA_API = 'https://api.openai.com/v1';
  const OA_BACK = 'http://127.0.0.1:1455/auth/callback', OA_USE = 'chatgpt.tokens.use.direct';
  const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const unb64u = t => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  const rand = () => b64u(crypto.getRandomValues(new Uint8Array(32)));
  const enc = t => new TextEncoder().encode(t);
  const form = o => new URLSearchParams(o).toString();

  async function gptUrl() {
    let hostId = await getV('gptHost', '');
    if (!hostId) { hostId = 'urn:uuid:' + crypto.randomUUID(); await setV('gptHost', hostId); }
    const client = await getV('gptClient', '');
    const p = { verifier: rand(), state: rand(), nonce: rand(), client };
    await setJ('gptPending', p);
    return `${OA}/api/accounts/authorize?` + form({
      client_id: client || 'dynamic_agent_client', ...(client ? {} : { agent_name_hint: '크랙 IF 외전' }),
      ext_agent_host_id: hostId, response_type: 'code', redirect_uri: OA_BACK,
      scope: `openid profile email offline_access resource.invoke ${OA_USE}`, resource: OA_API,
      state: p.state, nonce: p.nonce, code_challenge_method: 'S256',
      code_challenge: b64u(await crypto.subtle.digest('SHA-256', enc(p.verifier))),
    });
  }
  async function gptCheckId(idToken, client, nonce) {
    const bad = new Error('ChatGPT 계정 정보를 확인하지 못했어요. 로그인부터 다시 해 주세요.');
    const [h, b, sig] = String(idToken || '').split('.');
    if (!sig) throw bad;
    const read = x => JSON.parse(new TextDecoder().decode(unb64u(x)));
    const head = read(h), c = read(b);
    const jwk = head.alg === 'RS256' && (await http('GET', OA + '/.well-known/jwks.json', {}, null, 30000)).keys?.find(k => k.kid === head.kid);
    if (!jwk) throw bad;
    const alg = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };
    const key = await crypto.subtle.importKey('jwk', { kty: jwk.kty, n: jwk.n, e: jwk.e }, alg, false, ['verify']);
    const good = await crypto.subtle.verify(alg, key, unb64u(sig), enc(`${h}.${b}`));
    if (!good || String(c.iss).replace(/\/$/, '') !== OA || ![].concat(c.aud).includes(client) || c.nonce !== nonce || c.exp * 1000 < Date.now()) throw bad;
    return String(c.email || c.name || '');
  }
  async function gptFinish(pasted) {
    const p = await getJ('gptPending', null);
    if (!p) throw new Error('로그인 버튼부터 눌러 주세요.');
    let q;
    try { q = new URL(pasted.trim()).searchParams; } catch (e) { throw new Error('http://127.0.0.1 로 시작하는 주소를 통째로 붙여 넣어 주세요.'); }
    if (q.get('state') !== p.state) throw new Error('이번 로그인 주소가 아니에요. 로그인 버튼부터 다시 눌러 주세요.');
    if (q.get('error')) {
      await setJ('gptPending', null);
      throw new Error(q.get('error') === 'access_denied' ? 'ChatGPT에서 연결을 허용하지 않았어요.' : 'ChatGPT 로그인 오류 · ' + q.get('error'));
    }
    const got = q.get('client_id'), client = p.client || got;
    if (!client || !q.get('code') || client === 'dynamic_agent_client' || (p.client && got && got !== p.client)) throw new Error('주소에 로그인 정보가 없어요. 로그인 버튼부터 다시 눌러 주세요.');
    await setV('gptClient', client);
    await setJ('gptPending', null);
    const t = await http('POST', OA_TOKEN, {}, form({ grant_type: 'authorization_code', client_id: client, code: q.get('code'), code_verifier: p.verifier, redirect_uri: OA_BACK, resource: OA_API }), 30000)
      .catch(e => { throw e.code === 'invalid_grant' ? new Error('로그인 주소가 만료됐어요. 로그인 버튼부터 다시 눌러 주세요.') : e; });
    const email = await gptCheckId(t.id_token, client, p.nonce);
    if (!String(t.scope || q.get('scope') || '').split(/\s+/).includes(OA_USE)) throw new Error('로그인은 됐는데 구독 사용이 허용되지 않았어요. 다시 로그인하면서 ChatGPT 플랜 사용을 켜 주세요.');
    gpt = { email, access: t.access_token, refresh: t.refresh_token, exp: Date.now() + (Number(t.expires_in) || 3600) * 1000, models: [] };
    await setJ('gpt', gpt);
    await gptModels();
  }
  // 갱신 토큰은 한 번만 쓸 수 있어서, 탭이 여러 개여도 한 곳에서만 갱신한다
  async function gptToken(rejected = '') {
    const live = () => gpt?.access && gpt.access !== rejected && Date.now() < gpt.exp - 120000;
    if (live()) return gpt.access;
    return navigator.locks.request('crack-if-chatgpt', async () => {
      gpt = await getJ('gpt', null);
      if (!gpt?.refresh) throw new Error('설정에서 ChatGPT 로그인을 먼저 해 주세요.');
      if (live()) return gpt.access;
      try {
        const t = await http('POST', OA_TOKEN, {}, form({ grant_type: 'refresh_token', client_id: await getV('gptClient', ''), refresh_token: gpt.refresh, resource: OA_API }), 30000);
        gpt = { ...gpt, access: t.access_token, refresh: t.refresh_token || gpt.refresh, exp: Date.now() + (Number(t.expires_in) || 3600) * 1000 };
        await setJ('gpt', gpt);
        return gpt.access;
      } catch (e) {
        if (!/^(invalid_grant|invalid_refresh_token|token_expired|refresh_token_\w+)$/.test(e.code || '')) throw e;
        gpt = null; await setJ('gpt', null);
        throw new Error('ChatGPT 로그인이 만료됐어요. 설정에서 다시 로그인해 주세요.');
      }
    });
  }
  async function gptModels() {
    const r = await http('GET', OA_API + '/models', { Authorization: 'Bearer ' + await gptToken() }, null, 30000);
    gpt.models = (r.models || []).filter(m => m.visibility === 'list' && m.slug).map(m => [m.slug, String(m.display_name || m.slug)]);
    await setJ('gpt', gpt);
    if (!gpt.models.some(m => m[0] === conf.models.chatgpt)) { conf.models.chatgpt = bestModel(); await setJ('conf', conf); }
  }
  async function gptLogout() {
    const old = gpt, client = await getV('gptClient', '');
    gpt = null;
    await setJ('gpt', null); await setV('gptClient', ''); await setJ('gptPending', null);
    if (old?.refresh) await http('POST', OA + '/api/accounts/oauth/revoke', {}, form({ token: old.refresh, token_type_hint: 'refresh_token', client_id: client }), 30000, false, true);
  }
  const gptWhy = (code, status) => ({
    subscription_sharing_usage_limit_exceeded: 'ChatGPT 구독 사용량을 다 썼어요. 설정의 사용량 관리에서 확인해 주세요.',
    subscription_sharing_user_not_eligible: '이 ChatGPT 계정은 구독 연결을 쓸 수 없어요.',
    subscription_sharing_usage_unavailable: 'ChatGPT가 잠깐 응답하지 못해요. 조금 뒤에 다시 해 주세요.',
    subscription_sharing_user_unavailable: 'ChatGPT가 잠깐 응답하지 못해요. 조금 뒤에 다시 해 주세요.',
  }[code] || (status === 429 ? 'ChatGPT 구독 사용량을 다 썼어요. 설정의 사용량 관리에서 확인해 주세요.' : ''));
  // 2026년 12월에 공개된 사용량 예상치를 보고 적은 안내. 위에 있는 줄이 먼저 맞는다
  const MODEL_TIPS = [
    [/6\.1-terra/, 1, '추천', '평소에 쓰기 좋아요. 한도를 적게 써요.'],
    [/6\.3-astra/, 2, '', '아끼는 IF에 써요. 가장 똑똑한 모델이라 한도를 많이 써요.'],
    [/6-luna/, 3, '', '한도를 가장 적게 써요. 게시판이나 가벼운 개그에 써요.'],
    [/-sol/, 4, '', '한도를 6.3 Astra만큼 써요.'],
    [/6(\.[12])?-astra/, 6, '비추천', '옛날 모델인데 한도를 가장 많이 써요.'],
  ];
  const tipOf = slug => MODEL_TIPS.find(t => t[0].test(slug)) || [null, 5, '', ''];
  const bestModel = () => [...(gpt?.models || [])].sort((a, b) => tipOf(a[0])[1] - tipOf(b[0])[1])[0]?.[0] || '';
  // 인물 분석은 한도를 적게 쓰는 모델에게 맡긴다
  const lightModel = () => (gpt?.models || []).find(m => /terra/i.test(m[0]))?.[0] || conf.models.chatgpt;
  async function askGPT(system, turns, light) {
    const model = light ? lightModel() : conf.models.chatgpt;
    if (!model) throw new Error('설정에서 ChatGPT 모델을 골라 주세요.');
    let effort = { reasoning: { effort: 'low' } };
    const call = tk => http('POST', OA_API + '/responses', { Authorization: 'Bearer ' + tk, Accept: 'text/event-stream' },
      { model, instructions: system, input: turns.map(t => ({ role: t.role, content: t.text })), store: false, stream: true, ...effort }, 300000, true, true);
    let sse;
    try {
      const tk = await gptToken();
      try { sse = await call(tk); } catch (e) {
        if (e.status === 400) { effort = {}; sse = await call(tk); } else if (e.status === 401) sse = await call(await gptToken(tk)); else throw e;
      }
    } catch (e) { throw Object.assign(new Error(gptWhy(e.code, e.status) || e.message), { stopped: e.stopped }); }
    let text = '', end = '', code = '', refused = false, use = null;
    for (const line of sse.split('\n')) {
      if (!line.startsWith('data:')) continue;
      let v;
      try { v = JSON.parse(line.slice(5)); } catch (e) { continue; }
      if (v.type === 'response.output_text.delta') text += v.delta || '';
      else if (v.type === 'response.refusal.delta') refused = true;
      else if (/^(response\.(completed|incomplete|failed)|error)$/.test(v.type)) { end = v.type; const u = v.response?.usage; if (u) use = { in: u.input_tokens, out: u.output_tokens }; code = v.response?.error?.code || v.response?.incomplete_details?.reason || v.code || v.error?.code || ''; }
    }
    const cut = end === 'response.incomplete' && code === 'max_output_tokens' && !!text.trim();
    if (end !== 'response.completed' && !cut) throw new Error(gptWhy(code) || `ChatGPT 답이 끝까지 오지 않았어요${code ? ` (${code})` : ''}. 다시 해 주세요.`);
    if (!text.trim()) throw new Error(refused ? 'ChatGPT가 이 내용은 쓰지 않겠다고 했어요. 설정 문구를 바꾸거나 다른 AI로 해 보세요.' : 'ChatGPT가 빈 답을 보냈어요. 다시 해 주세요.');
    return { text: text.trim(), cut, use: tally(use, 'chatgpt', model, system, turns, light) };
  }
  const ready = () => conf.prov === 'chatgpt' ? !!gpt?.refresh : !!(conf.keys[conf.prov] || '').trim();

  /* ───────── 상태 ───────── */

  const newDraft = () => ({ setting: '', useNote: true, useMe: true, logs: conf.logs || '20' });
  let conf = { prov: 'gemini', keys: {}, models: {}, y: 45 };
  let room = null;               // 지금 채팅방 id
  let data = { cast: '', ifs: [] }; // 이 방의 메모와 외전들
  let draft = newDraft();
  let gpt = null, gptBack = '';
  let meNow = '', meSeq = 0;
  let view = 'new', openId = null, reply = '', busy = '', shown = false, toastT = 0;

  const loadRoom = async id => ({ cast: '', ifs: [], ...(await getJ('room:' + id, {})) });
  // 생성 중에 방을 옮겨도 원래 방에 저장되도록 id를 받아서 고친다
  async function editRoom(id, fn) {
    const d = id === room ? data : await loadRoom(id);
    fn(d);
    d.ifs.forEach(slim);
    await setJ('room:' + id, d);
  }
  // 다시 보낼 것만 남긴다. 분석표가 있으면 본편은 최근 10턴, 노트는 추린 것으로 충분하다
  function slim(f) {
    if (f.slim || !f.sheet || !f.base) return;
    f.talk = f.talk || measure(f.base.log);
    f.base.log = lastTurns(f.base.log, 10);
    f.base.note = pickNote(f.base.note, f.setting);
    f.slim = true;
  }
  const cur = () => data.ifs.find(f => f.id === openId);

  async function work(label, fn) {
    if (busy) return;
    busy = label; render();
    try { await fn(); } catch (e) { toast(e.message || String(e), true); }
    busy = ''; running = null; render();
  }

  const hash = t => { let h = 5381; for (let i = 0; i < t.length; i++) h = (h * 33 ^ t.charCodeAt(i)) >>> 0; return h.toString(36) + t.length; };
  // 읽은 자료가 그대로면 앞서 만든 분석표를 다시 쓴다
  // 분석표는 본편이 10턴 나아갈 때까지 다시 쓴다. 최근 10턴은 쓸 때마다 따로 보내므로 빠지는 대화가 없다
  const marksOf = log => String(log || '').split(/^(?=\[(?:유저|AI)\]$)/m).filter(x => x.trim()).map(x => (x.startsWith('[유저]') ? 'u' : 'a') + hash(x.trim()));
  // keep: 그대로 씀, more: 새로 이어진 대화만 보내 고침, null: 처음부터 분석
  function sheetPlan(old, key, f, marks) {
    if (!old?.text || old.key !== key) return null;
    if (!marks.length) return old.marks?.length ? null : { keep: true };
    let i = marks.length - 1;
    while (i >= 0 && !(marks[i][0] === 'a' && old.marks?.includes(marks[i]))) i--;
    if (i < 0) return null;
    const gone = marks.slice(i + 1).filter(m => m[0] === 'u').length;
    // 턴 수를 늘려 골랐으면 처음부터 분석한다
    if (f.base.turns - gone > old.turns + 2) return null;
    // 방 초반이라 자료가 적었으면 더 빨리 새로 분석한다
    if (gone < Math.min(10, Math.max(3, Math.ceil(old.turns / 2)))) return { keep: true };
    // 고쳐 쓰기는 두 번까지. 세 번째에는 처음부터 분석해 어긋난 것을 바로잡는다
    return old.turns >= 15 && (old.upd || 0) < 2 ? { more: { text: old.text, log: lastTurns(f.base.log, gone) } } : null;
  }
  const sheetKey = f => 'v10' + hash(JSON.stringify([f.base.me?.name, f.base.me?.info, f.base.me?.unote, f.cast, f.base.log ? !!f.base.note : f.base.note]));
  async function sheetFor(id, f) {
    const src = sources(f);
    if (!src) return '';
    const marks = marksOf(f.base.log), key = sheetKey(f);
    const old = (id === room ? data : await loadRoom(id)).sheet;
    const plan = sheetPlan(old, key, f, marks);
    if (plan?.keep) return old.text;
    busy = '인물 성격을 파악하는 중이에요'; render();
    try {
      const { text, use } = await askAI(sheetPrompt(f, plan?.more), [{ role: 'user', text: '분석표를 쓴다.' }], true);
      f.sum = plus(f.sum, use);
      await editRoom(id, x => { x.sheet = { key, text, turns: f.base.turns, marks: marks.slice(-8), upd: plan?.more ? (old.upd || 0) + 1 : 0 }; });
      return text;
    } catch (e) {
      if (e.stopped || /구독 사용량|키가 맞지|\(40[134]\)|\(429\)|로그인/.test(e.message)) throw e;
      return '';
    }
  }

  /* OOC 속 user, 유저, PC, char, 캐릭터, NPC 같은 말을 이 방의 이름으로 바꾼다. {{user}}, <char>처럼 감싼 것도 함께 바꾼다 */
  const WORDS = {
    user: ['user|persona|player|PC', '유저캐|유저|유캐|페르소나|플레이어|내캐', 'U'],
    char: ['character|char', '캐릭터|챗캐|상대캐|상캐', 'C'],
    NPC: ['NPC', '엔피씨', 'NPC'],
  };
  // 한글 낱말은 뒤에 조사가 오거나 낱말이 끝날 때만 바꾼다(유저노트, 캐릭터성은 그대로)
  const AFTER = '(?=[^가-힣]|$|[의도]|에|만(?![들나])|한테|처럼|까지|부터|께|보다|마저|조차|밖에|인(?![가-힣])|들(?:[은이을과로의도만에께까끼]|[^가-힣]|$)|이?라(?:고|는|면)|(?:은|는|이|가|을|를|과|와|으로|로|이랑|랑)(?![가-힣])|(?:과|와)[의는도]|(?:으로|로)[서써는도]|은\\(|는\\(|이\\(|가\\(|을\\(|를\\(|과\\(|와\\()';
  // 'NPC들과'처럼 붙은 '들'은 이름을 넣을 때 뺀다
  const DEUL = '(들(?=[은이을과로의도만에께까끼]|[^가-힣]|$))?';
  const JOSA = '(은\\(는\\)|는\\(은\\)|이\\(가\\)|가\\(이\\)|을\\(를\\)|를\\(을\\)|과\\(와\\)|와\\(과\\)|\\(으\\)로|\\(이\\)랑|이?라(?:고|는|면)|(?:은|는|이|가|을|를|과|와|으로|로|이랑|랑)(?![가-힣])|(?:과|와)(?=[의는도])|(?:으로|로)(?=[서써는도]))?';
  const PAIRS = [['은', '는'], ['이', '가'], ['을', '를'], ['과', '와'], ['으로', '로'], ['이랑', '랑'], ['이라고', '라고'], ['이라는', '라는'], ['이라면', '라면']];
  function josaFor(name, j) {
    const c = name.charCodeAt(name.length - 1) - 0xAC00, both = j.includes('(');
    if (c < 0 || c > 11171) return j;
    const w = both ? (j[0] === '(' ? j.replace(/[()]/g, '') : j.replace(/\(.*\)/, '')) : j;
    const p = PAIRS.find(x => x.includes(w));
    if (!p) return j;
    const end = c % 28;
    return end && !(p[1] === '로' && end === 8) ? p[0] : p[1];
  }
  const LABEL = { user: '내 캐릭터', char: '상대', NPC: 'NPC' }, KEYS = Object.keys(LABEL);
  const nameOf = k => (data.names?.[k] ?? (k === 'user' ? data.names?.PC : '') ?? '').trim();
  // 이름 대신 쓴 말을 찾아 fn이 돌려준 것으로 바꾼다. 사이트 이용자나 컴퓨터를 뜻하는 말은 넘어간다
  function swap(t, k, fn) {
    const [en, ko, short] = WORDS[k], all = `(?:${en}|${ko}|${short})`;
    const re = new RegExp(`(^|[^A-Za-z0-9_])(\\{\\{\\s*${all}\\s*\\}\\}|\\{\\s*${all}\\s*\\}|<\\s*${all}\\s*>|(?:${en})(?![A-Za-z0-9_])|(?:${ko})${AFTER})${DEUL}${JOSA}`, 'gi');
    return t.replace(re, (m, a, w, d, j, at) => {
      const bare = !/^[{<]/.test(w), kor = bare && /^[가-힣]/.test(w), rest = t.slice(at + a.length + w.length), front = t.slice(0, at + a.length);
      if (kor && (/[가-힣]$/.test(front) || (k === 'user' && d) || /(?:다른|익명|일반|모든|여러|사이트|게시판|커뮤니티|커뮤|신규|탈퇴한?)\s*$/.test(front))) return m;
      if (bare && /^\s?(?:노트|프로필|게임|버전|화면|모니터|챗|시트|붕괴|해석)|^방/.test(rest)) return m;
      return a + fn(w, d || '', j || '');
    });
  }
  const wordsIn = (t, k) => { const l = new Set(); swap(t, k, (w, d, j) => { l.add(w.replace(/[{}<>\s]/g, '')); return w + d + j; }); return [...l]; };
  const named = t => KEYS.reduce((x, k) => { const n = nameOf(k); return n ? swap(x, k, (w, d, j) => n + (j ? josaFor(n, j) : '')) : x; }, t);
  const nameHtml = () => {
    const l = KEYS.map(k => [k, wordsIn(draft.setting, k)]).filter(x => x[1].length);
    return !l.length ? '' : `<div class="nr">${l.map(([k]) => `<label><span>${LABEL[k]}</span><input type="text" data-m="name" data-k="${k}" autocomplete="off" spellcheck="false" placeholder="${k === 'user' ? '이름' : '여러 명이면 쉼표로'}" value="${esc(nameOf(k))}"></label>`).join('')}</div><p class="h">OOC에 적힌 ${esc(l.flatMap(x => x[1]).join(', '))} 자리에 적은 이름을 넣어서 써요. 비워 두면 그대로 보내요.</p>`;
  };
  function nameNow() {
    const e = root.querySelector('.names');
    if (e && !e.contains(root.activeElement)) e.innerHTML = nameHtml();
  }

  const START = '외전의 첫 장면을 쓴다.';
  // 이어 쓸 때 마지막 장면만 그대로 보내고, 그 앞의 꾸민 화면은 글만 추려 보낸다
  const textOnly = t => {
    const say = code => '(화면에 나온 글)\n' + htmlLog(code).map(logLine).join('\n');
    return isHtml(t) ? say(t) : t.replace(/```html[ \t]*\n?([\s\S]*?)(?:```|$)/gi, (m, code) => say(code));
  };
  function turnsFor(f, extra = [], drop = 0) {
    const l = [{ role: 'user', text: START }, ...f.turns.slice(0, f.turns.length - drop), ...extra];
    const last = l.map(t => t.role).lastIndexOf('assistant');
    return l.map((t, i) => t.role === 'assistant' && i < last ? { ...t, text: textOnly(t.text) } : t);
  }

  function create() {
    const d = { ...draft, setting: draft.setting.trim() }, id = room;
    if (!d.setting) return toast('어떤 IF인지 먼저 적어 주세요.', true);
    if (!ready()) { view = 'conf'; render(); return toast(conf.prov === 'chatgpt' ? 'ChatGPT 로그인을 먼저 해 주세요.' : 'API 키를 먼저 넣어 주세요.', true); }
    const cast = data.cast, raw = d.setting;
    oocUsed(raw);
    d.setting = named(raw);
    work('본편을 읽는 중이에요', async () => {
      const base = await readBase(id, d.useNote, Number(d.logs), d.useMe);
      const f = { id: Date.now().toString(36), at: Date.now(), title: plain(d.setting.replace(/^\s*(?:#{1,6}|>|[-*+])\s+/gm, '').replace(/\s+/g, ' ')).trim().slice(0, 28), setting: d.setting, ...(raw !== d.setting && { raw }), cast, base, turns: [] };
      f.sheet = await sheetFor(id, f);
      f.talk = measure(f.base.log);
      busy = '외전을 쓰는 중이에요'; render();
      const r = await askAI(systemPrompt(f), turnsFor(f));
      fresh(r.text);
      f.turns.push({ role: 'assistant', text: r.text, use: r.use });
      f.sum = plus(f.sum, r.use);
      await editRoom(id, x => x.ifs.unshift(f));
      if (room === id) { openId = f.id; view = 'read'; reply = ''; draft = newDraft(); dropEst(); }
      if (r.cut) toast('글이 길어서 끝이 잘렸어요. 이어 쓰기를 눌러 주세요.', true);
      else if (base.meErr || base.me?.profErr) toast(base.meErr ? '크랙 프로필·유저노트를 못 읽어서 빼고 썼어요.' : '크랙 프로필을 못 읽어서 빼고 썼어요.', true);
      else if (d.useNote && !base.note) toast('이 방에서 조아메모리 노트를 못 찾아 최근 대화로만 썼어요.');
    });
  }
  function goOn(text) {
    const f = cur(), id = room;
    if (!f) return;
    const say = named(text.trim()) || '바로 다음 장면을 이어서 쓴다.';
    work('이어서 쓰는 중이에요', async () => {
      const add = { role: 'user', text: say, auto: !text.trim() };
      const r = await askAI(systemPrompt(f), turnsFor(f, [add]));
      fresh(r.text);
      await editRoom(id, x => {
        const i = x.ifs.find(y => y.id === f.id);
        if (i) { i.turns.push(add, { role: 'assistant', text: r.text, use: r.use }); i.sum = plus(i.sum, r.use); }
      });
      if (openId === f.id) { reply = ''; jump = true; }
      if (r.cut) toast('글이 길어서 끝이 잘렸어요. 한 번 더 이어 써 주세요.', true);
    });
  }
  function redo() {
    const f = cur(), id = room;
    if (!f) return;
    work('마지막 장면을 다시 쓰는 중이에요', async () => {
      const r = await askAI(systemPrompt(f), turnsFor(f, [], 1));
      fresh(r.text);
      let was;
      await editRoom(id, x => {
        const i = x.ifs.find(y => y.id === f.id);
        if (i) { was = i.turns[i.turns.length - 1]; i.turns[i.turns.length - 1] = { role: 'assistant', text: r.text, use: r.use }; i.sum = plus(i.sum, r.use); }
      });
      if (openId === f.id) jump = true;
      // 되돌리면 방금 쓴 것과 앞의 것을 맞바꾼다
      const swap = () => editRoom(id, x => {
        const i = x.ifs.find(y => y.id === f.id), n = i && was ? i.turns.findIndex(t => t.text === r.text && t.role === 'assistant') : -1;
        if (n >= 0) i.turns[n] = was;
      }).then(render);
      if (r.cut) toast('글이 길어서 끝이 잘렸어요. 이어 쓰기를 눌러 주세요.', true, swap); else toast('장면을 다시 썼어요. 앞의 글이 나으면', false, swap, 15000);
    });
  }

  /* ───────── 백업 ───────── */

  const listKeys = async () => typeof GM_listValues === 'function' ? GM_listValues() : GM.listValues();
  // API 키와 로그인 정보는 넣지 않는다
  async function backup() {
    const out = { app: 'crack-if', v: 1, at: Date.now(), oocs: (await getJ('oocs', {})).list || [], rooms: {} };
    let n = 0;
    for (const k of await listKeys()) {
      if (!k.startsWith('room:')) continue;
      const id = k.slice(5), d = id === room ? data : await loadRoom(id);
      if (!d.ifs.length && !d.cast && !d.names) continue;
      d.ifs.forEach(slim); n += d.ifs.length;
      out.rooms[id] = { cast: d.cast, names: d.names, ifs: d.ifs };
    }
    if (!n && !out.oocs.length) return toast('아직 저장할 IF가 없어요.', true);
    const t = new Date(), z = x => String(x).padStart(2, '0'), a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(out)], { type: 'application/json' }));
    a.download = `IF백업_${t.getFullYear()}-${z(t.getMonth() + 1)}-${z(t.getDate())}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    toast(`IF ${n}편을 파일로 저장했어요.`);
  }
  // 파일 속 값은 정해진 모양으로 다시 만들어 넣는다
  const str = x => typeof x === 'string' ? x : '';
  const num = x => Number.isFinite(x) ? x : 0;
  const useIn = u => u && typeof u === 'object' ? { in: num(u.in), out: num(u.out), usd: typeof u.usd === 'number' ? num(u.usd) : null, sub: !!u.sub } : undefined;
  function ifIn(f) {
    const id = str(f?.id).replace(/[^a-z0-9]/gi, '');
    const turns = (Array.isArray(f?.turns) ? f.turns : []).filter(t => t && str(t.text)).map(t => ({ role: t.role === 'user' ? 'user' : 'assistant', text: t.text, ...(t.auto && { auto: true }), ...(t.use && { use: useIn(t.use) }) }));
    if (!id || !turns.some(t => t.role === 'assistant')) return null;
    const b = f.base || {}, me = b.me;
    return {
      id, at: num(f.at) || Date.now(), title: str(f.title) || '제목 없음', setting: str(f.setting), ...(str(f.raw) && { raw: f.raw }), cast: str(f.cast), sheet: str(f.sheet), turns,
      base: { note: str(b.note), noteFrom: str(b.noteFrom), log: str(b.log), turns: num(b.turns), meErr: !!b.meErr, me: me ? { name: str(me.name), info: str(me.info), unote: str(me.unote), profErr: !!me.profErr } : null },
      ...(f.talk && { talk: { both: !!f.talk.both, sample: (Array.isArray(f.talk.sample) ? f.talk.sample : []).filter(str) } }), ...(f.sum && { sum: useIn(f.sum) }), ...(f.slim && { slim: true }),
    };
  }
  async function restore(file) {
    let j;
    try { j = JSON.parse(await file.text()); } catch (e) { throw new Error('백업 파일을 읽지 못했어요.'); }
    if (j?.app !== 'crack-if' || typeof j.rooms !== 'object' || !j.rooms) throw new Error('크랙 IF 외전 백업 파일이 아니에요.');
    let n = 0;
    for (const [id, x] of Object.entries(j.rooms)) {
      if (!/^[\w-]{1,80}$/.test(id)) continue;
      const got = (Array.isArray(x?.ifs) ? x.ifs : []).map(ifIn).filter(Boolean);
      await editRoom(id, d => {
        const add = got.filter(f => !d.ifs.some(y => y.id === f.id));
        n += add.length;
        d.ifs = [...d.ifs, ...add].sort((a, b) => b.at - a.at);
        if (!d.cast) d.cast = str(x.cast);
        if (!d.names && x.names) d.names = Object.fromEntries(KEYS.map(k => [k, str(x.names[k])]));
      });
    }
    await oocFound((Array.isArray(j.oocs) ? j.oocs : []).filter(str));
    toast(n ? `IF ${n}편을 불러왔어요. 각 채팅방의 보관함에 있어요.` : '새로 불러올 IF가 없어요. 이미 다 있어요.');
  }

  /* ───────── 쓰기 전 예상 ───────── */

  let est = '', estSeq = 0;
  const estHtml = () => `<button class="k" data-a="est">예상 토큰${conf.prov === 'chatgpt' ? '' : '과 비용'} 보기</button>${est ? `<p class="h" role="status">${est === '…' ? '본편을 읽고 계산하는 중이에요…' : esc(est)}</p>` : ''}`;
  function setEst(v) {
    est = v;
    const e = root.querySelector('.est');
    if (e) e.innerHTML = estHtml();
  }
  const dropEst = () => { estSeq++; if (est) setEst(''); };
  async function estimate() {
    if (est === '…') return;
    const seq = ++estSeq;
    const d = { ...draft, setting: named(draft.setting.trim()) }, id = room, prov = conf.prov;
    const model = (conf.models[prov] || PROVIDERS[prov].model).trim(), small = prov === 'chatgpt' ? lightModel() : model;
    setEst('…');
    try {
      const base = await readBase(id, d.useNote, Number(d.logs), d.useMe);
      const f = { setting: d.setting, cast: data.cast, base, turns: [] };
      const c = calOf(prov, model), c2 = calOf(prov, small), src = sources(f), old = (await loadRoom(id)).sheet;
      const plan = src && sheetPlan(old, sheetKey(f), f, marksOf(base.log)), keep = plan?.keep;
      const all = { in: 0, out: 0, usd: 0, sub: prov === 'chatgpt' };
      const add = (m, k, chars, out) => { const a = chars * (k.rate || 0.8); all.in += a; all.out += out; const u = usdOf(prov, m, a, out); all.usd = u === null || all.usd === null ? null : all.usd + u; };
      if (src && !keep) add(small, c2, sheetPrompt(f, plan?.more).length, c2.sheet || 5000);
      add(model, c, systemPrompt({ ...f, sheet: keep ? old.text : src ? '가'.repeat(4000) : '' }).length, c.scene || 7000);
      if (seq !== estSeq) return;
      setEst(`예상: ${useLine(all)}. ${!src ? '' : keep ? '인물 분석은 저번 것을 다시 써요.' : plan?.more ? '인물 분석은 새로 이어진 대화만 보고 고쳐요.' : '인물 분석이 포함돼요.'} ${c.rate ? '저번에 실제로 쓴 양으로 계산했어요.' : '처음이라 많이 다를 수 있어요. 한 편 쓰고 나면 더 정확해져요.'}${prov === 'chatgpt' ? ' 구독 한도에서 나가고, 몇 퍼센트인지는 알 수 없어요.' : prov === 'gemini' && /hydrogen|3\.8-flash$/.test(model) ? ' 무료 키면 0원이에요.' : ''}`);
    } catch (e) { if (seq === estSeq) { setEst(''); toast(e.message || '예상량을 계산하지 못했어요.', true); } }
  }

  /* ───────── 썼던 OOC ───────── */

  const flat = t => t.replace(/\s+/g, ' ').trim();
  let oocs = { list: [], gone: [] }, oocQ = Promise.resolve();
  let oocAll = false;
  const oocHtml = () => {
    const l = oocs.list, n = oocAll ? l.length : 3;
    return !l.length ? '' : '<span class="l">썼던 OOC</span>'
      + l.slice(0, n).map((t, i) => `<div class="row"><button class="t" data-a="ooc" data-v="${i}" title="${esc(t)}"><span>${esc(t)}</span></button><button class="ic" data-a="oocdel" data-v="${i}" aria-label="${esc(t.slice(0, 20))} 삭제">${X}</button></div>`).join('')
      + (l.length > 3 ? `<button class="k" data-a="oocmore">${oocAll ? '접기' : `${l.length - 3}개 더 보기`}</button>` : '');
  };
  // 다른 탭에서 바꾼 것을 덮어쓰지 않게, 저장된 값을 다시 읽어 차례로 고친다
  function oocEdit(fn) {
    oocQ = oocQ.then(async () => {
      const o = { list: [], gone: [], ...(await getJ('oocs', {})) }, was = JSON.stringify(o);
      fn(o);
      oocs = o;
      if (JSON.stringify(o) !== was) await setJ('oocs', o);
      const el = root.querySelector('.oocs');
      if (el) el.innerHTML = oocHtml();
    }).catch(() => toast('OOC 목록을 저장하지 못했어요.', true));
    return oocQ;
  }
  // 방금 쓴 것은 맨 위로. 지웠던 것도 다시 쓰면 돌아온다
  const oocUsed = t => oocEdit(o => {
    o.list = [t, ...o.list.filter(x => flat(x) !== flat(t))];
    o.gone = o.gone.filter(x => x !== flat(t));
  });
  // 채팅이나 보관함에서 찾은 것은 뒤에 붙이고, 지운 것은 다시 넣지 않는다
  const oocFound = ts => oocEdit(o => {
    for (const t of ts) if (!o.gone.includes(flat(t)) && !o.list.some(x => flat(x) === flat(t))) o.list.push(t);
  });
  function oocIn(text) {
    const t = cleanLog(text);
    const m = t.match(/<OOC>([\s\S]*?)<\/OOC>/i)
      || t.match(/[(（[]\s*OOC\s*[:：]?\s*([\s\S]*?)[)）\]]+\s*(?:\n|$)/i)
      || t.match(/^[\s*]*OOC[\s*]*[:：]?\s*([\s\S]+)/im);
    const got = (m?.[1] || '').trim();
    const mine = got.match(/^본편을 멈추고 IF 외전을 쓴다\. IF 설정: ([\s\S]*?) 인물의 성격과 말투는 본편 그대로/);
    return (mine ? mine[1] : got).trim();
  }
  async function scanOoc() {
    const id = room, old = data.ifs.map(f => f.raw || f.setting);
    let said = [];
    try {
      const msgs = await readMessages(id, 1);
      if (id !== room) return;
      said = msgs.filter(m => roleOf(m) === 'user').map(m => oocIn(textOf(m))).filter(t => t.length > 3).reverse();
    } catch (e) { /* 못 읽으면 보관함 것만 */ }
    // 이름을 넣어 보낸 것은 원래 OOC와 같은 것으로 본다
    const used = new Set(oocs.list.map(t => flat(named(t))));
    await oocFound([...old, ...said.filter(t => !used.has(flat(t)))]);
  }

  /* ───────── 크랙 입력창 ───────── */

  function findInput() {
    return [...document.querySelectorAll('textarea,[contenteditable="true"]')]
      .filter(e => !e.closest('[data-message-id],[data-message-group-id]') && e.getBoundingClientRect().width > 120)
      .sort((a, b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom)[0];
  }
  async function toInput() {
    if (!draft.setting.trim()) return toast('어떤 IF인지 먼저 적어 주세요.', true);
    const t = oocText({ ...draft, setting: named(draft.setting) }), el = findInput();
    oocUsed(draft.setting.trim());
    let ok = false;
    if (el) {
      el.focus();
      if (el.tagName === 'TEXTAREA') {
        const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
        set.call(el, (el.value ? el.value + '\n' : '') + t);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        ok = el.value.includes(t);
      } else {
        const s = getSelection();
        s.selectAllChildren(el); s.collapseToEnd();
        document.execCommand('insertText', false, t);
        await new Promise(r => setTimeout(r, 80));
        ok = el.textContent.includes(t.slice(0, 30));
      }
    }
    if (ok) { show(false); return toast('입력창에 OOC를 넣었어요. 보내면 본편 채팅에 남아요.'); }
    await copy(t, '입력창을 못 찾아서 OOC를 복사해 뒀어요. 붙여넣어 주세요.');
  }
  async function copy(t, msg) {
    try { await navigator.clipboard.writeText(t); toast(msg); } catch (e) { toast('복사하지 못했어요. 글을 길게 눌러 직접 복사해 주세요.', true); }
  }

  /* ───────── 화면 ───────── */

  const host = document.createElement('div');
  host.id = 'crack-if-host';
  const root = host.attachShadow({ mode: 'closed' });
  const X = '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg>';
  root.innerHTML = `<style>
:host{all:initial}
*{box-sizing:border-box}
.w,.tab,.toast{--ink:#2f3947;--sub:#5a6675;--line:#7c90a5;--hair:#dde5eb;--sky:#c3dbe8;--sky2:#eaf2f6;--yel:#f5e6ab;--paper:#fffefb;--bad:#a1443f;
 font-family:SUIT,"SUIT Variable",Pretendard,"Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR","Noto Sans CJK KR",sans-serif;color:var(--ink);font-size:15px;line-height:24px;word-break:keep-all;overflow-wrap:anywhere}
button{font:inherit;color:inherit;cursor:pointer;background:none;border:0;padding:0}
:is(button,a,textarea,input,summary):focus-visible{outline:2px solid #3f728f;outline-offset:2px}
button:disabled{opacity:.5;cursor:default}
[hidden]{display:none!important}
svg{display:block}

.tab{position:fixed;right:0;z-index:2147482000;background:var(--yel);border:1.5px solid var(--line);border-right:0;border-radius:8px 0 0 8px;padding:8px 8px 8px 12px;font-weight:700;touch-action:none;user-select:none;-webkit-user-select:none}
.tab.fl{border-right:1.5px solid var(--line);border-radius:8px;padding:8px 12px}
.w{position:fixed;right:16px;bottom:16px;z-index:2147482001;width:420px;max-width:calc(100vw - 32px);height:min(720px,calc(100dvh - 32px));display:flex;flex-direction:column;background:var(--paper);border:1.5px solid var(--line);border-radius:12px;overflow:hidden;box-shadow:4px 4px 0 rgba(95,115,135,.25)}
.w.big{width:1000px;height:calc(100dvh - 32px);right:max(16px,calc(50vw - 500px))}

.bar{flex:none;display:flex;align-items:flex-end;height:48px;padding:0 8px 0 12px;background:var(--sky)}
.nav{flex:1;display:flex}
.nav button{height:40px;padding:0 16px;border-radius:8px 8px 0 0;color:#445262}
.nav button[aria-selected=true]{background:var(--paper);color:var(--ink);font-weight:700}
.ic{width:40px;height:40px;display:grid;place-items:center;border-radius:8px;color:var(--sub);flex:none}
.ic:hover{color:var(--ink);background:rgba(90,115,140,.12)}
.bar .ic{margin-bottom:4px;color:var(--ink)}

.body{flex:1;overflow-y:auto;overscroll-behavior:contain;padding:24px 20px}
.w.big .body{padding:32px max(20px,calc(50% - 340px))}
.f{margin:0 0 24px}
.f>label,.f>.l{display:block;font-weight:700;margin:0 0 8px}
.h{color:var(--sub);font-size:13px;line-height:20px;margin:8px 0 0}
textarea,input[type=text],input[type=password]{display:block;width:100%;font:inherit;color:inherit;background:#fff;border:1px solid var(--line);border-radius:8px;padding:8px 12px;resize:vertical}
::placeholder{color:#697584;opacity:1}

.opt{display:flex;align-items:flex-start;gap:12px;margin:0 0 12px}
.opt>.l{flex:none;width:64px;line-height:36px;color:var(--sub)}
.chips{display:flex;flex-wrap:wrap;gap:4px}
.chips button{min-height:36px;padding:0 12px;border-radius:8px;background:var(--sky2)}
.chips button:hover{background:#dceaf1}
.chips button[aria-pressed=true]{background:var(--yel);font-weight:700;box-shadow:inset 0 0 0 1px #c9b25d}

.row{display:flex;align-items:center;border-bottom:1px solid var(--hair)}
.row .t{flex:1;min-width:0;text-align:left;padding:10px 0}
.row .t:hover{color:#2f6787}
.row .t b{display:block}
.row small{display:block;color:var(--sub);font-size:13px;line-height:20px}
.row .ic{margin-right:-8px}
.oocs .l{display:block;color:var(--sub);font-size:13px;line-height:20px;margin:16px 0 0}
.oocs .t span{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.est{margin:-12px 0 12px}
.est .h{margin:0 0 8px}
.use{border-top:1px solid var(--hair);padding-top:12px;margin-top:24px}
.nr{display:grid;gap:8px;margin:12px 0 0}
.f .nr label{flex:1;min-width:0;display:flex;align-items:center;gap:8px;margin:0;font-weight:400}
.nr span{flex:none;width:64px;color:var(--sub)}
.nr input{min-width:0}
.k{color:var(--sub);text-decoration:underline;text-underline-offset:4px;text-decoration-color:var(--line);min-height:36px;display:inline-flex;align-items:center}
.k:hover{color:var(--ink)}

details{border-top:1px solid var(--hair)}
details:last-child{border-bottom:1px solid var(--hair)}
summary{cursor:pointer;display:flex;gap:12px;align-items:flex-start;padding:12px 0;list-style:none}
summary::-webkit-details-marker{display:none}
summary::after{content:"";flex:none;width:7px;height:7px;margin:6px 4px 0 auto;border:solid var(--sub);border-width:0 1.5px 1.5px 0;transform:rotate(45deg)}
details[open]>summary::after{transform:rotate(225deg);margin-top:10px}
summary b{flex:none}
.rv{color:var(--sub)}
.in{padding:4px 0 20px}
.in>:last-child{margin-bottom:0}
.f>.ck{display:flex;gap:8px;align-items:center;margin:0;font-weight:400}
.ck input{width:18px;height:18px;margin:0;accent-color:#4d7f9c}
.in .f{margin-bottom:16px}
.in .ck~.h{margin:0 0 0 26px}

.ml{display:grid;gap:8px;margin:0 0 4px}
.ml button{display:flex;flex-wrap:wrap;align-items:center;column-gap:8px;text-align:left;padding:10px 12px;border-radius:8px;background:var(--sky2)}
.ml button:hover{background:#dceaf1}
.ml button[aria-pressed=true]{background:var(--yel);box-shadow:inset 0 0 0 1px #c9b25d}
.ml b{font-weight:700}
.ml i{font-style:normal;font-size:13px;line-height:20px;font-weight:700}
.ml .ok{color:#2c6a4b}.ml .no{color:var(--bad)}
.ml small{flex-basis:100%;font-size:13px;line-height:20px;color:#4a5766}
.top{display:flex;align-items:center;gap:16px;margin:-8px 0 8px}
.top .sp{flex:1}
.ttl{border:0!important;margin:0 0 20px}
.ttl summary{padding:0}
.ttl summary b{flex:0 1 auto;font-size:18px;line-height:28px}
.ttl p{white-space:pre-wrap;margin:8px 0 0}
.ttl .stt{margin-top:20px}
.st{font-size:16px;line-height:30px}
.st p{margin:0 0 16px}
.st em{color:#4c6a80}
.nm{color:#3f6a86;font-size:.875em;font-weight:700;margin-right:8px}
${MD_CSS}
.li+p,.li+.q,.li+.cb,.li+.tb{margin-top:16px!important}
.lg .q,.lg .cb,.lg .tb,.lg .li,.me>:last-child{margin-bottom:0!important}
.lg>span{min-width:0}.lg .q p{margin:0}
.tr{display:block;color:var(--sub);font-size:.94em}
.sc{scroll-margin-top:20px}
.lv{display:flex;gap:16px}
.ty{margin:-12px 0 20px}
.lg{display:flex;gap:12px;padding:10px 0;border-bottom:1px solid var(--hair);cursor:pointer}
.lg input{flex:none;width:18px;height:18px;margin:3px 0 0;accent-color:#4d7f9c}
.lg .fr{flex:1;min-width:0;margin:0;pointer-events:none}
.scn{margin:20px 0 4px;color:var(--sub);font-size:13px;line-height:20px}
.shot{display:block;width:100%;height:auto;border:1px solid var(--hair);border-radius:8px;margin:0 0 16px}
.lg.nar{color:var(--sub)}
.lg.head{font-weight:700}
.lg:has(:checked){background:#fbf3cf;box-shadow:-8px 0 0 #fbf3cf,8px 0 0 #fbf3cf;color:var(--ink)}
.me{border-left:3px solid var(--sky);padding:0 0 0 12px;margin:24px 0;color:var(--sub);line-height:26px}
.fr{display:block;width:100%;border:1px solid var(--line);border-radius:8px;background:#fff;margin:0 0 20px}

.go{flex:none;display:flex;align-items:flex-end;gap:8px;padding:12px 20px calc(12px + env(safe-area-inset-bottom));border-top:1px solid var(--hair)}
.w.big .go{padding-inline:max(20px,calc(50% - 340px))}
.go textarea{flex:1;min-width:0;height:64px;resize:none}
.b{min-height:44px;padding:0 16px;border-radius:8px;background:var(--sky2);font-weight:700;white-space:nowrap}
.b:hover{background:#dceaf1}
.b.p{background:var(--yel);box-shadow:inset 0 0 0 1px #c9b25d}
.b.p:hover{background:#f0dd92}
.b.p:only-child{flex:1}
.wait{flex:1;line-height:44px}
.empty{color:var(--sub);text-align:center;margin:64px 0}

.toast{position:fixed;right:226px;bottom:104px;transform:translateX(50%);z-index:2147482002;background:var(--ink);color:#fff;border-radius:8px;padding:12px 16px;width:max-content;max-width:min(360px,calc(100vw - 40px));box-shadow:0 4px 16px rgba(40,55,70,.2)}
.w.big~.toast{right:50vw}
.toast.bad{background:#8b3a35}
.toast button{text-decoration:underline;text-underline-offset:4px;font-weight:700;margin-left:8px}
.toast button:focus-visible{outline-color:#fff}
@media(max-width:600px){.w,.w.big{right:0;bottom:0;width:100vw;max-width:none;height:90dvh;border-radius:12px 12px 0 0;border-width:1.5px 0 0;box-shadow:none}.w.big{height:100dvh;border-radius:0}.w.big .body{padding:24px 20px}.toast,.w.big~.toast{right:50vw}textarea,input[type=text],input[type=password]{font-size:16px}.chips button{min-height:40px}.opt>.l{line-height:40px}.k{min-height:44px}.ic{width:44px;height:44px}.bar .ic{margin-bottom:2px}}
</style>
<button class="tab" aria-label="IF 외전 열기">IF</button>
<section class="w" role="dialog" aria-label="IF 외전" hidden>
<div class="bar"><div class="nav" role="tablist"></div><button class="ic" data-a="big" aria-label="크게 보기" aria-pressed="false"><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.5 3H13v3.5M6.5 13H3V9.5M13 3L9 7M3 13l4-4"/></svg></button><button class="ic" data-a="close" aria-label="닫기">${X}</button></div>
<div class="body"></div><div class="go"></div></section>
<div class="toast" role="status" hidden></div>`;
  const $ = s => root.querySelector(s);
  const tab = $('.tab'), win = $('.w'), nav = $('.nav'), body = $('.body'), foot = $('.go'), tst = $('.toast');

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const SAY = /^\*\*([^*\n]{1,40}?)\*\*\s*[｜|]\s*(.+)$/;
  /* 마크다운: 제목, 굵게, 기울임, 취소선, 인용, 목록, 표, 구분선, 코드 */
  const inline = t => String(t).split(/(`[^`\n]+`)/).map((x, i) => i % 2 ? `<code>${esc(x.slice(1, -1))}</code>`
    : esc(x.replace(/\\([*~`#>|_-])/g, (m, c) => `\u0001${c.charCodeAt(0)}\u0002`))
      .replace(/!?\[([^\]\n]+)\]\(https?:[^)\s]*\)/g, '$1')
      .replace(/\*\*\*(?=\S)(.+?)\*\*\*/g, '<b><em>$1</em></b>')
      .replace(/\*\*(?=\S)(.+?)\*\*/g, '<b>$1</b>')
      .replace(/\*(?!\s)([^*\n]*[^*\s])\*/g, '<em>$1</em>')
      .replace(/~~(?=\S)(.+?)~~/g, '<s>$1</s>')
      .replace(/&lt;br\s*\/?&gt;/gi, '<br>')
      .replace(/\u0001(\d+)\u0002/g, '&#$1;')).join('');
  const plain = t => { const e = document.createElement('i'); e.innerHTML = inline(t).replace(/<br>/g, ' '); return e.textContent; };
  const talk = t => { const m = t.match(/^(.*?\S)\s*〔([^〕]+)〕\s*$/); return m ? `${inline(m[1])}<span class="tr">${inline(m[2])}</span>` : inline(t); };
  const LI = /^(\s*)([-*+]|\d{1,3}[.)])\s+(\S.*)$/;
  const cells = l => l.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
  function parse(t) {
    const L = String(t).split('\n'), out = [];
    let buf = [], deep = [];
    const flush = () => { if (buf.length) out.push({ t: 'p', lines: buf }); buf = []; };
    const put = b => { flush(); out.push(b); };
    for (let i = 0; i < L.length; i++) {
      const l = L[i].trimEnd(), x = l.trim();
      let m;
      if (!x) { flush(); continue; }
      if (!LI.test(l)) deep = [];
      if ((m = x.match(/^(```+|~~~+)\s*([^`\s]*)[^`]*$/))) {
        const code = [];
        while (++i < L.length && !L[i].trim().startsWith(m[1])) code.push(L[i]);
        if (/^(md|markdown)$/i.test(m[2])) { flush(); out.push(...parse(code.join('\n'))); } else if (code.join('').trim()) put({ t: 'pre', text: code.join('\n') });
      } else if ((m = x.match(SAY))) put({ t: 'say', name: m[1], text: m[2] });
      else if (/^(?:([-*_])\s*)(?:\1\s*){2,}$|^[─━]{3,}$/.test(x)) put({ t: 'hr' });
      else if ((m = x.match(/^(#{1,6})\s+(.+?)(?:\s+#+)?$/))) put({ t: 'h', n: m[1].length, text: m[2] });
      else if (x[0] === '>') {
        const q = [x];
        while (i + 1 < L.length && L[i + 1].trim()[0] === '>') q.push(L[++i].trim());
        put({ t: 'q', in: parse(q.map(v => v.replace(/^>\s?/, '')).join('\n')) });
      } else if (x.includes('|') && /^\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?$/.test((L[i + 1] || '').trim()) && L[i + 1].includes('|')) {
        const rows = [cells(x)];
        i++;
        while (i + 1 < L.length && L[i + 1].trim() && L[i + 1].includes('|')) rows.push(cells(L[++i]));
        put({ t: 'tb', rows });
      } else if ((m = l.match(LI))) {
        const w = m[1].replace(/\t/g, '  ').length;
        while (deep.length && deep[deep.length - 1] >= w) deep.pop();
        deep.push(w);
        put({ t: 'li', d: deep.length - 1, mark: /\d/.test(m[2]) ? m[2] : '•', text: m[3].replace(/^\[ \]\s/, '☐ ').replace(/^\[x\]\s/i, '☑ ') });
      } else buf.push(l);
    }
    flush();
    return out;
  }
  const draw = b => b.t === 'say' ? `<p><span class="nm">${esc(b.name)}</span>${talk(b.text)}</p>`
    : b.t === 'p' ? `<p>${b.lines.map(inline).join('<br>')}</p>`
    : b.t === 'h' ? `<p class="hh h${Math.min(b.n, 4)}">${inline(b.text)}</p>`
    : b.t === 'hr' ? '<hr class="hr">'
    : b.t === 'q' ? `<div class="q">${b.in.map(draw).join('')}</div>`
    : b.t === 'pre' ? `<div class="cb">${esc(b.text)}</div>`
    : b.t === 'li' ? `<div class="li" style="margin-left:${b.d * 20}px"><span>${esc(b.mark)}</span><span>${inline(b.text)}</span></div>`
    : `<div class="tb"><table>${b.rows.map((r, i) => `<tr>${r.map(c => i ? `<td>${inline(c)}</td>` : `<th>${inline(c)}</th>`).join('')}</tr>`).join('')}</table></div>`;
  const story = t => parse(t).map(draw).join('');
  // AI가 쓴 HTML은 스크립트와 외부 접속이 막힌 틀 안에서만 그린다
  const heights = new Map();
  const FRAME_HEAD = '<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data:"><meta name="viewport" content="width=device-width"><style>html{overflow-x:auto;overflow-y:hidden}body{margin:0;overflow-wrap:anywhere;font-family:SUIT,Pretendard,"Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif}*{box-sizing:border-box}</style>';
  // 손글씨 글꼴(나눔손글씨 펜, 개구 · SIL OFL). 확프를 깔 때 함께 받아 둔 것을 화면 틀에 넣는다
  const HANDS = { 'Nanum Pen Script': 'pen', Gaegu: 'round' }, hands = {};
  const loadHand = name => hands[name] ||= (async () => {
    try {
      const url = typeof GM_getResourceURL === 'function' ? await GM_getResourceURL(HANDS[name]) : await GM.getResourceUrl(HANDS[name]);
      if (/^data:/.test(url)) {
        const b64 = url.slice(url.indexOf(',') + 1);
        return { b64, buf: Uint8Array.from(atob(b64), c => c.charCodeAt(0)).buffer };
      }
      const buf = await (await fetch(url)).arrayBuffer(), u = new Uint8Array(buf);
      let bin = '';
      for (let i = 0; i < u.length; i += 32768) bin += String.fromCharCode(...u.subarray(i, i + 32768));
      return { b64: btoa(bin), buf };
    } catch (e) { return null; }
  })();
  // 쓰인 글꼴만 넣고, 이미지로 옮길 때 쓸 CSS를 돌려준다
  async function addHands(d, code) {
    let css = '';
    for (const name of Object.keys(HANDS)) {
      if (!code.includes(name)) continue;
      const f = await loadHand(name);
      if (!f) continue;
      try {
        const face = new d.defaultView.FontFace(name, f.buf.slice(0));
        await face.load();
        d.fonts.add(face);
        css += `@font-face{font-family:"${name}";src:url(data:font/woff2;base64,${f.b64})}`;
      } catch (e) { /* 못 넣으면 기기 글꼴로 보인다 */ }
    }
    return css;
  }
  const frame = code => `<iframe class="fr" sandbox="allow-same-origin" title="IF 화면" style="height:${heights.get(code) || 320}px" srcdoc="${esc(FRAME_HEAD + code)}"></iframe>`;
  function scene(t) {
    if (isHtml(t)) return frame(t);
    return t.split(/```html[ \t]*\n?([\s\S]*?)(?:```|$)/i).map((x, i) => !x.trim() ? '' : i % 2 ? frame(x.trim()) : story(x.trim())).join('');
  }

  /* 로그: 발췌함이 읽는 형식(**이름**｜"대사")에 맞춘다 */
  const one = t => String(t || '').replace(/\s+/g, ' ').trim();
  const isHtml = t => !/```html/i.test(t) && /^\s*<(?:!doctype|html|style|div|section|article|main)\b/i.test(t);
  function htmlLog(code) {
    const doc = new DOMParser().parseFromString(code, 'text/html');
    doc.querySelectorAll('style,script,title').forEach(e => e.remove());
    const named = !!doc.querySelector('[data-who]'), out = [];
    const nar = t => { t = one(t); if (t && (!named || t.length >= 20)) out.push({ k: 'nar', text: t }); };
    const BLOCK = 'address,article,aside,blockquote,dd,details,div,dl,dt,fieldset,footer,form,h1,h2,h3,h4,h5,h6,header,hr,li,main,nav,ol,p,pre,section,summary,table,tbody,td,th,thead,tr,ul,[data-who],[data-title]';
    const walk = el => {
      if (el.hasAttribute('data-title')) { if (one(el.textContent)) out.push({ k: 'head', text: one(el.textContent) }); return; }
      if (el.hasAttribute('data-who') && !el.querySelector('[data-who]')) {
        if (one(el.textContent)) out.push({ k: 'say', name: one(el.dataset.who).replace(/[*｜|:：]/g, ' ').trim() || '익명', text: one(el.textContent) });
        return;
      }
      if (!el.querySelector(BLOCK)) return nar(el.textContent);
      let run = '';
      for (const n of el.childNodes) {
        if (n.nodeType === 3) run += n.nodeValue;
        else if (n.nodeType === 1 && (n.matches(BLOCK) || n.querySelector(BLOCK))) { nar(run); run = ''; walk(n); } else if (n.nodeType === 1) run += ' ' + n.textContent;
      }
      nar(run);
    };
    walk(doc.body);
    return out;
  }
  const hasSay = l => l.some(b => b.t === 'say' || (b.t === 'q' && hasSay(b.in)));
  const mdText = b => b.t === 'p' ? b.lines.map(plain).join('\n') : b.t === 'pre' ? b.text : b.t === 'tb' ? b.rows.map(r => r.map(plain).join(' / ')).join('\n')
    : b.t === 'q' ? b.in.map(mdText).filter(Boolean).join('\n') : b.t === 'li' ? `${b.mark} ${plain(b.text)}` : b.t === 'hr' ? '' : plain(b.text);
  const toLog = l => l.flatMap(b => {
    if (b.t === 'say') return [{ k: 'say', name: one(b.name).replace(/[｜|:：]/g, ' ').trim(), text: one(b.text).replace(/^["“](.*?)["”]$/, '$1') }];
    if (b.t === 'p') return b.lines.map(x => {
      const q = x.trim().match(/^["“]([^"“”]+)["”]$/);
      return q ? { k: 'say', name: '', text: one(q[1]) } : { k: 'nar', text: one(plain(x)), html: inline(x.trim()) };
    });
    if (b.t === 'h') return [{ k: 'head', text: one(plain(b.text)), html: inline(b.text) }];
    if (b.t === 'q' && hasSay(b.in)) return toLog(b.in);
    return [{ k: 'nar', text: mdText(b), html: draw(b), box: true }];
  });
  const storyLog = t => toLog(parse(t)).filter(b => b.text);
  function logOf(f) {
    const scenes = f.turns.filter(t => t.role === 'assistant');
    return scenes.flatMap((t, i) => [
      ...(scenes.length > 1 ? [{ k: 'scene', text: `장면 ${i + 1}` }] : []),
      ...(isHtml(t.text) ? [{ k: 'html', code: t.text }] : t.text.split(/```html[ \t]*\n?([\s\S]*?)(?:```|$)/i).flatMap((x, j) => !x.trim() ? [] : j % 2 ? [{ k: 'html', code: x.trim() }] : storyLog(x))),
    ]);
  }
  const said = b => /〔|^["“]/.test(b.text) ? b.text : `"${b.text}"`;
  const logLine = b => b.k === 'head' || b.k === 'scene' ? `##### ${b.text}` : b.k === 'nar' ? b.text : `${b.name ? `**${b.name}**｜` : ''}${said(b)}`;
  const flatLog = l => l.flatMap(b => b.k === 'html' ? htmlLog(b.code) : [b]);
  function logText(f, blocks) {
    const d = new Date(f.at), z = n => String(n).padStart(2, '0');
    const head = `IF｜${d.getFullYear()}.${z(d.getMonth() + 1)}.${z(d.getDate())}/${'일월화수목금토'[d.getDay()]}요일/${z(d.getHours())}:${z(d.getMinutes())}｜${f.title.replace(/[｜|]/g, ' ')}`;
    return head + '\n\n' + flatLog(blocks).map(logLine).join('\n');
  }
  // 전체: 소설은 줄마다, 화면은 통째로 하나. 대사만: 화면 속 댓글과 말풍선까지 줄로 푼다
  let logOnly = 'all', picked = new Set(), shots = [];
  const logShown = f => (logOnly === 'all' ? logOf(f) : flatLog(logOf(f)).filter(b => b.k === 'say')).map((b, i) => ({ ...b, i }));
  const logFoot = () => `<button class="b p" data-a="shoot">${picked.size ? `고른 ${picked.size}개 이미지로 저장` : '전부 이미지로 저장'}</button><button class="b" data-a="logcopy">로그 복사</button>`;
  const logPicked = f => logShown(f).filter(b => !picked.size || picked.has(b.i));

  /* 이미지: 틀 안에서 높이를 재고, 같은 내용을 SVG로 옮겨 캔버스에 찍는다 */
  const IMG_W = 540, IMG_PAD = 32;
  // [배율, 한 장의 최대 세로]. 가로 540에 배율을 곱한 크기로 저장된다
  const IMG_MODES = { tw: [2, 1024, '트위터용', '1080×2048 안으로 나눠서 저장해요. 트위터에서 덜 흐려져요.'], hi: [3, 2048, '고화질', '1620×6144 안으로 나눠서 저장해요. 보관하기 좋아요.'] };
  const imgMode = () => IMG_MODES[conf.img] || IMG_MODES.tw;
  // 긴 화면은 글줄, 말풍선, 그림을 피해 가장 넓은 빈틈에서 나눈다
  function seams(d, h, max) {
    if (h <= max) return [0, h];
    const box = [], add = q => { if (q.height > 0 && q.width > 0) box.push([q.top, q.bottom]); };
    const it = d.createTreeWalker(d.body, 4), rg = d.createRange();
    while (it.nextNode()) if (it.currentNode.nodeValue.trim() && !it.currentNode.parentElement.closest('style')) { rg.selectNodeContents(it.currentNode); [...rg.getClientRects()].forEach(add); }
    for (const e of d.body.querySelectorAll('*')) {
      const q = e.getBoundingClientRect();
      if (q.height > max * 0.3) continue;
      const c = d.defaultView.getComputedStyle(e), solid = v => v !== 'transparent' && !/, 0\)$/.test(v);
      if (/^(img|svg|table|button|input|canvas)$/i.test(e.tagName) || c.backgroundImage !== 'none' || solid(c.backgroundColor) || [c.borderTopWidth, c.borderBottomWidth].every(v => parseFloat(v) > 0)) add(q);
    }
    box.sort((a, b) => a[0] - b[0]);
    const gaps = [];
    let end = 0;
    for (const [a, b] of box) { if (a > end) gaps.push([(a + end) / 2, a - end]); end = Math.max(end, b); }
    const out = [0];
    let y = 0;
    while (h - y > max) {
      const near = m => gaps.filter(g => g[0] > y + max * m && g[0] <= y + max);
      const pick = near(0.6).sort((a, b) => b[1] - a[1])[0] || near(0.2).pop();
      y = Math.floor(pick ? pick[0] : y + max);
      out.push(y);
    }
    return [...out, h];
  }
  const STORY_CSS = '<style>body{background:#fffefb;color:#2f3947;font-size:17px;line-height:32px;word-break:keep-all}p{margin:0;padding:0 0 16px}.nm{color:#3f6a86;font-size:15px;font-weight:700;line-height:1;margin-right:8px}.hd{font-weight:700}.tr{display:block;color:#5a6675;font-size:15px;line-height:28px}' + MD_CSS + '.bx{padding:0 0 16px}.bx>*{margin-bottom:0!important}.tb{overflow:visible}.tb table{width:100%}</style>';
  async function snap(code, width, max = 0) {
    const el = document.createElement('iframe');
    el.setAttribute('sandbox', 'allow-same-origin');
    el.style.cssText = `position:fixed;left:-10000px;top:0;width:${width}px;height:600px;border:0`;
    el.srcdoc = FRAME_HEAD + code;
    try {
      await new Promise((ok, no) => { el.onload = ok; setTimeout(() => no(new Error('화면을 그리지 못했어요.')), 10000); root.appendChild(el); });
      const d = el.contentDocument, css = await addHands(d, code);
      d.querySelectorAll('script,meta,link,title').forEach(e => e.remove());
      d.querySelectorAll('details').forEach(e => { e.open = true; });
      const w = Math.min(1400, Math.max(width, d.documentElement.scrollWidth));
      if (w > width) el.style.width = w + 'px';
      const h = Math.max(1, Math.ceil(Math.max(d.body.getBoundingClientRect().bottom, d.body.scrollHeight)));
      const cuts = [...d.querySelectorAll('[data-cut]')].map(e => Math.round(e.getBoundingClientRect().bottom));
      d.documentElement.style.cssText += `;overflow:visible;width:${w}px`;
      const xml = new XMLSerializer().serializeToString(d.documentElement).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace('</head>', () => (css ? `<style>${css}</style>` : '') + '</head>');
      const k = width / w, ys = max ? seams(d, h, max / k) : [0, h];
      const cutsOut = [];
      for (let i = 1; i < ys.length; i++) {
        const y = ys[i - 1], ph = ys[i] - y, S = Math.min(imgMode()[0], 15000 / (ph * k));
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(width * S)}" height="${Math.round(ph * k * S)}" viewBox="0 ${y} ${w} ${ph}"><foreignObject x="0" y="0" width="${w}" height="${h}">${xml}</foreignObject></svg>`;
        const img = new Image();
        await new Promise((ok, no) => { img.onload = ok; img.onerror = () => no(new Error('이미지로 바꾸지 못했어요.')); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); });
        // 그림 속 글꼴은 그림이 열린 뒤에 풀리므로 잠깐 기다린다
        if (css) { await img.decode().catch(() => {}); await new Promise(ok => setTimeout(ok, 250)); }
        cutsOut.push({ img, h: ph * k, cuts });
      }
      return cutsOut;
    } finally { el.remove(); }
  }
  async function makeShots(items) {
    const list = items.filter(b => b.k !== 'scene');
    const pad = list.every(b => b.k === 'html') ? 0 : IMG_PAD, w = IMG_W - pad * 2, [scale, tall] = imgMode(), room4 = tall - (pad ? pad * 2 - 16 : 0);
    // 찍을 조각들. 소설은 줄 경계(cuts)에서만 나눈다
    const parts = [];
    for (let i = 0; i < list.length;) {
      if (list[i].k === 'html') {
        for (const s of await snap(list[i++].code, w, room4 - (pad ? 20 : 0))) parts.push({ ...s, y: 0, html: true });
        continue;
      }
      const run = [];
      while (i < list.length && list[i].k !== 'html' && run.length < 25) run.push(list[i++]);
      const [s] = await snap(STORY_CSS + run.map(b => b.box ? `<div data-cut class="bx">${b.html}</div>` : `<p data-cut${b.k === 'head' ? ' class="hd"' : ''}>${b.k === 'say' ? (b.name ? `<span class="nm">${esc(b.name)}</span>` : '') + talk(said(b)) : b.html || esc(b.text)}</p>`).join(''), w);
      let y = 0;
      for (const c of s.cuts) { parts.push({ img: s.img, full: s.h, y, h: c - y }); y = c; }
    }
    const pages = [];
    let page = [], h = 0;
    for (const p of parts) {
      const add = p.h + (p.html && pad ? 20 : 0);
      if (page.length && h + add > room4) { pages.push([page, h]); page = []; h = 0; }
      page.push(p); h += add;
    }
    if (page.length) pages.push([page, h]);
    const out = [];
    for (const [ps, ph] of pages) {
      const H = ph + (pad ? pad * 2 - 16 : 0), S = Math.min(scale, 15000 / H), cv = document.createElement('canvas');
      cv.width = IMG_W * S; cv.height = Math.round(H * S);
      const cx = cv.getContext('2d');
      cx.fillStyle = '#fffefb'; cx.fillRect(0, 0, cv.width, cv.height);
      let y = pad;
      for (const p of ps) {
        const r = p.img.naturalHeight / (p.full || p.h);
        if (p.html) { cx.fillStyle = '#fff'; cx.fillRect(pad * S, y * S, w * S, p.h * S); }
        cx.drawImage(p.img, 0, p.y * r, p.img.naturalWidth, p.h * r, pad * S, y * S, w * S, p.h * S);
        if (p.html && pad) { cx.strokeStyle = '#7c90a5'; cx.lineWidth = S; cx.strokeRect(pad * S, y * S, w * S, p.h * S); }
        y += p.h + (p.html && pad ? 20 : 0);
      }
      const blob = await new Promise((ok, no) => cv.toBlob(b => b ? ok(b) : no(new Error('이미지로 바꾸지 못했어요.')), 'image/png'));
      out.push({ blob, url: cv.toDataURL('image/png') });
    }
    return out;
  }
  async function saveShots(f) {
    const base = `IF_${f.title.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || '이미지'}`;
    for (const [i, s] of shots.entries()) {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(s.blob);
      a.download = `${base}${shots.length > 1 ? `_${i + 1}` : ''}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
      if (i < shots.length - 1) await new Promise(ok => setTimeout(ok, 400));
    }
  }

  /* 실시간 재생: data-who가 붙은 글을 하나씩 띄운다. 확프가 움직이므로 AI가 따로 쓸 것은 없다 */
  const codesOf = t => isHtml(t) ? [t] : t.split(/```html[ \t]*\n?([\s\S]*?)(?:```|$)/i).filter((x, i) => i % 2 && x.trim()).map(x => x.trim());
  const live = new Map(); // 화면 코드 → 어디까지 띄웠는지
  // 새 장면이 오면 앞 장면의 재생은 끝난 것으로 친다
  const fresh = t => { live.clear(); if (conf.live !== false && !matchMedia('(prefers-reduced-motion:reduce)').matches) for (const c of codesOf(t)) live.set(c, -1); };
  let playing = null, audio = null;
  function ding() {
    if (conf.ding === false) return;
    try {
      audio = audio || new AudioContext();
      if (audio.state === 'suspended') audio.resume();
      const t = audio.currentTime, g = audio.createGain();
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.07, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
      g.connect(audio.destination);
      for (const [hz, at] of [[1175, 0], [1568, 0.07]]) { const o = audio.createOscillator(); o.type = 'sine'; o.frequency.value = hz; o.connect(g); o.start(t + at); o.stop(t + 0.36); }
    } catch (e) { /* 소리를 못 내는 브라우저 */ }
  }
  // 글 하나에 딸린 프로필, 이름, 시각까지 한 덩어리로 묶는다. 같은 모양의 이웃이 나오면 거기서 멈춘다
  const PIECE = '[data-who],[data-step]', LIVE = '[data-live],[data-sound]';
  function rowsOf(d) {
    const all = [...d.querySelectorAll(PIECE)].filter(e => e.closest(LIVE) && e.getClientRects().length && !e.closest('details:not([open]) > :not(summary)') && one(e.textContent) && !e.querySelector(PIECE));
    const kind = e => e.tagName + (e.classList[0] || '');
    return all.map((e, i) => {
      const box = e.closest(LIVE);
      let n = e;
      while (n !== box && n.parentElement !== box && n.parentElement.querySelector(PIECE) === e
        && ![...n.parentElement.children].some(c => c !== n && kind(c) === kind(n) && (c.matches(PIECE) || c.querySelector(PIECE)))) n = n.parentElement;
      const set = [n];
      // 사이에 낀 날짜 줄은 바로 다음 글과 함께 띄운다
      if (i) for (let p = n.previousElementSibling, got = []; p; p = p.previousElementSibling) {
        if (p.matches(PIECE) || p.querySelector(PIECE)) { set.push(...got); break; }
        if (!/^(STYLE|META)$/.test(p.tagName)) got.push(p);
      }
      return { set, el: e, pen: !e.hasAttribute('data-who') && e.dataset.step === '글', who: e.hasAttribute('data-who') ? one(e.dataset.who) || '익명' : '', len: one(e.textContent).length };
    });
  }
  function liveFrame(el, d, code, fit) {
    const rows = rowsOf(d);
    if (rows.length < (rows.some(r => r.pen) ? 1 : 2) || !el.closest('.st')) return;
    const old = [...d.querySelectorAll(PIECE)].some(e => !e.closest(LIVE)), first = rows[0].pen || old ? 0 : 1, bell = d.querySelector('[data-sound]'), owner = one(bell?.dataset.sound);
    const rings = r => !!bell && bell.contains(r.el) && !(owner && r.who === owner);
    const bar = document.createElement('div'), typing = document.createElement('p');
    bar.className = 'lv'; typing.className = 'h ty'; typing.hidden = true; typing.setAttribute('aria-hidden', 'true');
    el.before(bar); el.after(typing);
    const hide = r => r.set.forEach(e => { e.dataset.ifWas = e.style.getPropertyValue('display') + '|' + e.style.getPropertyPriority('display'); e.style.setProperty('display', 'none', 'important'); });
    const reveal = r => r.set.forEach(e => {
      const [v, w] = (e.dataset.ifWas || '|').split('|');
      delete e.dataset.ifWas;
      if (v) e.style.setProperty('display', v, w); else e.style.removeProperty('display');
    });
    let n = rows.length, timer = 0, ink = null, eye = null, follow = true, top = 0;
    const button = (text, fn) => { const b = document.createElement('button'); b.className = 'k'; b.textContent = text; b.onclick = fn; bar.append(b); };
    const draw = () => {
      bar.textContent = '';
      if (n >= rows.length) return button('실시간으로 보기', () => { stop(); start(); go(); });
      button('한 번에 보기', finish);
      if (bell) button(conf.ding === false ? '알림음 켜기' : '알림음 끄기', () => { conf.ding = conf.ding === false; setJ('conf', conf); draw(); });
    };
    const onScroll = () => { if (body.scrollTop < top - 10) follow = false; top = body.scrollTop; };
    // 손글씨와 타자는 한 글자씩 써 넣는다
    function write(r, ms, next) {
      const nodes = [], w = d.createTreeWalker(r.el, 4);
      while (w.nextNode()) nodes.push([w.currentNode, w.currentNode.nodeValue]);
      const all = nodes.reduce((a, x) => a + x[1].length, 0), t0 = performance.now();
      ink = () => { ink = null; for (const [t, v] of nodes) t.nodeValue = v; };
      const put = k => { for (const [t, v] of nodes) { const cut = v.slice(0, Math.max(0, k)); if (t.nodeValue !== cut) t.nodeValue = cut; k -= v.length; } };
      put(0); reveal(r);
      const tick = () => {
        if (!el.isConnected) return stop();
        const k = Math.ceil((performance.now() - t0) / ms * all);
        if (k >= all) { ink(); fit(); return next(); }
        put(k); fit(); chase(r);
        timer = setTimeout(tick, 45);
      };
      tick();
    }
    function chase(r) {
      const low = el.getBoundingClientRect().top + r.set[0].getBoundingClientRect().bottom + 48 - body.getBoundingClientRect().bottom;
      if (follow && low > 0) body.scrollBy({ top: low, behavior: r.pen ? 'auto' : 'smooth' });
    }
    function stop() {
      ink?.(); clearTimeout(timer); eye?.disconnect(); eye = null;
      body.removeEventListener('scroll', onScroll);
      typing.hidden = true;
      if (playing === el) playing = null;
    }
    function finish() { stop(); rows.slice(n).forEach(reveal); n = rows.length; live.delete(code); fit(); draw(); }
    function start(from = first) { n = Math.min(from, rows.length); rows.slice(n).forEach(hide); live.set(code, n); follow = true; top = body.scrollTop; fit(); draw(); }
    // 긴 화면도 40초 안에 끝나게 빠르기를 맞춘다
    const wait = rows.map(r => r.pen ? 300 + r.len * 45 : Math.min(2400, 600 + r.len * 35)), pace = Math.min(1, 40000 / wait.reduce((a, b) => a + b, 0));
    function go() {
      if (!el.isConnected) return stop();
      if (n >= rows.length) return finish();
      if (!shown || document.hidden || (playing && playing !== el && playing.isConnected)) { timer = setTimeout(go, 500); return; }
      playing = el;
      body.removeEventListener('scroll', onScroll); body.addEventListener('scroll', onScroll);
      const r = rows[n], ms = wait[n] * pace;
      typing.textContent = r.who ? `${r.who} 쓰는 중…` : r.pen ? '쓰는 중…' : ''; typing.hidden = !typing.textContent;
      const done = () => { live.set(code, n); go(); };
      timer = setTimeout(() => {
        if (!el.isConnected) return stop();
        if (!shown || document.hidden) return go();
        n++;
        if (r.pen) return write(r, ms, done);
        reveal(r); fit(); if (rings(r)) ding();
        for (const e of r.set) e.animate?.([{ opacity: 0, transform: 'translateY(10px) scale(.98)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'cubic-bezier(.2,.8,.3,1)' });
        chase(r);
        done();
      }, r.pen ? 250 : ms * (0.8 + Math.random() * 0.4));
    }
    if (live.has(code)) {
      start(live.get(code) < 0 ? first : live.get(code));
      eye = new IntersectionObserver(l => { if (l.some(x => x.isIntersecting)) { eye.disconnect(); eye = null; go(); } }, { root: body, rootMargin: '0px 0px -80px 0px' });
      eye.observe(el);
    } else draw();
  }

  function fitFrames() {
    for (const el of body.querySelectorAll('.fr')) el.addEventListener('load', () => {
      const d = el.contentDocument;
      if (!d?.body) return;
      d.querySelectorAll('a,area').forEach(a => a.removeAttribute('href'));
      const code = el.srcdoc.slice(el.srcdoc.indexOf('</style>') + 8);
      const fit = () => {
        const h = Math.ceil(Math.max(d.body.getBoundingClientRect().bottom, d.body.scrollHeight));
        if (h > 0) { el.style.height = h + 2 + 'px'; heights.set(code, h + 2); }
      };
      fit();
      addHands(d, code);
      new ResizeObserver(fit).observe(d.body);
      liveFrame(el, d, code, fit);
    });
  }
  const chips = (k, list, v) => `<div class="chips">${list.map(([a, n]) => `<button data-a="set" data-k="${k}" data-v="${a}" aria-pressed="${a === v}">${n}</button>`).join('')}</div>`;

  let undo = null;
  function toast(m, bad, back, ms) {
    undo = back || null;
    tst.innerHTML = esc(m) + (back ? ' <button data-a="undo">되돌리기</button>' : ''); tst.className = 'toast' + (bad ? ' bad' : ''); tst.hidden = false;
    clearTimeout(toastT); toastT = setTimeout(() => { tst.hidden = true; }, ms || (bad ? 7000 : 4500));
  }

  const spent = f => {
    const u = f.turns.filter(t => t.role === 'assistant').pop()?.use;
    return !u || !f.sum ? '' : `<p class="h use">이번 장면: ${esc(useLine(u))}<br>이 IF 전체: ${esc(useLine(f.sum))}</p>`;
  };
  const opt = (name, html) => `<div class="opt"><span class="l">${name}</span>${html}</div>`;
  // 접어 둔 채로도 뭘 읽는지 보이게 한 줄로 줄인다
  const refLine = () => [
    draft.useNote && '조아메모리', draft.useMe && (/못 읽/.test(meNow) ? '프로필 못 읽음' : '프로필·유저노트'),
    draft.logs !== '0' && `최근 ${draft.logs}턴`, data.cast.trim() && '메모',
  ].filter(Boolean).join(', ') || '안 읽음';
  let refOpen = false;

  const screens = {
    new: () => [`
      <div class="f"><label for="s">어떤 IF인가요?</label>
        <textarea id="s" data-m="setting" rows="6" placeholder="예: 둘 목격담이 올라온 회사 익명게시판">${esc(draft.setting)}</textarea>
        <div class="names">${nameHtml()}</div>
        <div class="oocs">${oocHtml()}</div></div>
      <div class="est">${estHtml()}</div>
      <details class="ref"${refOpen ? ' open' : ''}><summary><b>참고할 본편</b><span class="rv">${esc(refLine())}</span></summary><div class="in">
        <div class="f"><label class="ck"><input type="checkbox" data-m="useNote"${draft.useNote ? ' checked' : ''}>조아메모리 노트</label></div>
        <div class="f"><label class="ck"><input type="checkbox" data-m="useMe"${draft.useMe ? ' checked' : ''}>내 프로필·유저노트</label>
          <p class="h">${meNow ? '이 방: ' + esc(meNow) : '크랙에서 확인하는 중이에요…'}</p></div>
        ${opt('최근 대화', chips('logs', LOGS, draft.logs))}
        <div class="f"><label for="c">인물·세계관 메모</label>
          <textarea id="c" data-m="cast" rows="3" placeholder="캐릭터 설정을 붙여 넣으면 말투가 더 정확해져요">${esc(data.cast)}</textarea></div></div></details>
      <details class="send"><summary><b>크랙 채팅에 직접 보내기</b></summary><div class="in">
        <p class="h" style="margin:0 0 12px">본편 채팅에 남아서 조아메모리가 진짜 사건으로 정리할 수 있어요.</p>
        <button class="b" data-a="input">입력창에 OOC 넣기</button></div></details>`,
      '<button class="b p" data-a="create">IF 쓰기</button>'],
    list: () => [data.ifs.length
      ? data.ifs.map(f => `<div class="row"><button class="t" data-a="open" data-v="${f.id}"><b>${esc(f.title)}</b><small>${new Date(f.at).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' })}, 장면 ${f.turns.filter(t => t.role === 'assistant').length}개</small></button><button class="ic" data-a="del" data-v="${f.id}" aria-label="${esc(f.title)} 삭제">${X}</button></div>`).join('')
      : '<p class="empty">이 채팅방에서 쓴 IF가 여기에 모여요.</p>', ''],
    read: () => {
      const f = cur();
      if (!f) { view = 'list'; return screens.list(); }
      const from = [f.base.me && meLine(f.base.me), f.base.noteFrom && `조아메모리 ${f.base.noteFrom}`, f.base.turns && `최근 ${f.base.turns}턴`].filter(Boolean).join(', ');
      return [`<div class="top"><button class="k" data-a="tab" data-v="list">목록</button><span class="sp"></span><button class="k" data-a="log">이미지·로그</button><button class="k" data-a="redo"${busy ? ' disabled' : ''}>마지막 장면 다시 쓰기</button></div>
        <details class="ttl"><summary><b>${esc(f.title)}</b></summary><div>${story(f.setting)}</div><p class="h">${from ? '읽은 것: ' + esc(from) : '읽은 것 없이 IF 설정만으로 썼어요'}</p>${f.sheet ? `<p class="stt"><b>AI가 파악한 인물</b></p><div>${story(f.sheet)}</div><button class="k" data-a="resheet">다음 IF에서 새로 분석하기</button><p class="h">안 눌러도 본편이 10턴 나아가거나 프로필, 유저노트가 바뀌면 새로 분석해요.</p>` : ''}</details>
        <div class="st">${f.turns.map(t => t.role === 'assistant' ? `<div class="sc">${scene(t.text)}</div>` : t.auto ? '' : `<div class="me">${story(t.text)}</div>`).join('')}</div>${spent(f)}`,
        `<textarea id="r" data-m="reply" aria-label="다음 전개" placeholder="다음 전개, 비워 두면 AI가 정해요">${esc(reply)}</textarea><button class="b p" data-a="on">이어 쓰기</button>`];
    },
    log: () => {
      const f = cur();
      if (!f) { view = 'list'; return screens.list(); }
      const l = logShown(f);
      return [`<div class="top"><button class="k" data-a="tab" data-v="read">돌아가기</button><span class="sp"></span><div class="chips">${[['all', '전체'], ['say', '대사만']].map(([k, n]) => `<button data-a="logonly" data-v="${k}" aria-pressed="${k === logOnly}">${n}</button>`).join('')}</div></div>
        <p class="h" style="margin:0 0 8px">저장할 부분을 고르세요. 안 고르면 전부 저장해요.</p>
        <div class="chips">${Object.entries(IMG_MODES).map(([k, m]) => `<button data-a="imgmode" data-v="${k}" aria-pressed="${m === imgMode()}">${m[2]}</button>`).join('')}</div>
        <p class="h" style="margin:4px 0 12px">${imgMode()[3]}</p>
        ${l.map(b => b.k === 'scene' ? `<p class="scn">${esc(b.text)}</p>` : `<label class="lg ${b.k}"><input type="checkbox" data-m="pick" data-i="${b.i}"${picked.has(b.i) ? ' checked' : ''}${b.k === 'html' ? ' aria-label="화면"' : ''}>${b.k === 'html' ? frame(b.code) : `<span>${b.k === 'say' && b.name ? `<span class="nm">${esc(b.name)}</span>` : ''}${b.k === 'say' ? talk(b.text) : b.html || esc(b.text)}</span>`}</label>`).join('') || '<p class="empty">뽑을 대사가 없어요.</p>'}`, l.length ? logFoot() : ''];
    },
    shot: () => {
      if (!cur() || !shots.length) { view = 'list'; return screens.list(); }
      return [`<div class="top"><button class="k" data-a="tab" data-v="log">돌아가기</button></div>
        <p class="h" style="margin:0 0 12px">저장이 안 됐으면 이미지를 오른쪽 클릭하거나 길게 눌러 저장하세요.</p>
        ${shots.map((s, i) => `<img class="shot" src="${s.url}" alt="저장한 이미지 ${i + 1}">`).join('')}`, '<button class="b p" data-a="shotsave">다시 저장</button>'];
    },
    conf: () => {
      const p = PROVIDERS[conf.prov];
      const pick = `<div class="f"><span class="l">AI</span>${chips('prov', Object.entries(PROVIDERS).map(([k, v]) => [k, v.name]), conf.prov)}</div>`;
      if (conf.prov === 'chatgpt') return [pick + (gpt?.refresh ? `
        <div class="f"><span class="l">연결됨${gpt.email ? ' · ' + esc(gpt.email) : ''}</span>
        <div class="top" style="margin:0"><a class="k" href="https://chatgpt.com/settings/usage" target="_blank" rel="noopener noreferrer">사용량 관리</a><button class="k" data-a="gptout">연결 끊기</button></div></div>
        <div class="f"><span class="l">모델</span>${gpt.models?.length ? `<div class="ml">${[...gpt.models].sort((a, b) => tipOf(a[0])[1] - tipOf(b[0])[1]).map(([m, n]) => {
          const t = tipOf(m);
          return `<button data-a="model" data-v="${esc(m)}" aria-pressed="${m === conf.models.chatgpt}"><b>${esc(n)}</b>${t[2] ? `<i class="${t[2] === '추천' ? 'ok' : 'no'}">${t[2]}</i>` : ''}${t[3] ? `<small>${t[3]}</small>` : ''}</button>`;
        }).join('')}</div>` : '<p class="h">아직 모델 목록이 없어요.</p>'}
        <button class="k" data-a="gptmodels">모델 목록 새로고침</button>
        ${lightModel() !== conf.models.chatgpt ? `<p class="h">인물 분석은 한도를 아끼려고 ${esc(gpt.models.find(m => m[0] === lightModel())[1])}가 해요.</p>` : ''}</div>` : `
        <div class="f"><span class="l">1. ChatGPT로 로그인하고 허용하기</span>
        <button class="b" data-a="gptin">Continue with ChatGPT</button>
        <p class="h">새 창에서 ChatGPT 플랜 사용까지 허용해 주세요.</p></div>
        <div class="f"><label for="g">2. 마지막에 뜬 주소 붙여 넣기</label>
        <input id="g" type="text" data-m="gptBack" autocomplete="off" spellcheck="false" placeholder="http://127.0.0.1:1455/auth/callback?…" value="${esc(gptBack)}">
        <p class="h">"연결할 수 없음" 화면이 정상이에요. 그 화면의 주소를 통째로 복사해 오세요. 로그인 정보가 들어 있으니 다른 사람에게 보여 주지 마세요.</p></div>
        <div class="f"><button class="b" data-a="gptok">연결 완료</button></div>`), ''];
      return [`${pick}
        <div class="f"><label for="k">${p.name} API 키</label><input id="k" type="password" data-m="key" autocomplete="off" spellcheck="false" value="${esc(conf.keys[conf.prov])}">
        <p class="h">이 브라우저에만 저장돼요. 사용료는 이 키로 나가요.${conf.prov === 'vertex' ? ' Gemini(AI Studio) 키와 다른 키예요. <a class="k" href="https://console.cloud.google.com/expressmode" target="_blank" rel="noopener noreferrer">Vertex 키 만들기</a>' : ''}</p></div>
        <div class="f"><label for="m">모델</label><input id="m" type="text" data-m="model" spellcheck="false" value="${esc(conf.models[conf.prov] || p.model)}">
        <div class="chips" style="margin:8px 0 0">${p.list.map(m => `<button data-a="model" data-v="${m}" aria-pressed="${m === (conf.models[conf.prov] || p.model)}">${m}</button>`).join('')}</div></div>`, ''];
    },
  };

  const TIPS = `<details><summary><b>알아 두면 좋은 점</b></summary><div class="in tips">${[
    '한 방에서 처음 쓰는 IF는 인물 분석까지 해서 토큰을 더 써요. 같은 방에서 이어 쓰면 줄어요.',
    '참고할 본편을 50턴으로 늘리면 더 정확해지고, 토큰도 그만큼 더 써요.',
    '게시판이나 폰 화면은 꾸미는 코드 때문에 글만 있는 IF보다 토큰을 더 써요.',
    '글과 디자인은 모델을 많이 타요. 평소에는 가벼운 모델, 아끼는 IF만 좋은 모델로 써 보세요.',
    '마지막 장면을 다시 쓰면 지금 장면은 사라져요. 직후에 잠깐 뜨는 되돌리기를 누르면 돌아와요.',
    '제작자가 숨긴 프롬프트는 못 읽어요. 턴이 쌓인 방일수록 캐릭터답게 나와요.',
    '쓴 IF는 이 브라우저에만 저장돼요. 확프를 지우면 함께 사라지니 가끔 보관함 백업을 해 두세요.',
  ].map(t => `<div class="li"><span>•</span><span>${t}</span></div>`).join('')}</div></details>`;
  let lastView = '', jump = false;
  function render() {
    if (!shown) return;
    const [b, f] = screens[view]();
    const top = body.scrollTop, same = lastView === view + openId;
    nav.innerHTML = [['new', '새 IF'], ['list', '보관함'], ['conf', '설정']].map(([k, n]) => `<button role="tab" data-a="tab" data-v="${k}" aria-selected="${k === view || (k === 'list' && ['read', 'log', 'shot'].includes(view))}">${n}</button>`).join('');
    body.innerHTML = view === 'conf' ? b + `<div class="f"><span class="l">메신저·게시판·편지 화면</span><div class="chips"><button data-a="flag" data-v="live" aria-pressed="${conf.live !== false}">실시간 재생</button><button data-a="flag" data-v="ding" aria-pressed="${conf.ding !== false}">알림음</button></div><p class="h">지금 막 올라오는 대화나 쓰고 있는 편지처럼 어울리는 화면만 움직여요. 어디에 쓸지는 AI가 정해요. 노란색이 켜진 거예요.</p></div>` + '<div class="f"><span class="l">IF 버튼 위치</span><p class="h">창을 닫고 IF 버튼을 끌면 원하는 곳으로 옮겨져요.</p><button class="k" data-a="tabhome">처음 자리로 되돌리기</button></div><div class="f"><span class="l">보관함 백업</span><div class="chips"><button data-a="backup">파일로 저장</button><button data-a="restore">파일에서 불러오기</button></div><p class="h">모든 채팅방의 IF를 옮겨요. 불러와도 지금 있는 IF는 그대로예요. 프로필과 본편 대화 일부가 들어 있으니 다른 사람에게 주지 마세요. API 키와 로그인 정보는 안 들어가요.</p></div>' + TIPS : b;
    foot.innerHTML = busy ? `<span class="wait" role="status">${esc(busy)}…</span><button class="b" data-a="stop">멈추기</button>` : f;
    foot.hidden = !foot.innerHTML;
    fitFrames();
    body.scrollTop = same ? top : 0;
    if (jump && view === 'read' && !busy) { jump = false; [...body.querySelectorAll('.sc')].pop()?.scrollIntoView({ block: 'start' }); }
    lastView = view + openId;
  }
  const refNow = () => { const e = root.querySelector('.rv'); if (e) e.textContent = refLine(); };
  // 창을 열 때마다 이 방에 지금 걸린 프로필·유저노트를 확인해 보여 준다
  async function checkMe() {
    const id = room, seq = ++meSeq;
    meNow = '';
    let line;
    try { line = meLine(await readMe(id)); } catch (e) { line = '크랙 프로필·유저노트를 못 읽었어요'; }
    if (seq !== meSeq || id !== room) return;
    meNow = line;
    const h = root.querySelector('[data-m=useMe]')?.closest('.f').querySelector('.h');
    if (h) h.textContent = '이 방: ' + line;
    refNow();
  }
  function show(on) {
    shown = on; win.hidden = !on; tab.hidden = on || !room;
    if (on) { checkMe(); scanOoc(); render(); }
  }

  const acts = {
    close: () => show(false),
    big: () => { conf.big = !conf.big; setJ('conf', conf); sizeWin(); },
    tab: v => { view = v; render(); },
    ooc: v => {
      const now = draft.setting.trim();
      if (now && !oocs.list.includes(now) && !confirm('지금 적은 글을 지우고 이 OOC를 넣을까요?')) return;
      draft.setting = oocs.list[v]; render(); body.scrollTop = 0;
    },
    oocmore: () => { oocAll = !oocAll; root.querySelector('.oocs').innerHTML = oocHtml(); },
    oocdel: v => {
      const t = oocs.list[v];
      oocEdit(o => { o.list = o.list.filter(x => x !== t); o.gone.push(flat(t)); });
      toast('OOC를 지웠어요.', false, () => oocEdit(o => {
        o.gone = o.gone.filter(x => x !== flat(t));
        if (!o.list.includes(t)) o.list.splice(v, 0, t);
      }));
    },
    set: (v, k) => {
      dropEst();
      if (k === 'prov') { conf.prov = v; setJ('conf', conf); } else draft[k] = v;
      if (k === 'logs') { conf.logs = v; setJ('conf', conf); }
      render();
    },
    model: v => { conf.models[conf.prov] = v; setJ('conf', conf); render(); },
    create, redo, input: toInput,
    // 새 창은 누른 순간 열어야 팝업 차단에 안 걸린다
    gptin: async () => {
      const w = window.open('about:blank', '_blank');
      if (!w) return toast('새 창이 막혔어요. 크랙의 팝업을 허용하고 다시 눌러 주세요.', true);
      w.opener = null;
      try { w.location.href = await gptUrl(); } catch (e) { w.close(); toast(e.message, true); }
    },
    gptok: () => work('ChatGPT에 연결하는 중이에요', async () => { await gptFinish(gptBack); gptBack = ''; toast('ChatGPT 구독을 연결했어요.'); }),
    gptmodels: () => work('모델 목록을 받는 중이에요', gptModels),
    gptout: () => work('연결을 끊는 중이에요', async () => {
      try { await gptLogout(); toast('ChatGPT 연결을 끊었어요.'); } catch (e) { throw new Error('이 확프에서는 지웠는데 ChatGPT 쪽 해제는 확인하지 못했어요. ChatGPT 설정에서도 끊어 주세요.'); }
    }),
    on: () => goOn(reply),
    stop: () => { if (running?.abort) running.abort(); else toast('곧 끝나요. 조금만 기다려 주세요.'); },
    open: v => { openId = v; reply = ''; view = 'read'; render(); },
    del: v => {
      const f = data.ifs.find(i => i.id === v);
      if (!f || busy || !confirm(`"${f.title}" 외전을 지울까요? 되돌릴 수 없어요.`)) return;
      editRoom(room, x => { x.ifs = x.ifs.filter(i => i.id !== v); }).then(render);
    },
    log: () => { picked = new Set(); logOnly = 'all'; view = 'log'; render(); },
    logonly: v => { logOnly = v; picked = new Set(); render(); body.scrollTop = 0; },
    flag: v => { conf[v] = conf[v] === false; setJ('conf', conf); if (v === 'ding') ding(); else live.clear(); render(); },
    imgmode: v => { conf.img = v; setJ('conf', conf); render(); },
    logcopy: () => copy(logText(cur(), logPicked(cur())), '로그를 복사했어요. 발췌함에 붙여 넣으면 돼요.'),
    shoot: () => {
      const f = cur(), id = room;
      work('이미지를 만드는 중이에요', async () => {
        const made = await makeShots(logPicked(f));
        if (room !== id || openId !== f.id) return;
        shots = made; view = 'shot';
        await saveShots(f);
        toast(made.length > 1 ? `이미지 ${made.length}장으로 나눠 저장했어요.` : '이미지를 저장했어요.');
      });
    },
    resheet: () => { editRoom(room, x => { x.sheet = null; }).then(() => toast('다음에 새 IF를 쓸 때 인물을 새로 분석해요.')); },
    est: () => estimate(),
    backup: () => work('백업 파일을 만드는 중이에요', backup),
    restore: () => {
      const i = document.createElement('input');
      i.type = 'file'; i.accept = '.json,application/json';
      i.onchange = () => { if (i.files[0]) work('IF를 불러오는 중이에요', () => restore(i.files[0])); };
      i.click();
    },
    tabhome: () => { resetTab(); toast('IF 버튼을 처음 자리로 옮겼어요.'); },
    shotsave: () => saveShots(cur()),
  };
  win.addEventListener('click', e => {
    const b = e.target.closest('[data-a]');
    if (b && !b.disabled) acts[b.dataset.a]?.(b.dataset.v, b.dataset.k);
  });
  tst.addEventListener('click', e => { if (undo && e.target.closest('button')) { undo(); undo = null; tst.hidden = true; } });
  let castT = 0;
  win.addEventListener('input', e => {
    const k = e.target.dataset.m, v = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    if (k === 'pick') {
      const i = Number(e.target.dataset.i);
      if (v) picked.add(i); else picked.delete(i);
      if (!busy) foot.innerHTML = logFoot();
      return;
    }
    if (k === 'name') {
      dropEst();
      data.names = { ...data.names, [e.target.dataset.k]: v };
      const id = room, d = data;
      clearTimeout(castT); castT = setTimeout(() => setJ('room:' + id, d), 400);
      return;
    }
    if (k === 'reply') reply = v;
    else if (k === 'gptBack') gptBack = v;
    else if (k === 'cast') {
      dropEst();
      data.cast = v;
      const id = room, d = data;
      clearTimeout(castT); castT = setTimeout(() => setJ('room:' + id, d), 400);
    } else if (k === 'key') { conf.keys[conf.prov] = v.trim(); setJ('conf', conf); }
    else if (k === 'model') { conf.models[conf.prov] = v.trim(); setJ('conf', conf); }
    else if (k) { draft[k] = v; dropEst(); }
    refNow();
    if (k === 'setting') nameNow();
  });
  win.addEventListener('toggle', e => { if (e.target.matches('.ref')) refOpen = e.target.open; }, true);
  // 크랙 단축키가 이 창의 글자 입력을 가로채지 않게 한다
  for (const ev of ['keydown', 'keyup', 'keypress', 'paste']) win.addEventListener(ev, e => {
    if (ev === 'keydown' && e.key === 'Escape' && !e.isComposing) show(false);
    e.stopPropagation();
  });

  // IF 버튼: 누르면 열고, 끌면 아무 데로나 옮긴다. 터치 기기에서는 가장자리 제스처를 피해 안쪽에 띄운다
  let drag = null, dropped = 0;
  const touch = matchMedia('(pointer:coarse)').matches;
  const sizeWin = () => { win.classList.toggle('big', !!conf.big); $('[data-a=big]').setAttribute('aria-pressed', !!conf.big); };
  const placeTab = () => {
    const W = document.documentElement.clientWidth || innerWidth, H = innerHeight;
    let x = typeof conf.x === 'number' ? conf.x / 100 * W : touch ? 64 : 0;
    x = Math.min(W - 64, Math.max(touch ? 24 : 0, x));
    if (x < 12) x = 0;
    tab.style.right = x + 'px';
    tab.style.top = Math.min(H - 56, Math.max(8, conf.y / 100 * H)) + 'px';
    tab.classList.toggle('fl', x > 0);
  };
  const resetTab = () => { delete conf.x; conf.y = 45; setJ('conf', conf); placeTab(); };
  tab.addEventListener('pointerdown', e => {
    const q = tab.getBoundingClientRect();
    drag = { x: e.clientX, y: e.clientY, r: (document.documentElement.clientWidth || innerWidth) - q.right, t: q.top, moved: false };
    try { tab.setPointerCapture(e.pointerId); } catch {}
  });
  tab.addEventListener('pointermove', e => {
    if (!drag || (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < (touch ? 10 : 6))) return;
    drag.moved = true;
    conf.x = Math.max(0, drag.r - (e.clientX - drag.x)) / (document.documentElement.clientWidth || innerWidth) * 100;
    conf.y = Math.max(0, drag.t + e.clientY - drag.y) / innerHeight * 100;
    placeTab();
  });
  const drop = () => { if (drag?.moved) { dropped = Date.now(); setJ('conf', conf); } drag = null; };
  tab.addEventListener('pointerup', drop);
  tab.addEventListener('pointercancel', drop);
  tab.addEventListener('click', () => { if (Date.now() - dropped > 300) show(!shown); });
  addEventListener('resize', placeTab);
  // 버튼이 안 눌릴 때 쓰는 템퍼몽키 메뉴
  if (typeof GM_registerMenuCommand === 'function') {
    GM_registerMenuCommand('IF 창 열기', () => { if (room) show(true); else alert('크랙 채팅방 안에서 열어 주세요.'); });
    GM_registerMenuCommand('IF 버튼 처음 자리로', resetTab);
  }

  async function syncRoom() {
    const id = chatId();
    if (id === room) return;
    room = id; tab.hidden = !id || shown;
    data = { cast: '', ifs: [] }; dropEst(); openId = null; reply = ''; if (['read', 'log', 'shot'].includes(view)) view = 'list'; shots = [];
    if (!id) return show(false);
    const d = await loadRoom(id);
    if (room === id) { data = d; if (shown) { checkMe(); scanOoc(); } render(); }
  }

  (async () => {
    conf = { ...conf, ...(await getJ('conf', {})) };
    draft = newDraft();
    gpt = await getJ('gpt', null);
    await oocEdit(() => {});
    tab.hidden = true; placeTab(); sizeWin();
    document.documentElement.appendChild(host);
    await syncRoom();
    setInterval(syncRoom, 700);
  })();
})();
