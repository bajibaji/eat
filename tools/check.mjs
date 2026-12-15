import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { scanComments, lineOf } from "./comments.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const failures = [];
let total = 0;

function rel(p) {
  return path.relative(root, p).replace(/\\/g, "/");
}

function ok(label) {
  total++;
  console.log(`✓ ${label}`);
}

function bad(label, detail) {
  total++;
  failures.push(label);
  console.log(`✗ ${label}`);
  if (detail) console.log(detail);
}

const SOURCE_EXT = /\.(ts|tsx|mts|cts|js|mjs|cjs|css|html|sql|jsonc|json)$/i;
const SCAN_ENTRIES = [
  "worker.js",
  "vite.config.ts",
  "tsconfig.json",
  "wrangler.jsonc",
  "package.json",
  "client/index.html",
  "client/src",
  "tools",
  "migrations",
];
const SKIP_DIRS = new Set(["node_modules", ".wrangler", ".git", "public", "dist"]);

function walk(entry, out) {
  const full = path.join(root, entry);
  if (!fs.existsSync(full)) return;
  const st = fs.statSync(full);
  if (st.isDirectory()) {
    for (const name of fs.readdirSync(full)) {
      if (SKIP_DIRS.has(name)) continue;
      walk(path.join(entry, name), out);
    }
    return;
  }
  if (SOURCE_EXT.test(entry)) out.push(full);
}

const files = [];
for (const entry of SCAN_ENTRIES) walk(entry, files);

const commentHits = [];
for (const file of files) {
  const text = fs.readFileSync(file, "utf8");
  const ranges = scanComments(file, text);
  for (const r of ranges) {
    const line = lineOf(text, r.pos);
    const snippet = text.slice(r.pos, r.end).split(/\r?\n/)[0].trim().slice(0, 80);
    commentHits.push(`${rel(file)}:${line}  ${snippet}`);
  }
}
if (commentHits.length === 0) {
  ok(`源码零注释（扫描 ${files.length} 个文件）`);
} else {
  bad(`发现 ${commentHits.length} 处注释，请全部删除`, commentHits.join("\n"));
}

const syntax = spawnSync(process.execPath, ["--check", "worker.js"], { cwd: root, encoding: "utf8" });
if (syntax.status === 0) {
  ok("worker.js 语法检查通过");
} else {
  bad("worker.js 语法检查失败", (syntax.stderr || syntax.stdout || "").trim());
}

const tsc = path.join(root, "node_modules", "typescript", "bin", "tsc");
if (!fs.existsSync(tsc)) {
  bad("TypeScript 类型检查未执行", "缺少 node_modules/typescript，请先运行 npm install");
} else {
  const res = spawnSync(process.execPath, [tsc, "--noEmit", "-p", "tsconfig.json"], { cwd: root, encoding: "utf8" });
  if (res.status === 0) {
    ok("TypeScript 类型检查通过");
  } else {
    bad("TypeScript 类型检查失败", ((res.stdout || "") + (res.stderr || "")).trim().slice(0, 6000));
  }
}

for (const cfg of ["package.json", "tsconfig.json", "wrangler.jsonc"]) {
  try {
    const data = JSON.parse(fs.readFileSync(path.join(root, cfg), "utf8"));
    if (cfg === "wrangler.jsonc") {
      const issues = [];
      if (data.main !== "worker.js") issues.push("main 应为 worker.js");
      if (!data.assets || data.assets.directory !== "./public") issues.push("assets.directory 应为 ./public");
      if (!data.assets || data.assets.run_worker_first !== true) issues.push("assets.run_worker_first 应为 true");
      if (!Array.isArray(data.d1_databases) || !data.d1_databases.some((d) => d.binding === "DB")) issues.push("缺少 D1 绑定 DB");
      if (!Array.isArray(data.kv_namespaces) || !data.kv_namespaces.some((k) => k.binding === "IMAGES")) issues.push("缺少 KV 绑定 IMAGES");
      if (issues.length === 0) ok("wrangler.jsonc 合法且绑定齐全");
      else bad("wrangler.jsonc 校验失败", issues.join("\n"));
    } else if (cfg === "package.json") {
      const issues = [];
      if (data.packageManager) issues.push("packageManager 字段会让 Workers Builds 改用 bun，请删除");
      if (!data.scripts || !data.scripts.build) issues.push("缺少 build 脚本");
      if (!data.scripts || !data.scripts["build:app"]) issues.push("缺少 build:app 脚本");
      if (!data.scripts || !data.scripts.check) issues.push("缺少 check 脚本");
      if (issues.length === 0) ok("package.json 合法");
      else bad("package.json 校验失败", issues.join("\n"));
    } else {
      ok(`${cfg} 合法`);
    }
  } catch (e) {
    bad(`${cfg} JSON 解析失败`, String(e && e.message ? e.message : e));
  }
}

const distIndex = path.join(root, "public", "index.html");
if (!fs.existsSync(distIndex)) {
  bad("构建产物缺失", "public/index.html 不存在，请运行 npm run build:app");
} else {
  const html = fs.readFileSync(distIndex, "utf8");
  const refs = [...html.matchAll(/(?:src|href)="\/(?!\/)([^"]+)"/g)].map((m) => m[1]);
  const missing = refs.filter((p) => !fs.existsSync(path.join(root, "public", p)));
  if (refs.length === 0) {
    bad("public/index.html 未引用任何构建资源", "请运行 npm run build:app 重新生成");
  } else if (missing.length > 0) {
    bad("public/index.html 引用的资源缺失", missing.join("\n"));
  } else {
    ok(`public/index.html 引用的 ${refs.length} 个资源齐全`);
  }
}

const migDir = path.join(root, "migrations");
const migFiles = fs.existsSync(migDir) ? fs.readdirSync(migDir).filter((f) => f.endsWith(".sql")).sort() : [];
const badMig = migFiles.filter((f) => !/^\d{4}_[a-z0-9_]+\.sql$/.test(f));
if (migFiles.length === 0) {
  bad("migrations 目录为空");
} else if (badMig.length > 0) {
  bad("迁移文件命名不合规", badMig.join("\n"));
} else {
  ok(`迁移文件命名规范（${migFiles.length} 个）`);
}

const updatesFile = path.join(root, "client", "src", "updates.ts");
const UPDATE_BANNED_WORDS = [
  "Worker",
  "D1",
  "SQL",
  "API",
  "JSON",
  "cookie",
  "HttpOnly",
  "PR",
  "commit",
  "npm",
  "wrangler",
  "getState",
  "wishes",
  "ROADMAP",
  "HANDOFF",
  "SKILL",
  ".claude",
  "token",
  "Key",
  "bug",
  "debug",
  "迁移",
  "索引",
  "约束",
  "冒烟",
  "接口",
  "静态资源",
  "缓存",
  "流式",
  "按需加载",
  "webp",
  "部署",
  "脚本",
  "配置",
  "内部包",
  "一键",
  "无缝",
  "丝滑",
  "赋能",
  "闭环",
  "极致",
];
if (!fs.existsSync(updatesFile)) {
  bad("更新公告文案口吻检查未执行", "找不到 client/src/updates.ts");
} else {
  const updatesText = fs.readFileSync(updatesFile, "utf8");
  const marks = [...updatesText.matchAll(/version:\s*"([^"]+)"/g)].map((m) => ({ version: m[1], pos: m.index }));
  const toneHits = [];
  let changedBlocks = 0;
  for (let i = 0; i < marks.length; i++) {
    const start = marks[i].pos;
    const end = i + 1 < marks.length ? marks[i + 1].pos : updatesText.length;
    const chunk = updatesText.slice(start, end);
    const ci = chunk.indexOf("changed:");
    if (ci === -1) continue;
    changedBlocks++;
    const arr = chunk.slice(ci);
    const endBracket = arr.indexOf("],");
    const content = endBracket === -1 ? arr : arr.slice(0, endBracket);
    const strings = [...content.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((x) => x[1]);
    for (const s of strings) {
      for (const w of UPDATE_BANNED_WORDS) {
        const ascii = /^[A-Za-z0-9_.]+$/.test(w);
        let hit = false;
        if (ascii) {
          const escaped = w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          hit = new RegExp(`(^|[^A-Za-z0-9_])${escaped}([^A-Za-z0-9_]|$)`, "i").test(s);
        } else {
          hit = s.includes(w);
        }
        if (hit) toneHits.push(`${marks[i].version} 出现「${w}」：${s.slice(0, 36)}…`);
      }
    }
  }
  if (toneHits.length === 0) {
    ok(`更新公告文案口吻（${changedBlocks} 条 changed 无行话、无 AI 腔）`);
  } else {
    bad(`更新公告里出现太专业或 AI 味的词（${toneHits.length} 处），请改成家里人能看懂、俏皮些的说法`, toneHits.join("\n"));
  }
}

const tracked = spawnSync("git", ["ls-files"], { cwd: root, encoding: "utf8" });
if (tracked.status === 0) {
  const list = new Set(tracked.stdout.split(/\r?\n/).filter(Boolean));
  const banned = ["bun.lock", ".dev.vars"].filter((f) => list.has(f));
  if (banned.length === 0) {
    ok("bun.lock 与 .dev.vars 未被 git 跟踪");
  } else {
    bad("以下文件不应被 git 跟踪", banned.join("\n"));
  }
}

if (failures.length === 0) {
  console.log(`\n静态门检查全部通过（${total} 项）`);
} else {
  console.log(`\n静态门检查未通过：${failures.length}/${total} 项失败`);
  process.exit(1);
}
