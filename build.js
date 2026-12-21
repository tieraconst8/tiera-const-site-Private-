// タイラ工務店 サイトのビルド
// site/ をそのまま dist/ にコピーし、content/ の施工事例・ブログから
// 一覧と個別ページ（work-*.html / blog-*.html）、sitemap.xml を作ります。
const fs = require("fs");
const path = require("path");
const matter = require("gray-matter");
const { marked } = require("marked");
marked.setOptions({ breaks: true });

const BASE = "https://www.tiera-const.com/";
const ROOT = __dirname;
const SITE = path.join(ROOT, "site");
const DIST = path.join(ROOT, "dist");
const TPL = fs.readFileSync(path.join(ROOT, "templates", "detail.html"), "utf8");

let sharp = null;
try { sharp = require("sharp"); } catch (e) { console.warn("sharp が使えないため、画像は縮小せずにコピーします"); }

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const nl2br = (s) => esc(s).replace(/\r?\n/g, "<br>");
const strip = (h) => String(h ?? "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();

function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const name of fs.readdirSync(src)) {
    if (name.startsWith(".")) continue;
    const s = path.join(src, name), d = path.join(dst, name);
    if (fs.statSync(s).isDirectory()) copyDir(s, d); else fs.copyFileSync(s, d);
  }
}

function fmtDate(d) {
  if (!d) return "";
  const t = d instanceof Date ? d : new Date(String(d));
  if (isNaN(t)) return String(d);
  return `${t.getFullYear()}.${String(t.getMonth() + 1).padStart(2, "0")}.${String(t.getDate()).padStart(2, "0")}`;
}

function slugOf(file) {
  const base = path.basename(file, path.extname(file));
  let s = base.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/-{2,}/g, "-").replace(/^-+|-+$/g, "");
  if (/[^\x00-\x7f]/.test(base)) {           // 日本語のファイル名は、変わらない短い記号を付けて区別する
    const h = require("crypto").createHash("md5").update(base).digest("hex").slice(0, 6);
    s = s ? `${s}-${h}` : h;
  }
  return s || "item";
}

function img(src) {
  if (!src) return "";
  src = String(src).trim();
  if (/^https?:\/\//.test(src)) return src;
  return src.replace(/^\/+/, "");           // /images/uploads/x.jpg -> images/uploads/x.jpg（サイト直下の相対パス）
}
const list = (v) => (Array.isArray(v) ? v : v ? [v] : []).map((x) => (typeof x === "object" && x ? x.image || x.src || "" : x)).filter(Boolean);

function load(dir) {
  const full = path.join(ROOT, "content", dir);
  if (!fs.existsSync(full)) return [];
  const used = new Set();
  return fs.readdirSync(full).filter((f) => /\.(md|markdown)$/i.test(f)).map((f) => {
    const { data, content } = matter(fs.readFileSync(path.join(full, f), "utf8"));
    const want = data.slug ? String(data.slug).toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "") : "";
    let slug = want || slugOf(f), n = 2; const s0 = slug;
    while (used.has(slug)) slug = `${s0}-${n++}`;
    used.add(slug);
    const raw = data.body ?? content ?? "";
    const d = data.date instanceof Date ? data.date.toISOString().slice(0, 10) : data.date ? String(data.date) : "";
    return { ...data, slug, html: marked.parse(String(raw)), date: d };
  }).filter((x) => !x.draft && x.title)
    .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")) || b.slug.localeCompare(a.slug));
}

function page(file, { title, desc, ogimage, body, nav }) {
  let h = TPL.replaceAll("{{TITLE}}", esc(title)).replaceAll("{{DESC}}", esc(desc))
    .replaceAll("{{URL}}", BASE + file).replaceAll("{{OGIMAGE}}", ogimage ? BASE + img(ogimage) : BASE + "images/ogp.jpg")
    .replace("{{BODY}}", body);
  h = h.replace(`<a href="${nav}" style="text-decoration: none">`, `<a href="${nav}" aria-current="page" style="text-decoration: none; color: #3189A5">`);
  fs.writeFileSync(path.join(DIST, file), h);
}

const label = (t) => `<p style="margin: 0; font-size: 13px; font-weight: 700; letter-spacing: 0.3em; color: #86672F">${t}</p>`;
const H2 = (t) => `<h2 style="margin: 48px 0 16px; padding-left: 14px; border-left: 4px solid #3189A5; font-size: 21px; font-weight: 700; line-height: 1.6; color: #15364B">${t}</h2>`;
const PROSE = `<style>.prose{font-size:16px;line-height:2.1}.prose h2{margin:44px 0 14px;padding-left:14px;border-left:4px solid #3189A5;font-size:21px;line-height:1.6;color:#15364B}.prose h3{margin:32px 0 10px;font-size:18px;color:#15364B}.prose p{margin:0 0 18px}.prose img{max-width:100%;height:auto;display:block;margin:20px 0}.prose ul,.prose ol{padding-left:1.4em}.ph{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:14px}.ph figure{margin:0}.ph img{display:block;width:100%;aspect-ratio:4/3;object-fit:cover;background:#EAF4F5}.ph figcaption{margin-top:6px;font-size:13px;color:#4F616B}</style>`;
const back = (href, t) => `<p style="margin: 56px 0 0; text-align: center"><a href="${href}" style="display: inline-flex; align-items: center; min-height: 48px; padding: 0 26px; border: 1px solid #15364B; border-radius: 3px; color: #15364B; font-size: 14px; text-decoration: none">← ${t}</a></p>`;
const photos = (arr, cap) => arr.length ? `<div class="ph">${arr.map((s, i) => `<figure><img src="${esc(img(s))}" alt="${esc(cap)} ${i + 1}" loading="lazy"><figcaption>${esc(cap)}${arr.length > 1 ? " " + (i + 1) : ""}</figcaption></figure>`).join("")}</div>` : "";
const pill = (t) => `<span style="padding: 3px 10px; background: #15364B; color: #FFFFFF; border-radius: 999px">${esc(t)}</span>`;

// ---------- 施工事例 ----------
function works() {
  const items = load("works");
  for (const w of items) {
    const before = list(w.before), after = list(w.after);
    const cover = w.cover || after[0] || before[0] || "";
    const rows = [["地域", w.area], ["工事の場所", w.category], ["工期", w.period], ["費用の目安", w.cost], ["完成", fmtDate(w.date)]].filter((r) => r[1]);
    const body = `${PROSE}
<section style="background: #EAF4F5"><div style="max-width: 960px; margin: 0 auto; padding: 72px 32px 56px">
${label("WORKS")}
<h1 style="margin: 12px 0 0; font-size: clamp(24px, 3.4vw, 34px); font-weight: 700; line-height: 1.6; color: #15364B">${esc(w.title)}</h1>
<p style="margin: 16px 0 0; display: flex; flex-wrap: wrap; gap: 8px; font-size: 13px">${w.category ? pill(w.category) : ""}${w.area ? `<span style="color: #4F616B">${esc(w.area)}</span>` : ""}</p>
</div></section>
<section><div style="max-width: 960px; margin: 0 auto; padding: 56px 32px 96px">
${cover ? `<img src="${esc(img(cover))}" alt="${esc(w.title)}" style="display: block; width: 100%; aspect-ratio: 16 / 9; object-fit: cover">` : ""}
${rows.length ? `<dl style="margin: 32px 0 0; border-top: 1px solid #D5E3E8">${rows.map(([k, v]) => `<div style="display: flex; gap: 16px; padding: 14px 0; border-bottom: 1px solid #D5E3E8; font-size: 15px"><dt style="flex: none; width: 7em; font-weight: 700; color: #15364B">${k}</dt><dd style="margin: 0">${esc(v)}</dd></div>`).join("")}</dl>` : ""}
${w.worry ? H2("ご相談のきっかけ・お悩み") + `<p style="margin: 0; font-size: 16px; line-height: 2.1">${nl2br(w.worry)}</p>` : ""}
${before.length ? H2("施工前") + photos(before, "施工前") : ""}
${after.length ? H2("施工後") + photos(after, "施工後") : ""}
${strip(w.html) ? (/^\s*<h2/.test(w.html) ? "" : H2("ご提案と施工内容")) + `<div class="prose">${w.html}</div>` : ""}
${w.voice ? H2("お客様の声") + `<blockquote style="margin: 0; padding: 24px 28px; background: #F7FAFB; border-left: 4px solid #D9C49B; font-size: 16px; line-height: 2.1">${nl2br(w.voice)}</blockquote>` : ""}
${back("works.html", "施工事例の一覧へ")}
</div></section>
`;
    const desc = strip(w.description || w.worry || w.html).slice(0, 110) || `${w.area || "うるま市"}の${w.category || "水廻り"}リフォーム施工事例です。`;
    page(`work-${w.slug}.html`, { title: `${w.title}｜施工事例｜タイラ工務店`, desc, ogimage: cover, body, nav: "works.html" });
    w.cover_ = cover;
  }
  const cat = (c) => (["キッチン", "浴室", "トイレ", "洗面台"].includes(c) ? c : "その他");
  const cards = items.map((w) => `<a href="work-${w.slug}.html" data-cat="${esc(cat(w.category))}" style="display: block; background: #FFFFFF; text-decoration: none; color: #263B47; box-shadow: 0 10px 30px rgba(21,54,75,.06)">
${w.cover_ ? `<img src="${esc(img(w.cover_))}" alt="${esc(w.title)}" loading="lazy" style="display: block; width: 100%; aspect-ratio: 4 / 3; object-fit: cover">` : `<div style="aspect-ratio: 4 / 3; background: #EAF4F5"></div>`}
<div style="padding: 22px 24px 26px">
<p style="margin: 0; display: flex; flex-wrap: wrap; gap: 8px; align-items: center; font-size: 12px">${pill(w.category || "その他")}<span style="color: #4F616B">${esc(w.area || "")}</span></p>
<h2 style="margin: 12px 0 0; font-size: 17px; font-weight: 700; line-height: 1.7; color: #15364B">${esc(w.title)}</h2>
<p style="margin: 12px 0 0; font-size: 13px; font-weight: 700; color: #22708A">事例を見る →</p>
</div></a>`).join("\n");
  const html = items.length
    ? `<div id="posts" style="margin-top: 40px; display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 28px">\n${cards}\n</div>\n<p id="noPosts" hidden style="margin: 40px 0 0; text-align: center; color: #4F616B">この場所の施工事例はまだありません。</p>`
    : `<div style="margin-top: 56px; background: #F7FAFB; padding: 64px 40px; text-align: center">
${label("COMING SOON")}
<h2 style="margin: 12px 0 16px; font-size: clamp(22px, 2.6vw, 26px); font-weight: 700; color: #15364B">施工事例は、ただいま準備中です</h2>
<p style="margin: 0 auto; max-width: 620px; font-size: 15px">工事が完了し、お客様のご了承をいただいた事例から順に掲載していきます。Instagram もあわせてご覧ください。</p>
<a href="https://www.instagram.com/tiera8_const/" style="display: inline-flex; align-items: center; margin-top: 28px; min-height: 52px; padding: 0 28px; border: 1px solid #15364B; border-radius: 3px; font-size: 14px; font-weight: 500; letter-spacing: 0.1em; text-decoration: none">Instagram を見る →</a>
</div><div id="posts" hidden></div><p id="noPosts" hidden></p>`;
  const f = path.join(DIST, "works.html");
  fs.writeFileSync(f, fs.readFileSync(f, "utf8").replace("<!--WORKS_LIST-->", html));
  return items.map((w) => `work-${w.slug}.html`);
}

// ---------- ブログ ----------
const CATS = { blog: "代表ブログ", tips: "お役立ち情報", news: "お知らせ" };
const catKey = (c) => (CATS[c] ? c : Object.keys(CATS).find((k) => CATS[k] === c) || "news");
function blog() {
  const items = load("blog");
  for (const p of items) {
    const k = catKey(p.category);
    const hasBody = strip(p.html).length > 0;
    p.linked = hasBody;
    if (!hasBody) continue;
    const body = `${PROSE}
<article><div style="max-width: 820px; margin: 0 auto; padding: 72px 32px 96px">
<p style="margin: 0; display: flex; flex-wrap: wrap; gap: 8px; align-items: center; font-size: 13px">${pill(CATS[k])}<span style="color: #4F616B">${fmtDate(p.date)}</span></p>
<h1 style="margin: 16px 0 0; font-size: clamp(24px, 3.4vw, 32px); font-weight: 700; line-height: 1.6; letter-spacing: 0.04em; color: #15364B">${esc(p.title)}</h1>
${p.cover ? `<img src="${esc(img(p.cover))}" alt="${esc(p.title)}" style="display: block; margin-top: 32px; width: 100%; aspect-ratio: 16 / 9; object-fit: cover">` : ""}
<div class="prose" style="margin-top: 36px">${p.html}</div>
<div style="margin-top: 56px; padding: 28px; background: #F7FAFB; display: flex; flex-wrap: wrap; gap: 16px 24px; align-items: center">
<img src="images/representative.jpg" alt="代表 平良 光" style="width: 72px; height: 72px; border-radius: 50%; object-fit: cover; object-position: center 25%">
<div style="flex: 1 1 260px"><p style="margin: 0; font-size: 12px; color: #86672F; font-weight: 700; letter-spacing: 0.15em">この記事を書いた人</p><p style="margin: 4px 0 0; font-size: 17px; font-weight: 700; color: #15364B">TIERA工務店 代表　平良 光</p><p style="margin: 4px 0 0; font-size: 13px; color: #4F616B">二級建築士／1級建築施工管理技士／第二種電気工事士／2級福祉住環境コーディネーター</p></div>
</div>
${back("blog.html", "ブログの一覧へ")}
</div></article>
`;
    const desc = strip(p.description || p.html).slice(0, 110);
    page(`blog-${p.slug}.html`, { title: `${p.title}｜タイラ工務店`, desc, ogimage: p.cover, body, nav: "blog.html" });
  }
  const cards = items.map((p) => {
    const k = catKey(p.category), tag = p.linked ? "a" : "article", attr = p.linked ? `href="blog-${p.slug}.html" ` : "";
    const lead = esc(p.description || strip(p.html).slice(0, 80));
    return `<${tag} ${attr}data-cat="${k}" style="display: block; background: #FFFFFF; text-decoration: none; color: #263B47; box-shadow: 0 10px 30px rgba(21,54,75,.06)">
${p.cover ? `<img src="${esc(img(p.cover))}" alt="${esc(p.title)}" loading="lazy" style="display: block; width: 100%; aspect-ratio: 16 / 9; object-fit: cover">` : `<div style="aspect-ratio: 16 / 9; background: #15364B; color: #D9C49B; display: flex; align-items: center; justify-content: center; font-size: 14px; font-weight: 700; letter-spacing: 0.3em">${k.toUpperCase()}</div>`}
<div style="padding: 24px 26px 28px">
<p style="margin: 0; display: flex; flex-wrap: wrap; gap: 8px; align-items: center; font-size: 12px">${pill(CATS[k])}<span style="color: #4F616B">${fmtDate(p.date)}</span></p>
<h2 style="margin: 14px 0 10px; font-size: 18px; font-weight: 700; line-height: 1.7; color: #15364B">${esc(p.title)}</h2>
${lead ? `<p style="margin: 0; font-size: 14px; line-height: 2">${lead}</p>` : ""}
${p.linked ? `<p style="margin: 14px 0 0; font-size: 13px; font-weight: 700; color: #22708A">続きを読む →</p>` : ""}
</div></${tag}>`;
  }).join("\n");
  const f = path.join(DIST, "blog.html");
  fs.writeFileSync(f, fs.readFileSync(f, "utf8").replace("<!--BLOG_LIST-->", cards));
  return items.filter((p) => p.linked).map((p) => `blog-${p.slug}.html`);
}

// ---------- 画像の縮小（アップロード画像のみ） ----------
async function shrink() {
  const dir = path.join(DIST, "images", "uploads");
  if (!sharp || !fs.existsSync(dir)) return;
  for (const f of fs.readdirSync(dir)) {
    if (!/\.(jpe?g|png|webp)$/i.test(f)) continue;
    const p = path.join(dir, f);
    try {
      const buf = await sharp(p).rotate().resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
        .toFormat(/\.png$/i.test(f) ? "png" : /\.webp$/i.test(f) ? "webp" : "jpeg", { quality: 80 }).toBuffer();
      if (buf.length < fs.statSync(p).size) fs.writeFileSync(p, buf);
    } catch (e) { console.warn("画像を縮小できませんでした:", f, e.message); }
  }
}

(async () => {
  fs.rmSync(DIST, { recursive: true, force: true });
  copyDir(SITE, DIST);
  const extra = [...works(), ...blog()];
  await shrink();
  const pages = fs.readdirSync(DIST).filter((f) => f.endsWith(".html") && !extra.includes(f) && f !== "404.html");
  const pri = { "index.html": "1.0", "service.html": "0.9", "contact.html": "0.9", "works.html": "0.9", "access.html": "0.8" };
  const urls = [...pages.map((f) => [f, pri[f] || "0.6"]), ...extra.map((f) => [f, "0.7"])];
  fs.writeFileSync(path.join(DIST, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(([f, p]) => `  <url><loc>${f === "index.html" ? BASE : BASE + f}</loc><priority>${p}</priority></url>`).join("\n")}\n</urlset>\n`);
  console.log(`完了：施工事例・ブログの個別ページ ${extra.length} 件`);
})();
