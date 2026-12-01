export const mangaBooks = [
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
