// Reads an .xlsx workbook's sheets as rows of cell text, with nothing but Node: an .xlsx is a zip
// of XML parts. Enough for a sheet saved by Excel or Google Sheets (shared and inline strings,
// numbers, booleans); styles, formulas' own text and dates as dates are not read (a date stays the
// serial number Excel stores). Used by the by-hand loads in scripts/ (#233).
import { readFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";

// Every file in the zip, by name, read from its central directory.
function unzip(bytes) {
  let end = bytes.length - 22;
  while (end >= 0 && bytes.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0) throw new Error("not a zip file");
  const count = bytes.readUInt16LE(end + 10);
  let at = bytes.readUInt32LE(end + 16);
  const files = new Map();
  for (let i = 0; i < count; i++) {
    if (bytes.readUInt32LE(at) !== 0x02014b50) throw new Error("broken zip directory");
    const method = bytes.readUInt16LE(at + 10);
    const size = bytes.readUInt32LE(at + 20);
    const nameLength = bytes.readUInt16LE(at + 28);
    const extraLength = bytes.readUInt16LE(at + 30);
    const commentLength = bytes.readUInt16LE(at + 32);
    const local = bytes.readUInt32LE(at + 42);
    const name = bytes.toString("utf8", at + 46, at + 46 + nameLength);
    const dataAt = local + 30 + bytes.readUInt16LE(local + 26) + bytes.readUInt16LE(local + 28);
    const data = bytes.subarray(dataAt, dataAt + size);
    files.set(name, method === 0 ? data : inflateRawSync(data));
    at += 46 + nameLength + extraLength + commentLength;
  }
  return files;
}

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
function unescape(text) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (whole, name) => {
    if (name[0] === "#")
      return String.fromCodePoint(
        name[1].toLowerCase() === "x" ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10),
      );
    return ENTITIES[name] ?? whole;
  });
}

// The text of every <t> in a run of XML, joined: a rich-text string is several runs.
function textOf(xml) {
  return [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => unescape(m[1])).join("");
}

// "AB" -> 27 (zero-based column index).
function columnIndex(ref) {
  const letters = ref.match(/^[A-Z]+/)[0];
  let n = 0;
  for (const c of letters) n = n * 26 + (c.charCodeAt(0) - 64);
  return n - 1;
}

// Each sheet by name: its rows, each an array of cell text ("" for an empty cell).
export function readXlsx(path) {
  const files = unzip(readFileSync(path));
  const part = (name) => files.get(name)?.toString("utf8") ?? "";
  const shared = [...part("xl/sharedStrings.xml").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) =>
    textOf(m[1]),
  );
  const rels = new Map(
    [...part("xl/_rels/workbook.xml.rels").matchAll(/<Relationship\b[^>]*>/g)].map((m) => [
      m[0].match(/Id="([^"]+)"/)[1],
      m[0].match(/Target="([^"]+)"/)[1],
    ]),
  );
  const sheets = new Map();
  for (const [tag] of part("xl/workbook.xml").matchAll(/<sheet\b[^>]*>/g)) {
    const name = unescape(tag.match(/name="([^"]*)"/)[1]);
    const target = rels.get(tag.match(/r:id="([^"]+)"/)[1]).replace(/^\/?(xl\/)?/, "");
    const xml = part(`xl/${target}`);
    const rows = [];
    for (const [, body] of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
      const row = [];
      for (const cell of body.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const attrs = cell[1];
        const inner = cell[2] ?? "";
        const ref = attrs.match(/r="([A-Z]+)\d+"/);
        const index = ref ? columnIndex(ref[1]) : row.length;
        const type = attrs.match(/t="([^"]+)"/)?.[1];
        const value = inner.match(/<v>([\s\S]*?)<\/v>/)?.[1];
        let text = "";
        if (type === "s" && value !== undefined) text = shared[Number(value)] ?? "";
        else if (type === "inlineStr") text = textOf(inner);
        else if (type === "b") text = value === "1" ? "TRUE" : "FALSE";
        else if (value !== undefined) text = unescape(value);
        while (row.length < index) row.push("");
        row[index] = text;
      }
      rows.push(row);
    }
    sheets.set(name, rows);
  }
  return sheets;
}
