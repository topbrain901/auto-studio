// Server-side port of the Chrome extension's dependency-free DOCX writer.
// Keep this logic aligned with Michael_extension/docx_writer.js so a saved
// resumeJson generates the same DOCX from the website and the extension.

type ResumeJson = Record<string, any>;
type ZipFile = { name: string; content: string | Uint8Array };

let crcTable: Uint32Array | null = null;

function crc32(bytes: Uint8Array) {
  if (!crcTable) {
    const table = new Uint32Array(256);
    for (let i = 0; i < 256; i += 1) {
      let c = i;
      for (let k = 0; k < 8; k += 1) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      table[i] = c >>> 0;
    }
    crcTable = table;
  }

  const table = crcTable;
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) crc = table[(crc ^ bytes[i]!) & 0xff]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function buildZip(files: ZipFile[]) {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = encoder.encode(file.name);
    const data = typeof file.content === "string" ? encoder.encode(file.content) : file.content;
    const crc = crc32(data);
    const size = data.length;

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const localView = new DataView(localHeader.buffer);
    localView.setUint32(0, 0x04034b50, true);
    localView.setUint16(4, 20, true);
    localView.setUint16(6, 0, true);
    localView.setUint16(8, 0, true);
    localView.setUint16(10, 0, true);
    localView.setUint16(12, 0x21, true);
    localView.setUint32(14, crc, true);
    localView.setUint32(18, size, true);
    localView.setUint32(22, size, true);
    localView.setUint16(26, nameBytes.length, true);
    localView.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);
    localParts.push(localHeader, data);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const centralView = new DataView(centralHeader.buffer);
    centralView.setUint32(0, 0x02014b50, true);
    centralView.setUint16(4, 20, true);
    centralView.setUint16(6, 20, true);
    centralView.setUint16(8, 0, true);
    centralView.setUint16(10, 0, true);
    centralView.setUint16(12, 0, true);
    centralView.setUint16(14, 0x21, true);
    centralView.setUint32(16, crc, true);
    centralView.setUint32(20, size, true);
    centralView.setUint32(24, size, true);
    centralView.setUint16(28, nameBytes.length, true);
    centralView.setUint16(30, 0, true);
    centralView.setUint16(32, 0, true);
    centralView.setUint16(34, 0, true);
    centralView.setUint16(36, 0, true);
    centralView.setUint32(38, 0, true);
    centralView.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);
    centralParts.push(centralHeader);

    offset += localHeader.length + data.length;
  }

  const centralStart = offset;
  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
  const endOfCentralDirectory = new Uint8Array(22);
  const endView = new DataView(endOfCentralDirectory.buffer);
  endView.setUint32(0, 0x06054b50, true);
  endView.setUint16(4, 0, true);
  endView.setUint16(6, 0, true);
  endView.setUint16(8, files.length, true);
  endView.setUint16(10, files.length, true);
  endView.setUint32(12, centralSize, true);
  endView.setUint32(16, centralStart, true);
  endView.setUint16(20, 0, true);

  const output = new Uint8Array(centralStart + centralSize + endOfCentralDirectory.length);
  let position = 0;
  for (const part of localParts) {
    output.set(part, position);
    position += part.length;
  }
  for (const part of centralParts) {
    output.set(part, position);
    position += part.length;
  }
  output.set(endOfCentralDirectory, position);
  return output;
}

function esc(value: unknown) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function run(text: unknown, opts: { bold?: boolean; italic?: boolean; color?: string; size?: string; font?: string } = {}) {
  const rPr: string[] = [];
  if (opts.bold) rPr.push("<w:b/>");
  if (opts.italic) rPr.push("<w:i/>");
  if (opts.color) rPr.push(`<w:color w:val="${opts.color}"/>`);
  if (opts.size) rPr.push(`<w:sz w:val="${opts.size}"/><w:szCs w:val="${opts.size}"/>`);
  if (opts.font) rPr.push(`<w:rFonts w:ascii="${opts.font}" w:hAnsi="${opts.font}"/>`);
  const rPrXml = rPr.length ? `<w:rPr>${rPr.join("")}</w:rPr>` : "";
  return `<w:r>${rPrXml}<w:t xml:space="preserve">${esc(text)}</w:t></w:r>`;
}

function breakRun(opts: { bold?: boolean; size?: string; font?: string } = {}) {
  const rPr: string[] = [];
  if (opts.bold) rPr.push("<w:b/>");
  if (opts.size) rPr.push(`<w:sz w:val="${opts.size}"/><w:szCs w:val="${opts.size}"/>`);
  if (opts.font) rPr.push(`<w:rFonts w:ascii="${opts.font}" w:hAnsi="${opts.font}" w:cs="${opts.font}"/>`);
  const rPrXml = rPr.length ? `<w:rPr>${rPr.join("")}</w:rPr>` : "";
  return `<w:r>${rPrXml}<w:br/></w:r>`;
}

function runsFromMarkedText(text: unknown, opts: Parameters<typeof run>[1] = {}) {
  const source = String(text == null ? "" : text);
  const parts = source.split(/(\*\*[^*]+\*\*)/g).filter((part) => part !== "");
  if (!parts.length) return [run("", opts)];
  return parts.map((part) => {
    const bold = /^\*\*[^*]+\*\*$/.test(part);
    const clean = bold ? part.slice(2, -2) : part;
    return run(clean, { ...opts, bold: !!opts.bold || bold });
  });
}

function plainTextWithoutBoldMarkers(text: unknown) {
  return String(text == null ? "" : text).replace(/\*\*([^*]+)\*\*/g, "$1");
}

function para(runs: string[] | string, opts: { spaceBefore?: number; spaceAfter?: number; line?: string; align?: string; indentLeft?: string; bottomBorder?: boolean; bullet?: boolean } = {}) {
  const pPr: string[] = [];
  const spacing: string[] = [];
  if (opts.spaceBefore != null) spacing.push(`w:before="${opts.spaceBefore}"`);
  if (opts.spaceAfter != null) spacing.push(`w:after="${opts.spaceAfter}"`);
  if (opts.line != null) spacing.push(`w:line="${opts.line}" w:lineRule="auto"`);
  if (spacing.length) pPr.push(`<w:spacing ${spacing.join(" ")}/>`);
  if (opts.align) pPr.push(`<w:jc w:val="${opts.align}"/>`);
  if (opts.indentLeft) pPr.push(`<w:ind w:left="${opts.indentLeft}"/>`);
  if (opts.bottomBorder) pPr.push('<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="999999"/></w:pBdr>');
  if (opts.bullet) {
    pPr.push('<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>');
    pPr.push('<w:ind w:left="475"/>');
  }
  const pPrXml = pPr.length ? `<w:pPr>${pPr.join("")}</w:pPr>` : "";
  const runsXml = Array.isArray(runs) ? runs.join("") : runs;
  return `<w:p>${pPrXml}${runsXml}</w:p>`;
}

function sectionHeading(text: string) {
  return para(run(String(text || "").toUpperCase(), { bold: true, size: "22", font: "Calibri" }), {
    spaceBefore: 160,
    spaceAfter: 60,
    line: "240",
  });
}

function bulletPara(text: string) {
  return para(runsFromMarkedText(text, { size: "21", font: "Calibri" }), { bullet: true, spaceAfter: 20, line: "240" });
}

function labeledPara(label: string, text: string) {
  return para(
    [
      run(label, { bold: true, size: "21", font: "Calibri" }),
      run(" ", { size: "21", font: "Calibri" }),
      ...runsFromMarkedText(text || "", { size: "21", font: "Calibri" }),
    ],
    { spaceAfter: 40, line: "240" },
  );
}

function companyLine(job: ResumeJson) {
  if (job.company_line) return job.company_line;
  const parts = [];
  if (job.company) parts.push(job.company);
  if (job.location) parts.push(job.location);
  if (job.dates) parts.push(job.dates);
  return parts.join(" | ");
}

function buildDocumentXml(resume: ResumeJson) {
  const body: string[] = [];
  const titleLine = plainTextWithoutBoldMarkers([resume.title, resume.headline_stack].filter(Boolean).join(" | "));

  body.push(
    para(
      [
        run(resume.name || "", { bold: true, size: "32", font: "Calibri" }),
        breakRun({ size: "21", font: "Calibri" }),
        run(titleLine, { size: "21", font: "Calibri" }),
      ],
      { align: "center", spaceAfter: 20 },
    ),
  );

  if (resume.contact) {
    body.push(para(run(String(resume.contact).replace(/\s*\|\s*/g, " | "), { size: "21", font: "Calibri" }), { align: "center", spaceAfter: 20 }));
  }

  if (resume.summary && resume.summary.length) {
    body.push(sectionHeading("Professional Summary"));
    const summaryText = Array.isArray(resume.summary) ? resume.summary.join(" ") : String(resume.summary || "");
    body.push(para(runsFromMarkedText(summaryText, { size: "21", font: "Calibri" }), { spaceAfter: 40, line: "240" }));
  }

  if (resume.core_skills && resume.core_skills.length) {
    body.push(sectionHeading("Skills"));
    for (const row of resume.core_skills) {
      const runs = [run((row.category || "") + ": ", { bold: true, size: "21", font: "Calibri" })];
      runs.push(...runsFromMarkedText(row.items || "", { size: "21", font: "Calibri" }));
      body.push(para(runs, { spaceAfter: 40, line: "240" }));
    }
  }

  if (resume.experience && resume.experience.length) {
    body.push(sectionHeading("Work Experience"));
    for (const job of resume.experience) {
      const displayRole = job.display_role || job.role || "";
      body.push(para(run(displayRole, { bold: true, size: "21", font: "Calibri" }), { spaceBefore: 100, spaceAfter: 0, line: "240" }));
      const meta = companyLine(job);
      if (meta) body.push(para(run(meta, { size: "21", font: "Calibri" }), { spaceAfter: 40, line: "240" }));
      if (job.role_description) body.push(labeledPara("Role Summary:", job.role_description));
      if (job.technologies) body.push(labeledPara("Technologies:", job.technologies));
      const bullets = Array.isArray(job.bullets) ? job.bullets : [];
      for (const bullet of bullets) {
        if ((bullet || "").trim()) body.push(bulletPara(bullet));
      }
    }
  }

  if (resume.education && resume.education.length) {
    body.push(sectionHeading("Education"));
    for (const education of resume.education) {
      if (education.degree) body.push(para(run(education.degree, { bold: true, size: "21", font: "Calibri" }), { spaceAfter: 20, line: "240" }));
      const line2 = [education.school, education.location, education.dates].filter(Boolean).join(" | ");
      if (line2) body.push(para(run(line2, { size: "21", font: "Calibri" }), { spaceAfter: 40, line: "240" }));
    }
  }

  const sectPr =
    '<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="720" w:right="720" w:bottom="720" w:left="720" w:header="720" w:footer="720" w:gutter="0"/><w:cols w:space="720"/><w:docGrid w:linePitch="360"/></w:sectPr>';

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${body.join("\n    ")}
    ${sectPr}
  </w:body>
</w:document>`;
}

const CONTENT_TYPES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`;

const RELS_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

const DOCUMENT_RELS_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

const NUMBERING_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:abstractNum w:abstractNumId="0">
    <w:lvl w:ilvl="0">
      <w:start w:val="1"/>
      <w:numFmt w:val="bullet"/>
      <w:lvlText w:val="•"/>
      <w:lvlJc w:val="left"/>
      <w:pPr><w:ind w:left="360" w:hanging="360"/></w:pPr>
      <w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri" w:hint="default"/></w:rPr>
    </w:lvl>
  </w:abstractNum>
  <w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>
</w:numbering>`;

const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault>
      <w:rPr>
        <w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/>
        <w:sz w:val="22"/>
        <w:szCs w:val="22"/>
      </w:rPr>
    </w:rPrDefault>
    <w:pPrDefault>
      <w:pPr><w:spacing w:after="80" w:line="276" w:lineRule="auto"/></w:pPr>
    </w:pPrDefault>
  </w:docDefaults>
  <w:style w:type="paragraph" w:styleId="Normal" w:default="1">
    <w:name w:val="Normal"/>
  </w:style>
</w:styles>`;

export function buildResumeDocx(resumeJson: unknown) {
  if (!resumeJson || typeof resumeJson !== "object" || Array.isArray(resumeJson)) {
    throw new Error("Saved resume content is not available for DOCX generation.");
  }

  const resume = resumeJson as ResumeJson;
  const documentXml = buildDocumentXml(resume);
  return buildZip([
    { name: "[Content_Types].xml", content: CONTENT_TYPES_XML },
    { name: "_rels/.rels", content: RELS_XML },
    { name: "word/_rels/document.xml.rels", content: DOCUMENT_RELS_XML },
    { name: "word/document.xml", content: documentXml },
    { name: "word/numbering.xml", content: NUMBERING_XML },
    { name: "word/styles.xml", content: STYLES_XML },
  ]);
}
