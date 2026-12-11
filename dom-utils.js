/**
 * dom-utils.js — inline 스크립트에 있던 $ 편의 함수와 유틸리티를 분리.
 * compare.js → dom-utils.js → imageCalibration.js → mdc-flow.js → inline(script 태그)
 * 순서로 로드되어 $가 mdc-flow.js보다 먼저 정의되도록 한다.
 */
const $ = (id) => document.getElementById(id);

function formatSize(bytes) {
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
  return (bytes / (1024 * 1024)).toFixed(1) + " MB";
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
}

// state (mdc-flow.js가 사용)
const state = {
  drawingFile: null,
  drawingItems: null,
  lastCaptureFile: null,
  lastResult: null,
  captureSourceNote: null,
  scaleFactor: null,
  calibDrawingName: null,
};

const defaults = {
  unit: "mm",
  tol_plus: 0.10,
  tol_minus: 0.10,
};

