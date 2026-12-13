import type { LiveUnitGroup } from './live-reaction-units.ts'

// 2026-12-13: six overlapping phone notes plus the user's final expression.
// The archival source is never rendered above a duplicate teaching card.
// Examples are original study material; no unidentified manga is asserted.
export const liveDecember13Groups: LiveUnitGroup[] = [
  {
    "id": "live-2026-12-13-recent",
    "title": "この間・こないだ",
    "subtitle": "前些日子与口语读法",
    "category": "vocabulary",
    "entries": [
      {
        "id": "live-2026-12-13-entry-recent-recent",
        "expression": "この間",
        "reading": "このあいだ",
        "meaning": "前些日子；前不久",
        "note": "一般写「この間」，常读「このあいだ」；也可表示这段期间，视语境而定。"
      },
      {
        "id": "live-2026-12-13-entry-recent-casual",
        "expression": "こないだ",
        "reading": "こないだ",
        "meaning": "前些日子（口语）",
        "note": "「このあいだ」的口语音变，较随意；正式表达可用「先日」。"
      }
    ],
    "points": [
      "「この間」表示过去不久的某个时候；「こないだ」意思相近但语体更随意。"
    ],
    "examples": [
      {
        "id": "live-2026-12-13-example-recent-recent",
        "japanese": "この間、大学の友人と京都駅で会った。",
        "chinese": "前些日子，我在京都站遇到了大学的朋友。"
      },
      {
        "id": "live-2026-12-13-example-recent-casual",
        "japanese": "こないだ話した件、覚えてる？",
        "chinese": "还记得前几天说的那件事吗？"
      }
    ],
    "source": {
      "kind": "note",
      "label": "手机笔记 · IMG_3643(1).webp／IMG_3645(1).webp",
      "quote": "この間＝こないだ",
      "translation": "保留截图速记或用户补充；中文释义、用法辨析及勘误见学习卡。例句均为原创学习补充，不作为漫画原句。",
      "readAloud": false
    }
  },
  {
    "id": "live-2026-12-13-obligation",
    "title": "返さなくちゃ",
    "subtitle": "口语中的义务与必要",
    "category": "grammar",
    "entries": [
      {
        "id": "live-2026-12-13-entry-obligation-return",
        "expression": "返さなくちゃ",
        "reading": "かえさなくちゃ",
        "meaning": "得还回去；必须归还",
        "note": "「返さなくては（いけない）」的口语缩略，也可说「返さなきゃ」。"
      }
    ],
    "points": [
      "「返す」为五段动词，否定形「返さない」；「なくちゃ」在本条中表示必要，而非过去时。"
    ],
    "examples": [
      {
        "id": "live-2026-12-13-example-obligation-return",
        "japanese": "借りた本を明日までに返さなくちゃ。",
        "chinese": "借来的书必须在明天之前还回去。"
      }
    ],
    "source": {
      "kind": "note",
      "label": "手机笔记 · IMG_3643(1).webp／IMG_3645(1).webp",
      "quote": "返さなくちゃ",
      "translation": "保留截图速记或用户补充；中文释义、用法辨析及勘误见学习卡。例句均为原创学习补充，不作为漫画原句。",
      "readAloud": false
    }
  },
  {
    "id": "live-2026-12-13-concession",
    "title": "～ながらも・残念ながら",
    "subtitle": "逆接、让步与固定表达",
    "category": "grammar",
    "entries": [
      {
        "id": "live-2026-12-13-entry-concession-pattern",
        "expression": "～ながらも",
        "reading": "ながらも",
        "meaning": "虽然……却……；尽管……仍然……",
        "note": "这里是逆接用法，可与「～が」「～ものの」比较，但接续和语气并非完全相同。"
      },
      {
        "id": "live-2026-12-13-entry-concession-home",
        "expression": "狭いながらもかわいい我が家",
        "reading": "せまいながらもかわいいわがや",
        "meaning": "虽然狭小，却是可爱的家",
        "note": "「狭いながら」也是截图中的简写；い形容词直接接「ながら（も）」。"
      },
      {
        "id": "live-2026-12-13-entry-concession-regret",
        "expression": "残念ながら",
        "reading": "ざんねんながら",
        "meaning": "遗憾的是；很可惜",
        "note": "常作为句首的固定表达，说明说话人的遗憾，不必译成同时进行。"
      },
      {
        "id": "live-2026-12-13-entry-concession-beauty",
        "expression": "美人ながら",
        "reading": "びじんながら",
        "meaning": "虽然是美人……",
        "note": "名词直接接「ながら」可表让步；原笔记没有后半句，具体对比未确定。"
      }
    ],
    "points": [
      "逆接「ながら（も）」接动词ます形去ます、い形容词辞书形、な形容词词干或名词等；「ながらも」的「も」可加强让步。",
      "不要与「音楽を聴きながら勉強する」的同时进行义混淆。「ものの」多接普通形，名词或な形容词的接续也需另行判断。"
    ],
    "examples": [
      {
        "id": "live-2026-12-13-example-concession-pattern",
        "japanese": "不安を感じながらも、新しい仕事に挑戦した。",
        "chinese": "虽然感到不安，还是挑战了新工作。"
      },
      {
        "id": "live-2026-12-13-example-concession-home",
        "japanese": "狭いながらも、落ち着ける我が家が好きだ。",
        "chinese": "虽然家很小，但我喜欢这个能让人放松的家。"
      },
      {
        "id": "live-2026-12-13-example-concession-regret",
        "japanese": "残念ながら、今回は参加できません。",
        "chinese": "很遗憾，这次无法参加。"
      },
      {
        "id": "live-2026-12-13-example-concession-beauty",
        "japanese": "彼女は美人ながら、容姿だけで評価されることを好まない。",
        "chinese": "她虽然是美女，却不喜欢仅凭外貌受到评价。"
      }
    ],
    "source": {
      "kind": "note",
      "label": "手机笔记 · IMG_3643(1).webp／IMG_3645(1).webp／IMG_3651(1).webp",
      "quote": "ながらも＝が＝ものの\n狭いながらもかわいい我が家\n狭いながら\n残念ながら\n美人ながら",
      "translation": "保留截图速记或用户补充；中文释义、用法辨析及勘误见学习卡。例句均为原创学习补充，不作为漫画原句。",
      "readAloud": false
    }
  },
  {
    "id": "live-2026-12-13-awareness",
    "title": "Aになりながら・Aと知りながら・Aと思いながら・Aと知りつつ",
    "subtitle": "明知、想法与行为之间的关系",
    "category": "grammar",
    "entries": [
      {
        "id": "live-2026-12-13-entry-awareness-become",
        "expression": "Aになりながら",
        "reading": "えーになりながら",
        "meaning": "成为A的同时；虽已成为A……",
        "note": "A是占位符，片段不能单独确定为同时还是让步；让步时常强调身份或状态与后项不一致。"
      },
      {
        "id": "live-2026-12-13-entry-awareness-know",
        "expression": "Aと知りながら",
        "reading": "えーとしりながら",
        "meaning": "明知A却……",
        "note": "「と」标记所知的内容，A须替换为合适的命题；名词或な形容词谓语常用「だと」。"
      },
      {
        "id": "live-2026-12-13-entry-awareness-think",
        "expression": "Aと思いながら",
        "reading": "えーとおもいながら",
        "meaning": "一边想着A；虽然认为A却……",
        "note": "根据后项判断同时或逆接；原文是句型片段。"
      },
      {
        "id": "live-2026-12-13-entry-awareness-know-tsutsu",
        "expression": "Aと知りつつ",
        "reading": "えーとしりつつ",
        "meaning": "明知A却……",
        "note": "「つつ」接动词ます形去ます；「知りつつ（も）」常见于书面语中的让步。"
      }
    ],
    "points": [
      "「知りながら」「知りつつ」均可表示明知某事仍采取相反行动；后者相对书面。",
      "「ながら／つつ」也能表示同时进行；不可见到句型就一律理解为逆接。"
    ],
    "examples": [
      {
        "id": "live-2026-12-13-example-awareness-become",
        "japanese": "責任者になりながら、必要な報告を怠っていた。",
        "chinese": "虽已成为负责人，却疏于进行必要的汇报。"
      },
      {
        "id": "live-2026-12-13-example-awareness-know",
        "japanese": "危険だと知りながら、無理をしてしまった。",
        "chinese": "明知有危险，还是勉强去做了。"
      },
      {
        "id": "live-2026-12-13-example-awareness-think",
        "japanese": "難しいと思いながらも、最後まで諦めなかった。",
        "chinese": "虽然觉得很难，但直到最后也没有放弃。"
      },
      {
        "id": "live-2026-12-13-example-awareness-know-tsutsu",
        "japanese": "問題があると知りつつ、対応を先延ばしにしていた。",
        "chinese": "明知存在问题，却一直拖延处理。"
      }
    ],
    "source": {
      "kind": "note",
      "label": "手机笔记 · IMG_3645(1).webp／IMG_3651(1).webp／IMG_3652(1).webp／IMG_3653(1).webp",
      "quote": "Aになりながら\nAと知りながら\nAと思いながら\nAと知りつつ",
      "translation": "保留截图速记或用户补充；中文释义、用法辨析及勘误见学习卡。例句均为原创学习补充，不作为漫画原句。",
      "readAloud": false
    }
  },
  {
    "id": "live-2026-12-13-thought",
    "title": "～と思った・～とは思わなかった",
    "subtitle": "过去的判断与意外",
    "category": "grammar",
    "entries": [
      {
        "id": "live-2026-12-13-entry-thought-thought",
        "expression": "～と思った",
        "reading": "とおもった",
        "meaning": "当时觉得……；原以为……",
        "note": "「と」引用想法；过去形「思った」表示过去的判断，是否与事实相反取决于上下文。"
      },
      {
        "id": "live-2026-12-13-entry-thought-unexpected",
        "expression": "～とは思わなかった",
        "reading": "とはおもわなかった",
        "meaning": "没想到竟然……",
        "note": "「とは」将想法的内容提出作为焦点，常用于实际结果出乎预料。"
      }
    ],
    "points": [
      "「来ると思わなかった」只是没有预料对方会来；「来るとは思わなかった」更容易表现意外或强调。"
    ],
    "examples": [
      {
        "id": "live-2026-12-13-example-thought-thought",
        "japanese": "最初は簡単に直せると思った。",
        "chinese": "起初以为可以轻松修好。"
      },
      {
        "id": "live-2026-12-13-example-thought-unexpected",
        "japanese": "こんなに時間がかかるとは思わなかった。",
        "chinese": "没想到竟然花了这么长时间。"
      }
    ],
    "source": {
      "kind": "note",
      "label": "手机笔记 · IMG_3651(1).webp／IMG_3652(1).webp／IMG_3653(1).webp",
      "quote": "と思った\nとは思わなかった",
      "translation": "保留截图速记或用户补充；中文释义、用法辨析及勘误见学习卡。例句均为原创学习补充，不作为漫画原句。",
      "readAloud": false
    }
  },
  {
    "id": "live-2026-12-13-too-good",
    "title": "話がうますぎる",
    "subtitle": "警惕条件过于诱人",
    "category": "vocabulary",
    "entries": [
      {
        "id": "live-2026-12-13-entry-too-good-deal",
        "expression": "話がうますぎる",
        "reading": "はなしがうますぎる",
        "meaning": "条件好得令人怀疑；好得不像真的",
        "note": "在交易、邀请或承诺语境常含警惕意味；别误解为只是说话技巧很好。"
      }
    ],
    "points": [
      "「うまい話」可指看似有利的机会；「～すぎる」表示程度过头。「話がうまい」也可能指善于表达，需结合语境。"
    ],
    "examples": [
      {
        "id": "live-2026-12-13-example-too-good-deal",
        "japanese": "何もしなくてももうかるなんて、話がうますぎる。",
        "chinese": "什么都不做也能赚钱，这条件好得让人怀疑。"
      }
    ],
    "source": {
      "kind": "note",
      "label": "手机笔记 · IMG_3651(1).webp／IMG_3652(1).webp／IMG_3653(1).webp",
      "quote": "話がうますぎる",
      "translation": "保留截图速记或用户补充；中文释义、用法辨析及勘误见学习卡。例句均为原创学习补充，不作为漫画原句。",
      "readAloud": false
    }
  },
  {
    "id": "live-2026-12-13-no-good",
    "title": "ろくなことはない・ろくでもないことが起きそう",
    "subtitle": "否定评价与不祥预感",
    "category": "vocabulary",
    "entries": [
      {
        "id": "live-2026-12-13-entry-no-good-no-good",
        "expression": "ろくなことはない",
        "reading": "ろくなことはない",
        "meaning": "不会有什么好事；没有什么像样的事",
        "note": "「ろくな＋名词＋否定」表示没有像样的、值得肯定的事物。"
      },
      {
        "id": "live-2026-12-13-entry-no-good-bad-event",
        "expression": "ろくでもないことが起きそう",
        "reading": "ろくでもないことがおきそう",
        "meaning": "好像要发生什么糟糕的事",
        "note": "「ろくでもない」本身带否定评价；「起きそう」是样态推测。"
      }
    ],
    "points": [
      "辨析「ろくに～ない」表示做得不充分（ろくに眠れない），「ろくな～ない」否定事物的质量，「ろくでもない」可直接修饰名词。"
    ],
    "examples": [
      {
        "id": "live-2026-12-13-example-no-good-no-good",
        "japanese": "そんな怪しい話に乗っても、ろくなことはないよ。",
        "chinese": "即使接受那种可疑的提议，也不会有什么好事。"
      },
      {
        "id": "live-2026-12-13-example-no-good-bad-event",
        "japanese": "嫌な予感がする。ろくでもないことが起きそうだ。",
        "chinese": "有种不好的预感，似乎要发生糟糕的事。"
      }
    ],
    "source": {
      "kind": "note",
      "label": "手机笔记 · IMG_3651(1).webp／IMG_3652(1).webp／IMG_3653(1).webp",
      "quote": "ろくなことはない\nろくでもないことが起きそう",
      "translation": "保留截图速记或用户补充；中文释义、用法辨析及勘误见学习卡。例句均为原创学习补充，不作为漫画原句。",
      "readAloud": false
    }
  },
  {
    "id": "live-2026-12-13-boil",
    "title": "おデキを潰す",
    "subtitle": "皮肤上的疖子与动词搭配",
    "category": "vocabulary",
    "entries": [
      {
        "id": "live-2026-12-13-entry-boil-crush",
        "expression": "おデキを潰す",
        "reading": "おできをつぶす",
        "meaning": "把疖子、皮肤上的肿包挤破",
        "note": "截图写「おデキ」；通常写「おでき」或「出来物」。仅作语言学习，不是处理皮肤问题的建议。"
      }
    ],
    "points": [
      "「潰す」是他动词，表示弄碎、压扁或挤破；「潰れる」为对应自动词。"
    ],
    "examples": [
      {
        "id": "live-2026-12-13-example-boil-crush",
        "japanese": "おできを無理に潰さないようにと言われた。",
        "chinese": "有人提醒我不要硬挤破疖子。"
      }
    ],
    "source": {
      "kind": "note",
      "label": "手机笔记 · IMG_3652(1).webp／IMG_3653(1).webp",
      "quote": "おデキを潰す",
      "translation": "保留截图速记或用户补充；中文释义、用法辨析及勘误见学习卡。例句均为原创学习补充，不作为漫画原句。",
      "readAloud": false
    }
  },
  {
    "id": "live-2026-12-13-fulfill",
    "title": "役割を果たす・目的を果たす・エネルギーを使い果たす",
    "subtitle": "履行、达成与彻底耗尽",
    "category": "vocabulary",
    "entries": [
      {
        "id": "live-2026-12-13-entry-fulfill-role",
        "expression": "役割を果たす",
        "reading": "やくわりをはたす",
        "meaning": "发挥作用；履行职责",
        "note": "常见搭配「重要な役割を果たす」「責任を果たす」。"
      },
      {
        "id": "live-2026-12-13-entry-fulfill-purpose",
        "expression": "目的を果たす",
        "reading": "もくてきをはたす",
        "meaning": "达成目的；实现预定目标",
        "note": "「目的を達成する」也很常见；「果たす」突出完成既定任务。"
      },
      {
        "id": "live-2026-12-13-entry-fulfill-exhaust",
        "expression": "エネルギーを使い果たす",
        "reading": "えねるぎーをつかいはたす",
        "meaning": "耗尽能量",
        "note": "动词ます形去ます＋「果たす」在「使い果たす」等复合动词中表示彻底用完。"
      }
    ],
    "points": [
      "区分「果たす」的履行、完成义，与复合动词「使い果たす」的耗尽义；「果てる」是另一个动词。"
    ],
    "examples": [
      {
        "id": "live-2026-12-13-example-fulfill-role",
        "japanese": "このシステムは情報共有に重要な役割を果たしている。",
        "chinese": "这个系统在信息共享方面发挥重要作用。"
      },
      {
        "id": "live-2026-12-13-example-fulfill-purpose",
        "japanese": "何度も試行錯誤して、ようやく目的を果たした。",
        "chinese": "经过多次摸索，终于实现了目标。"
      },
      {
        "id": "live-2026-12-13-example-fulfill-exhaust",
        "japanese": "長時間の作業でエネルギーを使い果たした。",
        "chinese": "长时间工作耗尽了精力。"
      }
    ],
    "source": {
      "kind": "note",
      "label": "手机笔记 · IMG_3652(1).webp／IMG_3653(1).webp／IMG_3654(1).webp",
      "quote": "役割を果たす\n目的を果たす\nエネルギーを使い果たす",
      "translation": "保留截图速记或用户补充；中文释义、用法辨析及勘误见学习卡。例句均为原创学习补充，不作为漫画原句。",
      "readAloud": false
    }
  },
  {
    "id": "live-2026-12-13-question",
    "title": "はたして帰りつけるだろうか",
    "subtitle": "究竟能否顺利返回",
    "category": "grammar",
    "entries": [
      {
        "id": "live-2026-12-13-entry-question-wonder",
        "expression": "はたして帰りつけるだろうか",
        "reading": "はたしてかえりつけるだろうか",
        "meaning": "究竟能不能顺利回到目的地呢",
        "note": "「果たして～だろうか」表示带有疑问、担忧或检验意味的推测；「帰りつける」为「帰りつく」的可能形。"
      }
    ],
    "points": [
      "「果たして」和动词「果たす」不同；用在疑问句中相当于究竟、到底。肯定叙述中也可表示果然。",
      "原笔记先记通用句型，后补完整实例，此处合并为一个学习词条。"
    ],
    "examples": [
      {
        "id": "live-2026-12-13-example-question-wonder",
        "japanese": "こんなに道が混んでいて、はたして時間どおりに帰りつけるだろうか。",
        "chinese": "道路这么拥堵，究竟能不能按时回去呢？"
      }
    ],
    "source": {
      "kind": "note",
      "label": "手机笔记 · IMG_3652(1).webp／IMG_3653(1).webp／IMG_3654(1).webp",
      "quote": "はたして～だろうか\nはたして帰りつけるだろうか",
      "translation": "保留截图速记或用户补充；中文释义、用法辨析及勘误见学习卡。例句均为原创学习补充，不作为漫画原句。",
      "readAloud": false
    }
  },
  {
    "id": "live-2026-12-13-arrival",
    "title": "頂上に辿り着く",
    "subtitle": "到达与可能形",
    "category": "vocabulary",
    "entries": [
      {
        "id": "live-2026-12-13-entry-arrival-arrive",
        "expression": "頂上に辿り着く",
        "reading": "ちょうじょうにたどりつく",
        "meaning": "终于到达山顶",
        "note": "「たどり着く」常含经过一段过程、克服困难后抵达的意味；「辿り着ける」是其可能形，表示能够到达。"
      }
    ],
    "points": [
      "「着く」是一般抵达；「辿り着く」突出一路寻找或经历过程。「着ける」在这里是「着く」的可能形，不是他动词的用法。"
    ],
    "examples": [
      {
        "id": "live-2026-12-13-example-arrival-arrive",
        "japanese": "長い山道を歩いて、ようやく頂上に辿り着いた。",
        "chinese": "走过漫长的山路，终于到达了山顶。"
      },
      {
        "id": "live-2026-12-13-example-arrival-potential",
        "japanese": "日が暮れる前に頂上に辿り着けるだろうか。",
        "chinese": "天黑之前能到达山顶吗？"
      }
    ],
    "source": {
      "kind": "note",
      "label": "手机笔记 · IMG_3653(1).webp／IMG_3654(1).webp",
      "quote": "頂上に辿り着ける\n頂上に辿り着く",
      "translation": "保留截图速记或用户补充；中文释义、用法辨析及勘误见学习卡。例句均为原创学习补充，不作为漫画原句。",
      "readAloud": false
    }
  },
  {
    "id": "live-2026-12-13-extra",
    "title": "余計なことを考える",
    "subtitle": "不必要的想法与顾虑",
    "category": "vocabulary",
    "entries": [
      {
        "id": "live-2026-12-13-entry-extra-extra",
        "expression": "余計なことを考える",
        "reading": "よけいなことをかんがえる",
        "meaning": "想多余的事；想些不必要的事情",
        "note": "「余計な」表示不必要、额外或不合适；也见「余計なお世話」。"
      }
    ],
    "points": [
      "「余計に」作副词也可表示更加，如「余計に心配になる」。本条是形容动词修饰名词的用法。"
    ],
    "examples": [
      {
        "id": "live-2026-12-13-example-extra-extra",
        "japanese": "余計なことを考えず、目の前の課題に集中しよう。",
        "chinese": "不要想太多无关的事，专注于眼前的任务吧。"
      }
    ],
    "source": {
      "kind": "note",
      "label": "手机笔记 · IMG_3654(1).webp",
      "quote": "余計なことを考える",
      "translation": "保留截图速记或用户补充；中文释义、用法辨析及勘误见学习卡。例句均为原创学习补充，不作为漫画原句。",
      "readAloud": false
    }
  },
  {
    "id": "live-2026-12-13-weather",
    "title": "どしゃぶり・土砂崩れ・大雨・小雨・夕立に遭う",
    "subtitle": "降雨与自然灾害表达",
    "category": "vocabulary",
    "entries": [
      {
        "id": "live-2026-12-13-entry-weather-downpour",
        "expression": "どしゃぶり",
        "reading": "どしゃぶり",
        "meaning": "倾盆大雨；暴雨",
        "note": "亦写「土砂降り」，侧重雨势很猛；与「土砂崩れ」不是同义词。"
      },
      {
        "id": "live-2026-12-13-entry-weather-landslide",
        "expression": "土砂崩れ",
        "reading": "どしゃくずれ",
        "meaning": "山体滑坡；土石崩塌",
        "note": "指泥土、岩石等崩落的灾害，常见「土砂崩れが発生する」。"
      },
      {
        "id": "live-2026-12-13-entry-weather-heavy",
        "expression": "大雨",
        "reading": "おおあめ",
        "meaning": "大雨",
        "note": "读「おおあめ」；截图直接附读音。新闻中的气象警报有正式标准，不与「土砂降り」作固定等级换算。"
      },
      {
        "id": "live-2026-12-13-entry-weather-light",
        "expression": "小雨",
        "reading": "こさめ",
        "meaning": "小雨；细雨",
        "note": "此处读「こさめ」；截图写有读音。"
      },
      {
        "id": "live-2026-12-13-entry-weather-shower",
        "expression": "夕立に遭う",
        "reading": "ゆうだちにあう",
        "meaning": "遇到傍晚阵雨",
        "note": "「夕立」常指夏日午后至傍晚突然下起的阵雨；「遭う」常用于遭遇不利事件。"
      }
    ],
    "points": [
      "「どしゃぶり」形容雨势，「土砂崩れ」是灾害；「大雨」「小雨」描述降雨大小，「夕立」着重发生时段和突然性。",
      "「人に会う」指见人；「事故に遭う」「夕立に遭う」表示遭遇。"
    ],
    "examples": [
      {
        "id": "live-2026-12-13-example-weather-downpour",
        "japanese": "帰り道で突然どしゃぶりになった。",
        "chinese": "回家的路上突然下起了倾盆大雨。"
      },
      {
        "id": "live-2026-12-13-example-weather-landslide",
        "japanese": "大雨の影響で土砂崩れが発生した。",
        "chinese": "受大雨影响，发生了山体滑坡。"
      },
      {
        "id": "live-2026-12-13-example-weather-heavy",
        "japanese": "明日は大雨になる可能性がある。",
        "chinese": "明天有可能下大雨。"
      },
      {
        "id": "live-2026-12-13-example-weather-light",
        "japanese": "小雨の中、駅まで歩いた。",
        "chinese": "我冒着小雨走到了车站。"
      },
      {
        "id": "live-2026-12-13-example-weather-shower",
        "japanese": "散歩の途中で夕立に遭った。",
        "chinese": "散步途中遇到了阵雨。"
      }
    ],
    "source": {
      "kind": "note",
      "label": "手机笔记 · IMG_3654(1).webp",
      "quote": "どしゃぶり\n土砂崩れ\n大雨おおあめ\n小雨こさめ\n夕立に遭う",
      "translation": "保留截图速记或用户补充；中文释义、用法辨析及勘误见学习卡。例句均为原创学习补充，不作为漫画原句。",
      "readAloud": false
    }
  },
  {
    "id": "live-2026-12-13-regardless",
    "title": "何をしようと・何を食べようが",
    "subtitle": "无条件让步",
    "category": "grammar",
    "entries": [
      {
        "id": "live-2026-12-13-entry-regardless-whatever",
        "expression": "何をしようと",
        "reading": "なにをしようと",
        "meaning": "无论做什么；不管做什么",
        "note": "动词意向形＋「と」，表示无论条件如何，后项不受影响。"
      },
      {
        "id": "live-2026-12-13-entry-regardless-whatever-eat",
        "expression": "何を食べようが",
        "reading": "なにをたべようが",
        "meaning": "无论吃什么；不管吃什么",
        "note": "动词意向形＋「が」也表示无条件让步；原文均为未完成片段。"
      }
    ],
    "points": [
      "「～ようと／～ようが」可用于强调无论怎样都不改变结果，近似「～ても」；与「～ようと思う」的意志表达不同。",
      "不是所有「意向形＋と」都表让步；如「出かけようとした」表示正要出门。"
    ],
    "examples": [
      {
        "id": "live-2026-12-13-example-regardless-whatever",
        "japanese": "周りの人が何をしようと、自分の方針は変えない。",
        "chinese": "无论周围的人做什么，我都不会改变自己的方针。"
      },
      {
        "id": "live-2026-12-13-example-regardless-whatever-eat",
        "japanese": "何を食べようが、食べすぎには気をつけたほうがいい。",
        "chinese": "不管吃什么，都最好注意不要吃得过多。"
      }
    ],
    "source": {
      "kind": "note",
      "label": "手机笔记 · IMG_3654(1).webp",
      "quote": "何をしようと\n何を食べようが",
      "translation": "保留截图速记或用户补充；中文释义、用法辨析及勘误见学习卡。例句均为原创学习补充，不作为漫画原句。",
      "readAloud": false
    }
  },
  {
    "id": "live-2026-12-13-collateral",
    "title": "巻き添えを食う",
    "subtitle": "无辜受到牵连",
    "category": "vocabulary",
    "entries": [
      {
        "id": "live-2026-12-13-entry-collateral-collateral",
        "expression": "巻き添えを食う",
        "reading": "まきぞえをくう",
        "meaning": "受到牵连；被殃及；无辜遭殃",
        "note": "惯用语。「巻き添え」指因别人或别的事件受到牵连；「食う」在这里表示承受不利影响，不是吃东西。"
      }
    ],
    "points": [
      "常用「～の巻き添えを食う」「～に巻き込まれる」。后者表示被卷入，范围较广；前者突出本非主要当事人却遭受损失。",
      "对照「巻き添えを食う」（受到牵连）与「人を巻き添えにする」（把别人牵连进来）；正式场合可用「影響を受ける」「とばっちりを受ける」较口语。"
    ],
    "examples": [
      {
        "id": "live-2026-12-13-example-collateral-collateral",
        "japanese": "二人のけんかの巻き添えを食って、私まで先生に叱られた。",
        "chinese": "受到两人争吵的牵连，连我也被老师批评了。"
      },
      {
        "id": "live-2026-12-13-example-collateral-it",
        "japanese": "一つのサービスの障害で、ほかのシステムも巻き添えを食った。",
        "chinese": "一个服务发生故障，其他系统也受到了牵连。"
      }
    ],
    "source": {
      "kind": "note",
      "label": "用户补充 · 2026-12-13",
      "quote": "巻き添えを食う",
      "translation": "保留截图速记或用户补充；中文释义、用法辨析及勘误见学习卡。例句均为原创学习补充，不作为漫画原句。",
      "readAloud": false
    }
  }
]
