import type { NotebookEntry } from '../lib/notebook.ts'

// Explicitly supplied personal study selections. IDs remain stable when
// adding future entries; never change an existing ID or reuse a deleted one.
export const notebookSeeds: readonly NotebookEntry[] = [
  {
    id: 'seed-2026-12-03-sugata', kind: 'word', createdOn: '2026-12-03',
    text: '姿', reading: 'すがた', meaning: '身姿、身影、外貌；形态、状态。',
    notes: '「姿」既可指人的外形或身影，也可指事物呈现出来的状态。常用搭配：姿を見せる（露面）、姿を消す（消失）、あるべき姿（应有的状态）。\n例：新しいシステムのあるべき姿を考える。\n思考新系统应有的形态。',
  },
  {
    id: 'seed-2026-12-03-yashinau', kind: 'word', createdOn: '2026-12-03',
    text: '養う', reading: 'やしなう', meaning: '养活、供养；培养、养成（能力、判断力等）。',
    notes: '五段他动词。常用搭配：家族を養う（养家）、判断力を養う（培养判断力）、基礎体力を養う（培养基础体能）。\n例：実務経験を通じて、問題解決能力を養う。\n通过实际工作经验培养解决问题的能力。',
  },
  {
    id: 'seed-2026-12-03-mitomete', kind: 'word', createdOn: '2026-12-03',
    text: '認めて', reading: 'みとめて', meaning: '认可、承认、准许（認める的て形）。',
    notes: '「認める」是一段他动词：認める→認めて→認められる。单独说「認めて」也可能是口语请求，具体意思依上下文决定。常用搭配：実力を認める（认可实力）、誤りを認める（承认错误）、参加を認める（允许参加）。\n例：自分のミスを認めて、改善策を考えた。\n承认自己的错误，并思考改进办法。',
  },
  {
    id: 'seed-2026-12-03-interbee', kind: 'sentence', createdOn: '2026-12-03',
    text: 'InterBEE に無事多くの方に来ていただいて盛況でした！ ただお一人 Discord に参加されている方で自分がお話できなかった人がいるっぽく、申し訳ないです。',
    reading: 'InterBEE に ぶじ おおくの かたに きていただいて せいきょうでした！ ただ おひとり Discord に さんかされている かたで じぶんが おはなしできなかった ひとが いるっぽく、もうしわけないです。',
    meaning: 'InterBEE 顺利迎来了许多到访者，现场十分热闹！不过，好像有一位参加 Discord 的朋友，我没能和对方聊上几句，实在很抱歉。',
    notes: '・無事（ぶじ）：顺利、平安地完成。\n・来ていただく：来る＋ていただく，从受惠方表达感谢，语气谦逊礼貌。\n・盛況（せいきょう）：活动人气旺、场面热烈，常用于展会、活动、店铺。\n・お一人（おひとり）／方（かた）：对人数和他人的礼貌说法。\n・参加されている：这里可理解为「参加している」的尊敬表达；不是被迫参加。\n・お話できなかった：没能交谈。自分在此指发言者本人。\n・いるっぽく：「いるっぽい」的连用形式，表示“好像有”，比「いるようで」更随意；连接后面的歉意。\n・申し訳ないです：表示歉意；更正式可说「申し訳ございません」。\n原句按提供的文字完整保留，以上为学习补充。',
  },
]
