import fs from "node:fs";
import { scanComments } from "./comments.mjs";

export function stripComments(text, ranges, isTsx) {
  const sorted = [...ranges].sort((a, b) => b.pos - a.pos);
  let out = text;
  for (const r of sorted) {
    const lineStart = out.lastIndexOf("\n", r.pos - 1) + 1;
    let lineEnd = out.indexOf("\n", r.end);
    if (lineEnd < 0) lineEnd = out.length;
    const before = out.slice(lineStart, r.pos);
    const after = out.slice(r.end, lineEnd);
    const onlyCommentOnLine = before.trim() === "" && after.trim() === "";
    const standaloneJsx = isTsx && before.trim() === "{" && after.trim() === "}";
    if (onlyCommentOnLine || standaloneJsx) {
      const delEnd = lineEnd < out.length ? lineEnd + 1 : lineEnd;
      out = out.slice(0, lineStart) + out.slice(delEnd);
    } else {
      const left = before.replace(/[ \t]+$/, "");
      const right = after.replace(/\r$/, "");
      out = out.slice(0, lineStart) + left + right + out.slice(lineEnd);
    }
  }
  return out;
}

function main() {
  let total = 0;
  for (const file of process.argv.slice(2)) {
    const text = fs.readFileSync(file, "utf8");
    const ranges = scanComments(file, text);
    if (ranges.length === 0) continue;
    const next = stripComments(text, ranges, /\.tsx$/i.test(file));
    fs.writeFileSync(file, next);
    total += ranges.length;
    console.log(`${file}: 移除 ${ranges.length} 处注释`);
  }
  console.log(`共移除 ${total} 处注释`);
}

if (process.argv[1] && process.argv[1].replace(/\\/g, "/").endsWith("tools/strip-comments.mjs")) main();
