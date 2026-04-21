// background.js - Gemini API 호출 처리

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'summarize') {
    summarizeWithGemini(request.data, request.apiKey)
      .then(result => sendResponse({ success: true, result }))
      .catch(err => sendResponse({ success: false, error: err.message }));
    return true;
  }
});

async function summarizeWithGemini(videoData, apiKey) {
  const { title, channel, url, transcript, duration } = videoData;

  const hasTranscript = transcript && transcript.length > 50;

  const prompt = hasTranscript
    ? `아래는 유튜브 영상의 자막입니다. 한국어로 상세하게 분석하여 JSON으로만 응답해주세요.

영상 정보:
- 제목: ${title}
- 채널: ${channel}
- 길이: ${duration}

자막 내용:
${transcript.slice(0, 12000)}

---
JSON 형식 (코드블록 없이 JSON만):
{
  "summary": "2~3문장 한줄 요약",
  "body": "영상 내용을 마크다운으로 상세 정리. 내용에 맞게 섹션(##)을 나누고, 필요하면 표(|col|col|), 코드블록, 인용(>)을 활용. 최소 300자 이상. 줄바꿈은 \\n으로.",
  "keyPoints": ["핵심 포인트 1", "핵심 포인트 2", "핵심 포인트 3", "핵심 포인트 4", "핵심 포인트 5"],
  "tags": ["태그1", "태그2", "태그3", "태그4", "태그5"],
  "category": "기술/교육/엔터테인먼트/뉴스/기타 중 하나"
}`
    : `유튜브 영상 제목과 채널명만으로 내용을 추정해서 JSON으로만 응답해주세요.

영상 정보:
- 제목: ${title}
- 채널: ${channel}
- 링크: ${url}

---
JSON 형식 (코드블록 없이 JSON만):
{
  "summary": "제목 기반 추정 요약 (자막 없음)",
  "body": "제목 기반으로 추정되는 내용을 마크다운으로 정리. 줄바꿈은 \\n으로.",
  "keyPoints": ["추정 포인트 1", "추정 포인트 2"],
  "tags": ["태그1", "태그2"],
  "category": "기술/교육/엔터테인먼트/뉴스/기타 중 하나"
}`;

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.3,
          maxOutputTokens: 4096,
          thinkingConfig: {
            thinkingBudget: 0
          }
        }
      })
    }
  );

  if (!response.ok) {
    const err = await response.json();
    throw new Error(err.error?.message || `API 오류: ${response.status}`);
  }

  const data = await response.json();
  console.log('[DEBUG] full response:', JSON.stringify(data, null, 2));
  const parts = data.candidates?.[0]?.content?.parts || [];
  console.log('[DEBUG] parts count:', parts.length, parts.map(p => ({ thought: p.thought, textLen: p.text?.length })));
  const rawText = (parts.find(p => !p.thought && p.text) || parts[0])?.text || '';
  console.log('[DEBUG] rawText:', rawText);

  // 마크다운 코드블록 제거 후 JSON 파싱
  const cleaned = rawText.replace(/```json\s*/g, '').replace(/```\s*/g, '').trim();
  const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
  if (!jsonMatch) throw new Error('응답 파싱 실패');
  
  return {
    ...JSON.parse(jsonMatch[0]),
    hasTranscript
  };
}
