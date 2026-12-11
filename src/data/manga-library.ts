const standardMangaBooks = [
  { id: 'payan-unso', title: 'パーやん運送でアルバイト', edition: 'てんとう虫コミックス『パーマン』新装版6巻', count: 5, width: 2080 },
  { id: 'warikomi-video', title: 'わりこみビデオでテレビ出演', edition: '藤子・F・不二雄大全集『ドラえもん』10巻', count: 4, width: 2304 },
  { id: 'kozure-lion', title: '子連れライオンを救え', edition: '藤子・F・不二雄大全集『ミラ・クル・1』', count: 14, width: 2304 },
  { id: 'ototo-wo-tsukuro', title: '弟をつくろう', edition: 'てんとう虫コミックス『ドラえもん』10巻', count: 4, width: 2122 },
].map(({ count, width, ...book }) => ({
  ...book,
  pages: Array.from({ length: count }, (_, index) => ({
    id: 'spread-' + String(index + 1).padStart(2, '0'),
    label: index === 0 ? '篇名页' : '',
    alt: `「${book.title}」第 ${index + 1} 张双页图`,
    width, height: 1636,
  })),
}))

// The supplied screenshots include a portrait title/cover and nine spreads.
// Preserve their exact dimensions and reading order. No unseen page is invented.
export const mangaBooks = [
  ...standardMangaBooks,
  {
    id: 'doraemon-to-dorami',
    title: 'ドラえもんとドラミちゃん',
    edition: '提供された日本語版（本文126〜142ページ）',
    pages: [
      { id: 'cover', label: '封面', alt: '「ドラえもんとドラミちゃん」封面', width: 1180, height: 1860 },
      ...Array.from({ length: 9 }, (_, index) => ({
        id: 'spread-' + String(index + 1).padStart(2, '0'),
        label: index === 8 ? '正文第142页（附展览宣传页）' : `正文第${126 + index * 2}–${127 + index * 2}页`,
        alt: `「ドラえもんとドラミちゃん」第 ${index + 2} 张漫画图`,
        width: 2048, height: 1614,
      })),
    ],
  },
  {
    id: 'pokonyan-gyaku-modoshi',
    title: 'ポコニャン「逆もどし」',
    edition: '提供された日本語版（本文165〜176ページ）',
    pages: [
      { id: 'cover', label: '篇名页・正文第165页', alt: 'ポコニャン「逆もどし」第 1 张漫画图', width: 1308, height: 1860 },
      { id: 'spread-01', label: '正文第166–167页', alt: 'ポコニャン「逆もどし」第 2 张漫画图', width: 2048, height: 1456 },
      { id: 'spread-02', label: '正文第168–169页', alt: 'ポコニャン「逆もどし」第 3 张漫画图', width: 2048, height: 1456 },
      { id: 'spread-03', label: '正文第170–171页', alt: 'ポコニャン「逆もどし」第 4 张漫画图', width: 2048, height: 1456 },
      { id: 'spread-04', label: '正文第172–173页', alt: 'ポコニャン「逆もどし」第 5 张漫画图', width: 2048, height: 1456 },
      { id: 'spread-05', label: '正文第174–175页', alt: 'ポコニャン「逆もどし」第 6 张漫画图', width: 2048, height: 1456 },
      { id: 'spread-06', label: '正文第176页（附展览宣传页）', alt: 'ポコニャン「逆もどし」第 7 张漫画图', width: 2048, height: 1456 },
    ],
  },
  {
    id: 'dorami-yamaoku-mura',
    title: '山おく村の怪事件',
    edition: 'ドラミちゃん（提供された日本語版・本文67〜82ページ）',
    pages: [
      { id: 'spread-01', label: '篇名页・正文第67页', alt: '「山おく村の怪事件」第 1 张双页图', width: 2048, height: 1614 },
      { id: 'spread-02', label: '正文第68–69页', alt: '「山おく村の怪事件」第 2 张双页图', width: 2048, height: 1614 },
      { id: 'spread-03', label: '正文第70–71页', alt: '「山おく村の怪事件」第 3 张双页图', width: 2048, height: 1614 },
      { id: 'spread-04', label: '正文第72–73页', alt: '「山おく村の怪事件」第 4 张双页图', width: 2048, height: 1614 },
      { id: 'spread-05', label: '正文第74–75页', alt: '「山おく村の怪事件」第 5 张双页图', width: 2048, height: 1614 },
      { id: 'spread-06', label: '正文第76–77页', alt: '「山おく村の怪事件」第 6 张双页图', width: 2048, height: 1614 },
      { id: 'spread-07', label: '正文第78–79页', alt: '「山おく村の怪事件」第 7 张双页图', width: 2048, height: 1614 },
      { id: 'spread-08', label: '正文第80–81页', alt: '「山おく村の怪事件」第 8 张双页图', width: 2048, height: 1614 },
      { id: 'spread-09', label: '正文第82页（附展览宣传页）', alt: '「山おく村の怪事件」第 9 张双页图', width: 2048, height: 1614 },
    ],
  },
  {
    id: 'chu-poko-toujou',
    title: '宙ポコ登場!!',
    edition: '宙ポコ（提供された日本語版・本文156〜173ページ）',
    pages: [
      { id: 'cover', label: '篇名页', alt: '宙ポコ登場!!第 1 张漫画图', width: 1308, height: 1860 },
      { id: 'spread-01', label: '正文第156–157页', alt: '宙ポコ登場!!第 2 张漫画图', width: 2048, height: 1456 },
      { id: 'spread-02', label: '正文第158–159页', alt: '宙ポコ登場!!第 3 张漫画图', width: 2048, height: 1456 },
      { id: 'spread-03', label: '正文第160–161页', alt: '宙ポコ登場!!第 4 张漫画图', width: 2048, height: 1456 },
      { id: 'spread-04', label: '正文第162–163页', alt: '宙ポコ登場!!第 5 张漫画图', width: 2048, height: 1456 },
      { id: 'spread-05', label: '正文第164–165页', alt: '宙ポコ登場!!第 6 张漫画图', width: 2048, height: 1456 },
      { id: 'spread-06', label: '正文第166–167页', alt: '宙ポコ登場!!第 7 张漫画图', width: 2048, height: 1456 },
      { id: 'spread-07', label: '正文第168–169页', alt: '宙ポコ登場!!第 8 张漫画图', width: 2048, height: 1456 },
      { id: 'spread-08', label: '正文第170–171页', alt: '宙ポコ登場!!第 9 张漫画图', width: 2048, height: 1456 },
      { id: 'spread-09', label: '正文第172–173页', alt: '宙ポコ登場!!第 10 张漫画图', width: 2048, height: 1456 },
    ],
  },
  {
    "id": "nemurenu-yoru-ni-sunaotoko",
    "title": "ねむれぬ夜に砂男",
    "edition": "てんとう虫コミックス『ドラえもん』18巻（提供された本文160〜167ページ・未完）",
    "pages": [
      {
        "id": "spread-01",
        "label": "篇名页・正文第160–161页",
        "alt": "「ねむれぬ夜に砂男」第 1 张漫画图",
        "width": 2048,
        "height": 1610
      },
      {
        "id": "spread-02",
        "label": "正文第162–163页",
        "alt": "「ねむれぬ夜に砂男」第 2 张漫画图",
        "width": 2048,
        "height": 1610
      },
      {
        "id": "spread-03",
        "label": "正文第164–165页",
        "alt": "「ねむれぬ夜に砂男」第 3 张漫画图",
        "width": 2048,
        "height": 1610
      },
      {
        "id": "spread-04",
        "label": "正文第166–167页（后续未提供）",
        "alt": "「ねむれぬ夜に砂男」第 4 张漫画图",
        "width": 2048,
        "height": 1610
      }
    ]
  },
  {
    "id": "nobita-mo-tamani-wa-kangaeru",
    "title": "のび太もたまには考える",
    "edition": "てんとう虫コミックス『ドラえもん』34巻（提供された本文134〜144ページ・未完）",
    "pages": [
      {
        "id": "spread-01",
        "label": "篇名页・正文第134–135页",
        "alt": "「のび太もたまには考える」第 1 张漫画图",
        "width": 2048,
        "height": 1610
      },
      {
        "id": "spread-02",
        "label": "正文第136–137页",
        "alt": "「のび太もたまには考える」第 2 张漫画图",
        "width": 2048,
        "height": 1610
      },
      {
        "id": "spread-03",
        "label": "正文第138–139页",
        "alt": "「のび太もたまには考える」第 3 张漫画图",
        "width": 2048,
        "height": 1610
      },
      {
        "id": "spread-04",
        "label": "正文第140–141页",
        "alt": "「のび太もたまには考える」第 4 张漫画图",
        "width": 2048,
        "height": 1610
      },
      {
        "id": "spread-05",
        "label": "正文第142–143页",
        "alt": "「のび太もたまには考える」第 5 张漫画图",
        "width": 2048,
        "height": 1610
      },
      {
        "id": "spread-06",
        "label": "正文第144页（后续未提供）",
        "alt": "「のび太もたまには考える」第 6 张漫画图",
        "width": 1040,
        "height": 1636
      }
    ]
  },
  {
    "id": "akichi-no-ginsekai",
    "title": "空き地の銀世界",
    "edition": "キテレツ大百科3巻（提供された日本語版・本文54〜72ページ・未完）",
    "pages": [
      {
        "id": "spread-01",
        "label": "篇名页・正文第54–55页",
        "alt": "「空き地の銀世界」第 1 张漫画图",
        "width": 2048,
        "height": 1610
      },
      {
        "id": "spread-02",
        "label": "正文第56–57页",
        "alt": "「空き地の銀世界」第 2 张漫画图",
        "width": 2048,
        "height": 1610
      },
      {
        "id": "spread-03",
        "label": "正文第58–59页",
        "alt": "「空き地の銀世界」第 3 张漫画图",
        "width": 2048,
        "height": 1610
      },
      {
        "id": "spread-04",
        "label": "正文第60–61页",
        "alt": "「空き地の銀世界」第 4 张漫画图",
        "width": 2048,
        "height": 1610
      },
      {
        "id": "spread-05",
        "label": "正文第62–63页",
        "alt": "「空き地の銀世界」第 5 张漫画图",
        "width": 2048,
        "height": 1610
      },
      {
        "id": "spread-06",
        "label": "正文第64–65页",
        "alt": "「空き地の銀世界」第 6 张漫画图",
        "width": 2048,
        "height": 1610
      },
      {
        "id": "spread-07",
        "label": "正文第66–67页",
        "alt": "「空き地の銀世界」第 7 张漫画图",
        "width": 2048,
        "height": 1610
      },
      {
        "id": "spread-08",
        "label": "正文第68–69页",
        "alt": "「空き地の銀世界」第 8 张漫画图",
        "width": 2048,
        "height": 1610
      },
      {
        "id": "spread-09",
        "label": "正文第70–71页",
        "alt": "「空き地の銀世界」第 9 张漫画图",
        "width": 2048,
        "height": 1610
      },
      {
        "id": "spread-10",
        "label": "正文第72页（原阅读器第11/11张未提供）",
        "alt": "「空き地の銀世界」第 10 张漫画图",
        "width": 1040,
        "height": 1636
      }
    ]
  },
  {
    id: 'hakuryu-no-hoeru-yama',
    title: '白竜のほえる山',
    edition: 'T・Pぼん PART6（提供された日本語版）',
    pages: [
      { id: 'cover', label: '篇名页', alt: '「白竜のほえる山」篇名页', width: 1154, height: 1636 },
      ...Array.from({ length: 21 }, (_, index) => ({
        id: 'spread-' + String(index + 1).padStart(2, '0'),
        label: `正文第${198 + index * 2}–${199 + index * 2}页`,
        alt: `「白竜のほえる山」第 ${index + 2} 张双页图`,
        width: 2308, height: 1636,
      })),
      { id: 'spread-22', label: '正文第240页（附展览宣传页）', alt: '「白竜のほえる山」正文末页及展览宣传页', width: 2308, height: 1636 },
    ],
  },
]
