// content.js - YouTube 페이지에서 자막 및 메타데이터 추출

async function getVideoData() {
  const url = window.location.href;
  const videoId = new URLSearchParams(new URL(url).search).get('v');
  
  if (!videoId) {
    return { error: '유튜브 영상 페이지가 아닙니다.' };
  }

  // 제목 추출
  const titleEl = document.querySelector('h1.ytd-watch-metadata yt-formatted-string') 
    || document.querySelector('h1.title') 
    || document.querySelector('yt-formatted-string.ytd-watch-metadata');
  const title = titleEl?.textContent?.trim() || document.title.replace(' - YouTube', '').trim();

  // 채널명 추출 (watch-metadata 범위 안에서만)
  const metaEl = document.querySelector('ytd-watch-metadata');
  const channelEl = metaEl?.querySelector('#channel-name a')
    || metaEl?.querySelector('ytd-channel-name a')
    || document.querySelector('ytd-watch-metadata #channel-name a');
  const channel = channelEl?.textContent?.trim() || '알 수 없음';

  // 영상 길이
  const durationEl = document.querySelector('.ytp-time-duration');
  const duration = durationEl?.textContent?.trim() || '';

  // 자막 데이터 가져오기 (ytInitialPlayerResponse에서)
  let transcript = '';
  try {
    transcript = await fetchTranscript(videoId);
  } catch (e) {
    transcript = '';
  }

  return { videoId, url, title, channel, duration, transcript };
}

async function fetchTranscript(videoId) {
  // YouTube 내부 API를 통해 자막 데이터 가져오기
  const playerResponse = await fetch(`https://www.youtube.com/watch?v=${videoId}`, {
    headers: { 'Accept-Language': 'ko-KR,ko;q=0.9,en;q=0.8' }
  });
  const html = await playerResponse.text();

  // ytInitialPlayerResponse 파싱
  const match = html.match(/ytInitialPlayerResponse\s*=\s*({.+?})\s*;/);
  if (!match) throw new Error('player response not found');

  const playerData = JSON.parse(match[1]);
  const captions = playerData?.captions?.playerCaptionsTracklistRenderer?.captionTracks;
  
  if (!captions || captions.length === 0) throw new Error('자막 없음');

  // 한국어 자막 우선, 없으면 영어, 없으면 첫 번째
  const track = captions.find(c => c.languageCode === 'ko')
    || captions.find(c => c.languageCode === 'en')
    || captions[0];

  const captionUrl = track.baseUrl + '&fmt=json3';
  const captionRes = await fetch(captionUrl);
  const captionData = await captionRes.json();

  const lines = captionData.events
    ?.filter(e => e.segs)
    ?.map(e => e.segs.map(s => s.utf8).join('').replace(/\n/g, ' '))
    ?.join(' ') || '';

  return lines.trim();
}

// content script에서 메시지 리스너
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'getVideoData') {
    getVideoData().then(data => sendResponse(data));
    return true; // 비동기 응답
  }
});
