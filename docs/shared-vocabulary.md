# 共通词库接入 V1.8.2

词汇卡片可主动展开「共通辞書で確認」；没入读解支持输入原形或选中正文词汇后点击查词；记事本词汇可展开独立词典资料，也提供手动查词；全站搜索增加主动查询的独立辞书候选面板，不改变原教材搜索的排序、键盘导航或定位。专项词性/五十音学习链接到完整词库。仅主动操作时加载公开版本的分片，使用与 IT 日报相同的固定 SDK (10c9b6fec9a35a5078297f62e7d01de484403206)，不导入远程 JS。不自动对活用形作猜测，不自动匹配歧义义项。原词卡、ID、音频、进度、记事本和同步契约不修改。中文翻译和辨析是未独立审校的词典补充资料。失败不影响其他学习功能。个人笔记查询不发送文本到服务端，只按首字符分片号读取静态数据；本地查询文字不写入服务器或公共仓库。现有备份仍照常工作。统一复习入口已接入 V1.8.4。

## V1.8.4

确认词条后可打开统一复习确认页。链接仅包含公开词条身份、来源及快照指纹；不包含个人笔记、学习记录或分数。中心站重新核对表记与读音，并且必须由用户确认才新增卡片。同一词条不重复新增，旧记录不迁移、不覆盖；原教材错题、日程及音频不修改。

## V1.8.9

固定解析器版本 e82945a3d024bbb3c2dd1632885ed9cfee442a79。原精确查询优先，额外显示词性验证的形态关联、原形/正文读音证据、39 个独立表达，以及有明确原教材ID/date/scope/example的语境候选。原教材、朗读、个人记事本、ID、错题、原学习标记均不修改；独立表达只链接组件，不把组件当成整词复习卡。手动输入/记事本不推断读音角色或历史语境；前缀搜索仍只查原词典。真实教材浏览器回归验证形态和独立项。

## V1.8.9 performance maintenance

SDK 1.0.1 pinned to 813b342f11f5ac206bfa7ead5c9a2ecbdcdade06. Same public lookup contract and lexical 1.8.9 rules; indexed validated search shards, grouped batch requests, bounded completed cache and independent pending loads. No data migration, audio or lesson changes. The shared historical benchmark validated exact outputs and semantic fingerprints across 4,125 source occurrences, 1,515 queries and 294 lexical cases. Existing learner history is retained.

## SDK 1.1.0 Japanese explanations

The current SDK source revision and exact Git blobs are recorded in `src/vendor/jlpt-vocab/upstream.json`. Only an explicitly opened dictionary detail requests `getEntry(id, {japanese: true})`. Lexical resolution and reference fingerprints retain the core-only path. Legacy catalogs make no additional requests. Verified Japanese sidecars are capability gated and cached; a failed sidecar never hides the core dictionary data.

Definition language defaults to Japanese, then falls back to Chinese and the original English glosses with explicit labels. The Japanese, Chinese and English controls save only `jlpt-dictionary-language-v1`, independently of learning records. Sense-bound project explanations identify AI assistance and human-review status. Dictionary source references and candidate associations are separate groups, capped at 12 records each; they never appear as confirmed JMdict senses. Both aligned explanations and references require the selected actual form/reading pair. Unaligned references are hidden when the lesson limits the supported senses. Source attribution, modification notices and full license text are available in the dictionary disclosure.

Missing Japanese data and failed sidecar reads leave Chinese/English, authored lessons and review links usable. Failed reads offer an explicit retry. `dictionary-presentation.test.ts` checks fallback and scope; `shared-japanese.spec.ts` checks language persistence, source grouping, pair exclusion, failure recovery, unchanged lesson text and handoff identity. The original legacy browser fixture still asserts zero startup requests and four requests after opening a dictionary detail.

## V1.9.3 Chinese learning notes (SDK 1.2)

Explicitly opened dictionary details request `getEntry(id, {japanese: true, learning: true})`. The optional `japanese-learning.json` is independently verified against the catalog inventory, its content hash, the original project-authored Japanese definition and the complete target sense. Old catalogs make no additional learning requests. A failure displays a separate retry notice while preserving valid core and Japanese explanations.

Japanese and Chinese modes show the project-authored Chinese learning explanation, exact-original-example translations and a collapsed usage/collocation/distinction section. English mode retains the original dictionary presentation. Existing source translations remain separately attributed. New material is explicitly AI-assisted and unreviewed, with project attribution and its CC BY-SA license; it is never presented as Tomoshi or WordNet text.

Only notes for the actual selected pair and the lesson's existing supported senses can be displayed. Empty supported scope stays empty. Language/disclosure changes operate on loaded data without further requests. Original lesson prose, audio, study storage and handoff fingerprints are unchanged. The synthetic regression fixture separately tests note loading, stale/inaccessible learning data, recovery, escaping and restricted suru associations.

本次固定 SDK 源码提交为 [`7a8587e`](https://github.com/kai987/Comprehensive-Japanese-JLPT-Vocabulary-Database/commit/7a8587e6715283f7b9f96e8e9104b53fc7a7e238)，`client.mjs` 与类型声明均按 upstream.json 中的 Git blob 校验；词汇关联与复习协议继续使用原有独立固定版本。

## 2026-12-10：N1–N5 学习资料容量兼容

共享 SDK 更新至 1.4.0，固定源码提交为 [3b97092](https://github.com/kai987/Comprehensive-Japanese-JLPT-Vocabulary-Database/commit/3b9709222d58ff5e213c522771a1dc3fee8ee145)。
N3–N5 新增例句后，共享学习说明将超过旧客户端的 5,000 条上限；本版将有界容量调整为 10,000 条，继续验证完整文件摘要、精确义项、父释义、例句顺序和 32 MiB 文件上限。
已打开的词典详情可以读取扩展后的学习说明与日中例句；词汇检索、表记／读音筛选及复习身份协议继续沿用。源码与类型声明的精确 Git blob 记在 upstream.json。
