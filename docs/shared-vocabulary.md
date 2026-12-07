# 共通词库接入 V1.8.2

词汇卡片可主动展开「共通辞書で確認」；没入读解支持输入原形或选中正文词汇后点击查词；记事本词汇可展开独立词典资料，也提供手动查词；全站搜索增加主动查询的独立辞书候选面板，不改变原教材搜索的排序、键盘导航或定位。专项词性/五十音学习链接到完整词库。仅主动操作时加载公开版本的分片，使用与 IT 日报相同的固定 SDK (10c9b6fec9a35a5078297f62e7d01de484403206)，不导入远程 JS。不自动对活用形作猜测，不自动匹配歧义义项。原词卡、ID、音频、进度、记事本和同步契约不修改。中文翻译和辨析是未独立审校的词典补充资料。失败不影响其他学习功能。个人笔记查询不发送文本到服务端，只按首字符分片号读取静态数据；本地查询文字不写入服务器或公共仓库。现有备份仍照常工作。统一复习入口已接入 V1.8.4。

## V1.8.4

确认词条后可打开统一复习确认页。链接仅包含公开词条身份、来源及快照指纹；不包含个人笔记、学习记录或分数。中心站重新核对表记与读音，并且必须由用户确认才新增卡片。同一词条不重复新增，旧记录不迁移、不覆盖；原教材错题、日程及音频不修改。

## V1.8.9

固定解析器版本 e82945a3d024bbb3c2dd1632885ed9cfee442a79。原精确查询优先，额外显示词性验证的形态关联、原形/正文读音证据、39 个独立表达，以及有明确原教材ID/date/scope/example的语境候选。原教材、朗读、个人记事本、ID、错题、原学习标记均不修改；独立表达只链接组件，不把组件当成整词复习卡。手动输入/记事本不推断读音角色或历史语境；前缀搜索仍只查原词典。真实教材浏览器回归验证形态和独立项。

## V1.8.9 performance maintenance

SDK 1.0.1 pinned to 813b342f11f5ac206bfa7ead5c9a2ecbdcdade06. Same public lookup contract and lexical 1.8.9 rules; indexed validated search shards, grouped batch requests, bounded completed cache and independent pending loads. No data migration, audio or lesson changes. The shared historical benchmark validated exact outputs and semantic fingerprints across 4,125 source occurrences, 1,515 queries and 294 lexical cases. Existing learner history is retained.
