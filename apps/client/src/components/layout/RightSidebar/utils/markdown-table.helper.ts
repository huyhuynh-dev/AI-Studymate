function normalizeCell(cell: string): string {
  return cell.replace(/\r?\n+/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * Chuyển ma trận ô bảng thành chuỗi Markdown table chuẩn.
 */
export function formatTableAsMarkdown(matrix: string[][]): string {
  if (!Array.isArray(matrix) || matrix.length === 0) return "";
  const colCount = Math.max(...matrix.map((row) => row.length));
  if (colCount === 0) return "";

  const padRow = (row: string[]) =>
    Array.from({ length: colCount }, (_, idx) =>
      normalizeCell(row[idx] ?? "").replace(/\|/g, "\\|"),
    );

  const header = padRow(matrix[0]);
  const separator = Array.from({ length: colCount }, () => "---");
  const bodyRows = matrix.slice(1).map(padRow);

  const lines = [
    `| ${header.join(" | ")} |`,
    `| ${separator.join(" | ")} |`,
    ...bodyRows.map((row) => `| ${row.join(" | ")} |`),
  ];

  return lines.join("\n");
}

/**
 * Chuyển ma trận ô bảng thành chuỗi TSV (dán trực tiếp vào Excel / Google Sheets).
 */
export function formatTableAsTsv(matrix: string[][]): string {
  if (!Array.isArray(matrix) || matrix.length === 0) return "";
  return matrix
    .map((row) => row.map((cell) => normalizeCell(cell)).join("\t"))
    .join("\n");
}

/**
 * Trích xuất ma trận văn bản từ phần tử `<table>` trong DOM.
 */
export function extractTableMatrix(tableEl: HTMLTableElement): string[][] {
  const rows = Array.from(tableEl.querySelectorAll("tr"));
  return rows
    .map((tr) =>
      Array.from(tr.querySelectorAll("th, td")).map(
        (cell) => cell.textContent ?? "",
      ),
    )
    .filter((row) => row.length > 0);
}
