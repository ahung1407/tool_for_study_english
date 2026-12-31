let icon = null;
let speakerIconReadSelection = null; // Icon đọc cụm từ
let speakerIconReadFull = null;      // Icon đọc tới cuối trang
let tooltip = null;
let playerUI = null;
let activeUtterances = []; 
let currentSelectionText = ""; // Lưu text bôi đen thuần

// Initialize elements
function createElements() {
  // Create Translate Icon
  icon = document.createElement('div');
  icon.id = 'gemini-helper-icon';
  icon.innerHTML = '✨'; 
  icon.title = 'Dịch / Giải thích';
  icon.style.display = 'none';
  document.body.appendChild(icon);

  // Create Speaker Icon (Read Selection Only)
  speakerIconReadSelection = document.createElement('div');
  speakerIconReadSelection.id = 'gemini-speaker-selection';
  speakerIconReadSelection.className = 'gemini-speaker-icon';
  speakerIconReadSelection.innerHTML = '🔊'; 
  speakerIconReadSelection.title = 'Đọc phần bôi đen';
  speakerIconReadSelection.style.display = 'none';
  document.body.appendChild(speakerIconReadSelection);

  // Create Speaker Icon (Read to End)
  speakerIconReadFull = document.createElement('div');
  speakerIconReadFull.id = 'gemini-speaker-full';
  speakerIconReadFull.className = 'gemini-speaker-icon';
  speakerIconReadFull.innerHTML = '📑';  // Hoặc dùng SVG khác
  speakerIconReadFull.title = 'Đọc tới cuối trang';
  speakerIconReadFull.style.display = 'none';
  document.body.appendChild(speakerIconReadFull);

  // Create Tooltip
  tooltip = document.createElement('div');
  tooltip.id = 'gemini-helper-tooltip';
  tooltip.style.display = 'none';
  document.body.appendChild(tooltip);

  // Create Player UI
  playerUI = document.createElement('div');
  playerUI.id = 'gemini-tts-player';
  playerUI.style.display = 'none';
  playerUI.innerHTML = `
    <select id="gemini-tts-voice-select" title="Chuyển nhanh giọng đọc yêu thích" style="display: none;"></select>
    <button id="gemini-tts-playpause" title="Tạm dừng / Tiếp tục">⏸️</button>
    <button id="gemini-tts-stop" title="Dừng đọc">⏹️</button>
  `;
  document.body.appendChild(playerUI);

  const playerVoiceSelect = document.getElementById('gemini-tts-voice-select');
  playerVoiceSelect.addEventListener('mousedown', (e) => {
    e.stopPropagation();
  });
  playerVoiceSelect.addEventListener('change', (e) => {
    const newVoice = e.target.value;
    const restartWithVoice = () => {
      if (lastReadingTarget) {
        startReading(lastReadingTarget.range, lastReadingTarget.enableHighlight);
      }
    };
    if (hasExtensionStorage()) {
      chrome.storage.local.set({ ttsVoiceName: newVoice }, restartWithVoice);
    } else {
      restartWithVoice();
    }
  });
  
  document.getElementById('gemini-tts-playpause').addEventListener('mousedown', (e) => {
    e.preventDefault(); e.stopPropagation();
    if (window.speechSynthesis.paused) {
      window.speechSynthesis.resume();
      document.getElementById('gemini-tts-playpause').innerHTML = '⏸️';
    } else if (window.speechSynthesis.speaking) {
      window.speechSynthesis.pause();
      document.getElementById('gemini-tts-playpause').innerHTML = '▶️';
    }
  });

  document.getElementById('gemini-tts-stop').addEventListener('mousedown', (e) => {
    e.preventDefault(); e.stopPropagation();
    stopReading();
  });

  // Event: Read Selection Only
  speakerIconReadSelection.addEventListener('mousedown', (e) => {
    e.preventDefault(); e.stopPropagation();
    stopReading(); 
    const selection = window.getSelection();
    if (selection.rangeCount > 0) {
      const range = selection.getRangeAt(0);
      // Đọc nguyên vùng chọn, KHÔNG highlight từ để giữ nguyên selection cho user bôi đi bôi lại
      startReading(range, false); 
    }
    // Cố tình KHÔNG ẩn các icon đi để user có thể bấm nút loa nhiều lần liên tiếp
  });

  // Event: Read Full Page
  speakerIconReadFull.addEventListener('mousedown', (e) => {
    e.preventDefault(); e.stopPropagation();
    stopReading(); 
    const selection = window.getSelection();
    if (selection.rangeCount > 0) {
      const range = selection.getRangeAt(0);
      // Tạo range chạy tới cuối trang
      const endRange = document.createRange();
      endRange.selectNodeContents(document.body);
      endRange.setStart(range.startContainer, range.startOffset);
      startReading(endRange, true); // Bật highlight
    }
    hideAllIcons();
  });

  // Icon Click Event
  icon.addEventListener('mousedown', (e) => {
    e.preventDefault(); // Prevent losing selection
    e.stopPropagation();
    const selection = window.getSelection();
    const text = selection.toString().trim();
    
    if (text) {
      showTooltipLoading();
      try {
        chrome.runtime.sendMessage({ action: 'generateContent', text: text }, (response) => {
          if (chrome.runtime.lastError) {
             // Often occurs if extension was reloaded but page wasn't
             showTooltipContent(`<b>Lỗi kết nối:</b> ${chrome.runtime.lastError.message}.<br><br>Hãy thử reload (F5) lại trang web này.`);
          } else if (response && response.error) {
             showTooltipContent(`<b>Lỗi từ AI:</b> ${response.error}`);
          } else if (response && response.result) {
             showTooltipContent(response.result);
          } else {
             showTooltipContent('Lỗi không xác định.');
          }
        });
      } catch (e) {
        showTooltipContent(`Lỗi: Extension đã bị thay đổi. Vui lòng F5 lại trang.`);
      }
    }
  });
}

function hideAllIcons() {
  if (icon) icon.style.display = 'none';
  if (speakerIconReadSelection) speakerIconReadSelection.style.display = 'none';
  if (speakerIconReadFull) speakerIconReadFull.style.display = 'none';
}

// Show icon near the END of selection
function handleSelection(e) {
  const selection = window.getSelection();
  const text = selection.toString().trim();

  if (text.length > 0) {
    currentSelectionText = text; 
    const range = selection.getRangeAt(0);
    const rects = range.getClientRects();
    
    if (rects.length > 0) {
      const lastRect = rects[rects.length - 1]; 
      const scrollTop = window.pageYOffset || document.documentElement.scrollTop;
      const scrollLeft = window.pageXOffset || document.documentElement.scrollLeft;
      
      const baseTop = lastRect.bottom + scrollTop + 5;
      const baseLeft = lastRect.right + scrollLeft;

      // Position Translate Icon
      icon.style.top = `${baseTop}px`;
      icon.style.left = `${baseLeft}px`;
      icon.style.display = 'flex';

      // Position Speaker (Selection)
      speakerIconReadSelection.style.top = `${baseTop}px`;
      speakerIconReadSelection.style.left = `${baseLeft + 36}px`; 
      speakerIconReadSelection.style.display = 'flex';

      // Position Speaker (Full Page)
      speakerIconReadFull.style.top = `${baseTop}px`;
      speakerIconReadFull.style.left = `${baseLeft + 72}px`; 
      speakerIconReadFull.style.display = 'flex';
    }
  } else {
    hideAllIcons();
    currentSelectionText = "";
  }
}

// Show Tooltip in Loading State (centered via CSS)
function showTooltipLoading() {
  if (!tooltip) return;
  tooltip.style.top = '';
  tooltip.style.left = '';
  tooltip.className = 'gemini-tooltip-loading';
  tooltip.innerHTML = '<div class="spinner"></div> <span>Đang suy nghĩ...</span>';
  tooltip.style.display = 'block';
}

// Update Tooltip Content
function showTooltipContent(content) {
  if (!tooltip) return;
  tooltip.className = ''; // Remove loading class
  
  // Gemini trả về HTML theo prompt, ta render trực tiếp
  // Xóa các block markdown ```html dư thừa nếu Gemini trả lầm
  let formattedContent = content
      .replace(/```html/g, "")
      .replace(/```/g, "")
      .trim();

  tooltip.innerHTML = formattedContent;
}

// Text to Speech logic
const HIGHLIGHT_NAME = 'gemini-tts-active';
const highlightApiSupported =
  typeof CSS !== 'undefined' &&
  CSS.highlights &&
  typeof Highlight !== 'undefined';

let highlightSpans = [];
let availableVoices = []; // Cache dọc theo trang báo để đọc là lên luôn
let readingSessionId = 0;
let lastReadingTarget = null;

// Lấy danh sách giọng đọc xịn ngay từ lúc web vừa load xong
function loadVoices() {
  if (!window.speechSynthesis) return [];
  availableVoices = window.speechSynthesis.getVoices();
  return availableVoices;
}

if (window.speechSynthesis && window.speechSynthesis.addEventListener) {
  window.speechSynthesis.addEventListener('voiceschanged', loadVoices);
}
loadVoices();

function ensureVoicesLoaded(timeoutMs = 500) {
  const cached = loadVoices();
  if (cached.length > 0) {
    return Promise.resolve(cached);
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.speechSynthesis.removeEventListener('voiceschanged', onVoicesChanged);
      resolve(loadVoices());
    };
    const onVoicesChanged = () => {
      if (loadVoices().length > 0) {
        finish();
      }
    };

    window.speechSynthesis.addEventListener('voiceschanged', onVoicesChanged);
    setTimeout(finish, timeoutMs);
  });
}

function detectTargetLang(text, fallbackLang = 'en-US') {
  const hasVietnameseExclusive = /[ăâđêôơưàảãạằắẳẵặầấẩẫậèẻẽẹềếểễệìỉĩịòỏõọồốổỗộờớởỡợùủũụừứửữựỳýỷỹỵ]/i.test(text);
  if (hasVietnameseExclusive) {
    return 'vi-VN';
  }
  const diacriticMatches = text.match(/[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/gi);
  if (diacriticMatches && diacriticMatches.length >= 2) {
    return 'vi-VN';
  }
  if (/[a-zA-Z]/.test(text)) {
    return 'en-US';
  }
  return fallbackLang;
}

function pickBestVoice(voices, targetLang) {
  if (!Array.isArray(voices) || voices.length === 0) return null;

  const targetNormalized = targetLang.toLowerCase();
  const targetPrefix = targetNormalized.slice(0, 2);
  const normalizeLang = (lang) => String(lang || '').toLowerCase().replace('_', '-');
  const isNaturalOrOnline = (v) => /natural|online/i.test(v.name || '');
  const isNotMultilingual = (v) => !/multilingual|mehrsprachig|multilingue|multilíngue/i.test(v.name || '');

  return (
    voices.find((v) => normalizeLang(v.lang) === targetNormalized && isNaturalOrOnline(v) && isNotMultilingual(v)) ||
    voices.find((v) => normalizeLang(v.lang) === targetNormalized && isNaturalOrOnline(v)) ||
    voices.find((v) => normalizeLang(v.lang).startsWith(targetPrefix) && isNaturalOrOnline(v) && isNotMultilingual(v)) ||
    voices.find((v) => normalizeLang(v.lang).startsWith(targetPrefix) && isNaturalOrOnline(v)) ||
    voices.find((v) => normalizeLang(v.lang) === targetNormalized) ||
    voices.find((v) => normalizeLang(v.lang).startsWith(targetPrefix)) ||
    null
  );
}

function clearHighlights() {
  if (highlightApiSupported) {
    CSS.highlights.delete(HIGHLIGHT_NAME);
  }

  highlightSpans.forEach(({span}) => {
    if (span && span.parentNode) {
      const textNode = document.createTextNode(span.textContent || '');
      span.parentNode.replaceChild(textNode, span);
    }
  });
  highlightSpans = [];
}

function isReadableTextNode(node) {
  const parent = node.parentElement;
  if (!parent) return false;
  if (parent.closest('script, style, noscript, template, svg, [aria-hidden="true"]')) {
    return false;
  }
  const style = window.getComputedStyle(parent);
  if (style && (style.display === 'none' || style.visibility === 'hidden')) {
    return false;
  }
  return true;
}

function buildRangeTextIndex(rangeBase) {
  const segments = [];
  const treeWalker = document.createTreeWalker(
    rangeBase.commonAncestorContainer,
    NodeFilter.SHOW_TEXT,
    null
  );

  let node;
  let cursor = 0;

  while ((node = treeWalker.nextNode())) {
    if (!rangeBase.intersectsNode(node)) continue;
    if (!isReadableTextNode(node)) continue;

    const textLength = node.textContent.length;
    if (textLength === 0) continue;

    let startOffset = 0;
    let endOffset = textLength;

    if (node === rangeBase.startContainer) startOffset = rangeBase.startOffset;
    if (node === rangeBase.endContainer) endOffset = rangeBase.endOffset;
    if (rangeBase.startContainer === rangeBase.endContainer) {
      startOffset = rangeBase.startOffset;
      endOffset = rangeBase.endOffset;
    }

    if (endOffset <= startOffset) continue;

    const length = endOffset - startOffset;
    segments.push({
      node,
      nodeStart: startOffset,
      length,
      globalStart: cursor
    });
    cursor += length;
  }

  return { segments, total: cursor };
}

function extractTextFromIndex(textIndex) {
  if (!textIndex || !textIndex.segments) return '';
  return textIndex.segments
    .map((seg) => seg.node.textContent.slice(seg.nodeStart, seg.nodeStart + seg.length))
    .join('');
}

function rangeFromOffsets(startIndex, length, textIndex) {
  if (!textIndex || !textIndex.segments || length <= 0) return null;

  const endIndex = startIndex + length;
  let startNode = null;
  let startOffset = 0;
  let endNode = null;
  let endOffset = 0;

  for (const seg of textIndex.segments) {
    const segStart = seg.globalStart;
    const segEnd = seg.globalStart + seg.length;

    if (!startNode && startIndex >= segStart && startIndex < segEnd) {
      startNode = seg.node;
      startOffset = seg.nodeStart + (startIndex - segStart);
    }

    if (startNode && endIndex <= segEnd) {
      endNode = seg.node;
      endOffset = seg.nodeStart + (endIndex - segStart);
      break;
    }
  }

  if (!startNode || !endNode) return null;

  const range = document.createRange();
  range.setStart(startNode, startOffset);
  range.setEnd(endNode, endOffset);
  return range;
}

function applyHighlightRange(range, state) {
  if (!range) return;

  if (highlightApiSupported) {
    const highlight = new Highlight();
    highlight.add(range);
    CSS.highlights.set(HIGHLIGHT_NAME, highlight);
    return;
  }

  if (state.lastSpan && state.lastSpan.parentNode) {
    const textNode = document.createTextNode(state.lastSpan.textContent || '');
    state.lastSpan.parentNode.replaceChild(textNode, state.lastSpan);
  }

  const span = document.createElement('span');
  span.className = 'gemini-tts-highlight';
  const contents = range.extractContents();
  span.appendChild(contents);
  range.insertNode(span);
  highlightSpans.push({ span });
  state.lastSpan = span;
}

function stopReading() {
  readingSessionId += 1;
  window.speechSynthesis.cancel();
  activeUtterances = [];
  clearHighlights();
  if (playerUI) playerUI.style.display = 'none';
}

function normalizeTextForSpeech(text) {
  if (!text) return '';

  return text
    // Bỏ protocol URL để không đọc từng ký tự "https colon slash slash"
    .replace(/\bhttps?:\/\/(?:www\.)?/gi, '')
    // Bỏ ký hiệu bullet đầu dòng (-, *, •, ▪, ◦)
    .replace(/^\s*[-*•▪◦]+\s+/gm, '')
    // Gạch ngang tách ý (có khoảng trắng) -> dấu phẩy tạo nhịp nghỉ tự nhiên
    .replace(/\s+[-–—]+\s+/g, ', ')
    // En-dash / Em-dash dính liền chữ -> dấu phẩy
    .replace(/[–—]+/g, ', ')
    // Dấu gạch nối giữa hai chữ (step-by-step, well-known) -> khoảng trắng (giữ số âm như -5)
    .replace(/(?<=\p{L})-(?=\p{L})/gu, ' ')
    // Dấu / không nằm giữa hai chữ số (UI/UX, and/or, A / B) -> dấu phẩy nghỉ nhẹ
    .replace(/(?<!\d)\s*\/\s*(?!\d)/g, ', ')
    // Dấu ngoặc -> ngắt nhịp nhẹ như giải thích thêm
    .replace(/[()[\]{}]/g, ', ')
    // Bỏ ký tự markdown / trang trí hay bị đọc thành tiếng
    .replace(/[*_`~#|<>]/g, ' ')
    // Dấu ba chấm -> dấu chấm nghỉ
    .replace(/\.{3,}|…/g, '.')
    // Dọn dấu phẩy/khoảng trắng lặp
    .replace(/,\s*,+/g, ',')
    .replace(/([.!?;:])\s*,+/g, '$1')
    .replace(/^\s*,\s*|\s*,\s*$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function stripEdgePunctuation(word) {
  return String(word || '').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
}

function buildSpeechChunks(rangeText, maxChunkLength = 220, langMode = 'auto') {
  const sentences = rangeText.split(/(?<=[.!?\n])\s+/).filter((c) => c.trim().length > 0);
  const chunks = [];
  let buffer = '';
  let bufferLang = null;

  sentences.forEach((sentence) => {
    const trimmed = sentence.trim();
    if (!trimmed) return;

    const sentenceLang =
      langMode === 'en-US' || langMode === 'vi-VN' || langMode === 'ko-KR'
        ? langMode
        : detectTargetLang(trimmed, bufferLang || 'en-US');
    const sameLang = bufferLang === null || bufferLang === sentenceLang;
    const separator = !buffer
      ? ''
      : /[.!?…,;:]$/.test(buffer)
        ? ' '
        : '. ';
    const candidate = buffer ? `${buffer}${separator}${trimmed}` : trimmed;

    if (sameLang && candidate.length <= maxChunkLength) {
      buffer = candidate;
      bufferLang = sentenceLang;
    } else {
      if (buffer) {
        chunks.push({ text: buffer, lang: bufferLang });
      }
      buffer = trimmed;
      bufferLang = sentenceLang;
    }
  });

  if (buffer) {
    chunks.push({ text: buffer, lang: bufferLang });
  }

  return chunks;
}

function updatePlayerVoiceSelect(favoriteVoices, currentVoiceName) {
  const select = document.getElementById('gemini-tts-voice-select');
  if (!select) return;

  if (!Array.isArray(favoriteVoices) || favoriteVoices.length === 0) {
    select.style.display = 'none';
    return;
  }

  select.innerHTML = '<option value="auto">Tự động</option>';
  favoriteVoices.forEach((fav) => {
    const option = document.createElement('option');
    option.value = fav.name;
    const shortName = String(fav.name || '')
      .replace(/^Microsoft\s+/i, '')
      .replace(/\s*Online\s*\(Natural\)\s*-\s*/i, ' · ')
      .trim();
    option.textContent = fav.lang ? `${shortName} (${fav.lang})` : shortName;
    select.appendChild(option);
  });

  if ([...select.options].some((o) => o.value === currentVoiceName)) {
    select.value = currentVoiceName;
  } else {
    select.value = 'auto';
  }
  select.style.display = 'inline-block';
}

function hasExtensionStorage() {
  return (
    typeof chrome !== 'undefined' &&
    Boolean(chrome.runtime && chrome.runtime.id) &&
    Boolean(chrome.storage && chrome.storage.local)
  );
}

function getReadingSettings(callback) {
  const defaults = {
    ttsRate: 1.0,
    ttsLangMode: 'auto',
    ttsVoiceName: 'auto',
    favoriteVoices: []
  };

  if (!hasExtensionStorage()) {
    callback(defaults);
    return;
  }

  try {
    chrome.storage.local.get(
      ['ttsRate', 'ttsLangMode', 'ttsVoiceName', 'favoriteVoices'],
      (res) => callback(res || defaults)
    );
  } catch (err) {
    callback(defaults);
  }
}

function startReading(rangeBase, enableHighlight = true) {
  lastReadingTarget = { range: rangeBase, enableHighlight };
  getReadingSettings(async (res) => {
    const rate = parseFloat(res.ttsRate) || 1.0;
    const langMode = res.ttsLangMode || 'auto';
    const preferredVoiceName = res.ttsVoiceName || 'auto';
    const favoriteVoices = Array.isArray(res.favoriteVoices) ? res.favoriteVoices : [];

    stopReading();
    const sessionId = readingSessionId;

    const textIndex = buildRangeTextIndex(rangeBase);
    const rangeText = extractTextFromIndex(textIndex) || rangeBase.toString();
    if (!rangeText.trim()) return;

    const voices = await ensureVoicesLoaded();
    if (sessionId !== readingSessionId) return;

    const validChunks = buildSpeechChunks(rangeText, 220, langMode);
    if (validChunks.length === 0) return;

    if (playerUI) {
      playerUI.style.display = 'flex';
      document.getElementById('gemini-tts-playpause').innerHTML = '⏸️';
      updatePlayerVoiceSelect(favoriteVoices, preferredVoiceName);
    }

    const highlightState = {
      lastSpan: null,
      searchIndex: 0,
      textLower: rangeText.toLowerCase(),
      textIndex: highlightApiSupported ? textIndex : null
    };

    const speakChunk = (index) => {
      if (sessionId !== readingSessionId) return;
      if (index >= validChunks.length) {
        stopReading();
        return;
      }

      const { text: rawChunk, lang: targetLang } = validChunks[index];
      const chunk = normalizeTextForSpeech(rawChunk) || rawChunk;
      const u = new SpeechSynthesisUtterance(chunk);
      const exactVoice =
        preferredVoiceName && preferredVoiceName !== 'auto'
          ? voices.find((v) => v.name === preferredVoiceName)
          : null;
      const bestVoice = exactVoice || pickBestVoice(voices, targetLang);

      u.lang = bestVoice ? bestVoice.lang : targetLang;
      u.rate = rate;
      if (bestVoice) {
        u.voice = bestVoice;
      }

      if (enableHighlight) {
        let lastWordHighlighted = null;

        u.onboundary = (event) => {
          if (sessionId !== readingSessionId || event.name !== 'word') return;

          const wordStart = event.charIndex;
          let wordLength = event.charLength;

          if (!wordLength || wordLength === 0) {
            const remainingText = chunk.substring(wordStart);
            const match = remainingText.match(/^\S+/);
            if (match) wordLength = match[0].length;
            else wordLength = 1;
          }

          const rawWord = chunk.substring(wordStart, wordStart + wordLength).trim();
          const word = stripEdgePunctuation(rawWord);

          // Skip nếu từ rỗng hoặc từ này đã highlight
          if (word.length === 0 || word === lastWordHighlighted) return;
          lastWordHighlighted = word;

          const wordLower = word.toLowerCase();
          const matchIndex = highlightState.textLower.indexOf(wordLower, highlightState.searchIndex);

          if (matchIndex === -1) return;
          highlightState.searchIndex = matchIndex + wordLower.length;

          const activeTextIndex = highlightApiSupported
            ? highlightState.textIndex
            : buildRangeTextIndex(rangeBase);

          const matchRange = rangeFromOffsets(matchIndex, word.length, activeTextIndex);
          applyHighlightRange(matchRange, highlightState);
        };
      }

      u.onend = () => {
        speakChunk(index + 1);
      };

      u.onerror = () => {
        speakChunk(index + 1);
      };

      activeUtterances = [u];
      window.speechSynthesis.speak(u);
    };

    speakChunk(0);
  });
}

// Event Listeners
document.addEventListener('DOMContentLoaded', createElements);
// In case DOMContentLoaded already fired
if (document.body) createElements();

document.addEventListener('mouseup', (e) => {
  // Delay slightly to let selection settle
  setTimeout(() => handleSelection(e), 10);
});

// Hide click outside
document.addEventListener('mousedown', (e) => {
  const isClickOnIcons = (e.target === icon) || 
                         (e.target === speakerIconReadSelection) || 
                         (e.target === speakerIconReadFull);

  if (tooltip && tooltip.style.display === 'block') {
    if (!tooltip.contains(e.target) && !isClickOnIcons && (!playerUI || !playerUI.contains(e.target))) {
      tooltip.style.display = 'none';
      stopReading(); 
    }
  }
  
  if (!isClickOnIcons && (!playerUI || !playerUI.contains(e.target))) {
     setTimeout(() => {
        if (window.getSelection().toString().trim().length === 0) {
            hideAllIcons();
        }
     }, 100);
  }
});

// Close tooltip on Escape key
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && tooltip && tooltip.style.display === 'block') {
    tooltip.style.display = 'none';
  }
});
