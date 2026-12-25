import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import puppeteer from 'puppeteer-core';
import { existsSync } from 'node:fs';

@Injectable()
export class PdfExportService {
    private readonly logger = new Logger(PdfExportService.name);

    constructor(private readonly configService: ConfigService) { }

    /**
     * Tìm đường dẫn trình duyệt Chromium/Edge khả dụng trên hệ thống
     */
    private getExecutablePath(): string {
        const envPath = this.configService.get<string>('PUPPETEER_EXECUTABLE_PATH');
        if (envPath && existsSync(envPath)) {
            return envPath;
        }

        const candidatePaths = [
            'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
            'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
            'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
            'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
            '/usr/bin/chromium-browser',
            '/usr/bin/chromium',
            '/usr/bin/google-chrome',
            '/usr/bin/google-chrome-stable',
        ];

        for (const p of candidatePaths) {
            if (existsSync(p)) {
                return p;
            }
        }

        throw new Error(
            'Không tìm thấy trình duyệt Chromium hoặc Edge trên hệ thống để xuất PDF. ' +
            'Vui lòng cấu hình biến môi trường PUPPETEER_EXECUTABLE_PATH.',
        );
    }

    /**
     * Chuyển đổi khối BlockNote JSON sang mã HTML học tập chuẩn mực
     */
    convertBlockNoteToHtml(title: string, blocks: any[]): string {
        const dateStr = new Date().toLocaleDateString('vi-VN', {
            year: 'numeric',
            month: 'long',
            day: 'numeric',
        });

        const bodyHtml = Array.isArray(blocks)
            ? this.renderBlocksToHtml(blocks)
            : '';

        return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8">
  <title>${this.escapeHtml(title)}</title>
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:ital,wght@0,300;0,400;0,500;0,600;0,700;1,400&display=swap');
    
    @page {
      size: A4;
      margin: 18mm 15mm 24mm 15mm;
    }

    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }

    body {
      font-family: 'Be Vietnam Pro', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      color: #1E293B;
      background: #FFFFFF;
      line-height: 1.65;
      font-size: 13.5px;
      -webkit-font-smoothing: antialiased;
    }

    .header-card {
      border-bottom: 2px solid #E2E8F0;
      padding-bottom: 16px;
      margin-bottom: 24px;
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
    }

    .brand-tag {
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: #4F46E5;
      background: #EEF2FF;
      padding: 4px 10px;
      border-radius: 6px;
      display: inline-block;
      margin-bottom: 8px;
    }

    h1.doc-title {
      font-size: 22px;
      font-weight: 800;
      color: #0F172A;
      line-height: 1.3;
      margin-bottom: 6px;
    }

    .meta-info {
      font-size: 11.5px;
      color: #64748B;
    }

    .content-area {
      padding: 0 4px 8px 4px;
    }

    h1 {
      font-size: 18px;
      font-weight: 700;
      color: #1E1B4B;
      margin-top: 22px;
      margin-bottom: 10px;
      padding-bottom: 4px;
      border-bottom: 1.5px solid #E0E7FF;
      page-break-after: avoid;
    }

    h2 {
      font-size: 15.5px;
      font-weight: 700;
      color: #312E81;
      margin-top: 18px;
      margin-bottom: 8px;
      page-break-after: avoid;
    }

    h3 {
      font-size: 14px;
      font-weight: 600;
      color: #3730A3;
      margin-top: 14px;
      margin-bottom: 6px;
      page-break-after: avoid;
    }

    p {
      margin-bottom: 10px;
      text-align: justify;
    }

    ul, ol {
      margin-left: 22px;
      margin-bottom: 12px;
    }

    li > ul, li > ol {
      margin-top: 6px;
      margin-bottom: 4px;
    }

    li {
      margin-bottom: 5px;
    }

    li::marker {
      color: #4F46E5;
    }

    .check-item {
      display: flex;
      align-items: flex-start;
      gap: 8px;
      margin-bottom: 6px;
    }

    .check-box {
      width: 14px;
      height: 14px;
      border: 1.5px solid #94A3B8;
      border-radius: 3px;
      margin-top: 3px;
      display: inline-block;
      flex-shrink: 0;
    }

    .check-box.checked {
      background: #4F46E5;
      border-color: #4F46E5;
    }

    blockquote.doc-quote {
      border-left: 3.5px solid #4F46E5;
      background: #F8FAFC;
      padding: 10px 14px;
      margin: 12px 0;
      color: #334155;
      border-radius: 0 8px 8px 0;
    }

    pre.doc-code {
      background: #0F172A;
      color: #F8FAFC;
      padding: 12px 14px;
      border-radius: 8px;
      font-family: 'Courier New', Courier, monospace;
      font-size: 12px;
      line-height: 1.5;
      margin: 12px 0;
      overflow-x: auto;
      page-break-inside: avoid;
    }

    .doc-table {
      width: 100%;
      border-collapse: collapse;
      margin: 14px 0;
      font-size: 12px;
      page-break-inside: avoid;
    }

    .doc-table td {
      border: 1px solid #CBD5E1;
      padding: 7px 10px;
      text-align: left;
    }

    .doc-table tr:first-child td {
      font-weight: 700;
      background-color: #EEF2FF;
      color: #312E81;
    }

    .doc-table tr:nth-child(even):not(:first-child) td {
      background-color: #F8FAFC;
    }

    .doc-figure {
      margin: 14px 0;
      text-align: center;
      page-break-inside: avoid;
    }

    .doc-figure img {
      max-width: 100%;
      max-height: 300px;
      border-radius: 6px;
      border: 1px solid #E2E8F0;
    }

    .doc-figure figcaption {
      font-size: 11px;
      color: #64748B;
      margin-top: 5px;
      font-style: italic;
    }

    .doc-media-card {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      border: 1px solid #E2E8F0;
      background: #F8FAFC;
      border-radius: 8px;
      padding: 10px 12px;
      margin: 10px 0;
      page-break-inside: avoid;
    }

    .doc-media-badge {
      font-size: 10px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: #4F46E5;
      background: #EEF2FF;
      padding: 3px 8px;
      border-radius: 999px;
      flex-shrink: 0;
    }

    .doc-media-body {
      font-size: 12.5px;
      color: #1E293B;
      word-break: break-word;
    }

    .doc-media-caption {
      font-size: 11px;
      color: #64748B;
      margin-top: 3px;
      font-style: italic;
    }

    .toggle-item {
      margin-bottom: 6px;
      padding-left: 4px;
    }

    .toggle-header {
      font-weight: 600;
      color: #312E81;
      display: flex;
      align-items: center;
      gap: 6px;
    }

    a {
      color: #4F46E5;
      text-decoration: underline;
    }

    code {
      background: #F1F5F9;
      color: #0F172A;
      padding: 2px 5px;
      border-radius: 4px;
      font-family: monospace;
      font-size: 11.5px;
    }

    .bold {
      font-weight: 700;
      color: #0F172A;
    }

    .italic {
      font-style: italic;
    }

    .underline {
      text-decoration: underline;
    }

    .strike {
      text-decoration: line-through;
    }
  </style>
</head>
<body>
  <div class="header-card">
    <div>
      <span class="brand-tag">✨ AI StudyMate • Ghi chú Học tập</span>
      <h1 class="doc-title">${this.escapeHtml(title)}</h1>
      <div class="meta-info">Xuất bản: ${dateStr} • Xuất từ AI StudyMate</div>
    </div>
  </div>

  <div class="content-area">
    ${bodyHtml}
  </div>
</body>
</html>`;
    }

    /**
     * Render danh sách BlockNote HTML và gom các khối danh sách liên tiếp (`bulletListItem`, `numberedListItem`)
     * vào chung một thẻ `<ul>` / `<ol>` để đánh số tuần tự chuẩn (1, 2, 3...) thay vì lặp lại `1.`.
     */
    private renderBlocksToHtml(blocks: any[]): string {
        if (!Array.isArray(blocks) || blocks.length === 0) {
            return '';
        }

        const chunks: string[] = [];
        let pendingListType: 'bulletListItem' | 'numberedListItem' | null = null;
        let pendingListItems: string[] = [];

        const flushPendingList = () => {
            if (!pendingListType || pendingListItems.length === 0) return;
            const tag = pendingListType === 'bulletListItem' ? 'ul' : 'ol';
            chunks.push(`<${tag}>${pendingListItems.join('')}</${tag}>`);
            pendingListType = null;
            pendingListItems = [];
        };

        for (const block of blocks) {
            const type = block?.type || 'paragraph';
            if (type === 'bulletListItem' || type === 'numberedListItem') {
                if (pendingListType && pendingListType !== type) {
                    flushPendingList();
                }
                pendingListType = type;
                const contentHtml = this.renderInlineContent(block?.content);
                const childrenHtml = Array.isArray(block?.children) && block.children.length > 0
                    ? this.renderBlocksToHtml(block.children)
                    : '';
                pendingListItems.push(`<li>${contentHtml}${childrenHtml}</li>`);
                continue;
            }

            flushPendingList();
            chunks.push(this.renderBlockToHtml(block));
        }

        flushPendingList();
        return chunks.join('');
    }

    private renderBlockToHtml(block: any): string {
        const type = block?.type || 'paragraph';
        const childrenHtml = Array.isArray(block?.children) && block.children.length > 0
            ? this.renderBlocksToHtml(block.children)
            : '';

        switch (type) {
            case 'heading': {
                const level = block?.props?.level || 2;
                const contentHtml = this.renderInlineContent(block?.content);
                return `<h${level}>${contentHtml}</h${level}>${childrenHtml}`;
            }
            case 'quote': {
                const contentHtml = this.renderInlineContent(block?.content);
                return `<blockquote class="doc-quote">${contentHtml}${childrenHtml}</blockquote>`;
            }
            case 'bulletListItem': {
                const contentHtml = this.renderInlineContent(block?.content);
                return `<ul><li>${contentHtml}${childrenHtml}</li></ul>`;
            }
            case 'numberedListItem': {
                const contentHtml = this.renderInlineContent(block?.content);
                return `<ol><li>${contentHtml}${childrenHtml}</li></ol>`;
            }
            case 'checkListItem': {
                const contentHtml = this.renderInlineContent(block?.content);
                const isChecked = Boolean(block?.props?.checked);
                return `<div class="check-item"><span class="check-box ${isChecked ? 'checked' : ''}"></span><span>${contentHtml}</span></div>${childrenHtml}`;
            }
            case 'toggleListItem': {
                const contentHtml = this.renderInlineContent(block?.content);
                return `<div class="toggle-item"><div class="toggle-header">▸ ${contentHtml}</div>${childrenHtml ? `<div style="padding-left: 18px;">${childrenHtml}</div>` : ''}</div>`;
            }
            case 'codeBlock': {
                const lang = this.escapeHtml(block?.props?.language || '');
                const codeText = Array.isArray(block?.content)
                    ? block.content.map((c: any) => c.text || c || '').join('')
                    : typeof block?.content === 'string'
                        ? block.content
                        : '';
                return `<pre class="doc-code"><code class="language-${lang}">${this.escapeHtml(codeText)}</code></pre>${childrenHtml}`;
            }
            case 'divider': {
                return `<hr style="border:0;border-top:1px solid #CBD5E1;margin:18px 0;" />${childrenHtml}`;
            }
            case 'mathBlock': {
                const mathText = Array.isArray(block?.content)
                    ? block.content.map((c: any) => c?.text || c || '').join('')
                    : typeof block?.content === 'string'
                        ? block.content
                        : '';
                return `<div class="doc-math-block" style="margin:12px 0;padding:12px 16px;border-left:3.5px solid #4F46E5;background:#F8FAFC;border-radius:8px;font-family:'Cambria Math','Times New Roman',serif;font-size:14px;color:#0F172A;white-space:pre-wrap;">${this.escapeHtml(mathText)}</div>${childrenHtml}`;
            }
            case 'diagram': {
                const diagramText = Array.isArray(block?.content)
                    ? block.content.map((c: any) => c?.text || c || '').join('')
                    : typeof block?.content === 'string'
                        ? block.content
                        : '';
                return `<div class="doc-diagram-block" style="margin:12px 0;border:1px solid #CBD5E1;border-radius:8px;overflow:hidden;"><div style="padding:6px 12px;background:#EEF2FF;color:#4338CA;font-size:11px;font-weight:700;">Sơ đồ Mermaid</div><pre class="doc-code" style="margin:0;border-radius:0;"><code class="language-mermaid">${this.escapeHtml(diagramText)}</code></pre></div>${childrenHtml}`;
            }
            case 'table': {
                const rows = block?.content?.rows || block?.rows;
                if (!Array.isArray(rows) || rows.length === 0) {
                    return '';
                }
                const rowsHtml = rows
                    .map((row: any) => {
                        const cells = Array.isArray(row?.cells) ? row.cells : [];
                        const cellsHtml = cells
                            .map((cell: any) => `<td>${this.renderInlineContent(cell)}</td>`)
                            .join('');
                        return `<tr>${cellsHtml}</tr>`;
                    })
                    .join('');
                return `<table class="doc-table"><tbody>${rowsHtml}</tbody></table>${childrenHtml}`;
            }
            case 'image': {
                const url = this.escapeHtml(block?.props?.url || '');
                const caption = this.escapeHtml(block?.props?.caption || '');
                if (!url) return '';
                return `<figure class="doc-figure"><img src="${url}" alt="${caption}" />${caption ? `<figcaption>${caption}</figcaption>` : ''}</figure>${childrenHtml}`;
            }
            case 'file':
                return this.renderMediaCard('Tệp đính kèm', block, childrenHtml);
            case 'video':
                return this.renderMediaCard('Video', block, childrenHtml);
            case 'audio':
                return this.renderMediaCard('Âm thanh', block, childrenHtml);
            case 'paragraph':
            default: {
                const contentHtml = this.renderInlineContent(block?.content);
                if (!contentHtml.trim() && !childrenHtml) {
                    return '';
                }
                return `<p>${contentHtml}</p>${childrenHtml}`;
            }
        }
    }

    private renderMediaCard(
        badge: string,
        block: any,
        childrenHtml: string,
    ): string {
        const rawUrl = typeof block?.props?.url === 'string' ? block.props.url.trim() : '';
        const safeHref = /^https?:\/\//i.test(rawUrl) ? this.escapeHtml(rawUrl) : '';
        const rawName = typeof block?.props?.name === 'string' ? block.props.name.trim() : '';
        const displayName = this.escapeHtml(rawName || rawUrl || badge);
        const caption = this.escapeHtml(block?.props?.caption || '');

        if (!rawUrl && !rawName) return childrenHtml;

        const titleHtml = safeHref
            ? `<a href="${safeHref}" target="_blank" rel="noopener noreferrer">${displayName}</a>`
            : `<span>${displayName}</span>`;
        const captionHtml = caption ? `<div class="doc-media-caption">${caption}</div>` : '';

        return `<div class="doc-media-card"><span class="doc-media-badge">${this.escapeHtml(badge)}</span><div class="doc-media-body">${titleHtml}${captionHtml}</div></div>${childrenHtml}`;
    }

    private renderInlineContent(content: any): string {
        if (!content) return '';
        if (typeof content === 'string') return this.escapeHtml(content);

        if (Array.isArray(content)) {
            return content
                .map((item) => {
                    if (typeof item === 'string') return this.escapeHtml(item);
                    if (item?.type === 'math') {
                        const expr = this.escapeHtml(
                            typeof item.content === 'string' ? item.content : String(item.text || ''),
                        );
                        return `<span class="doc-inline-math" style="font-family:'Cambria Math','Times New Roman',serif;background:#F1F5F9;padding:1px 5px;border-radius:4px;">${expr}</span>`;
                    }
                    if (item?.type === 'link') {
                        const linkText = this.renderInlineContent(item.content) || this.escapeHtml(item.href || '#');
                        return `<a href="${this.escapeHtml(item.href || '#')}" target="_blank">${linkText}</a>`;
                    }
                    const text = this.escapeHtml(item?.text || '');
                    const styles = item?.styles || {};
                    let wrapped = text;

                    if (styles.bold) {
                        wrapped = `<span class="bold">${wrapped}</span>`;
                    }
                    if (styles.italic) {
                        wrapped = `<span class="italic">${wrapped}</span>`;
                    }
                    if (styles.underline) {
                        wrapped = `<span class="underline">${wrapped}</span>`;
                    }
                    if (styles.strike) {
                        wrapped = `<span class="strike">${wrapped}</span>`;
                    }
                    if (styles.code) {
                        wrapped = `<code>${wrapped}</code>`;
                    }
                    if (styles.textColor && styles.textColor !== 'default') {
                        wrapped = `<span style="color: ${this.escapeHtml(styles.textColor)}">${wrapped}</span>`;
                    }
                    if (styles.backgroundColor && styles.backgroundColor !== 'default') {
                        wrapped = `<span style="background-color: ${this.escapeHtml(styles.backgroundColor)}">${wrapped}</span>`;
                    }

                    return wrapped;
                })
                .join('');
        }

        if (typeof content === 'object' && content?.text) {
            return this.escapeHtml(content.text);
        }

        return '';
    }

    private escapeHtml(str: string): string {
        return str
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    /**
     * Render chuỗi HTML thành PDF Buffer sử dụng Puppeteer-core
     */
    async renderHtmlToPdf(html: string): Promise<Buffer> {
        const executablePath = this.getExecutablePath();
        this.logger.log(`Khởi chạy Chromium/Edge từ [${executablePath}] để xuất PDF...`);

        const browser = await puppeteer.launch({
            executablePath,
            headless: true,
            args: [
                '--no-sandbox',
                '--disable-setuid-sandbox',
                '--disable-dev-shm-usage',
                '--disable-gpu',
                '--font-render-hinting=none',
            ],
        });

        try {
            const page = await browser.newPage();
            await page.setContent(html, {
                waitUntil: 'domcontentloaded',
                timeout: 30000,
            });

            if (html.includes('<img ')) {
                await page.waitForNetworkIdle({ idleTime: 300, timeout: 10000 }).catch(() => {
                    this.logger.warn('Một số hình ảnh trong ghi chú mất thời gian tải lâu hơn 10s khi xuất PDF');
                });
            }

            const pdfUint8Array = await page.pdf({
                format: 'A4',
                printBackground: true,
                displayHeaderFooter: true,
                headerTemplate: '<div></div>',
                footerTemplate: `
                  <div style="width:100%;margin:0 15mm;padding-top:6px;border-top:1px solid #E2E8F0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;font-size:9px;color:#94A3B8;display:flex;justify-content:space-between;align-items:center;">
                    <span>AI StudyMate Platform</span>
                    <span>Trang <span class="pageNumber"></span> / <span class="totalPages"></span></span>
                  </div>
                `,
                margin: {
                    top: '18mm',
                    bottom: '24mm',
                    left: '15mm',
                    right: '15mm',
                },
            });

            return Buffer.from(pdfUint8Array);
        } finally {
            await browser.close().catch((err) => {
                this.logger.warn(`Lỗi khi đóng Puppeteer browser: ${err.message}`);
            });
        }
    }
}
