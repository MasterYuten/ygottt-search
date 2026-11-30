/* build-cards.js —— cards.js 静态预生成脚本
 * 用法：
 *   1. 从百鸽下载 cards.zip（https://ygocdb.com/api/v0/cards.zip），解压得到 cards.json
 *   2. 将 cards.json 放在本脚本同目录（与 database/ 文件夹同级）
 *   3. 运行： node build-cards.js
 *   4. 自动生成 database/cards.js，连同其余文件一起部署即可
 * 卡池范围自动读取 database/GOAT.js / ENV408.js / ENV506.js 的 pool 字段，
 * 即「506 环境总卡池 = GOAT + 408 + 506 三池并集」，无需手动维护密码清单。
 */
const fs = require('fs');
const path = require('path');

const DB_DIR    = path.join(__dirname, 'database');
const CARDS_JSON = process.argv[2] || path.join(__dirname, 'cards.json');
const OUT_FILE  = path.join(DB_DIR, 'cards.js');

/* 密码规范化：与 cards.json 中的数字 id 直接可比（去前导零） */
function normId(v){ return String(v).replace(/\D/g, '').replace(/^0+/, '') || '0'; }

function extractPool(file){
  const txt = fs.readFileSync(path.join(DB_DIR, file), 'utf8');
  const m = txt.match(/pool:\s*`([^`]*)`/);
  if(!m) throw new Error('未能从 ' + file + ' 中提取 pool 字段');
  return m[1].split(/\s+/).filter(Boolean).map(normId);
}

const pool = new Set([
  ...extractPool('GOAT.js'),
  ...extractPool('ENV408.js'),
  ...extractPool('ENV506.js')
]);
console.log('卡池（三环境并集）:', pool.size, '张');

if(!fs.existsSync(CARDS_JSON)){
  console.error('未找到 cards.json，请先从 cards.zip 解压并放到脚本同目录：' + CARDS_JSON);
  process.exit(1);
}
const all  = JSON.parse(fs.readFileSync(CARDS_JSON, 'utf8'));
const list = Array.isArray(all) ? all : Object.values(all);
console.log('cards.json 全量:', list.length, '张');

const seen = new Set();
const out  = [];
for(const c of list){
  if(!c || c.id == null || !c.text) continue;
  const key = normId(c.id);
  if(!pool.has(key) || seen.has(key)) continue;
  seen.add(key);

  /* 轻量格式：i=密码 n=主名 x=其他译名 d=效果 t=种类 p=调整 y=类型位
   *           a=属性 r=种族 l=等级 k=攻击 e=守备（仅怪兽存数值字段） */
  const names = [c.cn_name, c.md_name, c.nwbbs_n, c.sc_name].filter(Boolean);
  const rec = {
    i: c.id,
    n: names[0] || '',
    d: c.text.desc || '',
    t: c.text.types || ''
  };
  /* 其他译名：官方简中 / 各译风中文 / 日文名与读音 / 英文名（含备用英文名）/ 字段扩展名，去重 */
  const others = [c.sc_name, c.md_name, c.nwbbs_n, c.cnocg_n, c.jp_name, c.jp_ruby,
                  c.en_name, c.wiki_en, c.md_en_n, c.set_ext]
    .filter(Boolean)
    .filter((s, i, a) => a.indexOf(s) === i && s !== rec.n);
  if(others.length) rec.x = others.join('\n');
  if(c.text.pdesc)  rec.p = c.text.pdesc;

  const d = c.data || {};
  if(d.type != null) rec.y = d.type;
  if((d.type & 1) === 1){              // 怪兽位才存筛选用数值，魔法/陷阱卡省略
    if(d.attribute)   rec.a = d.attribute;
    if(d.race)        rec.r = d.race;
    if(d.level)       rec.l = d.level;
    if(d.atk != null) rec.k = d.atk;
    if(d.def != null) rec.e = d.def;
  }
  out.push(rec);
}
out.sort((a, b) => a.i - b.i);
console.log('筛选结果:', out.length, '张');
if(!out.length){
  console.error('筛选结果为空，请确认 cards.json 与 database/ 三个环境文件配套');
  process.exit(1);
}

const header =
`/* 三战之才模式 · 本地卡库（静态预生成）
 * 由 build-cards.js 从百鸽 cards.json 按三环境并集卡池筛选生成，请勿手改。
 * 字段： i=密码(无前导零) n=主名 x=其他译名(各语言/译风) d=效果 t=种类 p=调整
 *        y=类型位 a=属性 r=种族 l=等级 k=攻击 e=守备
 * 生成时间：${new Date().toISOString().slice(0, 10)} · 收录：${out.length} 张
 */
window.DB_CARDS=`;

fs.writeFileSync(OUT_FILE, header + JSON.stringify(out) + ';\n', 'utf8');
console.log('已生成 ' + OUT_FILE + '（' + (fs.statSync(OUT_FILE).size / 1024).toFixed(1) + ' KB）');
