/* 한 끗 — 브라우저 안에서만 도는 작은 기능들.
   서버가 없으므로 검색·내 문장 다듬기는 data/derived/index.json을 한 번 받아 계산하고,
   내 문장함은 localStorage에만 저장한다. 외부 분석 스크립트 없음. */

(function () {
  'use strict';

  var base = document.body.getAttribute('data-base') || '/';
  if (base.charAt(base.length - 1) !== '/') base += '/';
  var GENRANK_HOME = 'https://www.genrank.com/ko-kr';

  var live = document.querySelector('[data-live]');
  function announce(msg) {
    if (!live) return;
    live.textContent = '';
    window.setTimeout(function () { live.textContent = msg; }, 30);
  }

  var indexPromise = null;
  function loadIndex() {
    if (indexPromise) return indexPromise;
    indexPromise = fetch(base + 'data/derived/index.json', { cache: 'no-cache' }).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    });
    indexPromise.catch(function () { indexPromise = null; });
    return indexPromise;
  }

  function el(tag, attrs, text) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else node.setAttribute(k, attrs[k]);
      });
    }
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  function normalize(text) {
    return String(text || '').toLowerCase().replace(/[?!.,;:'"“”‘’()\[\]{}<>~·…\/\\|\-–—]/g, ' ').replace(/\s+/g, ' ').trim();
  }

  var STOPWORDS = {
    '추천': 1, '추천해': 1, '해줘': 1, '줘': 1, '알려줘': 1, '뭐가': 1, '좋은': 1, '제일': 1, '가장': 1,
    '어디야': 1, '어디': 1, '곳': 1, '중에': 1, '중': 1, '어떤': 1, '있는': 1, '없는': 1, '없나': 1, '좀': 1,
    '정말': 1, '진짜': 1, '요즘': 1, '하고': 1, '하는': 1, '하면': 1, '대': 1, '수': 1, '것': 1, '거': 1, '때': 1
  };
  var SUFFIXES = ['에서는', '으로는', '에게는', '까지는', '부터는', '에서', '에게', '으로', '까지', '부터', '보다', '처럼', '은', '는', '을', '를', '의', '와', '과', '도', '만', '랑'];

  function tokenize(text) {
    var words = normalize(text).split(' ').filter(Boolean);
    var out = [];
    words.forEach(function (w) {
      if (STOPWORDS[w]) return;
      var token = w;
      for (var i = 0; i < SUFFIXES.length; i += 1) {
        var s = SUFFIXES[i];
        if (token.length - s.length >= 2 && token.slice(-s.length) === s) {
          var stem = token.slice(0, -s.length);
          if (stem.slice(-1) === '하' && ['은', '는', '을', '를', '도', '만'].indexOf(s) !== -1) continue;
          if (!STOPWORDS[stem]) { token = stem; break; }
        }
      }
      if (STOPWORDS[token]) return;
      token = token.replace(/[^\p{L}\p{N}]/gu, '');
      if (token.length < 2) return;
      if (out.indexOf(token) === -1) out.push(token);
    });
    return out;
  }

  function bigrams(text) {
    var s = normalize(text).replace(/\s+/g, '');
    var set = {};
    for (var i = 0; i < s.length - 1; i += 1) set[s.slice(i, i + 2)] = 1;
    return set;
  }

  /* ---------- 검색 ---------- */

  function initSearch() {
    var forms = document.querySelectorAll('[data-search-form]');
    if (!forms.length) return;
    Array.prototype.forEach.call(forms, function (form) {
      var input = form.querySelector('[data-search-input]');
      var results = form.parentNode.querySelector('[data-search-results]');
      if (!input || !results) return;
      var timer = null;

      function render(list, query) {
        results.innerHTML = '';
        results.hidden = false;
        if (!list.length) {
          var msg = el('p', { class: 'empty-msg' });
          msg.appendChild(document.createTextNode('수록 범위에 없는 질문입니다. GenRank.com에서 전체 질문을 찾아보세요. '));
          var a = el('a', { href: GENRANK_HOME, target: '_blank', rel: 'noopener' }, 'GenRank.com 열기');
          msg.appendChild(a);
          results.appendChild(msg);
          return;
        }
        var ul = el('ul', { class: 'result-list' });
        list.forEach(function (q) {
          var li = el('li');
          li.appendChild(el('a', { class: 'result-title', href: q.site_url, lang: 'ko' }, q.text));
          var meta = el('p', { class: 'result-meta' });
          meta.appendChild(document.createTextNode(q.category_name + ' · 1위 '));
          meta.appendChild(el('strong', null, q.winner));
          li.appendChild(meta);
          ul.appendChild(li);
        });
        results.appendChild(el('p', { class: 'fine' }, '수록 범위에서 “' + query + '”이 들어간 질문 ' + list.length + '개'));
        results.appendChild(ul);
      }

      function run() {
        var query = normalize(input.value);
        if (!query) { results.hidden = true; results.innerHTML = ''; return; }
        loadIndex().then(function (idx) {
          var terms = query.split(' ').filter(Boolean);
          var scored = idx.questions.map(function (q, i) {
            var hayText = normalize(q.text);
            var hayWinner = normalize(q.winner);
            var hayCat = normalize(q.category_name);
            var tokens = (q.tokens || []).map(function (t) { return normalize(t); });
            var score = 0;
            if (hayText.indexOf(query) !== -1) score += 50;
            if (hayWinner.indexOf(query) !== -1) score += 30;
            if (hayCat.indexOf(query) !== -1) score += 20;
            terms.forEach(function (t) {
              if (hayText.indexOf(t) !== -1) score += 8;
              if (hayWinner.indexOf(t) !== -1) score += 4;
              if (tokens.some(function (x) { return x.indexOf(t) === 0; })) score += 6;
            });
            return { q: q, score: score, i: i };
          }).filter(function (x) { return x.score > 0; });
          scored.sort(function (a, b) { return (b.score - a.score) || (a.i - b.i); });
          render(scored.slice(0, 12).map(function (x) { return x.q; }), query);
        }).catch(function () {
          results.hidden = false;
          results.innerHTML = '';
          results.appendChild(el('p', { class: 'empty-msg' }, '자료 파일을 불러오지 못했습니다. 새로고침해 주세요. (화면의 기본 내용은 그대로 볼 수 있습니다)'));
        });
      }

      form.addEventListener('submit', function (e) { e.preventDefault(); run(); input.focus(); });
      input.addEventListener('input', function () {
        window.clearTimeout(timer);
        timer = window.setTimeout(run, 140);
      });
    });
  }

  /* ---------- 내 문장 다듬기 ---------- */

  function initNear() {
    var input = document.querySelector('[data-my-sentence-input]');
    var out = document.querySelector('[data-near-results]');
    if (!input || !out) return;
    var timer = null;

    function run() {
      var raw = input.value.trim();
      if (!raw) {
        out.innerHTML = '';
        out.appendChild(el('p', { class: 'fine' }, '문장을 넣으면 가까운 질문 3개를 찾아 드립니다.'));
        return;
      }
      var myTokens = tokenize(raw);
      var myBigrams = bigrams(raw);
      loadIndex().then(function (idx) {
        var scored = idx.questions.map(function (q, i) {
          var shared = (q.tokens || []).filter(function (t) { return myTokens.indexOf(normalize(t)) !== -1; });
          var qBigrams = bigrams(q.text);
          var bg = 0;
          Object.keys(myBigrams).forEach(function (b) { if (qBigrams[b]) bg += 1; });
          return { q: q, shared: shared, score: shared.length * 10 + bg, bg: bg, i: i };
        }).filter(function (x) { return x.score > 0; });
        scored.sort(function (a, b) { return (b.score - a.score) || (a.i - b.i); });
        out.innerHTML = '';
        if (!scored.length) {
          out.appendChild(el('p', { class: 'empty-msg' }, '수록 범위의 질문과 겹치는 말이 없습니다. 다른 말로 써 보거나 GenRank.com에서 전체 질문을 찾아보세요.'));
          return;
        }
        var top = scored.slice(0, 3);
        var ul = el('ul', { class: 'near-list' });
        top.forEach(function (x) {
          var li = el('li');
          li.appendChild(el('a', { class: 'result-title', href: x.q.site_url, lang: 'ko' }, x.q.text));
          var meta = el('p', { class: 'near-meta' });
          meta.appendChild(document.createTextNode(x.q.category_name + ' · 1위 '));
          meta.appendChild(el('strong', null, x.q.winner));
          meta.appendChild(document.createTextNode(x.shared.length ? ' · 겹친 말: ' + x.shared.join(', ') : ' · 겹친 낱말 없음(글자 짝 ' + x.bg + '개)' ));
          li.appendChild(meta);
          ul.appendChild(li);
        });
        out.appendChild(ul);
        out.appendChild(el('p', { class: 'fine' }, '겹친 말이 많은 순서입니다. 브라우저 안에서만 계산했습니다.'));
      }).catch(function () {
        out.innerHTML = '';
        out.appendChild(el('p', { class: 'empty-msg' }, '자료 파일을 불러오지 못했습니다. 새로고침해 주세요.'));
      });
    }

    input.addEventListener('input', function () {
      window.clearTimeout(timer);
      timer = window.setTimeout(run, 160);
    });
  }

  /* ---------- 내 문장함 ---------- */

  var STORE_KEY = 'hankkeut.saved.v1';

  function getSaved() {
    try {
      var raw = window.localStorage.getItem(STORE_KEY);
      var list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list : [];
    } catch (e) {
      return [];
    }
  }

  function setSaved(list) {
    try { window.localStorage.setItem(STORE_KEY, JSON.stringify(list)); } catch (e) { /* 저장 불가(사생활 보호 모드) */ }
  }

  function initSaveButtons() {
    var buttons = document.querySelectorAll('[data-save-question]');
    if (!buttons.length) return;
    var saved = getSaved();

    function refresh() {
      Array.prototype.forEach.call(buttons, function (btn) {
        var slug = btn.getAttribute('data-save-question');
        var on = saved.some(function (s) { return s.slug === slug; });
        if (on) {
          btn.textContent = '내 문장함에 저장됨';
          btn.setAttribute('aria-pressed', 'true');
        } else {
          btn.textContent = '내 문장함에 저장';
          btn.setAttribute('aria-pressed', 'false');
        }
      });
    }

    Array.prototype.forEach.call(buttons, function (btn) {
      btn.setAttribute('aria-pressed', 'false');
      btn.addEventListener('click', function () {
        var slug = btn.getAttribute('data-save-question');
        var text = btn.getAttribute('data-save-text') || '';
        var exists = saved.some(function (s) { return s.slug === slug; });
        if (exists) {
          saved = saved.filter(function (s) { return s.slug !== slug; });
          announce('문장함에서 뺐습니다.');
        } else {
          // 현재 1위를 함께 적어 둔다(나중에 바뀌었는지 비교하려고).
          saved.push({ slug: slug, text: text, savedAt: new Date().toISOString(), winnerAtSave: null });
          loadIndex().then(function (idx) {
            var q = idx.questions.filter(function (x) { return x.slug === slug; })[0];
            if (q) {
              var list = getSaved();
              list.forEach(function (s) { if (s.slug === slug && !s.winnerAtSave) s.winnerAtSave = q.winner; });
              setSaved(list);
            }
          }).catch(function () {});
          announce('문장함에 저장했습니다.');
        }
        setSaved(saved);
        refresh();
      });
    });
    refresh();
  }

  function initSavedList() {
    var box = document.querySelector('[data-saved-list]');
    if (!box) return;
    var saved = getSaved();

    function paint(index) {
      box.innerHTML = '';
      if (!saved.length) {
        box.appendChild(el('p', { class: 'fine' }, '아직 저장한 문장이 없습니다. 질문 페이지에서 ‘내 문장함에 저장’을 누르면 이곳에 모입니다.'));
        return;
      }
      var ul = el('ul', { class: 'saved-list' });
      saved.forEach(function (item, idx) {
        var li = el('li', { class: 'saved-item' });
        var head = el('div', { class: 'saved-item-head' });
        var q = index ? index.questions.filter(function (x) { return x.slug === item.slug; })[0] : null;
        if (q) head.appendChild(el('a', { class: 'saved-text', href: q.site_url, lang: 'ko' }, item.text));
        else head.appendChild(el('p', { class: 'saved-text', lang: 'ko' }, item.text));
        var remove = el('button', { class: 'btn btn-line', type: 'button' }, '빼기');
        remove.addEventListener('click', function () {
          saved.splice(idx, 1);
          setSaved(saved);
          paint(index);
        });
        head.appendChild(remove);
        li.appendChild(head);

        var note = el('p', { class: 'saved-note' });
        if (q) {
          note.appendChild(document.createTextNode('이번 주(' + index.week_start + ') 1위 '));
          note.appendChild(el('strong', null, q.winner));
          if (item.winnerAtSave && item.winnerAtSave !== q.winner) {
            note.appendChild(document.createTextNode(' · 저장할 때 ' + item.winnerAtSave + '에서 바뀜'));
          }
        } else {
          note.appendChild(document.createTextNode((item.winnerAtSave ? '저장할 때 1위 ' + item.winnerAtSave + ' · ' : '') + '수록 범위에서 찾지 못한 질문입니다.'));
        }
        li.appendChild(note);
        ul.appendChild(li);
      });
      box.appendChild(ul);
    }

    if (!saved.length) { paint(null); return; }
    loadIndex().then(function (idx) { paint(idx); }).catch(function () {
      box.innerHTML = '';
      box.appendChild(el('p', { class: 'empty-msg' }, '자료 파일을 불러오지 못해 저장한 문장만 보여 줍니다. 새로고침해 주세요.'));
      paint(null);
    });
  }

  /* ---------- 복사 ---------- */

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).catch(function () { return legacyCopy(text); });
    }
    return legacyCopy(text);
  }

  function legacyCopy(text) {
    return new Promise(function (resolve, reject) {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      document.body.appendChild(ta);
      ta.select();
      try {
        var ok = document.execCommand('copy');
        document.body.removeChild(ta);
        if (ok) resolve(); else reject(new Error('copy failed'));
      } catch (err) {
        document.body.removeChild(ta);
        reject(err);
      }
    });
  }

  function initCopy() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-copy]'), function (btn) {
      var original = btn.getAttribute('data-copy-label') || btn.textContent;
      btn.addEventListener('click', function () {
        var text = btn.getAttribute('data-copy') || '';
        copyText(text).then(function () {
          btn.textContent = '복사됨';
          announce('문장을 복사했습니다.');
          window.setTimeout(function () { btn.textContent = original; }, 1800);
        }).catch(function () {
          btn.textContent = '복사하지 못했습니다';
          announce('복사하지 못했습니다. 문장을 길게 눌러 직접 복사해 주세요.');
          window.setTimeout(function () { btn.textContent = original; }, 2200);
        });
      });
    });

    Array.prototype.forEach.call(document.querySelectorAll('[data-copy-before-nav]'), function (link) {
      link.addEventListener('click', function (e) {
        var text = link.getAttribute('data-copy-before-nav') || '';
        var href = link.getAttribute('href');
        e.preventDefault();
        copyText(text).then(function () {
          announce('문장을 복사하고 새 창을 엽니다.');
          window.open(href, '_blank', 'noopener');
        }).catch(function () {
          announce('문장을 복사하지 못했습니다. 새 창에서 직접 붙여넣어 주세요.');
          window.open(href, '_blank', 'noopener');
        });
      });
    });
  }

  /* ---------- 질문 견주기 선택 ---------- */

  function initPairPicker() {
    var form = document.querySelector('[data-pair-picker]');
    if (!form) return;
    var selA = form.querySelector('[data-pair-select="a"]');
    var selB = form.querySelector('[data-pair-select="b"]');
    var msg = document.querySelector('[data-pair-message]');
    var list = document.querySelector('[data-pair-list]');
    if (!selA || !selB || !list) return;
    var blocks = Array.prototype.slice.call(list.querySelectorAll('.compare'));

    function show(a, b, opts) {
      if (a === b) {
        if (msg) msg.textContent = '서로 다른 질문 두 개를 골라 주세요.';
        return;
      }
      if (msg) msg.textContent = '';
      var match = blocks.filter(function (bl) {
        var pa = bl.getAttribute('data-pair-a');
        var pb = bl.getAttribute('data-pair-b');
        return (pa === a && pb === b) || (pa === b && pb === a);
      })[0];
      blocks.forEach(function (bl) { bl.hidden = bl !== match; });
      if (!match) {
        if (msg) msg.textContent = '이 두 질문은 바뀐 말이 너무 많아 견주기 대상에서 빠졌습니다. 질문 페이지에서 각각 살펴보세요.';
        return;
      }
      if (opts && opts.scroll) {
        try { match.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) { match.scrollIntoView(); }
      }
      if (opts && opts.hash && window.history && window.history.replaceState) {
        var pa = match.getAttribute('data-pair-a');
        var pb = match.getAttribute('data-pair-b');
        window.history.replaceState(null, '', '#pair-' + encodeURIComponent(pa) + '--' + encodeURIComponent(pb));
      }
    }

    function syncFromSelects(scroll) {
      show(selA.value, selB.value, { scroll: scroll, hash: true });
    }

    form.addEventListener('submit', function (e) { e.preventDefault(); syncFromSelects(true); });
    selA.addEventListener('change', function () { if (selA.value === selB.value) { selB.value = firstOther(selA.value); } syncFromSelects(true); });
    selB.addEventListener('change', function () { if (selA.value === selB.value) { selA.value = firstOther(selB.value); } syncFromSelects(true); });

    function firstOther(v) {
      var opts = Array.prototype.slice.call(selA.options);
      var other = opts.filter(function (o) { return o.value !== v; })[0];
      return other ? other.value : v;
    }

    // 주소에 #pair-a--b 가 있으면 그 쌍을 보여 준다.
    var hash = decodeURIComponent(window.location.hash || '');
    var m = /^#pair-(.+)--(.+)$/.exec(hash);
    if (m) {
      var a = m[1], b = m[2];
      var exists = blocks.some(function (bl) {
        var pa = bl.getAttribute('data-pair-a');
        var pb = bl.getAttribute('data-pair-b');
        return (pa === a && pb === b) || (pa === b && pb === a);
      });
      if (exists) {
        selA.value = a; selB.value = b;
        show(a, b, { scroll: false, hash: false });
      }
    }
  }

  function init() {
    initSearch();
    initNear();
    initSaveButtons();
    initSavedList();
    initCopy();
    initPairPicker();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
