import fs from "fs";
import path from "path";
import PizZip from "pizzip";
import Docxtemplater from "docxtemplater";
import ImageModule from "docxtemplater-image-module-free";

function findFileById(dir: string, fileId: string): string | null {
  if (!fs.existsSync(dir)) return null;
  const items = fs.readdirSync(dir);
  for (const item of items) {
    const fullPath = path.join(dir, item);
    try {
      const stat = fs.statSync(fullPath);
      if (stat.isDirectory()) {
        const res = findFileById(fullPath, fileId);
        if (res) return res;
      } else if (item.includes(fileId)) {
        return fullPath;
      }
    } catch (_) {}
  }
  return null;
}

function resolveImageBuffer(tagValue: any): Buffer | null {
  if (!tagValue) return null;
  if (Buffer.isBuffer(tagValue)) return tagValue;

  if (typeof tagValue === "string") {
    if (fs.existsSync(tagValue)) {
      return fs.readFileSync(tagValue);
    }

    const uploadsDir = path.join(process.cwd(), "uploads");

    // 1. Try file ID match in uploads dir
    const fileIdMatch =
      tagValue.match(
        /[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}/i,
      ) || tagValue.match(/[a-f0-9]{32}/i);
    if (fileIdMatch) {
      const fileId = fileIdMatch[0];
      const foundPath = findFileById(uploadsDir, fileId);
      if (foundPath && fs.existsSync(foundPath)) {
        return fs.readFileSync(foundPath);
      }
    }

    // 2. Try cleaned filename or path segment
    const cleanTag = tagValue
      .replace(/^\/api\/files\/(download\/)?/, "")
      .replace(/\/download$/, "");
    const baseTag = path.basename(cleanTag);
    if (baseTag && baseTag.length > 3) {
      const foundPath = findFileById(uploadsDir, baseTag);
      if (foundPath && fs.existsSync(foundPath)) {
        return fs.readFileSync(foundPath);
      }
    }
  }

  return null;
}

export class DocxGeneratorEngine {
  /**
   * Generates a .docx file buffer by merging the template with the provided data.
   * Supports dynamic image embedding via ImageModule.
   * @param storagePath The relative path to the template file in the uploads directory
   * @param data The resolved data/fields to inject into the template
   * @returns A Buffer containing the generated .docx file
   */
  static generate(storagePath: string, data: any): Buffer {
    // 1. Try internal core engine templates directory first
    const baseName = path.basename(storagePath);
    let templatePath = path.join(
      process.cwd(),
      "src",
      "lib",
      "engines",
      "docx",
      "templates",
      baseName,
    );

    // 2. Fallback to uploads/templates for legacy compatibility
    if (!fs.existsSync(templatePath)) {
      templatePath = path.join(
        process.cwd(),
        "uploads",
        "templates",
        storagePath,
      );
    }
    // 3. Fallback to raw uploads directory
    if (!fs.existsSync(templatePath)) {
      templatePath = path.join(process.cwd(), "uploads", storagePath);
    }
    // 4. Absolute fallback
    if (!fs.existsSync(templatePath)) {
      templatePath = path.join(process.cwd(), storagePath);
    }

    if (!fs.existsSync(templatePath)) {
      throw new Error(`Template file not found at ${templatePath}`);
    }
    const content = fs.readFileSync(templatePath, "binary");
    const zip = new PizZip(content);

    // Preprocess document.xml: Ensure Form-III & Form-A table row loop tags, clean broken tags, and auto-close unclosed loops
    let docXml = zip.file("word/document.xml")?.asText();
    if (docXml) {
      // 1. Fix broken duplicate open/close tags like {{VoterCardNo}} or {{Vote...rdNo}} or double braces {{tag}}
      docXml = docXml.replace(/\{\{VoterCardNo\}\}/g, "{VoterNo}");
      docXml = docXml.replace(/\{VoterCardNo\}/g, "{VoterNo}");
      docXml = docXml.replace(/\{\{Vote/g, "{VoterI").replace(/rdNo\}\}/g, "rdNo}");
      docXml = docXml.replace(/\{\{/g, "{").replace(/\}\}/g, "}");

      // 2. Form-III table row loop setup (only if template contains both SlNo and PossessionTotalArea and lacks LandParcels loop)
      if (docXml.includes("{SlNo}") && docXml.includes("{PossessionTotalArea}") && !docXml.includes("{#LandParcels}")) {
        docXml = docXml.replace(/<w:t>\{SlNo\}<\/w:t>/g, "<w:t>{#LandParcels}{SlNo}</w:t>");
        docXml = docXml.replace(/<w:t>\{PossessionTotalArea\}<\/w:t>/g, "<w:t>{PossessionTotalArea}{/LandParcels}</w:t>");
      }

      // 4. Form-A table row loop setup for Table 1 (Item 6 Land offered)
      if (docXml.includes("{LandOwnerName}") && docXml.includes("{RelationWithNominee}")) {
        // Fix column 6 placeholder and clear stray loop tags
        docXml = docXml.replace(/<w:t>\{#Plots\}<\/w:t>/g, "<w:t>{PlotNumber}</w:t>");
        docXml = docXml.replace(/\{#Plots\}/g, "{PlotNumber}");
        docXml = docXml.replace(/\{\/Plots\}/g, "");
        docXml = docXml.replace(/\{#NominatedPlots\}/g, "");
        docXml = docXml.replace(/\{\/NominatedPlots\}/g, "");

        // Clean column 10 tag to {OwnershipSource} so it renders 'NA' cleanly without trailing slash
        docXml = docXml.replace(/<w:t>\/\{OwnershipReference\}<\/w:t>/g, "");
        docXml = docXml.replace(/\/\{OwnershipReference\}/g, "");

        // Wrap the Item 6 data row cleanly with {#NominatedPlots}...{/NominatedPlots}
        docXml = docXml.replace(/<w:t>\{SlNo\}<\/w:t>/g, "<w:t>{#NominatedPlots}{SlNo}</w:t>");
        docXml = docXml.replace(/<w:t>\{Remarks\}<\/w:t>/g, "<w:t>{Remarks}{/NominatedPlots}</w:t>");
      }

      // 5. Form-A Photo Image Tag Preprocessing (convert {ApplicantPhoto} to docxtemplater-image-module-free {%ApplicantPhoto})
      if (docXml.includes("{ApplicantPhoto}") && !docXml.includes("{%ApplicantPhoto}")) {
        docXml = docXml.replace(/\{ApplicantPhoto\}/g, "{%ApplicantPhoto}");
      }
      if (docXml.includes("{Photo}") && !docXml.includes("{%Photo}")) {
        docXml = docXml.replace(/\{Photo\}/g, "{%Photo}");
      }
      if (docXml.includes("{LandloserPhoto}") && !docXml.includes("{%LandloserPhoto}")) {
        docXml = docXml.replace(/\{LandloserPhoto\}/g, "{%LandloserPhoto}");
      }

      // 6. Form-A Section 7: Use NomineeBlockName for block letters in Section 7 while keeping NomineeName normal in Table 1
      if (docXml.includes("Name of the Nominee (in Block Letter)")) {
        docXml = docXml.replace(
          /(Name of the Nominee \(in Block Letter\)[\s\S]*?)\{NomineeName\}/g,
          "$1{NomineeBlockName}"
        );
      }
    }

    if (docXml && docXml.includes("TOTAL LAND") && docXml.includes("{GrandTotalLand}")) {
      const makeCell = (width: number, gridSpan: number | null, tag: string) => {
        const span = gridSpan ? `<w:gridSpan w:val="${gridSpan}"/>` : '';
        return `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="pct"/>${span}<w:vAlign w:val="center"/></w:tcPr><w:p><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/><w:jc w:val="center"/><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:b/><w:szCs w:val="22"/></w:rPr></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:b/><w:szCs w:val="22"/></w:rPr><w:t>${tag}</w:t></w:r></w:p></w:tc>`;
      };

      const cleanTotalRow = `<w:tr w:rsidR="0030065E" w:rsidTr="00CD16B9"><w:trPr><w:trHeight w:val="20"/><w:jc w:val="center"/></w:trPr>` +
        makeCell(1432, 4, 'TOTAL LAND') +
        makeCell(350, null, '{CombinedTotalArea}') +
        makeCell(456, null, '{CombinedApprovedArea}') +
        makeCell(1249, 3, '') +
        makeCell(574, null, '{CombinedDirectPurchaseArea}') +
        makeCell(347, null, '{CombinedCBAArea}') +
        makeCell(593, null, '{CombinedTotalPossessionArea}') +
        `</w:tr>`;

      const trMatches = docXml.match(/<w:tr[^>]*>[\s\S]*?<\/w:tr>/g);
      if (trMatches && trMatches.length >= 4) {
        const oldRow3 = trMatches[3];
        docXml = docXml.replace(oldRow3, cleanTotalRow);
      }
    }

    if (docXml) {
      zip.file("word/document.xml", docXml);
    }

    // Configure ImageModule for embedding photos in Word templates with zero top-offset & compact passport size
    const imageOptions = {
      centered: true,
      fileType: "docx",
      getImage(tagValue: any) {
        const buf = resolveImageBuffer(tagValue);
        if (buf) return buf;
        // Fallback transparent 1x1 PNG if image file not found on disk
        return Buffer.from(
          "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
          "base64",
        );
      },
      getSize() {
        // Photo dimensions (119px x 159px) for refined, sleek, thin 2pt (~3.5px) micro-gap on all 4 sides
        return [119, 159];
      },
    };

    const imageModule = new ImageModule(imageOptions);

    const doc = new Docxtemplater(zip, {
      paragraphLoop: true,
      linebreaks: true,
      modules: [imageModule],
      nullGetter() {
        return "";
      },
    });

    // Sanitize: convert undefined / null / NaN to empty string
    const sanitized: Record<string, any> = {};
    for (const [key, value] of Object.entries(data as Record<string, any>)) {
      if (value === null || value === undefined) {
        sanitized[key] = "";
      } else if (typeof value === "number" && isNaN(value)) {
        sanitized[key] = "";
      } else {
        sanitized[key] = value;
      }
    }

    doc.render(sanitized);

    return doc.getZip().generate({ type: "nodebuffer" });
  }
}
