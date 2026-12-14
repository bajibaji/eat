import ts from "typescript";

export function scanTs(text, isTsx) {
  const sf = ts.createSourceFile(isTsx ? "x.tsx" : "x.ts", text, ts.ScriptTarget.Latest, true, isTsx ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const seen = new Set();
  const out = [];
  const add = (list) => {
    if (!list) return;
    for (const r of list) {
      const key = r.pos + ":" + r.end;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ pos: r.pos, end: r.end });
    }
  };
  const visit = (node) => {
    const children = node.getChildren(sf);
    if (children.length === 0) {
      add(ts.getLeadingCommentRanges(text, node.pos));
      add(ts.getTrailingCommentRanges(text, node.end));
      return;
    }
    for (const c of children) visit(c);
  };
  visit(sf);
  add(ts.getLeadingCommentRanges(text, sf.endOfFileToken.pos));
  out.sort((a, b) => a.pos - b.pos);
  return out;
}

export function scanCss(text) {
  const out = [];
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (c === '"' || c === "'") {
      const q = c;
      i++;
      while (i < text.length && text[i] !== q) {
        if (text[i] === "\\") i++;
        i++;
      }
      i++;
      continue;
    }
    if (c === "/" && text[i + 1] === "*") {
      const start = i;
      const close = text.indexOf("*/", i + 2);
      const stop = close < 0 ? text.length : close + 2;
      out.push({ pos: start, end: stop });
      i = stop;
      continue;
    }
    i++;
  }
  return out;
}

export function scanHtml(text) {
  const out = [];
  const re = /<!--[\s\S]*?-->/g;
  let m;
  while ((m = re.exec(text))) out.push({ pos: m.index, end: m.index + m[0].length });
  const scriptRe = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let s;
  while ((s = scriptRe.exec(text))) {
    if (/\bsrc\s*=/i.test(s[1])) continue;
    const bodyStart = s.index + s[0].indexOf(">") + 1;
    for (const r of scanTs(s[2], false)) out.push({ pos: bodyStart + r.pos, end: bodyStart + r.end });
  }
  const styleRe = /<style\b[^>]*>([\s\S]*?)<\/style>/gi;
  let t;
  while ((t = styleRe.exec(text))) {
    const bodyStart = t.index + t[0].indexOf(">") + 1;
    for (const r of scanCss(t[1])) out.push({ pos: bodyStart + r.pos, end: bodyStart + r.end });
  }
  out.sort((a, b) => a.pos - b.pos);
  return out;
}

export function scanSql(text) {
  const out = [];
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (c === "'") {
      i++;
      while (i < text.length) {
        if (text[i] === "'") {
          if (text[i + 1] === "'") {
            i += 2;
            continue;
          }
          break;
        }
        i++;
      }
      i++;
      continue;
    }
    if (c === "-" && text[i + 1] === "-") {
      const start = i;
      const nl = text.indexOf("\n", i);
      const stop = nl < 0 ? text.length : nl;
      out.push({ pos: start, end: stop });
      i = stop;
      continue;
    }
    if (c === "/" && text[i + 1] === "*") {
      const start = i;
      const close = text.indexOf("*/", i + 2);
      const stop = close < 0 ? text.length : close + 2;
      out.push({ pos: start, end: stop });
      i = stop;
      continue;
    }
    i++;
  }
  return out;
}

export function scanJsonc(text) {
  const out = [];
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (c === '"') {
      i++;
      while (i < text.length && text[i] !== '"') {
        if (text[i] === "\\") i++;
        i++;
      }
      i++;
      continue;
    }
    if (c === "/" && text[i + 1] === "/") {
      const start = i;
      const nl = text.indexOf("\n", i);
      const stop = nl < 0 ? text.length : nl;
      out.push({ pos: start, end: stop });
      i = stop;
      continue;
    }
    if (c === "/" && text[i + 1] === "*") {
      const start = i;
      const close = text.indexOf("*/", i + 2);
      const stop = close < 0 ? text.length : close + 2;
      out.push({ pos: start, end: stop });
      i = stop;
      continue;
    }
    i++;
  }
  return out;
}

export function scanComments(file, text) {
  if (/\.tsx$/i.test(file)) return scanTs(text, true);
  if (/\.(ts|mts|cts|js|mjs|cjs)$/i.test(file)) return scanTs(text, false);
  if (/\.css$/i.test(file)) return scanCss(text);
  if (/\.html?$/i.test(file)) return scanHtml(text);
  if (/\.sql$/i.test(file)) return scanSql(text);
  if (/\.jsonc?$/i.test(file)) return scanJsonc(text);
  return [];
}

export function lineOf(text, pos) {
  let n = 1;
  for (let i = 0; i < pos && i < text.length; i++) if (text[i] === "\n") n++;
  return n;
}
