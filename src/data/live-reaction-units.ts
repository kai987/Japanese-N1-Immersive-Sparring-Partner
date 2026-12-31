import { validateLiveSourcePresentation } from '../lib/liveSourcePresentation.ts'
import { liveUnitCountLabel, validateLiveIdentities } from '../lib/liveIdentities.ts'
import { liveReactionGroups, type LiveReactionGroup } from './live-reactions.ts'
import { okashiBokusoGroups } from './live-reactions-2026-09-30.ts'
import { liveOctober29Groups } from './live-reactions-2026-10-29.ts'
import { liveOctober30Groups } from './live-reactions-2026-10-30.ts'
import { liveNovember3Groups } from './live-reactions-2026-11-03.ts'
import { liveNovember4Groups } from './live-reactions-2026-11-04.ts'
import { liveNovember5Groups } from './live-reactions-2026-11-05.ts'
import { liveNovember9Groups } from './live-reactions-2026-11-09.ts'
import { liveNovember13Groups } from './live-reactions-2026-11-13.ts'
import { liveNovember18Groups } from './live-reactions-2026-11-18.ts'
import { liveNovember23Groups } from './live-reactions-2026-11-23.ts'
import { liveDecember1Groups } from './live-reactions-2026-12-01.ts'
import { liveDecember7Groups } from './live-reactions-2026-12-07.ts'
import { liveDecember8Groups } from './live-reactions-2026-12-08.ts'
import { liveDecember9Groups } from './live-reactions-2026-12-09.ts'
import { liveDecember10Groups } from './live-reactions-2026-12-10.ts'
import { liveDecember11Groups } from './live-reactions-2026-12-11.ts'
import { liveDecember13Groups } from './live-reactions-2026-12-13.ts'
import { liveDecember14Groups } from './live-reactions-2026-12-14.ts'
import { liveDecember23Groups } from './live-reactions-2026-12-23.ts'
import { liveDecember28Groups } from './live-reactions-2026-12-28.ts'
import { liveDecember29Groups } from './live-reactions-2026-12-29.ts'
import { liveDecember29RobinsonGroups } from './live-reactions-2026-12-29-robinson.ts'
import { liveDecember31Groups } from './live-reactions-2026-12-31.ts'
import { liveDecember31AfternoonGroups } from './live-reactions-2026-12-31-afternoon.ts'
import { liveJanuary1Groups } from './live-reactions-2027-01-01.ts'
import { mujintoManga, osodaManga, otonaWanshoManga, otoshimonoManga, robinsonManga, tanpopoManga, weddingEveManga, yokanManga, type LiveMangaGallery } from './live-manga.ts'

export const liveCategories = [
  { id: 'grammar', label: '文法・口语' },
  { id: 'vocabulary', label: '词汇' },
  { id: 'transitivity', label: '自动词／他动词' },
  { id: 'wordplay', label: '漫画双关' },
] as const
export type LiveCategory = typeof liveCategories[number]['id']
export interface LiveUnitGroup extends LiveReactionGroup {
  category: LiveCategory
  supplement?: boolean
  source?: { kind: 'manga' | 'note'; label: string; quote: string; translation: string; readAloud?: boolean; contextReason?: string }
}
export interface LiveUnit {
  id: string
  date: string
  title: string
  description: string
  countLabel: string
  groups: LiveUnitGroup[]
  manga?: LiveMangaGallery | LiveMangaGallery[]
}

export function getLiveMangaGalleries(unit: LiveUnit): LiveMangaGallery[] {
  if (!unit.manga) return []
  return Array.isArray(unit.manga) ? unit.manga : [unit.manga]
}
// Keep every legacy ID and all legacy card data intact. Only add display categories.
const legacyCategories: LiveCategory[] = [
  'grammar', 'grammar', 'vocabulary', 'grammar', 'grammar', 'vocabulary',
  'transitivity', 'vocabulary', 'vocabulary', 'grammar', 'vocabulary',
  'vocabulary', 'vocabulary', 'vocabulary', 'vocabulary',
]
// Manga titles are display metadata, not speech or progress identities.
// 01/01: The Dragon Palace clue and パイロット・月日・年を取る・近づけば近づくほど
// match the opening TV scene. The photo omits the title.
// https://www.shogakukan.co.jp/books/09140505
// https://ameblo.jp/kuro-yokoyama/entry-12399603928.html
// 11/18 basis: 掃除・ポイ捨て・子供のくせに・生意気・腕章を腕にはめる.
// The title was identified from the notes and plot, and is now confirmed by the
// supplied Japanese title page in the paired Chinese/Japanese manga gallery.
// https://e-comi.shogakukan.co.jp/books/091408030000d0000000
// https://www.tv-asahi.co.jp/doraemon/story/0622/
// https://www.hatosan.com/ensoku/2011/07/post-36.html (original manga's cigarette butt)
// 11/13 spans two stories: the campsite rubbish/returning belongings continuation,
// then にらめっこ・よろよろ・やめさせられる・音の伝わり方を遅らせる.
// Classroom vocabulary expansions are not all claimed to be manga dialogue.
// https://e-comi.shogakukan.co.jp/books/091416610000d0000000
// https://e-comi.shogakukan.co.jp/books/091400100000d0000000
// https://ameblo.jp/kuro-yokoyama/entry-12395975933.html
// https://ameblo.jp/kuro-yokoyama/entry-12855303322.html
// https://ameblo.jp/kuro-yokoyama/entry-12855303420.html
// https://dora-world.com/contents/1895
// 09/28 basis (supplemental photos 8-10): くよくよしたって / 気を取り直す /
// 貯金を下ろす / エープリルフール match the returning-Doraemon story.
// https://e-comi.shogakukan.co.jp/books/091400070000d0000000
// https://ameblo.jp/kuro-yokoyama/entry-12398866752.html
// 10/29-30 are consecutive study notes for the same dandelion story:
// glasses/fantasy first, then moving the plant, watering and preparing for winter.
// https://e-comi.shogakukan.co.jp/books/091401080000d0000000
// https://www.tv-asahi.co.jp/doraemon/story/0005/
// https://ameblo.jp/kuro-yokoyama/entry-12403042106.html
// 11/05: https://e-comi.shogakukan.co.jp/books/091400030000d0000000
//        https://dsdb.jp/story/dz-0105 (大全集2 p497; photo shows p501)
// 11/04 basis: おすそわけ・ガムを噛む・貧弱・味が口に伝わる; photo shows 大全集5.
// 11/04: https://dora-world.com/sp/tencomi_detective/autumn19/autumn19_vol001.html
//        https://www.tv-asahi.co.jp/doraemon/story/0387/
// 11/03 basis: ブーメラン・木を征服する・勇気を褒め称える・瞬間移動.
// 11/03: https://e-comi.shogakukan.co.jp/books/091401080000d0000000
//        https://www.tv-asahi.co.jp/doraemon/story/0473/
// 09/30: https://e-comi.shogakukan.co.jp/books/091405040000d0000000
//        https://dora-world.com/contents/1514
export const liveUnits: LiveUnit[] = [
  {
    id: '2027-01-01', date: '2027-01-01', title: 'ドラえもん「竜宮城の八日間」',
    description: '《龙宫城的八天》，てんとう虫コミックス第25卷第13话。宇航员的归来为什么让静香想起了浦岛太郎？结合故事练习「月日が流れる」「近づけば近づくほど」，再辨析「べきだ／はずだ」和「一見／一目」。篇名根据龙宫线索和笔记内容判断，日中例句为学习用原创。',
    countLabel: liveUnitCountLabel(liveJanuary1Groups), groups: liveJanuary1Groups,
  },
  {
    id: '2026-12-31-afternoon', date: '2026-12-31', title: '【午後】ドラえもん「ロビンソンクルーソーセット」完結編',
    description: '下午场《鲁滨逊漂流套装》（封面《鲁滨逊漂流装置》）第345—348页。大雄为什么想趁还没露馅就回去？从岛上找食物读到还船，练习「いざとなると」「うちに」和「ボロが出る」。另有考试等课堂扩展。手机笔记原题为「【ライブ条反】26-12-31」，例句为学习用原创。',
    countLabel: liveUnitCountLabel(liveDecember31AfternoonGroups), groups: liveDecember31AfternoonGroups,
    manga: robinsonManga,
  },
  {
    id: '2026-12-31', date: '2026-12-31', title: 'ドラえもん「ロビンソンクルーソーセット」続き',
    description: '续读《鲁滨逊漂流套装》（封面《鲁滨逊漂流装置》）第341—345页。从雾中划船到木屋避雨，比较「終わったそうだ」和「潰れそう」，练习转述消息、描述变化和说明移动方向。按12月31日归档，手机笔记原题为「【ライブ条反】26-12-30」。与12月29日下午场共用漫画。词典用例单独注明，其余例句为学习用原创。',
    countLabel: liveUnitCountLabel(liveDecember31Groups), groups: liveDecember31Groups,
    manga: robinsonManga,
  },
  {
    id: '2026-12-29-robinson', date: '2026-12-29', title: 'ドラえもん「ロビンソンクルーソーセット」',
    description: '下午场《鲁滨逊漂流套装》（てんとう虫コミックス第39卷第18话）。大雄想和静香两个人尽情玩耍，坐上公园里的小船后，浓雾把他们带到了海上。围绕漂流的情节，辨析「二人きり／二人とも」「～出す」「～かける」。三张笔记中的重叠内容已合并，历史、交友等词汇为课堂扩展，例句为学习用原创。',
    countLabel: liveUnitCountLabel(liveDecember29RobinsonGroups), groups: liveDecember29RobinsonGroups,
    manga: robinsonManga,
  },
  {
    id: '2026-12-29', date: '2026-12-29', title: 'ドラえもん「のび太の結婚前夜」静香とパパの会話',
    description: '续读《大雄的结婚前夜》第619—621页。静香担心自己没有为父母做过什么，爸爸却说，女儿的出生就是第一份礼物。结合父女的对话和大雄最后的承诺，练习「ていく／てくる」、听觉与视觉的「が／に」以及「てみせる」。与12月23日、28日共用漫画。课堂扩展另作辨析，例句为学习用原创。',
    countLabel: liveUnitCountLabel(liveDecember29Groups), groups: liveDecember29Groups,
    manga: weddingEveManga,
  },
  {
    id: '2026-12-28', date: '2026-12-28', title: 'ドラえもん「のび太の結婚前夜」続き・N1聴解',
    description: '续读《大雄的结婚前夜》，与12月23日共用漫画。对照第614—618页，练习使役句、假设、推测和情绪表达。另收录「結納」词条和4道听力即答题。听力选项来自截图，第6题保留原标并附语境辨析；其余例句为学习用原创。',
    countLabel: liveUnitCountLabel(liveDecember28Groups), groups: liveDecember28Groups,
    manga: weddingEveManga,
  },
  {
    id: '2026-12-23', date: '2026-12-23', title: 'ドラえもん「のび太の結婚前夜」',
    description: '《大雄的结婚前夜》，てんとう虫コミックス第25卷第15话。静香和出木杉排练《白雪公主》，大雄却担心起自己的婚事。结合婚礼日期记错一天、披露宴和前夜祭等线索，练习受害被动、否定推量和警告的说法。日期取自手机笔记「26-12-23」。四张截图中的重复内容已合并，例句为学习用原创。',
    countLabel: liveUnitCountLabel(liveDecember23Groups), groups: liveDecember23Groups,
    manga: weddingEveManga,
  },
  {
    id: '2026-12-14', date: '2026-12-14', title: 'ドラえもん「スパイ衛星でさぐれ」',
    description: '2026年12月14日（日本时间）整理的直播条反，截图跨午夜，未推断具体开播时刻。根据13张手机笔记、汉字挑战和漫画截图（IMG_3657、3659、3660、3663、3664、3665、3666、3667、3669、3670、3671、3672、3673），从「私を巻き添えにする」开始；12月13日已有的大雨、小雨、夕立に遭う、何をしようと、何を食べようが、巻き添えを食う不重复建词条。12月10日已有的つまらない・くだらない作为语义复习并入本期「二度と行くもんか」。保留5道汉字挑战的题干及答案，其中離れる・誘う并入相应词汇；其余3题独立收录。根据小夫恶作剧、卫星拍照和原作对白交叉确认「スパイ衛星でさぐれ」（てんとう虫コミックス18巻、藤子・F・不二雄大全集19巻）。新增3张漫画截图中可核实的完整台词及语法分解；未提供完整漫画原图，不建立不完整的漫画画廊。笔记、汉字题、原作对白及原创例句分别保存，不统一标为N1。',
    countLabel: liveUnitCountLabel(liveDecember14Groups), groups: liveDecember14Groups,
  },
  {
    id: '2026-12-13', date: '2026-12-13', title: 'ドラえもん「よかん虫」',
    description: '2026年12月13日的「ライブ条反」。依据6张连续手机笔记截图（IMG_3643、3645、3651、3652、3653、3654，标题明确为26-12-13），按记录顺序合并重叠表达，最后追加用户指定的「巻き添えを食う」。「狭いながら」与完整例句、「はたして～だろうか」与完整句、「頂上に辿り着く／辿り着ける」分别合并，保留原始笔记和可能形辨析。本期重点为逆接ながらも・つつ、果たす、雨相关词汇及意向形让步。根据「おデキを潰す」「ろくでもないことが起きそう」及截图背景的先週号，与原作「よかん虫」（てんとう虫コミックス12巻、大全集5巻）的后半段剧情交叉核对，确认与12月10日、11日为同一篇漫画的连续学习。本次未提供新增漫画原图；原创例句与笔记原文分别标注，不统一标为N1。',
    countLabel: liveUnitCountLabel(liveDecember13Groups), groups: liveDecember13Groups,
  },
  {
    id: '2026-12-11', date: '2026-12-11', title: 'ドラえもん「よかん虫」',
    description: '2026年12月11日（日本时间）整理的直播条反，接续12月10日的课堂笔记。依据8张截图（IMG_3619—IMG_3626），从「工事を請け負う」开始整理；前一期已收录的「前触れ」至「誘いを断ったようなものだ」不重复添加。合并同一期截图的重叠内容，以及笔记和汉字挑战中重复的「日が沈むのを見守る」，保留5道汉字题的原始题干与答案。重点辨析克服困难的复合动词、立て替える、～ざるを得ない、結構的不同语义、尽可能的三种说法，以及「考えるんだ／考えるんじゃない」的语气。本期为连续笔记，沿用「よかん虫」篇名和前一期17张中日漫画原图；截图没有提供新的漫画篇名或原图。原笔记、汉字题和原创学习例句分别标注，不把课堂扩展表达称为漫画原句，也不将汉字挑战认定为JLPT真题。',
    countLabel: liveUnitCountLabel(liveDecember11Groups), groups: liveDecember11Groups,
    manga: yokanManga,
  },
  {
    id: '2026-12-10', date: '2026-12-10', title: 'ドラえもん「よかん虫」',
    description: '2026年12月10日（日本时间）直播条反。依据两张手机笔记截图IMG_3596.webp、IMG_3599.webp，按笔记顺序合并重叠内容，保留课堂速记。漫画篇名由第363页的道具名及第361页的「虫の知らせ」「前ぶれ」「あきれたもんだ」等内容确认。重点学习拟态词、どう系列、～でもしない限り、～さえすれば、五感与身体感觉的「がする」、征兆和口语缩略。附17张原图：彩色中文封面1张，大全集第5卷第361—368页中文彩色与日文黑白各8张。日文标题页未提供。原笔记、漫画中可核实的用语及原创学习例句分别标注，不统一标为N1，也不重复展示原笔记引用。',
    countLabel: liveUnitCountLabel(liveDecember10Groups), groups: liveDecember10Groups,
    manga: yokanManga,
  },
  {
    id: '2026-12-09', date: '2026-12-09', title: 'ドラえもん「無人島へ家出」',
    description: '2026年12月9日（日本时间）直播条反，接续12月8日的手机笔记。依据9张截图（IMG_3573、3574、3575、3576、3577、3579、3580、3581、3582），按笔记推进顺序整理。从「自ら命を絶つ」开始，前一期已有的「飲み水」「淡水魚」「忘れちゃう」「死んじゃう」「飲んじゃう」不重复收录。合并同一期重叠截图和跨行句子，保留5道汉字挑战题的题干与答案，不标为已确认的JLPT真题。重点辨析「三年経つ／三年かかる」「並びに／および」「なんとか／すんなり」「つい／ついに」「～なら、～ばいい」「～ことにする」「役に立つ／役立つ」。本期为前一期的连续笔记，暂沿用「無人島へ家出」篇名及已有13张中日对照漫画原图，截图未直接显示新篇名或提供新的漫画原图。原笔记、汉字题、中文释义和学习补充分别保存，不把补充例句称为漫画原句。',
    countLabel: liveUnitCountLabel(liveDecember9Groups), groups: liveDecember9Groups,
    manga: mujintoManga,
  },
  {
    id: '2026-12-08', date: '2026-12-08', title: 'ドラえもん「無人島へ家出」',
    description: '2026年12月8日（日本时间）直播条反。依据IMG_3565(1).webp、IMG_3566(1).webp两张连续手机笔记截图，合并重叠的「頑張ったって間に合わない」「子供だってわかる」，并将两行连续的「 あの人がいなくちゃ／生きていけないかもね」作为一条表达。学习重点为「～ようがない」「～たって」「～てもしょうがない」「～なくちゃ」「～ちゃう／～じゃう」、词义辨析、自他动词与味觉词。结合无人岛生活主题及前两期同篇笔记，暂沿用「無人島へ家出」篇名及已上传的13张中日对照漫画原图；本次截图未直接显示漫画标题，未提供新增漫画原图。原笔记速记及遮挡末尾在学习卡中注明，中文释义和日中例句为学习补充，不冒称漫画原句。',
    countLabel: liveUnitCountLabel(liveDecember8Groups), groups: liveDecember8Groups,
    manga: mujintoManga,
  },
  {
    id: '2026-12-07', date: '2026-12-07', title: 'ドラえもん「無人島へ家出」',
    description: '2026年12月7日「ライブ条反」：来自IMG_3555.webp、IMG_3556.webp两张连续手机笔记截图，按标题日期整理，重叠内容只收录一次。收录「限り」「に限って」「に限らず」「～かな」「ろくに～ない」、助词搭配、使役受身、自他动词与日常／新闻词汇。保留原笔记中的等号、中文速记和片段，学习卡另行说明适用范围及可能的误解；日中例句为学习补充。本期关联短篇由用户确认为「無人島へ家出」，与12月1日为同一篇漫画的连续学习，沿用12月1日已经上传的13张中日对照漫画原图。手机笔记中的词汇和语法拓展不冒称为漫画原句，也不推断真实事件。',
    countLabel: liveUnitCountLabel(liveDecember7Groups), groups: liveDecember7Groups,
    manga: mujintoManga,
  },
  {
    id: '2026-12-01', date: '2026-12-01', title: 'ドラえもん「無人島へ家出」',
    description: '相关短篇：無人島へ家出。根据补充的日文漫画标题页和第224—229页中「遊び歩く」「ほんのちょっと」「ぼくの決心はかたいんだ」「さっぱりわからない」「つれもどされちゃ」「なかなかよさそう」「くたびれた」等内容，与本期笔记交叉确认篇名。2026年12月1日（日本时间）整理的独立直播条反。根据15张手机笔记与汉字挑战截图，覆盖跨午夜的连续内容；不推断准确直播日期。合并重叠笔记，收录5道汉字测验原句，补充日语读音、中文释义、用法辨析及原创日中例句。疑似速记、用字错误及未完句保留来源并在卡片中说明，不当作漫画原句或统一标为N1。',
    countLabel: liveUnitCountLabel(liveDecember1Groups), groups: liveDecember1Groups,
    manga: mujintoManga,
  },

  {
    id: '2026-11-23', date: '2026-11-23', title: 'ドラえもん「大人をしかる腕章」関連・口語と語彙',
    description: '2026年11月23日的「直播条反」独立单元。依据7张直播截图（IMG_3441.PNG、IMG_3447.PNG、IMG_3450.PNG、IMG_3454.PNG、IMG_3455.PNG、IMG_3456.PNG、IMG_3457.PNG），其中备忘录可见日期「2026年11月23日 11:49」，不以手机录制时间推断准确开播时刻。关联11月18日的「大人をしかる腕章」和「叱ってほしい大人」等用语，但截图混有延伸词汇、口语和5题测验结果，不把全部笔记称作原作对白，也不推断本期另有新篇名。重复拍摄的表达只收录一次；保留原笔记中的片段、用字和语气，辨析「携わる／携える」「励む／励ます」「揉める／揉む」「ろくに～ない」等，并附读音、中文释义及原创日中例句。关联漫画沿用11月18日已经上传的中日对照原图。',
    countLabel: liveUnitCountLabel(liveNovember23Groups), groups: liveNovember23Groups,
    manga: otonaWanshoManga,
  },

  {
    id: '2026-11-18', date: '2026-11-18', title: 'ドラえもん「大人をしかる腕章」',
    description: '相关短篇：大人をしかる腕章，收录于普通单行本第33卷第6话。根据打扫、乱扔烟头、佩戴腕章及「子供のくせに」「生意気」等笔记线索，与官方目录、剧情和原作资料对照识别；篇名已由补充漫画的日文标题页确认。附16张中日对照漫画图片，按每组中文彩色、日文黑白的顺序排列。笔记标题日期：2026-11-18。整理10张连续手机笔记截图，合并重叠条目，学习条件与让步、叮嘱与祈愿、愿望表达、词义辨析及自动词／他动词。保留可见原文，补充读音、中文释义、用法要点和原创日中例句；未完句和速记简写另作说明。词汇与语法拓展仍属于课堂学习补充。',
    countLabel: liveUnitCountLabel(liveNovember18Groups), groups: liveNovember18Groups,
    manga: otonaWanshoManga,
  },
  {
    id: '2026-11-13', date: '2026-11-13', title: 'ドラえもん「落としものカムバックスプレー」・「おそだアメ」',
    description: '相关短篇：前半接续「落としものカムバックスプレー」（普通单行本第41卷第12话），后半为「おそだアメ」（第10卷第1话）。根据露营地捡垃圾、物品归还主人，以及にらめっこ、被迫听歌、延迟声音传播等笔记线索，与官方目录、剧情和原作文字对照识别。整理日期：2026-11-13（日本时间），不是已确认的直播日期。整理13张手机笔记截图，合并重叠内容，学习日常口语、词义辨析、使役受身及自动词／他动词。保留可见笔记原文，另附读音、中文释义、用法辨析和原创日中例句；未完句明确标注。词汇与语法拓展仍属于课堂学习补充。',
    countLabel: liveUnitCountLabel(liveNovember13Groups), groups: liveNovember13Groups,
    manga: [otoshimonoManga, osodaManga],
  },
  {
    id: '2026-11-09', date: '2026-11-09', title: 'ドラえもん「落としものカムバックスプレー」',
    description: '篇名来自漫画封面。整理 2026-11-09 的四张连续直播笔记照片，合并重叠条目，补充读音、中文释义和原创日中例句。学习主题包括落ちる／落とす、让步条件、て形表达与会话中的话题转换。',
    countLabel: liveUnitCountLabel(liveNovember9Groups), groups: liveNovember9Groups,
    manga: otoshimonoManga,
  },
  {
    id: '2026-11-05', date: '2026-11-05', title: 'ドラえもん「ママをとりかえっこ」',
    description: '短篇篇名：ママをとりかえっこ（交换妈妈）。收录于普通单行本第3卷第3话、大全集第2卷第497页起；截图背景可见的第501页属于本篇。学习主题：取り替える・だって・条件と口語表現。笔记标题日期：2026-11-05。来自3张连续手机笔记照片，合并重叠的「Aというか、Bというか」和「戸棚」。原笔记、语境辨析和原创日中例句分别标注；简写和未完片段保留原貌并补充说明。',
    countLabel: liveUnitCountLabel(liveNovember5Groups), groups: liveNovember5Groups,
  },
  {
    id: '2026-11-04', date: '2026-11-04', title: 'ドラえもん「おすそわけガム」',
    description: '相关短篇：おすそわけガム，收录于普通单行本第11卷。根据截图中的大全集第5卷、笔记内容与官方剧情对照识别。学习主题：おすそわけ・口語文法・五感の表現。笔记标题日期：2026-11-04。整理4张连续手机笔记照片，合并截图重叠部分。原笔记保留简写及疑似笔误，学习卡另标常用写法，并补充中文释义和日中例句。',
    countLabel: liveUnitCountLabel(liveNovember4Groups), groups: liveNovember4Groups,
  },
  {
    id: '2026-11-03', date: '2026-11-03', title: 'ドラえもん「スリルブーメラン」',
    description: '相关短篇：スリルブーメラン，收录于普通单行本第18卷第2话。根据笔记与官方剧情对照识别；照片未直接显示漫画篇名。学习主题：感情の擬態語・紛らわしい表現。笔记标题日期：2026-11-03。来自3张连续手机笔记照片，合并重叠内容。保留原笔记的写法，并将用法辨析、规范写法和原创学习例句分别标注；不将全部表达标为N1。',
    countLabel: liveUnitCountLabel(liveNovember3Groups), groups: liveNovember3Groups,
  },
  {
    id: '2026-10-30', date: '2026-10-30', title: 'ドラえもん「タンポポ空を行く」',
    description: '相关短篇：タンポポ空を行く，收录于普通单行本第18卷第20话，接续10月29日的同篇学习。补充照片中的「庭の隅に植え替える」「のどがカラカラ」「水まきをする」「冬に備える」「のび太にならないように」与原作中照顾蒲公英、植物缺水及蚂蚁备冬的情节对应。学习主题：抜き出す・授受・口語と時間の表現。笔记标题日期：2026-10-30。来自5张连续手机笔记照片，合并重叠部分，收录该标题下的64条笔记和4句无独立日期的口语补充。照片中已有的10月29日内容仍保留在原单元，不重复收录。原笔记、用法辨析和学习例句分别标注，不将全部表达标为N1。',
    countLabel: liveUnitCountLabel(liveOctober30Groups), groups: liveOctober30Groups,
    manga: tanpopoManga,
  },
  {
    id: '2026-10-29', date: '2026-10-29', title: 'ドラえもん「タンポポ空を行く」',
    description: '相关短篇：タンポポ空を行く，收录于普通单行本第18卷第20话。根据补充照片中的眼镜、幻想及「そう見えるだけ」等线索，与道具「ファンタグラス」和10月30日连续笔记中的蒲公英情节交叉核对；两期为同一短篇的连续学习。学习主题：移動の「を」・断り方・見え方。笔记标题日期：2026-10-29。来自两张连续手机笔记截图，重叠部分合并为35条表达、16组知识点。原笔记与补充辨析、学习例句分别标注；保留简写并说明适用语境，不将全部表达标为N1。',
    countLabel: liveUnitCountLabel(liveOctober29Groups), groups: liveOctober29Groups,
    manga: tanpopoManga,
  },
  {
    id: '2026-09-30-okashi-bokuso', date: '2026-09-30', title: 'ドラえもん「おかし牧場」',
    description: '短篇篇名：おかし牧場，收录于普通单行本第24卷第6话。「おかし牧草」是篇中道具名；保留原单元链接与学习标记。整理日期：2026-09-30。来自提供的5张漫画截图与手机笔记的可见文字，收录25个核心知识点及3组补充辨析。每张卡区分漫画原句、手机笔记和学习例句；单元日期不是漫画出版或直播播出日期。',
    countLabel: liveUnitCountLabel(okashiBokusoGroups), groups: okashiBokusoGroups,
  },
  {
    id: '2026-09-28', date: '2026-09-28', title: 'ドラえもん「帰ってきたドラえもん」',
    description: '相关短篇：帰ってきたドラえもん（哆啦A梦回来了），收录于普通单行本第7卷第1话。根据补充照片中的「くよくよしたって」「気を取り直す」「貯金を下ろす」「エープリルフール」，与原作中振作起来、被愚人节谎言戏弄及准备买铜锣烧的情节交叉核对。笔记中的词汇拓展仍属于学习补充。来自提供的2026-09-28直播笔记截图。原有15组、64条表达与学习标记保持不变；不同难度的词汇、口语与语法不统一标为N1。',
    countLabel: liveUnitCountLabel(liveReactionGroups.map((group, index) => ({ ...group, category: legacyCategories[index] }))),
    groups: liveReactionGroups.map((group, index) => ({ ...group, category: legacyCategories[index] })),
  },
]

validateLiveIdentities(liveUnits)
validateLiveSourcePresentation(liveUnits)

export function liveUnitFromSearch(search: string): LiveUnit {
  const id = new URLSearchParams(search).get('live-unit')
  return liveUnits.find(unit => unit.id === id) ?? liveUnits[0]
}
