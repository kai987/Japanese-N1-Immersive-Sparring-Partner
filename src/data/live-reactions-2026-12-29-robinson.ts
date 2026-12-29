import type { LiveUnitGroup } from './live-reaction-units.ts'

// 【ライブ条反】26-12-29, afternoon. IMG_3800 and IMG_3803 overlap by five lines.
// https://e-comi.shogakukan.co.jp/books/091408090000d0000000
// https://www.tv-asahi.co.jp/doraemon_2017/story/0669/
// https://www.mofa.go.jp/mofaj/kids/q_a/hito.html
export const liveDecember29RobinsonGroups: LiveUnitGroup[] = [
  {
    "id": "live-2026-12-29-robinson-lock",
    "title": "施錠・犠牲を払う",
    "subtitle": "上锁与付出代价",
    "category": "vocabulary",
    "entries": [
      {
        "id": "live-2026-12-29-robinson-lock-entry-lock",
        "expression": "施錠",
        "reading": "せじょう",
        "meaning": "上锁，锁好。",
        "note": "常见于门上的告示和管理规定。日常说「鍵をかける」。"
      },
      {
        "id": "live-2026-12-29-robinson-lock-entry-sacrifice",
        "expression": "多くの犠牲を払う",
        "reading": "おおくのぎせいをはらう",
        "meaning": "作出许多牺牲，付出很大代价。"
      }
    ],
    "points": [
      "「施錠する」可以直接接「ドアを」。「犠牲を払う」中的「払う」既可指付出时间、精力等代价，也可用于更沉重的损失。"
    ],
    "examples": [
      {
        "id": "live-2026-12-29-robinson-lock-example-door",
        "japanese": "最後に帰る人は、必ず入り口のドアを施錠してください。",
        "chinese": "最后离开的人请务必锁好入口的门。"
      },
      {
        "id": "live-2026-12-29-robinson-lock-example-cost",
        "japanese": "彼は夢をかなえるために多くの犠牲を払った。",
        "chinese": "为了实现梦想，他作出了许多牺牲。"
      }
    ],
    "source": {
      "kind": "note",
      "label": "直播笔记 · IMG_3802.PNG",
      "quote": "施錠せじょう\n多くの犠牲を払う",
      "translation": "手机笔记原文。读音、中文释义与用法见词条，例句为学习用原创。",
      "readAloud": false
    }
  },
  {
    "id": "live-2026-12-29-robinson-distance",
    "title": "近くに・遠くから・詳しくは",
    "subtitle": "形容词变成「く」后怎样接助词",
    "category": "grammar",
    "entries": [
      {
        "id": "live-2026-12-29-robinson-distance-entry-near",
        "expression": "近くにいる",
        "reading": "ちかくにいる",
        "meaning": "在附近，在身边。"
      },
      {
        "id": "live-2026-12-29-robinson-distance-entry-info",
        "expression": "詳しくはホームページまで",
        "reading": "くわしくはほーむぺーじまで",
        "meaning": "详情请访问网站。",
        "note": "常见的广告省略语。完整说法可用「詳しくはホームページをご覧ください」。"
      },
      {
        "id": "live-2026-12-29-robinson-distance-entry-far",
        "expression": "遠くから来る",
        "reading": "とおくからくる",
        "meaning": "从远方来。"
      }
    ],
    "points": [
      "「近く」「遠く」在这里像地点名词一样，分别用「に」指出所在位置、用「から」指出起点。「詳しくは」则是把详细信息单独提出来说。"
    ],
    "examples": [
      {
        "id": "live-2026-12-29-robinson-distance-example-near",
        "japanese": "駅の近くにいるから、迎えに行くよ。",
        "chinese": "我就在车站附近，去接你吧。"
      },
      {
        "id": "live-2026-12-29-robinson-distance-example-far",
        "japanese": "遠くから来てくださって、ありがとうございます。",
        "chinese": "谢谢您远道而来。"
      },
      {
        "id": "live-2026-12-29-robinson-distance-example-info",
        "japanese": "春の体験教室の日時について、詳しくはホームページをご覧ください。",
        "chinese": "春季体验课的具体时间请查看网站。"
      }
    ],
    "source": {
      "kind": "note",
      "label": "直播笔记 · IMG_3802.PNG",
      "quote": "近くにいる\n詳しくはホームページまで\n遠くから来る",
      "translation": "手机笔记原文。读音、中文释义与用法见词条，例句为学习用原创。",
      "readAloud": false
    }
  },
  {
    "id": "live-2026-12-29-robinson-many",
    "title": "多くの学生は・学生の多くは",
    "subtitle": "先说人数，还是先圈定一群人",
    "category": "grammar",
    "entries": [
      {
        "id": "live-2026-12-29-robinson-many-entry-many",
        "expression": "多くの学生は",
        "reading": "おおくのがくせいは",
        "meaning": "许多学生……",
        "note": "「多くの」放在名词前修饰「学生」。"
      },
      {
        "id": "live-2026-12-29-robinson-many-entry-part",
        "expression": "学生の多くは",
        "reading": "がくせいのおおくは",
        "meaning": "学生中有很多人……",
        "note": "先提出学生这个群体，再谈其中相当一部分人。"
      }
    ],
    "points": [
      "两句都还缺谓语。想强调某个群体内部的情况时，用「この学校の学生の多くは」很自然。两种表达都没有给出确切比例。"
    ],
    "examples": [
      {
        "id": "live-2026-12-29-robinson-many-example-many",
        "japanese": "多くの学生は夏休みにアルバイトをする。",
        "chinese": "很多学生暑假会打工。"
      },
      {
        "id": "live-2026-12-29-robinson-many-example-part",
        "japanese": "この大学の学生の多くは、電車で通っている。",
        "chinese": "这所大学的学生中，有很多人坐电车上学。"
      }
    ],
    "source": {
      "kind": "note",
      "label": "直播笔记 · IMG_3802.PNG",
      "quote": "多くの学生は\n学生の多くは",
      "translation": "手机笔记原文。读音、中文释义与用法见词条，例句为学习用原创。",
      "readAloud": false
    }
  },
  {
    "id": "live-2026-12-29-robinson-scrape",
    "title": "傷をつける・車を壁に擦る",
    "subtitle": "留下的伤痕和造成刮擦的动作",
    "category": "vocabulary",
    "entries": [
      {
        "id": "live-2026-12-29-robinson-scrape-entry-face",
        "expression": "顔に傷をつける",
        "reading": "かおにきずをつける",
        "meaning": "把脸弄伤，在脸上留下伤痕。"
      },
      {
        "id": "live-2026-12-29-robinson-scrape-entry-car",
        "expression": "車を壁に擦る",
        "reading": "くるまをかべにこする",
        "meaning": "开车时让车身蹭到墙上。",
        "note": "这里「擦る」读「こする」。口语里也常说「車をこすった」。"
      }
    ],
    "points": [
      "对比「顔に傷をつける」和「車を壁に擦る」。前一句「に」指伤痕留下的位置，后一句「に」指车身碰到的东西。"
    ],
    "examples": [
      {
        "id": "live-2026-12-29-robinson-scrape-example-face",
        "japanese": "転んで顔に傷をつけてしまった。",
        "chinese": "我摔了一跤，把脸弄伤了。"
      },
      {
        "id": "live-2026-12-29-robinson-scrape-example-car",
        "japanese": "車庫から出るときに、車を壁にこすってしまった。",
        "chinese": "把车开出车库时，我不小心蹭到了墙。"
      }
    ],
    "source": {
      "kind": "note",
      "label": "直播笔记 · IMG_3802.PNG",
      "quote": "顔に傷をつける\n車を壁に擦る",
      "translation": "手机笔记原文。读音、中文释义与用法见词条，例句为学习用原创。",
      "readAloud": false
    }
  },
  {
    "id": "live-2026-12-29-robinson-sounds",
    "title": "摩擦・抹殺・抹茶",
    "subtitle": "听清「まさつ」「まっさつ」「まっちゃ」",
    "category": "vocabulary",
    "entries": [
      {
        "id": "live-2026-12-29-robinson-sounds-entry-friction",
        "expression": "摩擦",
        "reading": "まさつ",
        "meaning": "摩擦，也指人与人之间的冲突。"
      },
      {
        "id": "live-2026-12-29-robinson-sounds-entry-erase",
        "expression": "抹殺",
        "reading": "まっさつ",
        "meaning": "抹去、彻底消除。也可指消灭。",
        "note": "语气很重，删除普通文件用「削除」更合适。"
      },
      {
        "id": "live-2026-12-29-robinson-sounds-entry-tea",
        "expression": "抹茶",
        "reading": "まっちゃ",
        "meaning": "抹茶，磨成细粉的茶。"
      }
    ],
    "points": [
      "「まさつ」是三拍，「まっさつ」是四拍。读「まっちゃ」时，小「っ」占一拍，「ちゃ」合成一拍。"
    ],
    "examples": [
      {
        "id": "live-2026-12-29-robinson-sounds-example-friction",
        "japanese": "説明が足りず、部署の間に摩擦が生じた。",
        "chinese": "由于说明不充分，部门之间产生了摩擦。"
      },
      {
        "id": "live-2026-12-29-robinson-sounds-example-erase",
        "japanese": "一人の名前が記録から抹殺された。",
        "chinese": "有个人的名字被从记录中彻底抹去了。"
      },
      {
        "id": "live-2026-12-29-robinson-sounds-example-tea",
        "japanese": "京都で初めて抹茶をたてた。",
        "chinese": "我在京都第一次自己点了抹茶。"
      }
    ],
    "source": {
      "kind": "note",
      "label": "直播笔记 · IMG_3802.PNG",
      "quote": "摩擦まさつ\n抹殺まっさつ\n抹茶まっちゃ",
      "translation": "手机笔记原文。读音、中文释义与用法见词条，例句为学习用原创。",
      "readAloud": false
    }
  },
  {
    "id": "live-2026-12-29-robinson-trim",
    "title": "削る・削ぎ落とす",
    "subtitle": "压缩必要的时间与去掉多余的部分",
    "category": "vocabulary",
    "entries": [
      {
        "id": "live-2026-12-29-robinson-trim-entry-sleep",
        "expression": "睡眠時間を削る",
        "reading": "すいみんじかんをけずる",
        "meaning": "压缩睡眠时间，少睡觉来挤出时间。"
      },
      {
        "id": "live-2026-12-29-robinson-trim-entry-waste",
        "expression": "ムダを削ぎ落とす",
        "reading": "むだをそぎおとす",
        "meaning": "去掉多余的部分，精简。",
        "note": "「ムダ」也写作「無駄」。"
      }
    ],
    "points": [
      "「削る」读「けずる」，可表示减少数量。「削ぎ落とす」读「そぎおとす」，强调把附着在主体上的多余部分去掉。"
    ],
    "examples": [
      {
        "id": "live-2026-12-29-robinson-trim-example-sleep",
        "japanese": "睡眠時間を削ってまで勉強しなくてもいい。",
        "chinese": "没必要为了学习连睡眠时间都牺牲掉。"
      },
      {
        "id": "live-2026-12-29-robinson-trim-example-cut",
        "japanese": "文章の無駄をそぎ落としたら、言いたいことがはっきりした。",
        "chinese": "删去文章里的赘语后，想表达的意思就清楚了。"
      }
    ],
    "source": {
      "kind": "note",
      "label": "直播笔记 · IMG_3802.PNG",
      "quote": "睡眠時間を削る\nムダを削ぎ落とす",
      "translation": "手机笔记原文。读音、中文释义与用法见词条，例句为学习用原创。",
      "readAloud": false
    }
  },
  {
    "id": "live-2026-12-29-robinson-poor",
    "title": "方向オンチ・運動オンチ",
    "subtitle": "用「音痴」说自己不擅长什么",
    "category": "vocabulary",
    "entries": [
      {
        "id": "live-2026-12-29-robinson-poor-entry-direction",
        "expression": "方向オンチ",
        "reading": "ほうこうおんち",
        "meaning": "方向感差，路痴。"
      },
      {
        "id": "live-2026-12-29-robinson-poor-entry-sports",
        "expression": "運動オンチ",
        "reading": "うんどうおんち",
        "meaning": "不擅长运动，运动协调性差。"
      }
    ],
    "points": [
      "「音痴」原指唱歌走调。接在「方向」「運動」等词后，表示在某方面不在行。常用于自嘲，直接拿来评价别人可能显得失礼。"
    ],
    "examples": [
      {
        "id": "live-2026-12-29-robinson-poor-example-lost",
        "japanese": "方向音痴で、地図を見てもよく道に迷う。",
        "chinese": "我方向感很差，看着地图也常迷路。"
      },
      {
        "id": "live-2026-12-29-robinson-poor-example-sport",
        "japanese": "運動音痴の私でも、このダンスなら楽しめる。",
        "chinese": "就连我这种不擅长运动的人，也能享受这支舞的乐趣。"
      }
    ],
    "source": {
      "kind": "note",
      "label": "直播笔记 · IMG_3802.PNG",
      "quote": "方向オンチ\n運動オンチ",
      "translation": "手机笔记原文。读音、中文释义与用法见词条，例句为学习用原创。",
      "readAloud": false
    }
  },
  {
    "id": "live-2026-12-29-robinson-entrust",
    "title": "任される・任せてください・任しとけ",
    "subtitle": "被委以工作和主动揽下事情",
    "category": "grammar",
    "entries": [
      {
        "id": "live-2026-12-29-robinson-entrust-entry-task",
        "expression": "仕事を任される",
        "reading": "しごとをまかされる",
        "meaning": "受托负责一项工作。",
        "note": "「任せる」的被动形式。受托人作主语，工作仍用「を」标出。"
      },
      {
        "id": "live-2026-12-29-robinson-entrust-entry-polite",
        "expression": "任せてください",
        "reading": "まかせてください",
        "meaning": "请交给我吧。"
      },
      {
        "id": "live-2026-12-29-robinson-entrust-entry-casual",
        "expression": "任しとけ",
        "reading": "まかしとけ",
        "meaning": "包在我身上！",
        "note": "口语「任しておけ」的缩略说法，语气有把握，也比较随便。"
      },
      {
        "id": "live-2026-12-29-robinson-entrust-entry-trip",
        "expression": "旅行なら任しといて",
        "reading": "りょこうならまかしといて",
        "meaning": "要说旅行的事，就交给我吧。"
      }
    ],
    "points": [
      "「任す → 任しておく → 任しとく」和「任せる → 任せておく → 任せとく」两条变化都能听到。「任しといて」适合熟人之间，面对客户可说「お任せください」。"
    ],
    "examples": [
      {
        "id": "live-2026-12-29-robinson-entrust-example-task",
        "japanese": "入社して半年で、大きな仕事を任された。",
        "chinese": "进公司半年，我就受托负责一项重要工作。"
      },
      {
        "id": "live-2026-12-29-robinson-entrust-example-client",
        "japanese": "明日の会場の準備は私に任せてください。",
        "chinese": "明天的会场布置请交给我。"
      },
      {
        "id": "live-2026-12-29-robinson-entrust-example-trip",
        "japanese": "旅行の計画なら任しといて、いい宿を知ってるよ。",
        "chinese": "旅行计划就交给我吧，我知道一家很不错的旅馆。"
      }
    ],
    "source": {
      "kind": "note",
      "label": "直播笔记 · IMG_3802.PNG",
      "quote": "仕事を任される\n任せてください\n任しとけ\n旅行なら任しといて",
      "translation": "手机笔记原文。读音、中文释义与用法见词条，例句为学习用原创。",
      "readAloud": false
    }
  },
  {
    "id": "live-2026-12-29-robinson-two",
    "title": "二人きり・二人とも",
    "subtitle": "只有两个人与两个人都",
    "category": "grammar",
    "entries": [
      {
        "id": "live-2026-12-29-robinson-two-entry-alone",
        "expression": "二人きり",
        "reading": "ふたりきり",
        "meaning": "只有两个人，没有其他人在场。"
      },
      {
        "id": "live-2026-12-29-robinson-two-entry-both",
        "expression": "二人とも",
        "reading": "ふたりとも",
        "meaning": "两个人都。"
      },
      {
        "id": "live-2026-12-29-robinson-two-entry-play",
        "expression": "あの子と二人きりで思い切り遊びたい",
        "reading": "あのことふたりきりでおもいきりあそびたい",
        "meaning": "我想只和那个人一起，痛痛快快地玩一场。"
      }
    ],
    "points": [
      "《鲁滨逊漂流套装》（ロビンソンクルーソーセット）的中文封面题为《鲁滨逊漂流装置》。第340页里，大雄想和静香单独玩。「二人きりで」交代只有谁在场，「思い切り」说明想玩得多尽兴。"
    ],
    "examples": [
      {
        "id": "live-2026-12-29-robinson-two-example-alone",
        "japanese": "帰り道で、やっと二人きりで話せた。",
        "chinese": "回家路上，我们总算有机会单独聊聊了。"
      },
      {
        "id": "live-2026-12-29-robinson-two-example-both",
        "japanese": "二人とも泳げないので、船に乗るのが少し怖い。",
        "chinese": "两个人都不会游泳，所以有点怕坐船。"
      }
    ],
    "source": {
      "kind": "note",
      "label": "直播笔记 · IMG_3802.PNG",
      "quote": "二人きり\n二人とも\nあの子と二人きりで思い切り遊びたい",
      "translation": "手机笔记原文。读音、中文释义与用法见词条，例句为学习用原创。",
      "readAloud": false
    }
  },
  {
    "id": "live-2026-12-29-robinson-history",
    "title": "杉原千畝・ユダヤ人狩り",
    "subtitle": "历史语境中的人名和「狩り」",
    "category": "vocabulary",
    "entries": [
      {
        "id": "live-2026-12-29-robinson-history-entry-name",
        "expression": "杉原千畝",
        "reading": "すぎはらちうね",
        "meaning": "杉原千亩，日本外交官。",
        "note": "1940年，他在立陶宛考纳斯向许多犹太难民签发了过境签证。"
      },
      {
        "id": "live-2026-12-29-robinson-history-entry-persecution",
        "expression": "ユダヤ人狩り",
        "reading": "ゆだやじんがり",
        "meaning": "对犹太人的搜捕、围捕。",
        "note": "在历史语境中描述针对犹太人的迫害。"
      },
      {
        "id": "live-2026-12-29-robinson-history-entry-picking",
        "expression": "味覚狩り",
        "reading": "みかくがり",
        "meaning": "采摘当季瓜果等，体验时令美味的休闲活动。"
      }
    ],
    "points": [
      "「狩り」单独读「かり」，在这两个复合词里读「がり」。用于人时可指强制搜捕；「味覚狩り」则是采摘体验。人名和历史词汇属于课堂扩展。"
    ],
    "examples": [
      {
        "id": "live-2026-12-29-robinson-history-example-name",
        "japanese": "授業で杉原千畝が発給したビザについて学んだ。",
        "chinese": "课上我们学习了杉原千亩签发签证的事迹。"
      },
      {
        "id": "live-2026-12-29-robinson-history-example-autumn",
        "japanese": "秋の味覚狩りで、栗拾いを楽しんだ。",
        "chinese": "参加秋季采摘活动时，我们体验了捡栗子的乐趣。"
      }
    ],
    "source": {
      "kind": "note",
      "label": "直播笔记 · IMG_3802.PNG",
      "quote": "杉原千畝\nユダヤ人狩り\n味覚狩り",
      "translation": "手机笔记原文。读音、中文释义与用法见词条，例句为学习用原创。",
      "readAloud": false
    }
  },
  {
    "id": "live-2026-12-29-robinson-loanwords",
    "title": "ボーイフレンド・ガールズバー",
    "subtitle": "外来语的读法和常用写法",
    "category": "vocabulary",
    "entries": [
      {
        "id": "live-2026-12-29-robinson-loanwords-entry-boy",
        "expression": "ボーイフレンド",
        "reading": "ぼーいふれんど",
        "meaning": "男朋友，也可依语境指男性朋友。",
        "note": "截图首行上缘被截断，按可见字形和读音整理为「ボーイフレンド」。明确指恋人时常说「彼氏」。"
      },
      {
        "id": "live-2026-12-29-robinson-loanwords-entry-bar",
        "expression": "ガールズバー",
        "reading": "がーるずばー",
        "meaning": "由女性店员在吧台内接待顾客的酒吧。",
        "note": "笔记记作「ガールバー」，学习时采用常见写法「ガールズバー」。"
      }
    ],
    "points": [
      "「ボーイフレンド」说的是人际关系，「ガールズバー」是店铺类别。注意「ガールズ」末尾的「ズ」。"
    ],
    "examples": [
      {
        "id": "live-2026-12-29-robinson-loanwords-example-intro",
        "japanese": "姉がボーイフレンドを家族に紹介した。",
        "chinese": "姐姐把男朋友介绍给了家人。"
      },
      {
        "id": "live-2026-12-29-robinson-loanwords-example-sign",
        "japanese": "駅前にガールズバーの看板が出ていた。",
        "chinese": "车站前挂着一家女子酒吧的招牌。"
      }
    ],
    "source": {
      "kind": "note",
      "label": "直播笔记 · IMG_3800.PNG",
      "quote": "ボーイフレンド\nガールバー",
      "translation": "手机笔记原文。读音、中文释义与用法见词条，例句为学习用原创。",
      "readAloud": false
    }
  },
  {
    "id": "live-2026-12-29-robinson-pretend",
    "title": "とっぴなこと・～ごっこ",
    "subtitle": "出人意料的提议和扮演游戏",
    "category": "vocabulary",
    "entries": [
      {
        "id": "live-2026-12-29-robinson-pretend-entry-sudden",
        "expression": "とっぴなことを言う",
        "reading": "とっぴなことをいう",
        "meaning": "突然说出离奇、出人意料的话。",
        "note": "「とっぴ」写作「突飛」，修饰名词时加「な」。"
      },
      {
        "id": "live-2026-12-29-robinson-pretend-entry-couple",
        "expression": "恋人ごっこ",
        "reading": "こいびとごっこ",
        "meaning": "假扮恋人，像情侣一样相处着玩。"
      },
      {
        "id": "live-2026-12-29-robinson-pretend-entry-tag",
        "expression": "鬼ごっこ",
        "reading": "おにごっこ",
        "meaning": "捉人游戏，抓人游戏。"
      }
    ],
    "points": [
      "「～ごっこ」表示模仿某种身份或情景来玩。「鬼ごっこ」中由扮「鬼」的人追其他人。「漂流ごっこ」则是模拟漂流，正好对应这次的故事。"
    ],
    "examples": [
      {
        "id": "live-2026-12-29-robinson-pretend-example-idea",
        "japanese": "弟が突然、無人島で暮らしたいと突飛なことを言い出した。",
        "chinese": "弟弟冷不丁说想去无人岛生活，把人吓了一跳。"
      },
      {
        "id": "live-2026-12-29-robinson-pretend-example-couple",
        "japanese": "恋人ごっこのつもりが、いつの間にか本気になっていた。",
        "chinese": "起初只是扮情侣玩，没想到不知不觉动了真心。"
      },
      {
        "id": "live-2026-12-29-robinson-pretend-example-tag",
        "japanese": "放課後は校庭で鬼ごっこをした。",
        "chinese": "放学后，我们在操场上玩了捉人游戏。"
      }
    ],
    "source": {
      "kind": "note",
      "label": "直播笔记 · IMG_3800.PNG",
      "quote": "とっぴなことを言う\n恋人ごっこ\n鬼ごっこ",
      "translation": "手机笔记原文。读音、中文释义与用法见词条，例句为学习用原创。",
      "readAloud": false
    }
  },
  {
    "id": "live-2026-12-29-robinson-survival",
    "title": "生き残り・サバイバルゲーム",
    "subtitle": "生存、比赛和作品名",
    "category": "vocabulary",
    "entries": [
      {
        "id": "live-2026-12-29-robinson-survival-entry-survive",
        "expression": "生き残り",
        "reading": "いきのこり",
        "meaning": "幸存者，也指在竞争中生存下来。"
      },
      {
        "id": "live-2026-12-29-robinson-survival-entry-game",
        "expression": "サバイバルゲーム",
        "reading": "さばいばるげーむ",
        "meaning": "生存游戏。在日本也常指使用模型枪的团队对抗游戏，简称「サバゲー」。"
      },
      {
        "id": "live-2026-12-29-robinson-survival-entry-battle",
        "expression": "バトルロワイヤル",
        "reading": "ばとるろわいやる",
        "meaning": "多人混战、争到最后一人的比赛。",
        "note": "作普通名词时常见「バトルロイヤル」。作品《大逃杀》的日文标题是「バトル・ロワイアル」。"
      },
      {
        "id": "live-2026-12-29-robinson-survival-entry-fight",
        "expression": "殺し合い",
        "reading": "ころしあい",
        "meaning": "相互残杀。",
        "note": "来自动词「殺し合う」。"
      }
    ],
    "points": [
      "笔记的等号借用了特定剧情。多人淘汰赛可以只比胜负，「殺し合い」则明确涉及相互杀害，翻译时要分清场景。"
    ],
    "examples": [
      {
        "id": "live-2026-12-29-robinson-survival-example-shop",
        "japanese": "小さな店も生き残りをかけて工夫している。",
        "chinese": "小店也在为了生存想方设法。"
      },
      {
        "id": "live-2026-12-29-robinson-survival-example-game",
        "japanese": "週末に友達とサバイバルゲームを楽しんだ。",
        "chinese": "周末和朋友玩了生存游戏。"
      },
      {
        "id": "live-2026-12-29-robinson-survival-example-novel",
        "japanese": "物語の中で、単なる競争が殺し合いに変わった。",
        "chinese": "故事里，原本单纯的竞争演变成了互相残杀。"
      }
    ],
    "source": {
      "kind": "note",
      "label": "直播笔记 · IMG_3800.PNG",
      "quote": "生き残り\nサバイバルゲーム\nバトルロワイヤル＝殺し合い",
      "translation": "手机笔记原文。读音、中文释义与用法见词条，例句为学习用原创。",
      "readAloud": false
    }
  },
  {
    "id": "live-2026-12-29-robinson-meet",
    "title": "ミスマッチ・マッチングアプリ・合コン",
    "subtitle": "不匹配和认识新朋友的几种方式",
    "category": "vocabulary",
    "entries": [
      {
        "id": "live-2026-12-29-robinson-meet-entry-mismatch",
        "expression": "ミスマッチ",
        "reading": "みすまっち",
        "meaning": "搭配不当，双方需求不合。"
      },
      {
        "id": "live-2026-12-29-robinson-meet-entry-app",
        "expression": "マッチングアプリ",
        "reading": "まっちんぐあぷり",
        "meaning": "按条件匹配用户的应用，常指交友、婚恋软件。"
      },
      {
        "id": "live-2026-12-29-robinson-meet-entry-party",
        "expression": "合コン",
        "reading": "ごうこん",
        "meaning": "联谊聚会。",
        "note": "「合同コンパ」的简称，通常是两组人一起聚餐、认识彼此。"
      },
      {
        "id": "live-2026-12-29-robinson-meet-entry-match",
        "expression": "見合い大会",
        "reading": "みあいたいかい",
        "meaning": "集体相亲活动。",
        "note": "也常说「お見合いパーティー」。"
      }
    ],
    "points": [
      "「マッチング」强调把双方配到一起，「ミスマッチ」说明配得不合适。合コン可以只为交朋友，相亲的目的通常更明确。"
    ],
    "examples": [
      {
        "id": "live-2026-12-29-robinson-meet-example-match",
        "japanese": "仕事のミスマッチを防ぐために、面接で希望を伝えた。",
        "chinese": "为了避免工作和期望不符，我在面试时说明了自己的意愿。"
      },
      {
        "id": "live-2026-12-29-robinson-meet-example-app",
        "japanese": "二人はマッチングアプリで知り合った。",
        "chinese": "两人是通过交友软件认识的。"
      },
      {
        "id": "live-2026-12-29-robinson-meet-example-party",
        "japanese": "友達に誘われて、初めて合コンに参加した。",
        "chinese": "在朋友的邀请下，我第一次参加了联谊聚会。"
      }
    ],
    "source": {
      "kind": "note",
      "label": "直播笔记 · IMG_3800.PNG、IMG_3803.PNG",
      "quote": "ミスマッチ\nマッチングアプリ\n合コン\n見合い大会",
      "translation": "手机笔记原文。读音、中文释义与用法见词条，例句为学习用原创。",
      "readAloud": false
    }
  },
  {
    "id": "live-2026-12-29-robinson-thrill",
    "title": "スリルを味わう",
    "subtitle": "体验惊险刺激",
    "category": "vocabulary",
    "entries": [
      {
        "id": "live-2026-12-29-robinson-thrill-entry-thrill",
        "expression": "スリルを味わう",
        "reading": "すりるをあじわう",
        "meaning": "体验惊险刺激，感受紧张兴奋的滋味。"
      }
    ],
    "points": [
      "「味わう」既能说细品食物，也能说亲身感受乐趣、紧张或挫折等。本篇的道具让人体验漂流遇险的刺激。"
    ],
    "examples": [
      {
        "id": "live-2026-12-29-robinson-thrill-example-boat",
        "japanese": "小さな舟で急流を下るスリルを味わった。",
        "chinese": "我体验了一回乘小船顺急流而下的惊险刺激。"
      }
    ],
    "source": {
      "kind": "note",
      "label": "直播笔记 · IMG_3800.PNG、IMG_3803.PNG",
      "quote": "スリルを味わう",
      "translation": "手机笔记原文。读音、中文释义与用法见词条，例句为学习用原创。",
      "readAloud": false
    }
  },
  {
    "id": "live-2026-12-29-robinson-leisure",
    "title": "レジャー用品・冷蔵庫に入っている",
    "subtitle": "休闲用品和冰箱里的东西",
    "category": "vocabulary",
    "entries": [
      {
        "id": "live-2026-12-29-robinson-leisure-entry-gear",
        "expression": "レジャー用品",
        "reading": "れじゃーようひん",
        "meaning": "休闲娱乐用品，如露营、划船时用的装备。"
      },
      {
        "id": "live-2026-12-29-robinson-leisure-entry-ice",
        "expression": "冷蔵庫にアイスがたくさん入っている",
        "reading": "れいぞうこにあいすがたくさんはいっている",
        "meaning": "冰箱里放了很多冰淇淋。",
        "note": "「アイス」在这里是冰淇淋等冷冻甜品。要特指冷冻室可说「冷凍室」。"
      }
    ],
    "points": [
      "「冷蔵庫に」交代存放地点，「アイスが」指出里面有什么。「入っている」表示放进去以后仍在里面的状态。对比「アイスを入れる」是把冰淇淋放进去。"
    ],
    "examples": [
      {
        "id": "live-2026-12-29-robinson-leisure-example-store",
        "japanese": "旅行の前にレジャー用品を買いに行った。",
        "chinese": "旅行前我去买了休闲用品。"
      },
      {
        "id": "live-2026-12-29-robinson-leisure-example-ice",
        "japanese": "冷凍室にはまだアイスが三つ入っている。",
        "chinese": "冷冻室里还放着三份冰淇淋。"
      }
    ],
    "source": {
      "kind": "note",
      "label": "直播笔记 · IMG_3803.PNG",
      "quote": "レジャー用品\n冷蔵庫にアイスがたくさん入っている",
      "translation": "手机笔记原文。读音、中文释义与用法见词条，例句为学习用原创。",
      "readAloud": false
    }
  },
  {
    "id": "live-2026-12-29-robinson-retort",
    "title": "できるもんか・都合よくできる",
    "subtitle": "反问否定与如愿以偿",
    "category": "grammar",
    "entries": [
      {
        "id": "live-2026-12-29-robinson-retort-entry-retort",
        "expression": "できるもんか",
        "reading": "できるもんか",
        "meaning": "怎么可能做得到！",
        "note": "「できるものか」的口语形式。用反问强烈否定，语气较冲。"
      },
      {
        "id": "live-2026-12-29-robinson-retort-entry-convenient",
        "expression": "都合よくできる",
        "reading": "つごうよくできる",
        "meaning": "能如愿办到，或事情安排得恰好合意。",
        "note": "具体意思要看「できる」说的是办成某事，还是事物构造、安排得巧妙。"
      }
    ],
    "points": [
      "「もんか」表面上是问句，实际说话人认为不可能。把两条合起来，「そんなに都合よくできるもんか」可以译成“哪能事事都这么如意！”。"
    ],
    "examples": [
      {
        "id": "live-2026-12-29-robinson-retort-example-time",
        "japanese": "こんなに多い宿題、一時間でできるもんか。",
        "chinese": "这么多作业，一个小时怎么可能做得完！"
      },
      {
        "id": "live-2026-12-29-robinson-retort-example-world",
        "japanese": "世の中はそんなに都合よくできていない。",
        "chinese": "世上的事情可不会都如你所愿。"
      }
    ],
    "source": {
      "kind": "note",
      "label": "直播笔记 · IMG_3803.PNG",
      "quote": "できるもんか 怎么可能做得到\n都合よくできる",
      "translation": "手机笔记原文。读音、中文释义与用法见词条，例句为学习用原创。",
      "readAloud": false
    }
  },
  {
    "id": "live-2026-12-29-robinson-out",
    "title": "持ち出す・降り出す・流れ出す",
    "subtitle": "「出す」表示向外，还是突然开始",
    "category": "grammar",
    "entries": [
      {
        "id": "live-2026-12-29-robinson-out-entry-computer",
        "expression": "パソコンを持ち出す",
        "reading": "ぱそこんをもちだす",
        "meaning": "把电脑带出原来的场所。"
      },
      {
        "id": "live-2026-12-29-robinson-out-entry-rain",
        "expression": "雨が降り出す",
        "reading": "あめがふりだす",
        "meaning": "开始下雨，雨突然下起来。"
      },
      {
        "id": "live-2026-12-29-robinson-out-entry-mist",
        "expression": "霧が流れ出す",
        "reading": "きりがながれだす",
        "meaning": "雾气涌出，也可指雾气开始流动。"
      }
    ],
    "points": [
      "「持ち出す」强调从里面带到外面。「降り出す」强调开始下。「流れ出す」既能说流出，也能说开始流动。故事里按下按钮后起雾，重点是雾气从道具中涌出来。"
    ],
    "examples": [
      {
        "id": "live-2026-12-29-robinson-out-example-pc",
        "japanese": "会社のパソコンを許可なく持ち出してはいけない。",
        "chinese": "未经许可不得把公司的电脑带出去。"
      },
      {
        "id": "live-2026-12-29-robinson-out-example-rain",
        "japanese": "駅を出たとたん、雨が降り出した。",
        "chinese": "刚出车站就下起了雨。"
      },
      {
        "id": "live-2026-12-29-robinson-out-example-mist",
        "japanese": "ボタンを押すと、樽から白い霧が流れ出した。",
        "chinese": "一按按钮，白雾就从木桶里涌了出来。"
      }
    ],
    "source": {
      "kind": "note",
      "label": "直播笔记 · IMG_3803.PNG",
      "quote": "パソコンを持ち出す\n雨が降り出す\n霧が流れ出す",
      "translation": "手机笔记原文。读音、中文释义与用法见词条，例句为学习用原创。",
      "readAloud": false
    }
  },
  {
    "id": "live-2026-12-29-robinson-follow",
    "title": "私がついてる・私について",
    "subtitle": "陪在身边与跟在后面",
    "category": "grammar",
    "entries": [
      {
        "id": "live-2026-12-29-robinson-follow-entry-support",
        "expression": "私がついてる",
        "reading": "わたしがついてる",
        "meaning": "有我陪着你，有我在呢。",
        "note": "「ついてる」是「ついている」的口语缩略。单说「今日はついてる」则常指今天运气好。"
      },
      {
        "id": "live-2026-12-29-robinson-follow-entry-follow",
        "expression": "私について前にいこう",
        "reading": "わたしについてまえにいこう",
        "meaning": "跟着我往前走吧。",
        "note": "这里的「ついて」是「つく」的て形，表示跟随。写作「私について前に行こう」。"
      }
    ],
    "points": [
      "「私が」说的是陪伴别人的人，「私に」说的是被跟随的人。对比「私について話す」中「について」整段表示“关于”。"
    ],
    "examples": [
      {
        "id": "live-2026-12-29-robinson-follow-example-here",
        "japanese": "心配しないで、私がついてるよ。",
        "chinese": "别担心，有我在呢。"
      },
      {
        "id": "live-2026-12-29-robinson-follow-example-behind",
        "japanese": "道が狭いから、私について一列で歩いてね。",
        "chinese": "路很窄，跟着我排成一列走吧。"
      }
    ],
    "source": {
      "kind": "note",
      "label": "直播笔记 · IMG_3803.PNG",
      "quote": "私がついてる\n私について前にいこう",
      "translation": "手机笔记原文。读音、中文释义与用法见词条，例句为学习用原创。",
      "readAloud": false
    }
  },
  {
    "id": "live-2026-12-29-robinson-learn",
    "title": "身につく・身につける",
    "subtitle": "能力自然养成和主动掌握",
    "category": "transitivity",
    "entries": [
      {
        "id": "live-2026-12-29-robinson-learn-entry-natural",
        "expression": "日本語が自然に身につく",
        "reading": "にほんごがしぜんにみにつく",
        "meaning": "自然而然地掌握日语。"
      },
      {
        "id": "live-2026-12-29-robinson-learn-entry-effort",
        "expression": "日本語を身につけるために",
        "reading": "にほんごをみにつけるために",
        "meaning": "为了掌握日语……",
        "note": "目的短语，后面通常要接具体做法。"
      }
    ],
    "points": [
      "「身につく」是自动词说法，掌握的技能用「が」标出。「身につける」是他动词说法，主动学习的对象用「を」标出。可以有意识地练习，最后自然掌握。"
    ],
    "examples": [
      {
        "id": "live-2026-12-29-robinson-learn-example-everyday",
        "japanese": "毎日使っているうちに、日本語が自然に身についた。",
        "chinese": "每天用着用着，自然而然就掌握了日语。"
      },
      {
        "id": "live-2026-12-29-robinson-learn-example-practice",
        "japanese": "日本語を身につけるために、毎朝ニュースを聞いている。",
        "chinese": "为了掌握日语，我每天早上都听新闻。"
      }
    ],
    "source": {
      "kind": "note",
      "label": "直播笔记 · IMG_3803.PNG",
      "quote": "日本語が自然に身につく\n日本語を身につけるために",
      "translation": "手机笔记原文。读音、中文释义与用法见词条，例句为学习用原创。",
      "readAloud": false
    }
  },
  {
    "id": "live-2026-12-29-robinson-bath",
    "title": "バスルーム・風呂場",
    "subtitle": "浴室的两种说法",
    "category": "vocabulary",
    "entries": [
      {
        "id": "live-2026-12-29-robinson-bath-entry-bath",
        "expression": "バスルーム",
        "reading": "ばするーむ",
        "meaning": "浴室，酒店客房介绍中常用。"
      },
      {
        "id": "live-2026-12-29-robinson-bath-entry-home",
        "expression": "風呂場",
        "reading": "ふろば",
        "meaning": "洗澡的地方，浴室。",
        "note": "截图背景的漫画里写作「フロ場」。"
      }
    ],
    "points": [
      "「風呂」也可以指洗澡这件事，「風呂場」明确指场所。对照「風呂に入る」和「風呂場を掃除する」。"
    ],
    "examples": [
      {
        "id": "live-2026-12-29-robinson-bath-example-hotel",
        "japanese": "この部屋のバスルームには窓がある。",
        "chinese": "这间客房的浴室里有窗户。"
      },
      {
        "id": "live-2026-12-29-robinson-bath-example-wash",
        "japanese": "風呂場の床をブラシでこすった。",
        "chinese": "我用刷子刷了浴室的地板。"
      }
    ],
    "source": {
      "kind": "note",
      "label": "直播笔记 · IMG_3803.PNG",
      "quote": "バスルーム\n風呂場",
      "translation": "手机笔记原文。读音、中文释义与用法见词条，例句为学习用原创。",
      "readAloud": false
    }
  },
  {
    "id": "live-2026-12-29-robinson-sound",
    "title": "覚える・溺れる・零れる",
    "subtitle": "辨别「おぼえる」「おぼれる」「こぼれる」",
    "category": "vocabulary",
    "entries": [
      {
        "id": "live-2026-12-29-robinson-sound-entry-remember",
        "expression": "覚える",
        "reading": "おぼえる",
        "meaning": "记住，学会。"
      },
      {
        "id": "live-2026-12-29-robinson-sound-entry-drown",
        "expression": "溺れる",
        "reading": "おぼれる",
        "meaning": "溺水，淹在水中挣扎。",
        "note": "也可比喻沉溺于某种事物。"
      },
      {
        "id": "live-2026-12-29-robinson-sound-entry-spill",
        "expression": "零れる",
        "reading": "こぼれる",
        "meaning": "液体等洒出、溢出。",
        "note": "常写假名「こぼれる」。把东西洒出来的他动词是「こぼす」。"
      }
    ],
    "points": [
      "听辨时先听开头是「お」还是「こ」，再听「ぼ」后是「え」还是「れ」。试着连读「名前を覚える」「水に溺れる」「水がこぼれる」。"
    ],
    "examples": [
      {
        "id": "live-2026-12-29-robinson-sound-example-word",
        "japanese": "似た発音の言葉を三つ覚えた。",
        "chinese": "我记住了三个发音相近的词。"
      },
      {
        "id": "live-2026-12-29-robinson-sound-example-water",
        "japanese": "川で溺れた子供は無事に助け出された。",
        "chinese": "在河里溺水的孩子获救了。"
      },
      {
        "id": "live-2026-12-29-robinson-sound-example-cup",
        "japanese": "コップから水がこぼれた。",
        "chinese": "水从杯子里洒了出来。"
      }
    ],
    "source": {
      "kind": "note",
      "label": "直播笔记 · IMG_3803.PNG",
      "quote": "覚える おぼえる\n溺れる おぼれる\n零れる こぼれる",
      "translation": "手机笔记原文。读音、中文释义与用法见词条，例句为学习用原创。",
      "readAloud": false
    }
  },
  {
    "id": "live-2026-12-29-robinson-halfway",
    "title": "～かける・～かけの",
    "subtitle": "刚开始、做到一半和差一点",
    "category": "grammar",
    "entries": [
      {
        "id": "live-2026-12-29-robinson-halfway-entry-drown",
        "expression": "溺れかける",
        "reading": "おぼれかける",
        "meaning": "险些溺水，快要溺水。"
      },
      {
        "id": "live-2026-12-29-robinson-halfway-entry-fruit",
        "expression": "腐りかけたいちご",
        "reading": "くさりかけたいちご",
        "meaning": "已经开始腐烂的草莓。",
        "note": "断句是「腐りかけた＋いちご」，「た」属于「かけた」，这里没有表示愿望的「たい」。"
      },
      {
        "id": "live-2026-12-29-robinson-halfway-entry-cake",
        "expression": "食べかけのケーキ",
        "reading": "たべかけのけーき",
        "meaning": "吃了一部分还没吃完的蛋糕。"
      },
      {
        "id": "live-2026-12-29-robinson-halfway-entry-dog",
        "expression": "死にかけた犬",
        "reading": "しにかけたいぬ",
        "meaning": "濒死的狗，或曾经险些死去的狗。",
        "note": "没有说明最后是否活了下来。"
      }
    ],
    "points": [
      "动词连用形接「かける」。像「食べる」这样有持续过程的动作，常指做到一半；像「死ぬ」这样有明确结果的变化，常指接近那一刻。「腐りかけた」已经出现了腐坏的迹象。"
    ],
    "examples": [
      {
        "id": "live-2026-12-29-robinson-halfway-example-river",
        "japanese": "子供のころ、浅い川で溺れかけたことがある。",
        "chinese": "我小时候曾在浅河里险些溺水。"
      },
      {
        "id": "live-2026-12-29-robinson-halfway-example-berry",
        "japanese": "パックの底に腐りかけたいちごが一つあった。",
        "chinese": "盒子底下有一颗开始腐烂的草莓。"
      },
      {
        "id": "live-2026-12-29-robinson-halfway-example-cake",
        "japanese": "食べかけのケーキにラップをかけた。",
        "chinese": "我给吃了一半的蛋糕盖上了保鲜膜。"
      },
      {
        "id": "live-2026-12-29-robinson-halfway-example-dog",
        "japanese": "近所の人が死にかけた犬を保護した。",
        "chinese": "邻居救助了一只奄奄一息的狗。"
      }
    ],
    "source": {
      "kind": "note",
      "label": "直播笔记 · IMG_3803.PNG",
      "quote": "溺れかける\n腐りかけたいちご\n食べかけのケーキ\n死にかけた犬",
      "translation": "手机笔记原文。读音、中文释义与用法见词条，例句为学习用原创。",
      "readAloud": false
    }
  },
  {
    "id": "live-2026-12-29-robinson-hands",
    "title": "あいつの手にかかる",
    "subtitle": "事情到了那家伙手里",
    "category": "grammar",
    "entries": [
      {
        "id": "live-2026-12-29-robinson-hands-entry-hands",
        "expression": "あいつの手にかかる",
        "reading": "あいつのてにかかる",
        "meaning": "落到那家伙手里，交到他手上。"
      }
    ],
    "points": [
      "「人の手にかかる」可指由某人经手、处置。夸手艺时可以说“只要他一出手”。也有落入某人手中受害的用法，笔记没有后文，不能只认定一种结果。「あいつ」语气随便，可能不礼貌。"
    ],
    "examples": [
      {
        "id": "live-2026-12-29-robinson-hands-example-skill",
        "japanese": "あいつの手にかかると、古い自転車も新品みたいになる。",
        "chinese": "那家伙一出手，旧自行车也能变得跟新的一样。"
      },
      {
        "id": "live-2026-12-29-robinson-hands-example-tease",
        "japanese": "あいつの手にかかったら、僕の失敗も笑い話にされるよ。",
        "chinese": "这事要是到了那家伙手里，我的糗事也会被他讲成笑话。"
      }
    ],
    "source": {
      "kind": "note",
      "label": "直播笔记 · IMG_3803.PNG",
      "quote": "あいつの手にかかる",
      "translation": "手机笔记原文。读音、中文释义与用法见词条，例句为学习用原创。",
      "readAloud": false
    }
  }
]
