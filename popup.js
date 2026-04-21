// popup.js - 팝업 메인 로직

let currentVideoData = null;
let currentResult = null;

const views = {
  apiSetup: document.getElementById('apiSetupView'),
  settings: document.getElementById('settingsView'),
  notYoutube: document.getElementById('notYoutubeView'),
  ready: document.getElementById('readyView'),
  loading: document.getElementById('loadingView'),
  result: document.getElementById('resultView'),
  error: document.getElementById('errorView'),
};

function showView(name) {
  Object.values(views).forEach(v => v.classList.add('hidden'));
  views[name].classList.remove('hidden');
}

// 초기화
async function init() {
  const { apiKey, copyFormat } = await chrome.storage.local.get(['apiKey', 'copyFormat']);

  if (!apiKey) {
    showView('apiSetup');
    return;
  }

  // 현재 탭 확인
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const isYouTube = tab.url?.includes('youtube.com/watch');

  if (!isYouTube) {
    showView('notYoutube');
    return;
  }

  // 영상 데이터 가져오기
  try {
    showView('loading');
    setLoadingText('영상 정보 가져오는 중...');

    const response = await chrome.tabs.sendMessage(tab.id, { action: 'getVideoData' });

    if (response?.error) {
      showError(response.error);
      return;
    }

    currentVideoData = response;
    renderReadyView(response);
    showView('ready');

  } catch (err) {
    // content script가 아직 로드 안됐을 경우
    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['content.js']
      });
      const response2 = await chrome.tabs.sendMessage(tab.id, { action: 'getVideoData' });
      currentVideoData = response2;
      renderReadyView(response2);
      showView('ready');
    } catch (e) {
      showError('페이지를 새로고침 후 다시 시도해주세요.');
    }
  }
}

function renderReadyView(data) {
  const box = document.getElementById('videoInfoBox');
  box.innerHTML = `
    <div class="video-title">${escHtml(data.title)}</div>
    <div class="video-meta">
      <span class="meta-badge channel">📺 ${escHtml(data.channel)}</span>
      ${data.duration ? `<span class="meta-badge">⏱ ${data.duration}</span>` : ''}
      <span class="meta-badge ${data.transcript ? 'transcript-yes' : 'transcript-no'}">
        ${data.transcript ? '✓ 자막 있음' : '자막 없음'}
      </span>
    </div>
  `;
}

function renderResultView(data, result) {
  // 비디오 정보
  const infoBox = document.getElementById('resultVideoInfo');
  infoBox.innerHTML = `
    <div class="video-title">${escHtml(data.title)}</div>
    <div class="video-meta">
      <span class="meta-badge channel">📺 ${escHtml(data.channel)}</span>
      ${data.duration ? `<span class="meta-badge">⏱ ${data.duration}</span>` : ''}
      <span class="meta-badge ${result.hasTranscript ? 'transcript-yes' : 'transcript-no'}">
        ${result.hasTranscript ? '✓ 자막 기반' : '제목 기반 추정'}
      </span>
    </div>
  `;

  // 요약
  document.getElementById('summaryText').textContent = result.summary;

  // 핵심 포인트
  const kpList = document.getElementById('keypointsList');
  kpList.innerHTML = (result.keyPoints || []).map(p => `
    <div class="keypoint">
      <div class="keypoint-dot"></div>
      <span>${escHtml(p)}</span>
    </div>
  `).join('');

  // 태그
  const tagsList = document.getElementById('tagsList');
  tagsList.innerHTML = (result.tags || []).map(t => `
    <span class="tag">#${escHtml(t)}</span>
  `).join('');
}

function setLoadingText(text) {
  document.getElementById('loadingText').textContent = text;
}

function showError(msg) {
  document.getElementById('errorText').textContent = msg;
  showView('error');
}

function escHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// 마크다운/텍스트 복사 포맷 생성
async function buildCopyText(format) {
  const data = currentVideoData;
  const r = currentResult;
  const now = new Date().toISOString().slice(0, 10);

  if (format === 'obsidian') {
    return `---
title: "${data.title.replace(/"/g, "'")}"
channel: ${data.channel}
url: ${data.url}
date: ${now}
tags: [youtube, ${(r.tags || []).map(t => t.replace(/\s/g, '-')).join(', ')}]
category: ${r.category || ''}
---

# ${data.title}

> [!INFO] 영상 정보
> - **채널**: ${data.channel}
> - **링크**: ${data.url}
> - **길이**: ${data.duration || '-'}

## 요약

${r.summary}

${r.body ? r.body.replace(/\\n/g, '\n') + '\n' : ''}
## 핵심 포인트

${(r.keyPoints || []).map(p => `- ${p}`).join('\n')}

## 태그

${(r.tags || []).map(t => `#${t}`).join(' ')}
`;
  }

  if (format === 'notion') {
    return `# ${data.title}

**채널**: ${data.channel}
**링크**: ${data.url}
**날짜**: ${now}
**카테고리**: ${r.category || '-'}

---

## 📝 요약
${r.summary}

${r.body ? r.body.replace(/\\n/g, '\n') + '\n' : ''}
## 🎯 핵심 포인트
${(r.keyPoints || []).map(p => `• ${p}`).join('\n')}

## 🏷 태그
${(r.tags || []).map(t => `#${t}`).join(' ')}
`;
  }

  // plain
  return `제목: ${data.title}
채널: ${data.channel}
링크: ${data.url}
날짜: ${now}

요약:
${r.summary}

핵심 포인트:
${(r.keyPoints || []).map((p, i) => `${i + 1}. ${p}`).join('\n')}

태그: ${(r.tags || []).map(t => `#${t}`).join(' ')}`;
}

// ——— 이벤트 핸들러 ———

// API 키 저장
document.getElementById('saveApiKeyBtn').addEventListener('click', async () => {
  const key = document.getElementById('apiKeyInput').value.trim();
  if (!key) return;
  await chrome.storage.local.set({ apiKey: key, copyFormat: 'obsidian' });
  init();
});

// 설정 토글
document.getElementById('settingsToggle').addEventListener('click', async () => {
  const { apiKey, copyFormat } = await chrome.storage.local.get(['apiKey', 'copyFormat']);
  document.getElementById('apiKeyEdit').value = apiKey || '';
  document.getElementById('copyFormat').value = copyFormat || 'obsidian';
  showView('settings');
});

// 설정 저장
document.getElementById('saveSettingsBtn').addEventListener('click', async () => {
  const key = document.getElementById('apiKeyEdit').value.trim();
  const fmt = document.getElementById('copyFormat').value;
  await chrome.storage.local.set({ apiKey: key, copyFormat: fmt });
  init();
});

// 돌아가기
document.getElementById('backBtn').addEventListener('click', () => {
  showView('ready');
});

// 요약 실행
document.getElementById('summarizeBtn').addEventListener('click', async () => {
  const { apiKey } = await chrome.storage.local.get('apiKey');
  if (!apiKey) { showView('apiSetup'); return; }

  showView('loading');
  setLoadingText('Gemini에게 요약 요청 중...');

  chrome.runtime.sendMessage(
    { action: 'summarize', data: currentVideoData, apiKey },
    async (response) => {
      if (response?.success) {
        currentResult = response.result;
        renderResultView(currentVideoData, response.result);
        showView('result');
      } else {
        showError(response?.error || '요약 중 오류가 발생했습니다.');
      }
    }
  );
});

// 복사 버튼
document.getElementById('copyMarkdownBtn').addEventListener('click', async () => {
  const { copyFormat } = await chrome.storage.local.get('copyFormat');
  const text = await buildCopyText(copyFormat || 'obsidian');
  
  await navigator.clipboard.writeText(text);
  
  const btn = document.getElementById('copyMarkdownBtn');
  btn.textContent = '✓ 복사됨!';
  btn.classList.add('copied');
  setTimeout(() => {
    btn.textContent = '📋 복사';
    btn.classList.remove('copied');
  }, 2000);
});

// 다시 요약
document.getElementById('retryBtn').addEventListener('click', () => {
  showView('ready');
});

// 에러 재시도
document.getElementById('errorRetryBtn').addEventListener('click', () => {
  init();
});

// 실행
init();
