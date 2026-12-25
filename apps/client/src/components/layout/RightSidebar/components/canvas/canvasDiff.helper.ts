export interface DiffLine {
  kind: "same" | "added" | "removed";
  text: string;
  oldLineNo?: number;
  newLineNo?: number;
}

/**
 * Tính diff từng dòng nhẹ (LCS bounded) để hiển thị so sánh trực quan giữa 2 phiên bản Canvas
 * mà không cần cài thêm thư viện ngoài.
 */
export function computeLineDiff(beforeText: string, afterText: string): DiffLine[] {
  const before = beforeText.replace(/\r\n/g, "\n").split("\n");
  const after = afterText.replace(/\r\n/g, "\n").split("\n");

  const n = before.length;
  const m = after.length;

  // Guard cho tài liệu quá dài (> 600 dòng): fallback sang diff prefix/suffix tuyến tính
  if (n * m > 360_000) {
    let prefix = 0;
    while (prefix < n && prefix < m && before[prefix] === after[prefix]) {
      prefix += 1;
    }
    let suffix = 0;
    while (
      suffix < n - prefix &&
      suffix < m - prefix &&
      before[n - 1 - suffix] === after[m - 1 - suffix]
    ) {
      suffix += 1;
    }

    const out: DiffLine[] = [];
    for (let i = 0; i < prefix; i++) {
      out.push({ kind: "same", text: before[i], oldLineNo: i + 1, newLineNo: i + 1 });
    }
    for (let i = prefix; i < n - suffix; i++) {
      out.push({ kind: "removed", text: before[i], oldLineNo: i + 1 });
    }
    for (let j = prefix; j < m - suffix; j++) {
      out.push({ kind: "added", text: after[j], newLineNo: j + 1 });
    }
    for (let k = 0; k < suffix; k++) {
      out.push({
        kind: "same",
        text: before[n - suffix + k],
        oldLineNo: n - suffix + k + 1,
        newLineNo: m - suffix + k + 1,
      });
    }
    return out;
  }

  const dp: Uint16Array[] = Array.from(
    { length: n + 1 },
    () => new Uint16Array(m + 1),
  );
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] =
        before[i] === after[j]
          ? dp[i + 1][j + 1] + 1
          : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }

  const result: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (before[i] === after[j]) {
      result.push({ kind: "same", text: before[i], oldLineNo: i + 1, newLineNo: j + 1 });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      result.push({ kind: "removed", text: before[i], oldLineNo: i + 1 });
      i += 1;
    } else {
      result.push({ kind: "added", text: after[j], newLineNo: j + 1 });
      j += 1;
    }
  }
  while (i < n) {
    result.push({ kind: "removed", text: before[i], oldLineNo: i + 1 });
    i += 1;
  }
  while (j < m) {
    result.push({ kind: "added", text: after[j], newLineNo: j + 1 });
    j += 1;
  }
  return result;
}
