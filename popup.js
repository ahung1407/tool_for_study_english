document.addEventListener('DOMContentLoaded', () => {
  const apiKeyInput = document.getElementById('apiKey');
  const ttsRateInput = document.getElementById('ttsRate');
  const ttsLangModeSelect = document.getElementById('ttsLangMode');
  const voiceSearchInput = document.getElementById('voiceSearchInput');
  const ttsVoiceNameSelect = document.getElementById('ttsVoiceName');
  const addFavoriteVoiceBtn = document.getElementById('addFavoriteVoiceBtn');
  const favoriteVoicesList = document.getElementById('favoriteVoicesList');
  const rateValue = document.getElementById('rateValue');
  const saveBtn = document.getElementById('saveBtn');
  const status = document.getElementById('status');

  let savedVoiceName = 'auto';
  let favoriteVoices = [];
  let cachedVoices = [];

  function showStatus(message, type = 'success', duration = 2500) {
    status.textContent = message;
    status.className = type;
    if (duration > 0) {
      setTimeout(() => {
        if (status.textContent === message) {
          status.textContent = '';
          status.className = '';
        }
      }, duration);
    }
  }

  function formatShortVoiceLabel(name, lang) {
    const shortName = String(name || '')
      .replace(/^Microsoft\s+/i, '')
      .replace(/\s*Online\s*\(Natural\)\s*-\s*/i, ' · ')
      .trim();
    return lang ? `${shortName} (${lang})` : shortName;
  }

  function renderFavoriteVoices() {
    if (!favoriteVoicesList) return;
    favoriteVoicesList.innerHTML = '';

    if (favoriteVoices.length === 0) return;

    const currentVoice = ttsVoiceNameSelect ? ttsVoiceNameSelect.value : savedVoiceName;

    favoriteVoices.forEach((fav) => {
      const chip = document.createElement('div');
      chip.className = `fav-chip${currentVoice === fav.name ? ' active' : ''}`;
      chip.title = `${fav.name} (${fav.lang || ''})`;

      const label = document.createElement('span');
      label.className = 'fav-chip-label';
      label.textContent = `⭐ ${formatShortVoiceLabel(fav.name, fav.lang)}`;

      const removeBtn = document.createElement('span');
      removeBtn.className = 'fav-chip-remove';
      removeBtn.textContent = '×';
      removeBtn.title = 'Xóa khỏi yêu thích';

      chip.addEventListener('click', (e) => {
        if (e.target === removeBtn) return;
        savedVoiceName = fav.name;
        if (ttsVoiceNameSelect && [...ttsVoiceNameSelect.options].some((o) => o.value === fav.name)) {
          ttsVoiceNameSelect.value = fav.name;
        }
        chrome.storage.local.set({ ttsVoiceName: fav.name }, () => {
          renderFavoriteVoices();
          showStatus(`Đã chọn: ${formatShortVoiceLabel(fav.name, fav.lang)}`);
        });
      });

      removeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        favoriteVoices = favoriteVoices.filter((v) => v.name !== fav.name);
        chrome.storage.local.set({ favoriteVoices }, () => {
          renderFavoriteVoices();
        });
      });

      chip.appendChild(label);
      chip.appendChild(removeBtn);
      favoriteVoicesList.appendChild(chip);
    });
  }

  function populateVoiceList() {
    if (!window.speechSynthesis || !ttsVoiceNameSelect) return;
    const voices = window.speechSynthesis.getVoices();
    if (!voices || voices.length === 0) return;
    cachedVoices = voices;

    const query = voiceSearchInput ? voiceSearchInput.value.trim().toLowerCase() : '';
    const currentValue = ttsVoiceNameSelect.value && ttsVoiceNameSelect.value !== 'auto'
      ? ttsVoiceNameSelect.value
      : savedVoiceName || 'auto';

    ttsVoiceNameSelect.innerHTML = '';

    if (!query) {
      const autoOption = document.createElement('option');
      autoOption.value = 'auto';
      autoOption.textContent = 'Tự động chọn giọng hay nhất';
      ttsVoiceNameSelect.appendChild(autoOption);
    }

    const sorted = [...voices].sort((a, b) => {
      const aNat = /natural|online/i.test(a.name) ? 0 : 1;
      const bNat = /natural|online/i.test(b.name) ? 0 : 1;
      if (aNat !== bNat) return aNat - bNat;
      return `${a.lang} ${a.name}`.localeCompare(`${b.lang} ${b.name}`);
    });

    const filtered = query
      ? sorted.filter((v) => `${v.name} ${v.lang}`.toLowerCase().includes(query))
      : sorted;

    if (filtered.length === 0) {
      const emptyOption = document.createElement('option');
      emptyOption.value = 'auto';
      emptyOption.textContent = 'Không tìm thấy giọng phù hợp';
      ttsVoiceNameSelect.appendChild(emptyOption);
    } else {
      filtered.forEach((voice) => {
        const option = document.createElement('option');
        option.value = voice.name;
        option.textContent = `${voice.name} (${voice.lang})`;
        ttsVoiceNameSelect.appendChild(option);
      });
    }

    if (!query && [...ttsVoiceNameSelect.options].some((o) => o.value === currentValue)) {
      ttsVoiceNameSelect.value = currentValue;
    } else if (query && [...ttsVoiceNameSelect.options].some((o) => o.value === savedVoiceName)) {
      ttsVoiceNameSelect.value = savedVoiceName;
    }
    renderFavoriteVoices();
  }

  if (window.speechSynthesis && window.speechSynthesis.addEventListener) {
    window.speechSynthesis.addEventListener('voiceschanged', populateVoiceList);
  }
  populateVoiceList();

  // Load existing key and settings
  chrome.storage.local.get(['geminiApiKey', 'ttsRate', 'ttsLangMode', 'ttsVoiceName', 'favoriteVoices'], (result) => {
    if (result.geminiApiKey) {
      apiKeyInput.value = result.geminiApiKey;
    }
    if (result.ttsRate) {
      ttsRateInput.value = result.ttsRate;
      rateValue.textContent = result.ttsRate;
    }
    if (result.ttsLangMode) {
      ttsLangModeSelect.value = result.ttsLangMode;
    }
    if (Array.isArray(result.favoriteVoices)) {
      favoriteVoices = result.favoriteVoices;
    }
    if (result.ttsVoiceName) {
      savedVoiceName = result.ttsVoiceName;
      populateVoiceList();
    }
    renderFavoriteVoices();
  });

  if (voiceSearchInput) {
    voiceSearchInput.addEventListener('input', populateVoiceList);
  }

  if (ttsVoiceNameSelect) {
    ttsVoiceNameSelect.addEventListener('change', () => {
      savedVoiceName = ttsVoiceNameSelect.value;
      renderFavoriteVoices();
    });
  }

  if (addFavoriteVoiceBtn) {
    addFavoriteVoiceBtn.addEventListener('click', () => {
      const selectedName = ttsVoiceNameSelect ? ttsVoiceNameSelect.value : 'auto';
      if (!selectedName || selectedName === 'auto') {
        showStatus('Hãy chọn một giọng cụ thể trước khi lưu yêu thích.', 'error');
        return;
      }

      if (favoriteVoices.some((v) => v.name === selectedName)) {
        showStatus('Giọng này đã có trong danh sách yêu thích.');
        return;
      }

      const matched = cachedVoices.find((v) => v.name === selectedName);
      favoriteVoices.push({
        name: selectedName,
        lang: matched ? matched.lang : ''
      });

      chrome.storage.local.set({ favoriteVoices, ttsVoiceName: selectedName }, () => {
        savedVoiceName = selectedName;
        renderFavoriteVoices();
        showStatus('Đã lưu vào giọng yêu thích!');
      });
    });
  }

  // Update label on slide
  ttsRateInput.addEventListener('input', () => {
    rateValue.textContent = ttsRateInput.value;
  });

  saveBtn.addEventListener('click', () => {
    const key = apiKeyInput.value.trim();
    const rate = parseFloat(ttsRateInput.value);
    const ttsLangMode = ttsLangModeSelect.value;
    const ttsVoiceName = ttsVoiceNameSelect ? ttsVoiceNameSelect.value : 'auto';

    if (!key) {
      showStatus('Vui lòng nhập API Key.', 'error');
      return;
    }

    chrome.storage.local.set({ geminiApiKey: key, ttsRate: rate, ttsLangMode, ttsVoiceName }, () => {
      showStatus('Đã lưu thành công!', 'success', 3000);
    });
  });
});
