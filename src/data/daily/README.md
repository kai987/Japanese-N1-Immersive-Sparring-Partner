# 自动同步日报数据

此目录用于每天的 N1 沉浸式陪练自动同步。Vite 会自动读取本目录下所有 `YYYY-MM-DD.json`，无需再修改 `history.ts`、日期下拉框或搜索索引。

2026-09-23 起，09:00、11:00 与每日12:00恢复统一遵守 [`docs/automation/README.md`](../../../docs/automation/README.md) 和 [`policy.json`](../../../docs/automation/policy.json)。原稿先保存在 `automation/n1-progress` 的带校验值记录，再原样写入 `n1-source`。正常同步与恢复都提交 `.github/n1-sync-request.json`，由 `sync-n1-daily.yml` 验证、写入目标JSON与snapshot并触发部署，不再各自直接写最终数据。上游学习模块与实际数据schema仍是字段校验依据。

## 文件名

`YYYY-MM-DD.json`，日期必须与 `lesson.date` 一致。

## 顶层结构

```json
{
  "lesson": { "...": "DailyLesson" },
  "reviewFocus": [
    { "type": "词汇", "title": "...", "detail": "..." },
    { "type": "文法", "title": "...", "detail": "..." },
    { "type": "读解", "title": "...", "detail": "..." }
  ],
  "merged": false
}
```

## lesson 必填结构

```json
{
  "date": "2026-09-10",
  "day": 12,
  "title": "当天主题（日文）",
  "subtitle": "当天主题说明（日文）",
  "estimatedMinutes": 30,
  "immersion": {
    "title": "沉浸阅读标题（日文）",
    "paragraphs": ["日文段落1", "日文段落2", "日文段落3"],
    "translations": ["中文1", "中文2", "中文3"],
    "analysis": ["解析1", "解析2", "解析3"]
  },
  "vocabulary": [
    {
      "id": "2026-09-10-v-001",
      "word": "語彙",
      "reading": "ごい",
      "meaning": "中文释义",
      "jlpt": "N1",
      "partOfSpeech": "名詞",
      "example": "日文例句。",
      "translation": "中文翻译。",
      "collocations": ["搭配1", "搭配2"],
      "nuance": "语感说明"
    }
  ],
  "grammar": [
    {
      "id": "2026-09-10-g-001",
      "pattern": "～にとどまらず",
      "meaning": "中文释义",
      "form": "接续",
      "register": "书面语",
      "frequency": 5,
      "explanation": "说明",
      "example": "日文例句。",
      "translation": "中文翻译。",
      "comparison": "相似表达对比"
    }
  ],
  "reading": {
    "title": "读解标题（日文）",
    "paragraphs": ["日文段落1", "日文段落2"],
    "question": {
      "id": "2026-09-10-q-main",
      "prompt": "筆者が最も言いたいことは何か。",
      "options": ["A内容", "B内容", "C内容", "D内容"],
      "answer": 2,
      "explanation": "中文解析",
      "optionNotes": ["A解析", "B解析", "C解析", "D解析"]
    }
  }
}
```

## 自动发布规则

- 第一期为 2026-08-30（Day 1）至 2026-12-06（Day 99），按自然日计数。第二期为 2026-12-07（Day 1）至 2027-04-22（Day 99），仅周一到周五计数。用 `node scripts/n1-automation.mjs date YYYY-MM-DD` 核对日期与 Day。历史和学习记录仍按日期区分。
- 同一天只允许一个 JSON；重跑时更新当天文件，不重复创建第二份日报。
- `vocabulary[].id`、`grammar[].id`、`reading.question.id` 必须包含日期，避免不同日期的学习状态冲突。
- 网页正文保持当前结构：沉浸阅读 → N1语彙 → N1文法 → 読解 → 誤答復習。
- `reviewFocus` 保存公开的补充学习考点，在“今日の学習”中展示；它不是个人实际错题，不能自动加入错题列表。真实错题仅由该用户提交的错误答案产生，并按题目ID跳转。
- 由同步workflow写入 `main` 后显式触发 GitHub Pages；完整Deploy和线上目标日期验证通过才算发布，不以提交成功代替。

## 検証付きインポート

Node.js 24で `npm run import:daily -- /path/to/YYYY-MM-DD.json` を実行できます。
内容が正しい場合だけ当該日を更新します。`npm run validate:content` と本番ビルドでも全教材を検証します。
`reviewFocus[].type` は既存の中国語表記に加え、日本語の `語彙`・`文法`・`読解` も受け付けます。
選択肢と `optionNotes` はそれぞれ4件、`answer` は元配列の0〜3の番号です。
画面で選択肢の順番が変わっても、JSONの配列や正解番号を書き換える必要はありません。
既存の同じIDで選択肢の意味・順番を変更すると保存回答との対応が変わるため、問題を差し替える場合は新しいIDを付けてください。

## 分类原创练习（2026-11-20用户批准，先修订Day82）

`lesson.practice` 在类型中保留可选以兼容历史课程，类型见 `src/types.ts` 的 `DailyPractice`；但 从 `policy.practice.requiredFrom` 起的正常新课必须提供完整分类题集，考试日保留轻量安排。数量仅由 `docs/automation/policy.json.practice` 规定；词汇、语法题数与NEW/REVIEW学习卡数量是两回事。`groups` 按 `category`（vocabulary、grammar、reading）分类，读解 `kind` 分为 short、medium、long、comparison、information。组中保留完整原文、可选表格及完整题目；每题含稳定日期ID、题干、四个选项、标准答案和对应的四个解析。网页仅在提交后显示标准答案和解析。

正常新课沿用修订后的Day82分类内容样式，通过现有完整同步request写入 `lesson.practice`，仍由 `sync-n1-daily.yml` 写最终daily JSON；适用日期缺少或不完整的题集会被内容验证和构建拒绝。Day82的用户授权历史修订使用 `src/data/practice/2026-11-19.json`，引用完整 `n1-source/revisions/2026-11-19-practice.md`；构建时只叠加到日期吻合的既有课，不改写冻结原稿、旧checkpoint或IT学习快照。没有此结构的旧课继续显示原 `reading.question`。有新版题集的日期保留原单题及其旧ID、选项顺序、答案记录，可从读解底部“以前の主旨問題・回答履歴”打开。

实际错题从现有私有学习记录推导，不能通过公开教材文件设置某人的错误答案。未作答、初次答对、预设考点、手动卡片标记不进入错题；真实错误后，两次确实正确才降频，记录始终保留。

## 新词与新语法全历史查重

自2026-09-09起的每日JSON为IT/AI日报必背项目镜像。词汇保持来源的真实等级标注（N1、N2、N3、N5/N4、IT/AI）；语法取当天C-4已查重子集，0～5项，不能用历史项目补齐。少于5项必须提供`lesson.grammarSelectionNote`（至少20字符）；空数组只有附有核验后的真实原因才合法，缺失grammar字段仍然失败。可记录`lesson.grammarSourceCommit`，语法卡保留level、sourceUrl、sourceForm、sourceAnchor。2026-09-18起新语法需要可定位原文的出处信息。完整来源与当天Top5对应关系需在同步时验证，不能仅以本地语法查重代替。

同一语法的表记与接续变体按`src/data/grammar-identity-rules.json`归一；不同功能不强行合并。`npm run validate:content`及生产构建会校验所有已生成镜像日期，跨日期或当日重复会阻止发布。原有独立课程、n1-source原文及错题复习不受此新项目规则删除。替换文型必须换ID，相同文型与例句的同日重跑保持ID，避免继承另一语法的掌握状态。

## 2026-09-18 起：新学＋复习与真实出现频率

原始每日JSON中的重点新词/新语法继续遵守上述新规查重；不要把复习混入这些数组伪装成新项目。展示层使用 `src/data/it-study-snapshot.json` 的上游验证结果：新学＋复习词汇目标20，语法5～8项，8只是上限；5、6、7均正常，真实不足时可保留0～4及相应说明，不固定7或凑8。新学与复习分开标记；不会重写 n1-source、沉浸正文、读解或错题队列。历史语法叠加从2026-09-09起，完整词汇补充仍从2026-09-18起。

11:00同步在当天原始JSON写入之外，必须同步同一上游发布commit的 `it-study-snapshot` Actions artifact，核对 `sourceCommit`、当天日期以及最终Deploy成功后，运行 `npm run import:study -- /path/to/study-index.json`；再执行validate:content、tests、build、浏览器测试并发布。snapshot缺失当日或来自不同上游commit时，停止，不能用昨天的snapshot冒充。

`src/lib/itStudy.ts` 独立校验新学/复习身份、同日重复、复习首次日期、当前用例、日期集合、频率及期号；原有新规语法查重未关闭。频率继承IT日报全部日期的分母，不用本站N1 Day天数。标题“第XX号”是IT日报期号，保留N1计划Day作为另一个标记。旧词条同日同义同例句复用原ID，新项目/不同例句生成稳定新ID，避免错误继承掌握状态。
