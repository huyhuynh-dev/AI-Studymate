import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

const PDFIUM_CDN_FALLBACK_URL =
  "https://cdn.jsdelivr.net/npm/@embedpdf/pdfium@2.15.1/dist/pdfium.wasm";

let cachedWasmBytes: Uint8Array | null = null;

function resolveLocalPdfiumWasmBytes(): Uint8Array | null {
  if (cachedWasmBytes) {
    return cachedWasmBytes;
  }

  const candidatePaths: string[] = [];

  try {
    const requireFromHere = createRequire(import.meta.url);
    const enginesPkgPath = requireFromHere.resolve("@embedpdf/engines/package.json");
    const requireFromEngines = createRequire(enginesPkgPath);
    const pdfiumEntryPath = requireFromEngines.resolve("@embedpdf/pdfium");
    candidatePaths.push(path.join(path.dirname(pdfiumEntryPath), "pdfium.wasm"));
  } catch {
    // Bỏ qua nếu bundler thay đổi đường dẫn module resolution
  }

  candidatePaths.push(
    path.join(
      process.cwd(),
      "node_modules",
      "@embedpdf",
      "pdfium",
      "dist",
      "pdfium.wasm",
    ),
    path.join(process.cwd(), "public", "wasm", "pdfium.wasm"),
  );

  for (const filePath of candidatePaths) {
    if (existsSync(filePath)) {
      cachedWasmBytes = new Uint8Array(readFileSync(filePath));
      return cachedWasmBytes;
    }
  }

  return null;
}

const WASM_HEADERS = {
  "Content-Type": "application/wasm",
  "Cache-Control": "public, max-age=31536000, immutable",
};

export async function HEAD() {
  const bytes = resolveLocalPdfiumWasmBytes();
  if (!bytes) {
    return NextResponse.redirect(PDFIUM_CDN_FALLBACK_URL, 307);
  }
  return new NextResponse(null, {
    status: 200,
    headers: {
      ...WASM_HEADERS,
      "Content-Length": String(bytes.byteLength),
    },
  });
}

export async function GET() {
  const bytes = resolveLocalPdfiumWasmBytes();
  if (!bytes) {
    return NextResponse.redirect(PDFIUM_CDN_FALLBACK_URL, 307);
  }
  const bodyBuffer = bytes.slice().buffer;
  return new NextResponse(bodyBuffer, {
    status: 200,
    headers: {
      ...WASM_HEADERS,
      "Content-Length": String(bytes.byteLength),
    },
  });
}
