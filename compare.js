/**
 * compare.js — mechanical-design-checker 의 compare.py 로직을 브라우저 JS로 포팅
 *
 * 입력: 항목 배열 (name, kind, drawing, model, unit, model_unit, tol_plus, tol_minus)
 * 출력: { rows, errors, fixes, summary } — UI에서 렌더링용으로 사용
 *
 * 규칙 (원작자 의도 유지):
 *  - drawing/model 가 null → "확인 필요"
 *  - 공차 없으면 정확히 같을 때만 일치 (임의 허용오차 없음)
 *  - count 종류: 모델 < 도면 → 누락, 모델 > 도면 → 불일치(초과)
 *  - 단위 환산은 mm 기준 (cm, m, in 지원)
 */

const UNIT_TO_MM = {
  mm: 1.0,
  cm: 10.0,
  m: 1000.0,
  in: 25.4,
  inch: 25.4,
  인치: 25.4,
};

/** 값을 mm로 환산. 단위 미지원 시 null. */
function toMm(value, unit) {
  if (value == null) return null;
  const f = UNIT_TO_MM[unit];
  return f != null ? value * f : null;
}

/** 숫자/문자열 숫자를 소수점 둘째 자리까지 포맷. */
function fmt(x) {
  if (x == null) return "-";
  const n = typeof x === "number" ? x : parseFloat(x);
  if (isNaN(n)) return String(x);
  return n.toFixed(2);
}

/** 정수형으로 간단히 포맷 (fix 문구용: 102 → 100). */
function fmtRaw(x) {
  if (x == null) return "-";
  const n = typeof x === "number" ? x : parseFloat(x);
  if (isNaN(n)) return String(x);
  return String(n);
}

/**
 * 비교 수행.
 * @param {Array} items - [{name, kind?, drawing, model, unit?, model_unit?, tol_plus?, tol_minus?}]
 * @returns {{ rows: Array, errors: Array, fixes: Array, summary: object }}
 */
function compare(items) {
  const rows = [];
  const errors = [];
  const fixes = [];
  let ok = 0,
    bad = 0,
    unk = 0;

  for (const it of items) {
    const n = it.name;
    const k = it.kind || "dim";
    const d = it.drawing;
    const m = it.model;
    const u = it.unit || "mm";
    const mu = it.model_unit != null ? it.model_unit : u;

    // --- 확인 필요: 어느 한쪽이라도 값이 없음 ---
    if (d == null || m == null) {
      rows.push({
        name: n,
        drawing: d == null ? "-" : `${fmt(d)}${u}`,
        model: m == null ? "-" : `${fmt(m)}${mu}`,
        diff: "-",
        verdict: "확인 필요",
        note: d == null && m == null ? "도면·모델 모두 값 없음" : d == null ? "도면 값 없음" : "모델 값 없음",
      });
      unk++;
      continue;
    }

    // --- 개수(count) 비교 ---
    if (k === "count") {
      const diff = m - d;
      let verdict;
      if (diff === 0) verdict = "일치";
      else if (diff < 0) verdict = "누락";
      else verdict = "불일치";

      rows.push({
        name: n,
        drawing: `${fmt(d)}개`,
        model: `${fmt(m)}개`,
        diff: diff === 0 ? "0개" : `${diff > 0 ? "+" : ""}${diff}개`,
        verdict,
      });

      if (diff === 0) ok++;
      else {
        bad++;
        if (diff < 0) {
          errors.push(`${n}: ${Math.abs(diff)}개 누락되었다.`);
          fixes.push(`${n}: 도면에서 빠진 위치를 확인한 후 추가한다.`);
        } else {
          errors.push(`${n}: 도면보다 ${diff}개 많다.`);
          fixes.push(`${n}: 도면에 없는 ${diff}개를 삭제한다.`);
        }
      }
      continue;
    }

    // --- 치수(dim) 비교: mm 환산 후 판정 ---
    const dd = toMm(d, u);
    const mmVal = toMm(m, mu);

    if (dd == null || mmVal == null) {
      rows.push({
        name: n,
        drawing: `${fmt(d)}${u}`,
        model: `${fmt(m)}${mu}`,
        diff: "-",
        verdict: "확인 필요",
        note: "지원하지 않는 단위",
      });
      unk++;
      continue;
    }

    const diff = mmVal - dd;
    const tp = it.tol_plus;
    const tm = it.tol_minus;

    let good;
    let verdict;
    if (tp != null && tm != null) {
      good = -Math.abs(tm) - 1e-9 <= diff && diff <= Math.abs(tp) + 1e-9;
      verdict = good ? "일치" : "불일치";
    } else {
      // 공차 미지정: 편차는 표시하되 합격·불합격은 표시하지 않음
      good = undefined;
      verdict = "공차 미지정";
    }

    const diffStr = (diff > 0 ? "+" : "") + Math.abs(diff).toFixed(2) + "mm";

    rows.push({
      name: n,
      drawing: `${fmt(dd)}mm`,
      model: `${fmt(mmVal)}mm`,
      diff: diffStr,
      verdict,
      // 공차 정보가 있을 때만 노출
      tolerance: (tp != null || tm != null) ? { plus: tp, minus: tm } : null,
    });

    if (good === true) ok++;
    else if (good === false) {
      bad++;
      const dir = diff < 0 ? "작다" : "크다";
      errors.push(`${n}: 도면보다 ${fmt(Math.abs(diff))}mm ${dir}.`);
      fixes.push(`${n}: ${fmt(mmVal)} → ${fmt(dd)} mm로 ${diff < 0 ? "키우세요" : "줄이세요"}`);
    }
  }

  let noTol = 0;
  for (const r of rows) {
    if (r.verdict === "공차 미지정") noTol++;
  }

  const total = rows.length;
  const summary = {
    total,
    ok,
    bad,
    unk,
    noTol,
    complete: unk === 0,
    message: `전체 검토 항목 ${total}개 중 ${ok}개는 일치, ${bad}개는 불일치. ${noTol > 0 ? `${noTol}개는 공차가 지정되지 않아 편차만 표시(합격·불합격 미판정).` : ""}${unk > 0 ? ` ${unk}개는 정보 부족으로 확인 필요 → 검토 미완료.` : ""}`,
  };

  return { rows, errors, fixes, summary };
}

/** 결과 맨 위에 보여줄 '틀린 위치 / 현재값 → 기준값 / CATIA에서 고치는 방법' 카드 생성 */
function errorCards(rows, fixes) {
  return rows
    .filter((r) => r.verdict === "불일치" || r.verdict === "누락")
    .map((r, i) => {
      const fix = fixes[i] || "";
      return {
        title: r.name,
        current: r.model,      // 현재값 (CATIA에서 읽은 값)
        target: r.drawing,     // 기준값 (도면에서 읽은 값)
        diff: r.diff,          // 차이
        howToFix: fix,         // CATIA에서 고치는 방법
        verdict: r.verdict,
      };
    });
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { compare, errorCards, toMm, fmt, UNIT_TO_MM };
}
// 브라우저 inline 스크립트에서 바로 쓸 수 있도록 전역 노출
if (typeof window !== "undefined") {
  window.compare = compare;
  window.errorCards = errorCards;
  window.toMm = toMm;
  window.fmt = fmt;
}
