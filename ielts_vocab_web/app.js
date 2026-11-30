/**
 * 《雅思词汇真经》沉浸式备考系统 - 核心前端逻辑 (100% 离线可用)
 */
(function () {
  const STORAGE_KEY = "ielts_zhenjing_studio_v1";

  const DATA = window.IELTS_DATA;
  if (!DATA || !Array.isArray(DATA.chapters)) {
    document.getElementById("workspaceInner").innerHTML =
      '<div class="chapter-hero"><h1>❌ 未找到离线词库数据</h1><p class="chapter-summary">请确认 <code>web/data/ielts_data.js</code> 存在且未损坏。</p></div>';
    return;
  }

  // Build fast lookup maps
  const WORD_MAP = new Map();
  const WORD_CHAPTER_MAP = new Map();
  DATA.chapters.forEach((ch) => {
    ch.words.forEach((w) => {
      WORD_MAP.set(w.id, w);
      WORD_CHAPTER_MAP.set(w.id, ch);
    });
  });

  // Persistent User State
  function loadState() {
    const fallback = {
      mastered: {},
      bookmarks: {},
      wrongCounts: {},
      theme: "light",
      accent: "en-GB",
      rate: 0.75,
      lastChapterId: DATA.chapters[0].id,
    };
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return { ...fallback, ...parsed };
    } catch {
      return fallback;
    }
  }

  const userState = loadState();
  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(userState));
    } catch {
      // Ignore quota errors
    }
  }

  // Runtime UI State
  const ui = {
    view: "chapter", // "chapter" | "wordbook" | "search"
    chapterId: userState.lastChapterId || DATA.chapters[0].id,
    tab: "passage", // "passage" | "vocab" | "flashcard" | "quiz"
    hideChinese: false,
    clozeMode: false,
    shadowPause: false,
    speakingSentIdx: -1,
    vocabFilter: "core", // "core" | "essential" | "passage" | "all" | "bookmarked" | "unmastered"
    vocabSearch: "",
    globalSearch: "",
    // Cloze runtime
    clozeBlanks: [], // [{slotId, wordId, answer, userVal}]
    clozeSelectedSlot: -1,
    clozeChecked: false,
    clozeBank: [],
    // Flashcard runtime
    fcDeckType: "core",
    fcBlindAudio: false,
    fcList: [],
    fcIndex: 0,
    fcFlipped: false,
    // Quiz runtime
    quizMode: "choice", // "choice" | "spell"
    quizDeckType: "core",
    quizList: [],
    quizIndex: 0,
    quizScore: 0,
    quizAnswered: false,
    quizHintShown: false,
    quizOptions: [],
    quizLastResult: null,
  };

  // Audio Engine
  const audio = new window.AudioEngine();
  audio.accent = userState.accent || "en-GB";
  audio.rate = Number(userState.rate) || 0.75;

  // DOM References
  const $sidebar = document.getElementById("sidebar");
  const $chapterList = document.getElementById("chapterList");
  const $workspaceInner = document.getElementById("workspaceInner");
  const $popover = document.getElementById("wordPopover");
  const $toast = document.getElementById("toast");
  const $voiceSelect = document.getElementById("voiceSelect");
  const $speedSelect = document.getElementById("speedSelect");
  const $btnAccentUK = document.getElementById("btnAccentUK");
  const $btnAccentUS = document.getElementById("btnAccentUS");
  const $btnThemeToggle = document.getElementById("btnThemeToggle");
  const $btnWordbookNav = document.getElementById("btnWordbookNav");
  const $globalSearchInput = document.getElementById("globalSearchInput");

  let toastTimer = null;
  function showToast(msg) {
    $toast.textContent = msg;
    $toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $toast.classList.remove("show"), 2000);
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function getChapter(id) {
    return DATA.chapters.find((c) => c.id === id) || DATA.chapters[0];
  }

  function isMastered(wid) {
    return Boolean(userState.mastered[wid]);
  }

  function isBookmarked(wid) {
    return Boolean(userState.bookmarks[wid]);
  }

  function toggleMastered(wid, silent) {
    if (userState.mastered[wid]) {
      delete userState.mastered[wid];
      if (!silent) showToast("已取消掌握标记");
    } else {
      userState.mastered[wid] = Date.now();
      if (!silent) showToast("✅ 已标记为掌握！");
    }
    saveState();
    renderStats();
    renderSidebar();
  }

  function toggleBookmark(wid, forceAdd, silent) {
    if (forceAdd) {
      userState.bookmarks[wid] = Date.now();
    } else if (userState.bookmarks[wid]) {
      delete userState.bookmarks[wid];
      if (!silent) showToast("已移出生词本");
    } else {
      userState.bookmarks[wid] = Date.now();
      if (!silent) showToast("⭐ 已加入生词本");
    }
    saveState();
    renderStats();
  }

  function recordWrong(wid) {
    userState.wrongCounts[wid] = (userState.wrongCounts[wid] || 0) + 1;
    userState.bookmarks[wid] = Date.now();
    saveState();
    renderStats();
  }

  // Theme & Audio Controls Init
  function applyTheme() {
    const dark = userState.theme === "dark";
    document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
    $btnThemeToggle.textContent = dark ? "☀️ 日间" : "🌙 夜间";
  }

  function syncAudioUI() {
    $btnAccentUK.classList.toggle("active", audio.accent === "en-GB");
    $btnAccentUS.classList.toggle("active", audio.accent === "en-US");
    $speedSelect.value = String(audio.rate);
  }

  function populateVoices() {
    const voices = audio.getEnglishVoices();
    const cur = $voiceSelect.value;
    $voiceSelect.innerHTML = '<option value="">自动优选发音人</option>';
    voices.forEach((v) => {
      const opt = document.createElement("option");
      opt.value = v.voiceURI;
      opt.textContent = `${v.name.replace("Microsoft ", "")} (${v.lang})`;
      $voiceSelect.appendChild(opt);
    });
    if (cur) $voiceSelect.value = cur;
  }
  audio.onVoicesReady = populateVoices;

  // Global Stats & Sidebar
  function renderStats() {
    let coreTotal = 0;
    let coreDone = 0;
    DATA.chapters.forEach((ch) => {
      ch.words.forEach((w) => {
        if (w.tier === "core") {
          coreTotal += 1;
          if (isMastered(w.id)) coreDone += 1;
        }
      });
    });
    const totalMastered = Object.keys(userState.mastered).length;
    const totalBookmarks = Object.keys(userState.bookmarks).length;

    document.getElementById("statCoreProgress").textContent = `${coreDone} / ${coreTotal}`;
    const pct = coreTotal ? Math.round((coreDone / coreTotal) * 100) : 0;
    document.getElementById("statCoreBar").style.width = `${pct}%`;
    document.getElementById("statTotalMastered").textContent = String(totalMastered);
    document.getElementById("statBookmarkCount").textContent = String(totalBookmarks);
    document.getElementById("navBookmarkBadge").textContent = String(totalBookmarks);
  }

  function renderSidebar() {
    $btnWordbookNav.classList.toggle("active", ui.view === "wordbook");
    const html = DATA.chapters
      .map((ch) => {
        const coreWords = ch.words.filter((w) => w.tier === "core");
        const coreDone = coreWords.filter((w) => isMastered(w.id)).length;
        const pct = coreWords.length ? Math.round((coreDone / coreWords.length) * 100) : 0;
        const active = ui.view === "chapter" && ui.chapterId === ch.id;
        return `
          <button class="chapter-item ${active ? "active" : ""}" data-ch="${ch.id}" type="button">
            <div class="chapter-item-top">
              <span class="chapter-num">Ch.${String(ch.id).padStart(2, "0")}</span>
              <span class="chapter-name">${escapeHtml(ch.title)}</span>
              <span class="chapter-meta">${coreDone}/${coreWords.length}核</span>
            </div>
            <div class="chapter-mini-bar">
              <div class="chapter-mini-fill" style="width:${pct}%"></div>
            </div>
          </button>`;
      })
      .join("");
    $chapterList.innerHTML = html;
  }

  // Word Popover
  let activePopoverWordId = null;
  function closePopover() {
    $popover.classList.remove("open");
    activePopoverWordId = null;
  }

  function openWordPopover(wid, anchorEl) {
    const w = WORD_MAP.get(wid);
    if (!w) return;
    activePopoverWordId = wid;
    const syns = (w.synonyms || [])
      .map((s) => `<span class="syn-pill">${escapeHtml(s)}</span>`)
      .join("");

    $popover.innerHTML = `
      <div class="wc-head">
        <div>
          <span class="wc-word" style="font-size:21px;">${escapeHtml(w.word)}</span>
          <span class="wc-ipa">${escapeHtml(w.phonetic)}</span>
        </div>
        <button class="pop-close" id="btnClosePop" type="button" aria-label="关闭">×</button>
      </div>
      <div style="display:flex; gap:6px; margin:8px 0;">
        <button class="mini-btn" data-speak-word="${escapeHtml(w.word)}" data-speak-accent="en-GB" type="button">🇬🇧 英音</button>
        <button class="mini-btn" data-speak-word="${escapeHtml(w.word)}" data-speak-accent="en-US" type="button">🇺🇸 美音</button>
      </div>
      <div class="wc-meaning" style="margin-bottom:8px;">
        ${w.pos ? `<span class="wc-pos">${escapeHtml(w.pos)}</span>` : ""}${escapeHtml(w.meaning)}
      </div>
      ${w.mnemonic ? `<div class="wc-mnemonic" style="margin-bottom:8px;">💡 ${escapeHtml(w.mnemonic)}</div>` : ""}
      ${syns ? `<div class="wc-synonyms" style="margin-bottom:8px;"><span>同义替换:</span>${syns}</div>` : ""}
      ${w.ielts_tip ? `<div style="font-size:12px; color:var(--primary); margin-bottom:8px;">🎯 ${escapeHtml(w.ielts_tip)}</div>` : ""}
      <div class="wc-footer" style="padding-top:10px;">
        <button class="mini-btn ${isBookmarked(wid) ? "active-star" : ""}" data-pop-bookmark="${wid}" type="button">
          ${isBookmarked(wid) ? "★ 已在生词本" : "☆ 加入生词本"}
        </button>
        <button class="mini-btn ${isMastered(wid) ? "active-done" : ""}" data-pop-master="${wid}" type="button">
          ${isMastered(wid) ? "✅ 已掌握" : "✓ 标记掌握"}
        </button>
      </div>
    `;

    $popover.classList.add("open");
    // Smart position near anchorEl
    const rect = anchorEl.getBoundingClientRect();
    const popRect = $popover.getBoundingClientRect();
    let left = rect.left;
    let top = rect.bottom + 8;
    if (left + popRect.width > window.innerWidth - 12) {
      left = window.innerWidth - popRect.width - 12;
    }
    if (left < 12) left = 12;
    if (top + popRect.height > window.innerHeight - 12) {
      top = rect.top - popRect.height - 8;
    }
    if (top < 12) top = 12;
    $popover.style.left = `${left}px`;
    $popover.style.top = `${top}px`;

    // Speak word gently on click
    audio.speak(w.word);
  }

  // Parse passage sentence into interactive HTML
  function renderPassageSentenceEN(sentText, sentIdx) {
    const regex = /\[\[([a-zA-Z0-9_]+)\|([^\]]+)\]\]/g;
    let out = "";
    let lastIndex = 0;
    let match;

    while ((match = regex.exec(sentText)) !== null) {
      out += escapeHtml(sentText.slice(lastIndex, match.index));
      const wid = match[1];
      const surface = match[2];

      if (ui.clozeMode) {
        const blankIdx = ui.clozeBlanks.findIndex(
          (b) => b.sentIdx === sentIdx && b.charOffset === match.index
        );
        if (blankIdx !== -1) {
          const b = ui.clozeBlanks[blankIdx];
          let cls = "cloze-slot";
          if (ui.clozeSelectedSlot === blankIdx) cls += " selected";
          if (b.userVal) cls += " filled";
          if (ui.clozeChecked) {
            const ok = b.userVal.trim().toLowerCase() === b.answer.trim().toLowerCase();
            cls += ok ? " correct" : " wrong";
          }
          const label = b.userVal
            ? escapeHtml(b.userVal)
            : `(${blankIdx + 1}) _____`;
          const hintCorrection =
            ui.clozeChecked &&
            b.userVal.trim().toLowerCase() !== b.answer.trim().toLowerCase()
              ? ` <small style="color:var(--success);font-weight:700;">[${escapeHtml(b.answer)}]</small>`
              : "";
          out += `<button type="button" class="${cls}" data-cloze-slot="${blankIdx}">${label}</button>${hintCorrection}`;
        } else {
          out += escapeHtml(surface);
        }
      } else {
        if (WORD_MAP.has(wid)) {
          let cls = "hl-word";
          if (isMastered(wid)) cls += " mastered";
          if (isBookmarked(wid)) cls += " bookmarked";
          out += `<span class="${cls}" data-wid="${wid}" tabindex="0">${escapeHtml(surface)}</span>`;
        } else {
          out += escapeHtml(surface);
        }
      }
      lastIndex = regex.lastIndex;
    }
    out += escapeHtml(sentText.slice(lastIndex));
    return out;
  }

  function initClozeForChapter(ch) {
    const blanks = [];
    const sents = (ch.passage && ch.passage.sentences) || [];
    const regex = /\[\[([a-zA-Z0-9_]+)\|([^\]]+)\]\]/g;
    sents.forEach((s, sentIdx) => {
      let m;
      regex.lastIndex = 0;
      while ((m = regex.exec(s.en)) !== null) {
        if (WORD_MAP.has(m[1])) {
          blanks.push({
            sentIdx,
            charOffset: m.index,
            wordId: m[1],
            answer: m[2],
            userVal: "",
          });
        }
      }
    });
    // Pick up to 12 well-spaced blanks so it's fun and not overwhelming for beginners
    let selected = blanks;
    if (blanks.length > 12) {
      const step = blanks.length / 12;
      selected = [];
      for (let i = 0; i < 12; i++) {
        selected.push(blanks[Math.floor(i * step)]);
      }
    }
    ui.clozeBlanks = selected;
    ui.clozeSelectedSlot = selected.length ? 0 : -1;
    ui.clozeChecked = false;
    // Shuffle word bank
    ui.clozeBank = selected
      .map((b, i) => ({ idx: i, text: b.answer, wordId: b.wordId }))
      .sort(() => Math.random() - 0.5);
  }

  // Render Passage Tab
  function renderPassageTab(ch) {
    const p = ch.passage || { title_en: ch.title, title_zh: ch.title, sentences: [] };
    const sents = p.sentences || [];
    const plainWordCount = sents
      .map((s) => s.en.replace(/\[\[[^|\]]+\|([^\]]+)\]\]/g, "$1"))
      .join(" ")
      .split(/\s+/)
      .filter(Boolean).length;

    const sentencesHtml = sents
      .map((s, idx) => {
        const speaking = ui.speakingSentIdx === idx;
        return `
          <div class="sentence-row ${speaking ? "speaking" : ""}" id="sentRow_${idx}">
            <button class="sent-play-btn" data-play-sent="${idx}" type="button" title="点读此句">
              ${speaking ? "🔊" : "▶"}
            </button>
            <div>
              <div class="sent-en">${renderPassageSentenceEN(s.en, idx)}</div>
              <div class="sent-zh ${ui.hideChinese ? "hidden-zh" : ""}" data-peek-zh="1" title="${ui.hideChinese ? "点击偷看本句中文" : ""}">
                ${escapeHtml(s.zh)}
              </div>
            </div>
          </div>`;
      })
      .join("");

    let clozeBankHtml = "";
    if (ui.clozeMode) {
      const usedCounts = {};
      ui.clozeBlanks.forEach((b) => {
        if (b.userVal) {
          usedCounts[b.userVal] = (usedCounts[b.userVal] || 0) + 1;
        }
      });
      const renderedUsed = {};
      const chipsHtml = ui.clozeBank
        .map((item) => {
          const usedSoFar = renderedUsed[item.text] || 0;
          const isUsed = usedSoFar < (usedCounts[item.text] || 0);
          if (isUsed) renderedUsed[item.text] = usedSoFar + 1;
          return `<button type="button" class="cloze-chip" data-cloze-word="${escapeHtml(item.text)}" ${isUsed ? "disabled" : ""}>${escapeHtml(item.text)}</button>`;
        })
        .join("");

      const scoreText = ui.clozeChecked
        ? (() => {
            const ok = ui.clozeBlanks.filter(
              (b) => b.userVal.trim().toLowerCase() === b.answer.trim().toLowerCase()
            ).length;
            return `<span style="color:var(--success);font-weight:800;">得分：${ok} / ${ui.clozeBlanks.length}</span>`;
          })()
        : `<span>点击上方空格，再点击下方词库填入（已填 ${ui.clozeBlanks.filter((b) => b.userVal).length}/${ui.clozeBlanks.length}）</span>`;

      clozeBankHtml = `
        <div class="cloze-bank">
          <div class="cloze-bank-title">
            <div>🧩 完形填空词库 — ${scoreText}</div>
            <div style="display:flex; gap:8px;">
              <button class="icon-btn primary" id="btnClozeCheck" type="button">✅ 检查答案</button>
              <button class="icon-btn" id="btnClozeReset" type="button">🔄 重置</button>
            </div>
          </div>
          <div class="cloze-chips">${chipsHtml}</div>
        </div>`;
    }

    return `
      <div class="passage-card">
        <div class="passage-header">
          <div>
            ${p.topic_tag ? `<span class="topic-tag">${escapeHtml(p.topic_tag)}</span>` : ""}
            <h2 class="passage-title-en">${escapeHtml(p.title_en)}</h2>
            <p class="passage-title-zh">${escapeHtml(p.title_zh)} · 约 ${plainWordCount} 词 · 串联 ${ch.passage_word_count} 个本章核心词</p>
          </div>
        </div>

        <div class="passage-toolbar">
          <button class="icon-btn primary" id="btnPlayPassage" type="button">
            ${audio.isPlayingPassage ? "⏹ 停止连读" : "▶ 全文连读"}
          </button>
          <button class="icon-btn ${ui.shadowPause ? "active-toggle" : ""}" id="btnShadowPause" type="button" title="每读完一句停顿 1.5 秒，方便零基础开口跟读">
            🔁 跟读停顿 ${ui.shadowPause ? "开" : "关"}
          </button>
          <button class="icon-btn ${ui.hideChinese ? "active-toggle" : ""}" id="btnHideZh" type="button">
            ${ui.hideChinese ? "👁 显示中文译文" : "🙈 隐藏中文译文"}
          </button>
          <button class="icon-btn ${ui.clozeMode ? "active-toggle" : ""}" id="btnClozeToggle" type="button">
            ${ui.clozeMode ? "📖 退出完形填空" : "✍️ 完形填空自测"}
          </button>
          <span style="font-size:12px; color:var(--text-faint); margin-left:auto;">
            💡 点击高亮单词查看音标、助记、同义替换并朗读
          </span>
        </div>

        <div class="sentence-list">${sentencesHtml}</div>
        ${clozeBankHtml}
      </div>`;
  }

  // Render Word Card (reused in Vocab Deck, Wordbook, and Global Search)
  function renderWordCard(w, showChapterBadge) {
    const ch = WORD_CHAPTER_MAP.get(w.id);
    const tierLabel =
      w.tier === "core"
        ? '<span class="tag-tier tag-core">🔥 核心必背</span>'
        : w.tier === "essential"
        ? '<span class="tag-tier tag-essential">✨ 进阶高频</span>'
        : '<span class="tag-tier tag-advanced">📚 拓展词</span>';

    const synsHtml =
      w.synonyms && w.synonyms.length
        ? `<div class="wc-synonyms"><span>同义替换：</span>${w.synonyms
            .map((s) => `<span class="syn-pill">${escapeHtml(s)}</span>`)
            .join("")}</div>`
        : "";

    const colHtml =
      w.collocations && w.collocations.length
        ? `<div style="font-size:12px; color:var(--text-muted);">🔗 搭配：${escapeHtml(
            w.collocations.slice(0, 3).join(" · ")
          )}</div>`
        : "";

    return `
      <article class="word-card ${isMastered(w.id) ? "is-mastered" : ""}">
        <div class="wc-head">
          <div>
            <div>
              <span class="wc-word">${escapeHtml(w.word)}</span>
              <span class="wc-ipa">${escapeHtml(w.phonetic)}</span>
            </div>
            <div class="wc-badges">
              ${tierLabel}
              ${w.in_passage ? '<span class="tag-tier tag-passage">📖 短文出现</span>' : ""}
              ${
                showChapterBadge && ch
                  ? `<span class="tag-tier tag-advanced">Ch.${ch.id} ${escapeHtml(ch.title)}</span>`
                  : ""
              }
            </div>
          </div>
          <div style="display:flex; gap:4px; flex-shrink:0;">
            <button class="mini-btn" data-speak-word="${escapeHtml(w.word)}" data-speak-accent="en-GB" type="button" title="英音朗读">🇬🇧</button>
            <button class="mini-btn" data-speak-word="${escapeHtml(w.word)}" data-speak-accent="en-US" type="button" title="美音朗读">🇺🇸</button>
          </div>
        </div>

        <div class="wc-meaning">
          ${w.pos ? `<span class="wc-pos">${escapeHtml(w.pos)}</span>` : ""}${escapeHtml(w.meaning)}
        </div>

        ${w.mnemonic ? `<div class="wc-mnemonic">💡 <strong>助记：</strong>${escapeHtml(w.mnemonic)}</div>` : ""}
        ${synsHtml}
        ${w.ielts_tip ? `<div style="font-size:12px; color:var(--primary);">🎯 ${escapeHtml(w.ielts_tip)}</div>` : ""}

        ${
          w.example_en
            ? `<div class="wc-example">
                 <div class="wc-example-en">
                   <span>${escapeHtml(w.example_en)}</span>
                   <button class="mini-btn" data-speak-word="${escapeHtml(w.example_en)}" type="button" title="朗读例句" style="flex-shrink:0;">🔊</button>
                 </div>
                 ${w.example_zh ? `<div class="wc-example-zh">${escapeHtml(w.example_zh)}</div>` : ""}
               </div>`
            : ""
        }

        ${colHtml}
        ${
          w.notes
            ? `<details style="font-size:12px; color:var(--text-muted);"><summary style="cursor:pointer;">原书词源 / 笔记</summary><div style="margin-top:4px;">${escapeHtml(w.notes)}</div></details>`
            : ""
        }

        <div class="wc-footer">
          <button class="mini-btn ${isBookmarked(w.id) ? "active-star" : ""}" data-toggle-bookmark="${w.id}" type="button">
            ${isBookmarked(w.id) ? "★ 已在生词本" : "☆ 生词本"}
          </button>
          <button class="mini-btn ${isMastered(w.id) ? "active-done" : ""}" data-toggle-master="${w.id}" type="button">
            ${isMastered(w.id) ? "✅ 已掌握" : "✓ 标为掌握"}
          </button>
        </div>
      </article>`;
  }

  // Render Vocabulary Tab
  function renderVocabTab(ch) {
    const counts = {
      core: ch.words.filter((w) => w.tier === "core").length,
      essential: ch.words.filter((w) => w.tier === "essential").length,
      passage: ch.words.filter((w) => w.in_passage).length,
      all: ch.words.length,
      bookmarked: ch.words.filter((w) => isBookmarked(w.id)).length,
      unmastered: ch.words.filter((w) => w.tier === "core" && !isMastered(w.id)).length,
    };

    const q = ui.vocabSearch.trim().toLowerCase();
    const filtered = ch.words.filter((w) => {
      if (ui.vocabFilter === "core" && w.tier !== "core") return false;
      if (ui.vocabFilter === "essential" && w.tier !== "essential") return false;
      if (ui.vocabFilter === "passage" && !w.in_passage) return false;
      if (ui.vocabFilter === "bookmarked" && !isBookmarked(w.id)) return false;
      if (ui.vocabFilter === "unmastered" && !(w.tier === "core" && !isMastered(w.id))) return false;
      if (q) {
        const hay = `${w.word} ${w.meaning} ${w.mnemonic || ""} ${(w.synonyms || []).join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const pills = [
      ["core", `🔥 核心减负 (${counts.core})`],
      ["passage", `📖 短文词 (${counts.passage})`],
      ["essential", `✨ 进阶高频 (${counts.essential})`],
      ["all", `📚 全部 (${counts.all})`],
      ["unmastered", `🎯 未掌握核心 (${counts.unmastered})`],
      ["bookmarked", `⭐ 生词本 (${counts.bookmarked})`],
    ];

    return `
      <div class="vocab-toolbar">
        <div class="filter-pills">
          ${pills
            .map(
              ([k, label]) =>
                `<button type="button" class="filter-pill ${ui.vocabFilter === k ? "active" : ""}" data-vfilter="${k}">${label}</button>`
            )
            .join("")}
        </div>
        <input type="search" id="vocabSearchInput" class="global-search" style="max-width:240px;" placeholder="本章筛选单词/释义..." value="${escapeHtml(ui.vocabSearch)}" />
      </div>
      <div class="vocab-grid">
        ${
          filtered.length
            ? filtered.map((w) => renderWordCard(w, false)).join("")
            : '<div class="chapter-hero" style="grid-column:1/-1;text-align:center;">没有符合当前筛选条件的词条 🎉</div>'
        }
      </div>`;
  }

  // Flashcard Deck Builder & Render
  function buildDeck(ch, deckType) {
    if (deckType === "wordbook") {
      return Object.keys(userState.bookmarks)
        .map((id) => WORD_MAP.get(id))
        .filter(Boolean);
    }
    if (deckType === "unmastered") {
      return ch.words.filter((w) => w.tier === "core" && !isMastered(w.id));
    }
    if (deckType === "all") return [...ch.words];
    return ch.words.filter((w) => w.tier === "core");
  }

  function initFlashcards(ch) {
    ui.fcList = buildDeck(ch, ui.fcDeckType);
    ui.fcIndex = 0;
    ui.fcFlipped = false;
  }

  function renderFlashcardTab(ch) {
    if (!ui.fcList.length) {
      return `
        <div class="flashcard-stage">
          <div class="passage-toolbar" style="justify-content:center;">
            <select class="speed-select" id="fcDeckSelect">
              <option value="core" ${ui.fcDeckType === "core" ? "selected" : ""}>🔥 本章核心减负词</option>
              <option value="unmastered" ${ui.fcDeckType === "unmastered" ? "selected" : ""}>🎯 本章未掌握核心词</option>
              <option value="all" ${ui.fcDeckType === "all" ? "selected" : ""}>📚 本章全部词汇</option>
              <option value="wordbook" ${ui.fcDeckType === "wordbook" ? "selected" : ""}>⭐ 全局生词本</option>
            </select>
          </div>
          <div class="flashcard-box">
            <div style="font-size:20px; font-weight:700;">🎉 当前词组已全部清空！</div>
            <p style="color:var(--text-muted);">切换上方词组范围继续练习。</p>
          </div>
        </div>`;
    }

    if (ui.fcIndex >= ui.fcList.length) ui.fcIndex = 0;
    const w = ui.fcList[ui.fcIndex];

    return `
      <div class="flashcard-stage">
        <div class="passage-toolbar" style="justify-content:space-between;">
          <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
            <select class="speed-select" id="fcDeckSelect">
              <option value="core" ${ui.fcDeckType === "core" ? "selected" : ""}>🔥 本章核心减负词</option>
              <option value="unmastered" ${ui.fcDeckType === "unmastered" ? "selected" : ""}>🎯 本章未掌握核心词</option>
              <option value="all" ${ui.fcDeckType === "all" ? "selected" : ""}>📚 本章全部词汇</option>
              <option value="wordbook" ${ui.fcDeckType === "wordbook" ? "selected" : ""}>⭐ 全局生词本</option>
            </select>
            <button class="icon-btn ${ui.fcBlindAudio ? "active-toggle" : ""}" id="btnFcBlind" type="button" title="正面隐藏拼写，纯靠耳朵听音回忆">
              👂 盲听模式 ${ui.fcBlindAudio ? "开" : "关"}
            </button>
          </div>
          <span style="font-size:13px; font-weight:700; color:var(--text-muted);">
            第 ${ui.fcIndex + 1} / ${ui.fcList.length} 张
          </span>
        </div>

        <div class="flashcard-box" id="flashcardBox">
          ${
            ui.fcBlindAudio && !ui.fcFlipped
              ? `<div style="font-size:48px; margin-bottom:10px;">🎧</div>
                 <div style="color:var(--text-muted); margin-bottom:14px;">先听发音，想一想它的意思和拼写...</div>`
              : `<div class="fc-word">${escapeHtml(w.word)}</div>
                 <div class="fc-ipa">${escapeHtml(w.phonetic)}</div>`
          }
          <div style="display:flex; gap:8px;" onclick="event.stopPropagation()">
            <button class="icon-btn primary" data-speak-word="${escapeHtml(w.word)}" type="button">🔊 播读音 (R)</button>
            <button class="icon-btn" data-speak-word="${escapeHtml(w.word)}" data-speak-accent="en-GB" type="button">🇬🇧 英</button>
            <button class="icon-btn" data-speak-word="${escapeHtml(w.word)}" data-speak-accent="en-US" type="button">🇺🇸 美</button>
          </div>

          ${
            ui.fcFlipped
              ? `<div class="fc-back" onclick="event.stopPropagation()">
                   <div class="wc-meaning" style="font-size:17px; margin-bottom:10px;">
                     ${w.pos ? `<span class="wc-pos">${escapeHtml(w.pos)}</span>` : ""}${escapeHtml(w.meaning)}
                   </div>
                   ${w.mnemonic ? `<div class="wc-mnemonic" style="margin-bottom:8px;">💡 ${escapeHtml(w.mnemonic)}</div>` : ""}
                   ${
                     w.synonyms && w.synonyms.length
                       ? `<div class="wc-synonyms" style="margin-bottom:8px;"><span>同义替换：</span>${w.synonyms
                           .map((s) => `<span class="syn-pill">${escapeHtml(s)}</span>`)
                           .join("")}</div>`
                       : ""
                   }
                   ${
                     w.example_en
                       ? `<div class="wc-example">
                            <div class="wc-example-en">
                              <span>${escapeHtml(w.example_en)}</span>
                              <button class="mini-btn" data-speak-word="${escapeHtml(w.example_en)}" type="button">🔊</button>
                            </div>
                            <div class="wc-example-zh">${escapeHtml(w.example_zh)}</div>
                          </div>`
                       : ""
                   }
                 </div>`
              : `<div style="margin-top:26px; font-size:13px; color:var(--text-faint);">点击卡片或按空格键 [Space] 翻面查看释义</div>`
          }
        </div>

        <div class="fc-actions">
          <button class="icon-btn" id="btnFcPrev" type="button">← 上一张</button>
          <button class="icon-btn danger" id="btnFcUnfamiliar" type="button">😵 还不熟 · 加生词本 (1)</button>
          <button class="icon-btn primary" id="btnFcMastered" type="button">✅ 记住了 · 标掌握 (2)</button>
          <button class="icon-btn" id="btnFcNext" type="button">下一张 →</button>
        </div>
      </div>`;
  }

  // Listening Quiz Logic & Render
  function initQuiz(ch) {
    const deck = buildDeck(ch, ui.quizDeckType);
    ui.quizList = [...deck].sort(() => Math.random() - 0.5).slice(0, 15);
    ui.quizIndex = 0;
    ui.quizScore = 0;
    ui.quizAnswered = false;
    ui.quizHintShown = false;
    ui.quizLastResult = null;
    prepareQuizQuestion(ch);
  }

  function prepareQuizQuestion(ch) {
    ui.quizAnswered = false;
    ui.quizHintShown = false;
    ui.quizLastResult = null;
    const cur = ui.quizList[ui.quizIndex];
    if (!cur) return;

    // Build 4 multiple choice options
    const distractors = ch.words
      .filter((w) => w.id !== cur.id && w.meaning)
      .sort(() => Math.random() - 0.5)
      .slice(0, 3);
    ui.quizOptions = [cur, ...distractors].sort(() => Math.random() - 0.5);
  }

  function renderQuizTab(ch) {
    if (!ui.quizList.length) {
      return `<div class="quiz-stage" style="text-align:center;">当前词组暂无可测验单词，请切换词组范围。</div>`;
    }

    if (ui.quizIndex >= ui.quizList.length) {
      const pct = Math.round((ui.quizScore / ui.quizList.length) * 100);
      return `
        <div class="quiz-stage" style="text-align:center;">
          <div style="font-size:48px; margin-bottom:8px;">${pct >= 80 ? "🏆" : "💪"}</div>
          <h2>本轮听辨测验完成！</h2>
          <p style="font-size:18px; margin:8px 0;">答对 <strong>${ui.quizScore} / ${ui.quizList.length}</strong> 题（正确率 ${pct}%）</p>
          <p style="color:var(--text-muted); font-size:13px;">答错的单词已自动收录到「⭐ 我的生词本 / 错题本」中，方便随时复习。</p>
          <button class="icon-btn primary" id="btnQuizRestart" type="button" style="margin-top:14px;">🔄 再测一轮</button>
        </div>`;
    }

    const cur = ui.quizList[ui.quizIndex];
    const hintStr =
      cur.word.length > 2
        ? `${cur.word[0]}${" _ ".repeat(Math.min(cur.word.length - 2, 10))}${cur.word[cur.word.length - 1]} (${cur.word.length}字母)`
        : cur.word[0] + " _";

    let bodyHtml = "";
    if (ui.quizMode === "choice") {
      bodyHtml = `
        <div style="text-align:center; margin:18px 0;">
          <button class="icon-btn primary" style="font-size:16px; padding:12px 24px;" data-speak-word="${escapeHtml(cur.word)}" type="button">
            🔊 听读音选词义
          </button>
          <div style="margin-top:8px; font-size:13px; color:var(--text-muted);">
            ${ui.quizAnswered ? `<strong>${escapeHtml(cur.word)}</strong> ${escapeHtml(cur.phonetic)}` : "零基础友好：先听声音，凭直觉选出最贴切的中文释义"}
          </div>
        </div>
        <div class="quiz-options">
          ${ui.quizOptions
            .map((opt) => {
              let cls = "quiz-opt";
              if (ui.quizAnswered) {
                if (opt.id === cur.id) cls += " opt-correct";
                else if (ui.quizLastResult && ui.quizLastResult.pickedId === opt.id) cls += " opt-wrong";
              }
              return `<button type="button" class="${cls}" data-quiz-pick="${opt.id}" ${ui.quizAnswered ? "disabled" : ""}>
                ${opt.pos ? `<span class="wc-pos">${escapeHtml(opt.pos)}</span>` : ""}${escapeHtml(opt.meaning)}
              </button>`;
            })
            .join("")}
        </div>`;
    } else {
      bodyHtml = `
        <div style="text-align:center; margin:18px 0;">
          <button class="icon-btn primary" style="font-size:16px; padding:10px 22px;" data-speak-word="${escapeHtml(cur.word)}" type="button">
            🔊 播放听写读音
          </button>
          <div style="margin-top:12px; font-size:16px; font-weight:700;">
            ${cur.pos ? `<span class="wc-pos">${escapeHtml(cur.pos)}</span>` : ""}${escapeHtml(cur.meaning)}
          </div>
          ${ui.quizHintShown ? `<div style="margin-top:6px; font-family:monospace; color:var(--accent); font-weight:700;">提示：${escapeHtml(hintStr)}</div>` : ""}
          <div>
            <input type="text" id="spellInput" class="spell-input" placeholder="输入听到的英文单词..." autocomplete="off" ${ui.quizAnswered ? "disabled" : ""} />
          </div>
          <div style="margin-top:12px; display:flex; justify-content:center; gap:8px;">
            ${
              !ui.quizAnswered
                ? `<button class="icon-btn" id="btnSpellHint" type="button">💡 首尾字母提示</button>
                   <button class="icon-btn primary" id="btnSpellSubmit" type="button">✅ 提交拼写</button>`
                : ""
            }
          </div>
        </div>`;
    }

    let feedbackHtml = "";
    if (ui.quizAnswered && ui.quizLastResult) {
      const ok = ui.quizLastResult.correct;
      feedbackHtml = `
        <div style="margin-top:16px; padding:12px 16px; border-radius:10px; background:${ok ? "var(--success-soft)" : "var(--danger-soft)"};">
          <div style="font-weight:700; color:${ok ? "var(--success)" : "var(--danger)"};">
            ${ok ? "✅ 回答正确！" : `❌ 正确答案是：${escapeHtml(cur.word)} ${escapeHtml(cur.phonetic)}（已自动加入生词本）`}
          </div>
          ${cur.mnemonic ? `<div style="font-size:13px; margin-top:4px;">💡 ${escapeHtml(cur.mnemonic)}</div>` : ""}
          <div style="margin-top:10px; text-align:right;">
            <button class="icon-btn primary" id="btnQuizNext" type="button">下一题 →</button>
          </div>
        </div>`;
    }

    return `
      <div class="quiz-stage">
        <div class="passage-toolbar" style="justify-content:space-between; margin-bottom:10px;">
          <div class="pill-group">
            <button class="pill-btn ${ui.quizMode === "choice" ? "active" : ""}" data-qmode="choice" type="button">👂 听音四选一</button>
            <button class="pill-btn ${ui.quizMode === "spell" ? "active" : ""}" data-qmode="spell" type="button">⌨️ 听音拼写</button>
          </div>
          <div style="display:flex; gap:8px; align-items:center;">
            <select class="speed-select" id="quizDeckSelect">
              <option value="core" ${ui.quizDeckType === "core" ? "selected" : ""}>🔥 核心词</option>
              <option value="all" ${ui.quizDeckType === "all" ? "selected" : ""}>📚 全部词</option>
              <option value="wordbook" ${ui.quizDeckType === "wordbook" ? "selected" : ""}>⭐ 生词本</option>
            </select>
            <span style="font-size:13px; font-weight:700;">进度 ${ui.quizIndex + 1}/${ui.quizList.length} · 得分 ${ui.quizScore}</span>
          </div>
        </div>
        ${bodyHtml}
        ${feedbackHtml}
      </div>`;
  }

  // Render Wordbook View
  function renderWordbookView() {
    const ids = Object.keys(userState.bookmarks).sort(
      (a, b) => (userState.bookmarks[b] || 0) - (userState.bookmarks[a] || 0)
    );
    const words = ids.map((id) => WORD_MAP.get(id)).filter(Boolean);

    $workspaceInner.innerHTML = `
      <div class="chapter-hero">
        <div class="chapter-hero-top">
          <div>
            <h1>⭐ 我的生词本 & 错题本 <span class="chapter-num" style="font-size:13px;">${words.length} 词</span></h1>
            <p class="chapter-summary">所有在阅读短文、闪卡或听写中收藏/答错的单词都会自动汇总在这里，支持一键发起针对性闪卡与听写复习。</p>
          </div>
          ${
            words.length
              ? `<div style="display:flex; gap:8px;">
                   <button class="icon-btn primary" id="btnWbFlashcard" type="button">🃏 生词本闪卡</button>
                   <button class="icon-btn" id="btnWbQuiz" type="button">🎧 生词本听测</button>
                 </div>`
              : ""
          }
        </div>
      </div>
      <div class="vocab-grid">
        ${
          words.length
            ? words.map((w) => renderWordCard(w, true)).join("")
            : '<div class="chapter-hero" style="grid-column:1/-1;text-align:center;">生词本还是空的！去阅读语境短文，点击不认识的高亮词即可一键收藏 ⭐</div>'
        }
      </div>`;
  }

  // Render Global Search View
  function renderGlobalSearchView() {
    const q = ui.globalSearch.trim().toLowerCase();
    const matches = [];
    if (q) {
      for (const ch of DATA.chapters) {
        for (const w of ch.words) {
          const hay = `${w.word} ${w.meaning} ${w.mnemonic || ""} ${(w.synonyms || []).join(" ")}`.toLowerCase();
          if (hay.includes(q)) {
            matches.push(w);
            if (matches.length >= 60) break;
          }
        }
        if (matches.length >= 60) break;
      }
    }

    $workspaceInner.innerHTML = `
      <div class="chapter-hero">
        <h1>🔍 全局检索：“${escapeHtml(ui.globalSearch)}”</h1>
        <p class="chapter-summary">共找到 ${matches.length} 条匹配结果${matches.length >= 60 ? "（仅展示前 60 条）" : ""}。</p>
      </div>
      <div class="vocab-grid">
        ${
          matches.length
            ? matches.map((w) => renderWordCard(w, true)).join("")
            : '<div class="chapter-hero" style="grid-column:1/-1;text-align:center;">未找到匹配词条</div>'
        }
      </div>`;
  }

  // Main Render Function
  function render() {
    closePopover();
    renderStats();
    renderSidebar();

    if (ui.view === "wordbook") {
      renderWordbookView();
      return;
    }
    if (ui.view === "search" && ui.globalSearch.trim()) {
      renderGlobalSearchView();
      return;
    }

    const ch = getChapter(ui.chapterId);
    let tabContent = "";
    if (ui.tab === "passage") tabContent = renderPassageTab(ch);
    else if (ui.tab === "vocab") tabContent = renderVocabTab(ch);
    else if (ui.tab === "flashcard") tabContent = renderFlashcardTab(ch);
    else if (ui.tab === "quiz") tabContent = renderQuizTab(ch);

    $workspaceInner.innerHTML = `
      <section class="chapter-hero">
        <div class="chapter-hero-top">
          <div>
            <h1>
              <span class="chapter-num" style="font-size:14px; padding:3px 9px;">Chapter ${ch.id}</span>
              ${escapeHtml(ch.title)}
            </h1>
            <p class="chapter-summary">${escapeHtml(ch.summary || `本章节包含 ${ch.word_count} 个雅思场景词汇，精选 ${ch.core_count} 个零基础核心必背词。`)}</p>
          </div>
          <div style="font-size:12px; color:var(--text-muted); text-align:right;">
            <div>原书页码：P.${ch.book_start}–${ch.book_end}</div>
            <div>核心减负词：<strong>${ch.core_count}</strong> / 全章 ${ch.word_count} 词</div>
          </div>
        </div>
        <div class="mode-tabs">
          <button class="mode-tab ${ui.tab === "passage" ? "active" : ""}" data-tab="passage" type="button">📖 语境短文</button>
          <button class="mode-tab ${ui.tab === "vocab" ? "active" : ""}" data-tab="vocab" type="button">📋 词库减负 (${ch.core_count}/${ch.word_count})</button>
          <button class="mode-tab ${ui.tab === "flashcard" ? "active" : ""}" data-tab="flashcard" type="button">🃏 闪卡翻面</button>
          <button class="mode-tab ${ui.tab === "quiz" ? "active" : ""}" data-tab="quiz" type="button">🎧 听写测验</button>
        </div>
      </section>
      ${tabContent}
    `;

    // Focus spell input if in spelling mode
    const $spell = document.getElementById("spellInput");
    if ($spell && !ui.quizAnswered) {
      $spell.focus();
    }
  }

  // Event Delegation
  $chapterList.addEventListener("click", (e) => {
    const btn = e.target.closest(".chapter-item");
    if (!btn) return;
    audio.stop();
    ui.speakingSentIdx = -1;
    ui.view = "chapter";
    ui.chapterId = Number(btn.dataset.ch);
    ui.clozeMode = false;
    ui.vocabSearch = "";
    userState.lastChapterId = ui.chapterId;
    saveState();
    const ch = getChapter(ui.chapterId);
    if (ui.tab === "flashcard") initFlashcards(ch);
    if (ui.tab === "quiz") initQuiz(ch);
    $sidebar.classList.remove("open");
    render();
  });

  $btnWordbookNav.addEventListener("click", () => {
    audio.stop();
    ui.view = "wordbook";
    $sidebar.classList.remove("open");
    render();
  });

  $globalSearchInput.addEventListener("input", (e) => {
    ui.globalSearch = e.target.value;
    if (ui.globalSearch.trim()) {
      ui.view = "search";
    } else {
      ui.view = "chapter";
    }
    render();
  });

  // Topbar events
  document.getElementById("btnMobileMenu").addEventListener("click", () => {
    $sidebar.classList.toggle("open");
  });

  [$btnAccentUK, $btnAccentUS].forEach((btn) => {
    btn.addEventListener("click", () => {
      audio.accent = btn.dataset.accent;
      userState.accent = audio.accent;
      saveState();
      syncAudioUI();
      showToast(audio.accent === "en-GB" ? "已切换：🇬🇧 英音 (UK)" : "已切换：🇺🇸 美音 (US)");
    });
  });

  $speedSelect.addEventListener("change", () => {
    audio.rate = Number($speedSelect.value) || 0.75;
    userState.rate = audio.rate;
    saveState();
    showToast(`语速已调整为 ${audio.rate}x`);
  });

  $voiceSelect.addEventListener("change", () => {
    audio.selectedVoiceURI = $voiceSelect.value;
  });

  $btnThemeToggle.addEventListener("click", () => {
    userState.theme = userState.theme === "dark" ? "light" : "dark";
    saveState();
    applyTheme();
  });

  // Export / Import Progress
  document.getElementById("btnExportProgress").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(userState, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `ielts_vocab_progress_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    showToast("💾 已导出学习进度备份");
  });

  const $importInput = document.getElementById("importFileInput");
  document.getElementById("btnImportProgress").addEventListener("click", () => $importInput.click());
  $importInput.addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const imported = JSON.parse(String(reader.result));
        Object.assign(userState, imported);
        saveState();
        applyTheme();
        syncAudioUI();
        render();
        showToast("📂 学习进度已恢复！");
      } catch {
        showToast("❌ 备份文件格式无效");
      }
    };
    reader.readAsText(file);
  });

  // Workspace Click Delegation
  $workspaceInner.addEventListener("click", (e) => {
    const target = e.target;
    const ch = getChapter(ui.chapterId);

    // 1. Mode Tab Switch
    const tabBtn = target.closest("[data-tab]");
    if (tabBtn) {
      audio.stop();
      ui.speakingSentIdx = -1;
      ui.tab = tabBtn.dataset.tab;
      if (ui.tab === "flashcard") initFlashcards(ch);
      if (ui.tab === "quiz") {
        initQuiz(ch);
        if (ui.quizList[0]) setTimeout(() => audio.speak(ui.quizList[0].word), 200);
      }
      render();
      return;
    }

    // 2. Highlighted word in passage -> Popover
    const hlWord = target.closest(".hl-word");
    if (hlWord) {
      e.stopPropagation();
      openWordPopover(hlWord.dataset.wid, hlWord);
      return;
    }

    // 3. Speak word / example
    const speakBtn = target.closest("[data-speak-word]");
    if (speakBtn) {
      e.stopPropagation();
      audio.speak(speakBtn.dataset.speakWord, {
        accent: speakBtn.dataset.speakAccent || undefined,
      });
      return;
    }

    // 4. Play single passage sentence
    const playSentBtn = target.closest("[data-play-sent]");
    if (playSentBtn) {
      const idx = Number(playSentBtn.dataset.playSent);
      const s = ch.passage.sentences[idx];
      if (!s) return;
      ui.speakingSentIdx = idx;
      render();
      audio.speak(s.en, {
        onEnd: () => {
          ui.speakingSentIdx = -1;
          render();
        },
      });
      return;
    }

    // 5. Full passage continuous play / stop
    if (target.closest("#btnPlayPassage")) {
      if (audio.isPlayingPassage) {
        audio.stop();
        ui.speakingSentIdx = -1;
        render();
      } else {
        const sents = ch.passage.sentences.map((s) => s.en);
        audio.playSequence(sents, {
          onSentenceStart: (idx) => {
            ui.speakingSentIdx = idx;
            render();
            const row = document.getElementById(`sentRow_${idx}`);
            if (row) row.scrollIntoView({ behavior: "smooth", block: "nearest" });
          },
          onDone: () => {
            ui.speakingSentIdx = -1;
            render();
          },
        });
      }
      return;
    }

    // 6. Shadowing pause toggle
    if (target.closest("#btnShadowPause")) {
      ui.shadowPause = !ui.shadowPause;
      audio.shadowPause = ui.shadowPause;
      render();
      return;
    }

    // 7. Hide/Show Chinese
    if (target.closest("#btnHideZh")) {
      ui.hideChinese = !ui.hideChinese;
      render();
      return;
    }

    // Peek single Chinese sentence
    const peekZh = target.closest("[data-peek-zh]");
    if (peekZh && ui.hideChinese) {
      peekZh.classList.toggle("revealed");
      return;
    }

    // 8. Cloze mode toggle & controls
    if (target.closest("#btnClozeToggle")) {
      ui.clozeMode = !ui.clozeMode;
      if (ui.clozeMode) initClozeForChapter(ch);
      render();
      return;
    }

    const clozeSlot = target.closest("[data-cloze-slot]");
    if (clozeSlot) {
      const idx = Number(clozeSlot.dataset.clozeSlot);
      if (ui.clozeChecked) return;
      if (ui.clozeSelectedSlot === idx && ui.clozeBlanks[idx].userVal) {
        ui.clozeBlanks[idx].userVal = "";
      } else {
        ui.clozeSelectedSlot = idx;
      }
      render();
      return;
    }

    const clozeChip = target.closest("[data-cloze-word]");
    if (clozeChip && !ui.clozeChecked) {
      if (ui.clozeSelectedSlot === -1) {
        const nextEmpty = ui.clozeBlanks.findIndex((b) => !b.userVal);
        ui.clozeSelectedSlot = nextEmpty;
      }
      if (ui.clozeSelectedSlot !== -1) {
        ui.clozeBlanks[ui.clozeSelectedSlot].userVal = clozeChip.dataset.clozeWord;
        const nextEmpty = ui.clozeBlanks.findIndex((b) => !b.userVal);
        ui.clozeSelectedSlot = nextEmpty;
        render();
      }
      return;
    }

    if (target.closest("#btnClozeCheck")) {
      ui.clozeChecked = true;
      let wrong = 0;
      ui.clozeBlanks.forEach((b) => {
        if (b.userVal.trim().toLowerCase() !== b.answer.trim().toLowerCase()) {
          wrong += 1;
          recordWrong(b.wordId);
        }
      });
      showToast(wrong === 0 ? "🎉 全部填对！太棒了！" : `检查完成，${wrong} 个错词已加入生词本`);
      render();
      return;
    }

    if (target.closest("#btnClozeReset")) {
      initClozeForChapter(ch);
      render();
      return;
    }

    // 9. Vocab filters & card actions
    const vfBtn = target.closest("[data-vfilter]");
    if (vfBtn) {
      ui.vocabFilter = vfBtn.dataset.vfilter;
      render();
      return;
    }

    const bmBtn = target.closest("[data-toggle-bookmark]");
    if (bmBtn) {
      toggleBookmark(bmBtn.dataset.toggleBookmark);
      render();
      return;
    }

    const msBtn = target.closest("[data-toggle-master]");
    if (msBtn) {
      toggleMastered(msBtn.dataset.toggleMaster);
      render();
      return;
    }

    // 10. Flashcard interactions
    if (target.closest("#flashcardBox")) {
      ui.fcFlipped = !ui.fcFlipped;
      render();
      return;
    }
    if (target.closest("#btnFcBlind")) {
      ui.fcBlindAudio = !ui.fcBlindAudio;
      render();
      if (ui.fcList[ui.fcIndex]) audio.speak(ui.fcList[ui.fcIndex].word);
      return;
    }
    if (target.closest("#btnFcPrev")) {
      ui.fcIndex = (ui.fcIndex - 1 + ui.fcList.length) % ui.fcList.length;
      ui.fcFlipped = false;
      render();
      if (ui.fcList[ui.fcIndex]) audio.speak(ui.fcList[ui.fcIndex].word);
      return;
    }
    if (target.closest("#btnFcNext")) {
      ui.fcIndex = (ui.fcIndex + 1) % ui.fcList.length;
      ui.fcFlipped = false;
      render();
      if (ui.fcList[ui.fcIndex]) audio.speak(ui.fcList[ui.fcIndex].word);
      return;
    }
    if (target.closest("#btnFcUnfamiliar")) {
      const w = ui.fcList[ui.fcIndex];
      if (w) {
        toggleBookmark(w.id, true, true);
        showToast(`⭐ 已将 ${w.word} 加入生词本`);
        ui.fcIndex = (ui.fcIndex + 1) % ui.fcList.length;
        ui.fcFlipped = false;
        render();
        if (ui.fcList[ui.fcIndex]) audio.speak(ui.fcList[ui.fcIndex].word);
      }
      return;
    }
    if (target.closest("#btnFcMastered")) {
      const w = ui.fcList[ui.fcIndex];
      if (w) {
        if (!isMastered(w.id)) toggleMastered(w.id, true);
        showToast(`✅ ${w.word} 已标为掌握`);
        ui.fcIndex = (ui.fcIndex + 1) % ui.fcList.length;
        ui.fcFlipped = false;
        render();
        if (ui.fcList[ui.fcIndex]) audio.speak(ui.fcList[ui.fcIndex].word);
      }
      return;
    }

    // 11. Quiz interactions
    const qmodeBtn = target.closest("[data-qmode]");
    if (qmodeBtn) {
      ui.quizMode = qmodeBtn.dataset.qmode;
      initQuiz(ch);
      render();
      if (ui.quizList[0]) audio.speak(ui.quizList[0].word);
      return;
    }

    const qpickBtn = target.closest("[data-quiz-pick]");
    if (qpickBtn && !ui.quizAnswered) {
      const pickedId = qpickBtn.dataset.quizPick;
      const cur = ui.quizList[ui.quizIndex];
      const ok = pickedId === cur.id;
      ui.quizAnswered = true;
      ui.quizLastResult = { correct: ok, pickedId };
      if (ok) ui.quizScore += 1;
      else recordWrong(cur.id);
      render();
      return;
    }

    if (target.closest("#btnSpellHint")) {
      ui.quizHintShown = true;
      render();
      return;
    }

    if (target.closest("#btnSpellSubmit")) {
      const $inp = document.getElementById("spellInput");
      const val = ($inp ? $inp.value : "").trim().toLowerCase();
      const cur = ui.quizList[ui.quizIndex];
      const ok = val === cur.word.trim().toLowerCase();
      ui.quizAnswered = true;
      ui.quizLastResult = { correct: ok };
      if (ok) ui.quizScore += 1;
      else recordWrong(cur.id);
      render();
      return;
    }

    if (target.closest("#btnQuizNext")) {
      ui.quizIndex += 1;
      prepareQuizQuestion(ch);
      render();
      if (ui.quizList[ui.quizIndex]) {
        audio.speak(ui.quizList[ui.quizIndex].word);
      }
      return;
    }

    if (target.closest("#btnQuizRestart")) {
      initQuiz(ch);
      render();
      if (ui.quizList[0]) audio.speak(ui.quizList[0].word);
      return;
    }

    // 12. Wordbook shortcuts
    if (target.closest("#btnWbFlashcard")) {
      ui.view = "chapter";
      ui.tab = "flashcard";
      ui.fcDeckType = "wordbook";
      initFlashcards(ch);
      render();
      return;
    }
    if (target.closest("#btnWbQuiz")) {
      ui.view = "chapter";
      ui.tab = "quiz";
      ui.quizDeckType = "wordbook";
      initQuiz(ch);
      render();
      return;
    }
  });

  // Delegated input/change inside workspace
  $workspaceInner.addEventListener("input", (e) => {
    if (e.target.id === "vocabSearchInput") {
      ui.vocabSearch = e.target.value;
      const pos = e.target.selectionStart;
      render();
      const $el = document.getElementById("vocabSearchInput");
      if ($el) {
        $el.focus();
        $el.setSelectionRange(pos, pos);
      }
    }
  });

  $workspaceInner.addEventListener("change", (e) => {
    const ch = getChapter(ui.chapterId);
    if (e.target.id === "fcDeckSelect") {
      ui.fcDeckType = e.target.value;
      initFlashcards(ch);
      render();
    } else if (e.target.id === "quizDeckSelect") {
      ui.quizDeckType = e.target.value;
      initQuiz(ch);
      render();
    }
  });

  $workspaceInner.addEventListener("keydown", (e) => {
    if (e.target.id === "spellInput" && e.key === "Enter") {
      const btn = document.getElementById("btnSpellSubmit");
      if (btn) btn.click();
    }
  });

  // Popover click handlers
  $popover.addEventListener("click", (e) => {
    e.stopPropagation();
    if (e.target.closest("#btnClosePop")) {
      closePopover();
      return;
    }
    const speakBtn = e.target.closest("[data-speak-word]");
    if (speakBtn) {
      audio.speak(speakBtn.dataset.speakWord, {
        accent: speakBtn.dataset.speakAccent || undefined,
      });
      return;
    }
    const bmBtn = e.target.closest("[data-pop-bookmark]");
    if (bmBtn) {
      const wid = bmBtn.dataset.popBookmark;
      toggleBookmark(wid);
      render();
      const anchor = document.querySelector(`.hl-word[data-wid="${wid}"]`);
      if (anchor) openWordPopover(wid, anchor);
      return;
    }
    const msBtn = e.target.closest("[data-pop-master]");
    if (msBtn) {
      const wid = msBtn.dataset.popMaster;
      toggleMastered(wid);
      render();
      const anchor = document.querySelector(`.hl-word[data-wid="${wid}"]`);
      if (anchor) openWordPopover(wid, anchor);
      return;
    }
  });

  // Close popover on outside click
  document.addEventListener("click", (e) => {
    if ($popover.classList.contains("open") && !$popover.contains(e.target) && !e.target.closest(".hl-word")) {
      closePopover();
    }
  });

  // Keyboard shortcuts for Flashcard mode
  document.addEventListener("keydown", (e) => {
    if (e.target.tagName === "INPUT" || e.target.tagName === "SELECT" || e.target.tagName === "TEXTAREA") return;
    if (e.key === "Escape") {
      closePopover();
      return;
    }
    if (ui.view === "chapter" && ui.tab === "flashcard" && ui.fcList.length) {
      if (e.code === "Space") {
        e.preventDefault();
        ui.fcFlipped = !ui.fcFlipped;
        render();
      } else if (e.key.toLowerCase() === "r") {
        audio.speak(ui.fcList[ui.fcIndex].word);
      } else if (e.key === "1") {
        const b = document.getElementById("btnFcUnfamiliar");
        if (b) b.click();
      } else if (e.key === "2") {
        const b = document.getElementById("btnFcMastered");
        if (b) b.click();
      }
    }
  });

  // Initialize App
  applyTheme();
  syncAudioUI();
  populateVoices();
  render();
})();
