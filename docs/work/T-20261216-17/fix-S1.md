# T-20261216-17 S-1 修正记录 (lead)

对应验收结论: `verdict.md` (verifier-24, RETURN, 唯一阻断项 S-1; 其余 (a)-(f) 项与 11 支套件均实测吻合).

## 1 S-1 原文

声称 `public/sp-util.js` 含 37 个函数定义, 实测为 36 个函数定义 (第 1 片 6 + 第 2 片 30) + `const NAME_JUNK`; 37 是迁出单元总数 (第 1 片 7 单元 = 6 函数 + NAME_JUNK, 第 2 片 30 函数 = 36 函数 + 1 常量). 同一计数口径错误出现在 ARCHITECTURE.md:89, test/sputilcheck.mjs:3, test/runall.mjs:368, brief.md:63 验收标准, report.md, status.md.

## 2 修正内容 (全部为文字口径, 无产品代码改动)

| 文件 | 修正后 |
| --- | --- |
| `docs/current/ARCHITECTURE.md` | `sp-util.js` 现含 36 个函数定义与 `const NAME_JUNK` (共 37 个迁出单元: 第 1 片 7 个, 第 2 片 30 个) |
| `test/sputilcheck.mjs` 头注释 | 迁出的 37 个单元 (第 1 片 6 函数 + NAME_JUNK; 第 2 片 30 个纯变换; 共 36 个函数定义 + const NAME_JUNK) |
| `test/runall.mjs` note | 37 单元迁出 (36 函数 + NAME_JUNK; 第 1 片 7 单元 + 第 2 片 30 函数) |
| `docs/work/T-20261216-17/brief.md` 验收标准 1 | 含 36 个函数定义 (第 1 片 6 + 第 2 片 30) 与 `const NAME_JUNK` (共 37 个迁出单元) |
| `docs/work/T-20261216-17/report.md` | 36 个函数定义 (第 1 片 6 + 第 2 片 30) + `const NAME_JUNK` (共 37 个迁出单元); 更新 sputilcheck / runall / ARCHITECTURE 的修正后哈希 |
| `docs/work/T-20261216-17/status.md` | 同上口径 |

未动: `public/sp-util.js` (28736 字节 SHA `1A709A61...878D2`), `public/index.html` (1323913 字节 SHA `2FE99E8F...FBD86`), `public/parts.json`, `PROJECT-MAP.md`, `server.js`, 以及任何函数体.

## 3 修正后实测 ([实测])

- `node test/sputilcheck.mjs`: 180 通过 / 0 失败, exit 0
- `node test/fwlint.mjs`: 407 文件, 零全角, exit 0
- `node test/runall.mjs --only=doc`: SUMMARY 6/6 通过, exit 0

## 4 修正后文件字节与 SHA-256 ([实测])

- `test/sputilcheck.mjs`: 17251 字节, `26F2115B557953C74602320C72E2F7CD98AB61DE755DBD4A36653055A59AB289`
- `test/runall.mjs`: 47911 字节, `2BC4D0EA3EC53E920E18FC93BA6D311D9727DE6418EAC3263ADEE97C5259CF38`
- `docs/current/ARCHITECTURE.md`: 18839 字节, `700934830B9E86E68903329B57D2DD3E029A3790DC4ABC53552F65BC1D0EF72A`
- `docs/work/T-20261216-17/brief.md`: 6767 字节, `F6B70A2DB6B9014F07CE5ACDBA5DB6B280529C470D4B5CFF05C9A0DFF4054860`
- `docs/work/T-20261216-17/report.md`: (本文件写入后另算, 以磁盘为准)
- `docs/work/T-20261216-17/status.md`: (同上)

其余非阻断观察 (S-2 fwlint 动态文件数, S-3 server.out.log 既有轮询增长, S-4 MANIFEST 未含三份测试文件) 不阻断, 已记录不改.
