// 从旧成品 bundle 里把内联的 26 张菜品图拆回独立文件。
// 旧构建把 client/src/assets/dishes/dish-01..26.jpg 以 data URI 内联进了 JS，
// 源码仓库没带二进制图；这里按 bundle 中的出现顺序还原（构建顺序与导入顺序一致）。
import fs from "node:fs";
import path from "node:path";

const bundle = process.argv[2] ?? "public/assets/index-21xm0xr6.js";
const outDir = process.argv[3] ?? "client/public/dishes";
const src = fs.readFileSync(bundle, "utf8");
const re = /data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)/g;

fs.mkdirSync(outDir, { recursive: true });
let m;
let n = 0;
const seen = new Set();
while ((m = re.exec(src))) {
  const [, ext, b64] = m;
  if (seen.has(b64)) continue; // 同一张图只写一次
  seen.add(b64);
  n += 1;
  const file = path.join(outDir, `dish-${String(n).padStart(2, "0")}.${ext === "jpeg" ? "jpg" : ext}`);
  fs.writeFileSync(file, Buffer.from(b64, "base64"));
  console.log(`${file}  ${(Buffer.from(b64, "base64").length / 1024).toFixed(1)} KB`);
}
console.log(`共 ${n} 张`);
