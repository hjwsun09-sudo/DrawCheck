// mdc-flow.js — 파일 SHA-256 해시 기반 검증 + 브래킷 예제 결과 표시
// 변경 포인트:
//  - Tesseract.js OCR 제거
//  - 파일 SHA-256 해시로 기준도면.jpg / 정상도면.png / 오류도면.png 구분
//  - 기준 도면 미등록·미등록 파일 → 실행 불가 메시지 + 이전 결과 제거
//  - 오류도면.png → '평면도에서 수정할 곳 3개' + ①②③ 마커 오버레이
//  - 정상도면.png → '평면도 검토 항목 3개 일치' + ①②③ 마커 오버레이
//
// 의존: compare.js(compare, errorCards 전역), dom-utils.js($, formatSize, escapeHtml, state)

// ---------- SHA-256 해시 계산 (Web Crypto) ----------
async function calcFileHash(file) {
  try {
    const buf = await file.arrayBuffer();
    const hashBuf = await crypto.subtle.digest("SHA-256", buf);
    const bytes = new Uint8Array(hashBuf);
    let hex = "";
    for (let i = 0; i < bytes.length; i++) {
      hex += bytes[i].toString(16).padStart(2, "0");
    }
    return hex;
  } catch (e) {
    return null;
  }
}

// ---------- 해시 상수 ----------
const HASH_BASELINE = "3d36eec5b6b3d3cf72ccd8f98626249cb18fab882c641c6dc1caf7e0b12d6be5";
const HASH_ERROR    = "dfb33950ec90bf56d2906f29e16010f6ed5d7f8ad9aadb18f48b8761d493a4b1";
const HASH_NORMAL   = "6f7438f7ae32fd2c46110e9720a3e5a8830c9e8ed25a75a206c9ff5cd0672d7b";

// ---------- 마커 위치 (이미지 폭·높이 대비 상대 %, 분석 기준) ----------
// 오류도면.png: ① 오른쪽 아래 구멍(D20), ② 왼쪽 세로 중심 간격 치수(60),
//               ③ 아래쪽 오목한 곡선(R20)
const MARKERS_ERROR = [
  { num: "①", left: 77, top: 79, normal: false },
  { num: "②", left: 8, top: 56, normal: false },
  { num: "③", left: 55, top: 68, normal: false },
];
const MARKERS_NORMAL = [];

// ---------- 확장 state ----------
state.baselineValid  = false;
state.captureValid   = false;
state.baselineFile   = null;
state.captureFile    = null;

// ---------- 기준 도면 업로드 ----------
let drawingReqId = 0;

async function handleDrawingUpload(file) {
  const reqId = ++drawingReqId;

  // 이전 기준 도면·결과 모두 초기화 (다른 파일/재업로드 시)
  clearBaselineState();
  state.baselineFile = file || null;
  if (!file) { updateSettingsStatus(); return; }
  renderDrawingPreview(file);
  statusEl.textContent = "파일 확인 중…";

  // SHA-256 검증
  const hash = await calcFileHash(file);
  if (reqId !== drawingReqId) return;

  if (!file.type.startsWith("image/") || hash !== HASH_BASELINE) {
    await new Promise(resolve => setTimeout(resolve, 700));
    if (reqId !== drawingReqId) return;
  }

  if (!file || !file.type.startsWith("image/")) {
    statusEl.textContent = "실행할 수 없습니다. 이미지 파일을 올려 주세요.";
    statusEl.className = "status-line error";
    updateSettingsStatus();
    return;
  }

  if (hash === null) {
    statusEl.textContent = "파일 해시 계산에 실패했습니다. 다시 시도해 주세요.";
    statusEl.className = "status-line error";
    updateSettingsStatus();
    return;
  }

  if (hash !== HASH_BASELINE) {
    // 기준도면.jpg 아님 → 이전 결과 제거 + 안내
    statusEl.textContent = "실행할 수 없습니다. 이 기준 도면은 비교 대상이 아닙니다.";
    statusEl.className = "status-line error";
    state.baselineValid = false;
    updateSettingsStatus();
    return;
  }

  // 유효한 기준도면.jpg
  state.baselineValid = true;
  state.baselineHash  = hash;
  statusEl.textContent = "기준 도면 등록 완료";
  statusEl.className = "status-line";
  updateSettingsStatus();

  // 기준 도면이 이미 등록된 상태에서 새 캡처 파일이 있다면 (drag&drop 등) 캡처로 넘기지 않음
  // 캡처 영역은 별도로 handleCaptureUpload 호출 시 처리
}

// ---------- CATIA 작업 화면 업로드 ----------
let captureReqId = 0;

async function handleCaptureUpload(file) {
  const reqId = ++captureReqId;
  clearResult();
  state.captureFile = null;
  state.captureValid = false;
  state.captureHash = null;
  renderCapturePreview(null);

  // 기준 도면 없음 → 비교하지 않음 (캡처 등록하지도 않음)
  if (!state.baselineValid) {
    renderCapturePreview(null);
    statusEl.textContent = "실행할 수 없습니다. 기준 도면을 먼저 올려 주세요.";
    statusEl.className = "status-line error";
    updateSettingsStatus();
    return;
  }

  if (!file) {
    statusEl.textContent = "CATIA 작업 화면을 올려 주세요.";
    statusEl.className = "status-line";
    updateSettingsStatus();
    return;
  }

  statusEl.textContent = "파일 확인 중…";
  statusEl.className = "status-line";
  const hash = await calcFileHash(file);
  if (reqId !== captureReqId || !state.baselineValid) return;

  if (!file.type.startsWith("image/") || (hash !== HASH_ERROR && hash !== HASH_NORMAL)) {
    await new Promise(resolve => setTimeout(resolve, 700));
    if (reqId !== captureReqId || !state.baselineValid) return;
  }

  if (!file || !file.type.startsWith("image/")) {
    statusEl.textContent = "실행할 수 없습니다. 이미지 파일을 올려 주세요.";
    statusEl.className = "status-line error";
    updateSettingsStatus();
    return;
  }

  if (hash === null) {
    statusEl.textContent = "파일 해시 계산에 실패했습니다. 다시 시도해 주세요.";
    statusEl.className = "status-line error";
    updateSettingsStatus();
    return;
  }

  // 유효한 캡처 파일인지 확인
  if (hash !== HASH_ERROR && hash !== HASH_NORMAL) {
    // 미등록 파일 → 이전 결과 제거 + 안내
    renderCapturePreview(null);
    statusEl.textContent = "실행할 수 없습니다. 이 작업 화면은 비교 대상이 아닙니다.";
    statusEl.className = "status-line error";
    state.captureValid = false;
    updateSettingsStatus();
    return;
  }

  // 유효한 캡처는 짧은 전환 상태 후 표시한다.
  state.captureFile = file;
  renderCapturePreview(file, []);
  statusEl.textContent = "결과 준비 중…";
  statusEl.className = "status-line";
  $("clear-capture").hidden = false;
  await new Promise(resolve => setTimeout(resolve, 2000));
  if (reqId !== captureReqId || !state.baselineValid) return;

  // 유효한 캡처 → 해당 케이스 결과 표시
  state.captureValid  = true;
  state.captureHash   = hash;
  state.captureFile = file;
  const isError = hash === HASH_ERROR;

  const markers = isError ? MARKERS_ERROR : MARKERS_NORMAL;
  renderCapturePreview(file, markers);

  const result = isError ? buildBracketErrorResult() : buildBracketNormalResult();
  renderResults(result, []);
  state.lastResult = result;

  if (isError) {
    statusEl.textContent = "평면도에서 수정할 곳 3개";
    statusEl.className = "status-line error";
  } else {
    statusEl.textContent = "평면도 검토 항목 3개 일치";
    statusEl.className = "status-line";
  }
  updateSettingsStatus();
}

// ---------- 브래킷 예제 결과 구성 ----------

/** 기준도면.jpg + 오류도면.png → 수정할 곳 3개 */
function buildBracketErrorResult() {
  const rows = [
    {
      name: "① 오른쪽 아래 구멍 지름",
      drawing: "Ø12 mm",
      model: "Ø20 mm",
      diff: "+8 mm",
      verdict: "불일치",
      _source: "example",
      note: "CATIA 스케치에서 오른쪽 아래 원의 지름 구속 치수를 12 mm로 바꾸세요.",
    },
    {
      name: "② 세로 중심 간격 (위·아래 구멍)",
      drawing: "50 mm",
      model: "60 mm",
      diff: "+10 mm",
      verdict: "불일치",
      _source: "example",
      note: "캡처 왼쪽의 세로 치수 60을 50으로 바꾸세요. 위쪽 가로 50은 그대로 두세요.",
    },
    {
      name: "③ 아래쪽 오목한 곡선 반지름",
      drawing: "R50 mm",
      model: "R20 mm",
      diff: "−30 mm",
      verdict: "불일치",
      _source: "example",
      note: "아래쪽 원호의 반지름 구속 치수를 50 mm로 바꾸세요. 위쪽 R50은 그대로 두세요.",
    },
  ];

  const fixes = [
    "①: 오른쪽 아래 원의 지름 구속 치수를 20 → 12 mm로 줄이세요.",
    "②: 위·아래 구멍의 세로 중심 간격 치수 60 → 50 mm로 줄이세요.",
    "③: 아래쪽 원호의 반지름 구속 치수를 R20 → R50으로 키우세요.",
  ];

  const summary = {
    total: 3,
    ok:   0,
    bad:  3,
    unk:  0,
    noTol: 0,
    complete: false,
    message: "평면도에서 수정할 곳 3개",
  };

  return { rows, errors: fixes, fixes, summary };
}

/** 기준도면.jpg + 정상도면.png → 검토 항목 3개 일치 */
function buildBracketNormalResult() {
  const rows = [
    {
      name: "오른쪽 아래 구멍 지름",
      drawing: "Ø12 mm",
      model: "Ø12 mm",
      diff: "0 mm",
      verdict: "일치",
      _source: "example",
      note: "기준 도면의 Ø12와 일치합니다.",
    },
    {
      name: "세로 중심 간격 (위·아래 구멍)",
      drawing: "50 mm",
      model: "50 mm",
      diff: "0 mm",
      verdict: "일치",
      _source: "example",
      note: "기준 도면의 세로 중심 간격 50과 일치합니다.",
    },
    {
      name: "아래쪽 오목한 곡선 반지름",
      drawing: "R50 mm",
      model: "R50 mm",
      diff: "0 mm",
      verdict: "일치",
      _source: "example",
      note: "기준 도면의 R50과 일치합니다.",
    },
  ];

  const summary = {
    total: 3,
    ok:   3,
    bad:  0,
    unk:  0,
    noTol: 0,
    complete: false,
    message: "평면도 검토 항목 3개 일치",
  };

  return { rows, errors: [], fixes: [], summary };
}

// ---------- 결과 렌더링 ----------

/** 공통 결과 표시 (inline renderResults 재사용) */
function showResult(result) {
  resultsEl.classList.remove("empty");
  renderErrorCards(result);        // compare.js errorCards → 불일치·누락 카드
  renderConfirmBanner(result);    // unk > 0 일 때만 배너
  renderTable(result.rows);
  renderSummary(result.summary);
}

// ---------- 미리보기 렌더링 ----------

function renderDrawingPreview(file) {
  const el = ("drawingPreview" in window) ? drawingPreview
    : document.querySelector("#drawing-preview");
  if (!file || !file.type.startsWith("image/")) {
    if (el) el.innerHTML = `<div class="file-info">${
      file ? escapeHtml(file.name) : "이미지 아님"
    } (미리보기 없음)</div>`;
    return;
  }
  const url = URL.createObjectURL(file);
  state.drawingPreviewUrl = url;
  if (!el) return;
  el.innerHTML = `<img class="preview-img" src="${url}" alt="기준 도면">
    <div class="file-info">${escapeHtml(file.name)} (${formatSize(file.size)})</div>`;
}

function renderCapturePreview(file, markers) {
  const overlay = ("captureMarkerOverlay" in window) ? captureMarkerOverlay
    : document.querySelector("#capture-marker-overlay");
  const imgEl   = ("captureMarkerImg" in window) ? captureMarkerImg
    : document.querySelector("#capture-marker-img");
  const layer   = ("captureMarkers" in window) ? captureMarkers
    : document.querySelector("#capture-markers");

  if (!overlay) return;
  if (state.capturePreviewUrl) URL.revokeObjectURL(state.capturePreviewUrl);
  state.capturePreviewUrl = null;

  if (!file || !file.type.startsWith("image/")) {
    overlay.classList.remove("show");
    if (imgEl) imgEl.removeAttribute("src");
    if (layer) layer.innerHTML = "";
    return;
  }

  const url = URL.createObjectURL(file);
  state.capturePreviewUrl = url;
  if (imgEl) imgEl.src = url;
  overlay.classList.add("show");

  if (layer) {
    layer.innerHTML = "";
    if (markers && markers.length > 0) {
      markers.forEach(m => {
        const dot = document.createElement("div");
        dot.className = "capture-marker" + (m.normal ? " normal" : "");
        dot.style.left = m.left + "%";
        dot.style.top  = m.top  + "%";
        dot.textContent = m.num;

        const line = document.createElement("div");
        line.className = "capture-marker-line";
        dot.appendChild(line);

        layer.appendChild(dot);
      });
    }
  }
}

// ---------- 기준/결과 초기화 ----------

function clearResult() {
  state.lastResult = null;
  resultsEl.classList.add("empty");
  for (const el of [cmpTable, summaryEl, errorCardsWrap, confirmBanner]) el.innerHTML = "";
}

function clearBaselineState() {
  ++captureReqId;
  if (state.drawingPreviewUrl) URL.revokeObjectURL(state.drawingPreviewUrl);
  state.drawingPreviewUrl = null;
  state.baselineValid = false;
  state.captureValid = false;
  state.baselineFile = null;
  state.captureFile = null;
  state.baselineHash = null;
  state.captureHash = null;
  clearResult();
  drawingPreview.innerHTML = "";
  renderCapturePreview(null);
  fileCapture.value = "";
  statusEl.textContent = "";
  statusEl.className = "status-line";
}

// ---------- 설정 패널 상태 표시 ----------

function updateSettingsStatus() {
  $("clear-drawing").hidden = !state.baselineFile;
  $("clear-capture").hidden = !state.captureFile;
  if (settingDrawingStatus) {
    if (!state.baselineFile) {
      settingDrawingStatus.textContent = "처리 전";
    } else if (state.baselineValid) {
      settingDrawingStatus.textContent = "등록됨";
    } else {
      settingDrawingStatus.textContent = "등록 실패: 다른 파일";
    }
  }
  if (settingCaptureStatus) {
    if (!state.captureFile) {
      settingCaptureStatus.textContent = "처리 전";
    } else if (state.captureValid) {
      settingCaptureStatus.textContent = state.captureHash === HASH_ERROR
        ? "등록됨"
        : "등록됨";
    } else {
      settingCaptureStatus.textContent = "등록 실패: 다른 파일";
    }
  }
  if (settingValidationCheckpoint) {
    if (state.baselineValid && state.captureValid) {
      settingValidationCheckpoint.style.display = "block";
      const label = state.captureHash === HASH_ERROR ? "오류본" : "정상본";
      settingValidationCheckpoint.textContent = `${label} 결과 표시됨.`;
    } else {
      settingValidationCheckpoint.style.display = "none";
    }
  }
}

// ---------- 초기 상태 ----------
// (인라인 스크립트 로딩 후 updateSettingsStatus() 호출)
