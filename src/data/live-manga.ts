export interface LiveMangaPage {
  id: string
  file: string
  label: string
  alt: string
  width: number
  height: number
  originalFilename: string
}

export interface LiveMangaGallery {
  id: string
  title: string
  description: string
  pages: LiveMangaPage[]
}

// User-supplied originals, kept byte-for-byte. Page numbers are printed in the
// images; the title image has no visible page number. Both study units cover
// this story, so share the gallery rather than invent a broadcast-page boundary.
export const tanpopoManga: LiveMangaGallery = {
  id: 'tanpopo-sora-wo-iku',
  title: 'タンポポ空を行く',
  description: '10月29日与10月30日学习同一短篇，共用这16张漫画原图。顺序为标题页、图片标示的第29—43页；标题页未标页码。可逐页对照笔记，点击图片或“打开原图”查看原始尺寸。',
  pages: [
    { id: 'cover', file: 'tanpopo-sora-wo-iku/cover.jpg', label: '标题页', alt: '「タンポポ空を行く」标题页：哆啦A梦、大雄与蒲公英', width: 1352, height: 1920, originalFilename: 'IMG_3378.JPG' },
    { id: 'page-029', file: 'tanpopo-sora-wo-iku/page-029.jpg', label: '第29页', alt: '「タンポポ空を行く」第29页：大雄准备丢掉蒲公英', width: 1352, height: 1920, originalFilename: 'IMG_3379.JPG' },
    { id: 'page-030', file: 'tanpopo-sora-wo-iku/page-030.jpg', label: '第30页', alt: '「タンポポ空を行く」第30页：戴上ファンタグラス看见蒲公英的表情', width: 1352, height: 1920, originalFilename: 'IMG_3380.JPG' },
    { id: 'page-031', file: 'tanpopo-sora-wo-iku/page-031.jpg', label: '第31页', alt: '「タンポポ空を行く」第31页：给蒲公英移栽、浇水', width: 1352, height: 1920, originalFilename: 'IMG_3381.JPG' },
    { id: 'page-032', file: 'tanpopo-sora-wo-iku/page-032.jpg', label: '第32页', alt: '「タンポポ空を行く」第32页：大雄听到植物口渴并主动浇水', width: 1352, height: 1920, originalFilename: 'IMG_3382.JPG' },
    { id: 'page-033', file: 'tanpopo-sora-wo-iku/page-033.jpg', label: '第33页', alt: '「タンポポ空を行く」第33页：蚂蚁为冬天做准备', width: 1352, height: 1920, originalFilename: 'IMG_3383.JPG' },
    { id: 'page-034', file: 'tanpopo-sora-wo-iku/page-034.jpg', label: '第34页', alt: '「タンポポ空を行く」第34页：蒲公英鼓励大雄面对不擅长的棒球', width: 1352, height: 1920, originalFilename: 'IMG_3384.JPG' },
    { id: 'page-035', file: 'tanpopo-sora-wo-iku/page-035.jpg', label: '第35页', alt: '「タンポポ空を行く」第35页：大雄在大风中保护蒲公英', width: 1352, height: 1920, originalFilename: 'IMG_3385.JPG' },
    { id: 'page-036', file: 'tanpopo-sora-wo-iku/page-036.jpg', label: '第36页', alt: '「タンポポ空を行く」第36页：蒲公英开花并感谢大雄', width: 1352, height: 1920, originalFilename: 'IMG_3386.JPG' },
    { id: 'page-037', file: 'tanpopo-sora-wo-iku/page-037.jpg', label: '第37页', alt: '「タンポポ空を行く」第37页：大雄犹豫要不要参加棒球', width: 1352, height: 1920, originalFilename: 'IMG_3387.JPG' },
    { id: 'page-038', file: 'tanpopo-sora-wo-iku/page-038.jpg', label: '第38页', alt: '「タンポポ空を行く」第38页：蒲公英种子准备出发', width: 1352, height: 1920, originalFilename: 'IMG_3388.JPG' },
    { id: 'page-039', file: 'tanpopo-sora-wo-iku/page-039.jpg', label: '第39页', alt: '「タンポポ空を行く」第39页：大雄听到蒲公英母子的夜间谈话', width: 1352, height: 1920, originalFilename: 'IMG_3389.JPG' },
    { id: 'page-040', file: 'tanpopo-sora-wo-iku/page-040.jpg', label: '第40页', alt: '「タンポポ空を行く」第40页：蒲公英母亲回忆乘风与列车旅行', width: 1352, height: 1920, originalFilename: 'IMG_3390.JPG' },
    { id: 'page-041', file: 'tanpopo-sora-wo-iku/page-041.jpg', label: '第41页', alt: '「タンポポ空を行く」第41页：蒲公英母亲讲述来到大雄家的经历', width: 1352, height: 1920, originalFilename: 'IMG_3391.JPG' },
    { id: 'page-042', file: 'tanpopo-sora-wo-iku/page-042.jpg', label: '第42页', alt: '「タンポポ空を行く」第42页：最后一粒种子出发，大雄追了出去', width: 1352, height: 1920, originalFilename: 'IMG_3392.JPG' },
    { id: 'page-043', file: 'tanpopo-sora-wo-iku/page-043.jpg', label: '第43页', alt: '「タンポポ空を行く」第43页：大雄为种子加油，并主动参加棒球', width: 1352, height: 1920, originalFilename: 'IMG_3393.JPG' },
  ],
}

// The supplied title page and printed pp.116–124 belong to the same story.
// 11/09 studies its first part; 11/13 continues it before moving to おそだアメ.
// Keep one shared set of original image bytes and do not infer a page split.
export const otoshimonoManga: LiveMangaGallery = {
  id: 'otoshimono-comeback-spray',
  title: '落としものカムバックスプレー',
  description: '11月9日与11月13日前半学习同一短篇，共用这10张漫画原图。顺序为标题页、图片标示的第116—124页；标题页未标页码。本组图片仅对应「落としものカムバックスプレー」，不包含11月13日后半的「おそだアメ」。可逐页对照笔记，点击图片或“打开原图”查看原始尺寸。',
  pages: [
    { id: 'cover', file: 'otoshimono-comeback-spray/otoshimono-cover.jpg', label: '标题页', alt: '「落としものカムバックスプレー」标题页：哆啦A梦、大雄与飞回来的物品', width: 1352, height: 1920, originalFilename: 'IMG_3396(1).JPG' },
    { id: 'page-116', file: 'otoshimono-comeback-spray/page-116.jpg', label: '第116页', alt: '「落としものカムバックスプレー」第116页：大雄发现漫画被妈妈当作垃圾扔掉', width: 1352, height: 1920, originalFilename: 'IMG_3397(1).JPG' },
    { id: 'page-117', file: 'otoshimono-comeback-spray/page-117.jpg', label: '第117页', alt: '「落としものカムバックスプレー」第117页：大雄向哆啦A梦求助，被扔掉的漫画飞了回来', width: 1352, height: 1920, originalFilename: 'IMG_3398(1).JPG' },
    { id: 'page-118', file: 'otoshimono-comeback-spray/page-118.jpg', label: '第118页', alt: '「落としものカムバックスプレー」第118页：哆啦A梦说明喷雾的作用，用球做实验', width: 1352, height: 1920, originalFilename: 'IMG_3399(1).JPG' },
    { id: 'page-119', file: 'otoshimono-comeback-spray/page-119.jpg', label: '第119页', alt: '「落としものカムバックスプレー」第119页：大雄给自己的物品和妈妈的购物篮喷上喷雾', width: 1352, height: 1920, originalFilename: 'IMG_3400(1).JPG' },
    { id: 'page-120', file: 'otoshimono-comeback-spray/page-120.jpg', label: '第120页', alt: '「落としものカムバックスプレー」第120页：大雄和静香到小夫家做客', width: 1352, height: 1920, originalFilename: 'IMG_3401(1).JPG' },
    { id: 'page-121', file: 'otoshimono-comeback-spray/page-121.jpg', label: '第121页', alt: '「落としものカムバックスプレー」第121页：大家观看小夫一家去露营的家庭录像', width: 1352, height: 1920, originalFilename: 'IMG_3402(1).JPG' },
    { id: 'page-122', file: 'otoshimono-comeback-spray/page-122.jpg', label: '第122页', alt: '「落としものカムバックスプレー」第122页：大雄和哆啦A梦在露营地遇见捡垃圾的人', width: 1352, height: 1920, originalFilename: 'IMG_3403(1).JPG' },
    { id: 'page-123', file: 'otoshimono-comeback-spray/page-123.jpg', label: '第123页', alt: '「落としものカムバックスプレー」第123页：给露营地的垃圾喷上喷雾，回家途中遇见丢失物品的妈妈', width: 1352, height: 1920, originalFilename: 'IMG_3404(1).JPG' },
    { id: 'page-124', file: 'otoshimono-comeback-spray/page-124.jpg', label: '第124页', alt: '「落としものカムバックスプレー」第124页：妈妈的物品回到家中，露营地的垃圾也回到小夫家', width: 1352, height: 1920, originalFilename: 'IMG_3405(1).JPG' },
  ],
}

// The first supplied page includes the title and opening panels (printed p.290).
// The ending follows p.297, but its image has no visible printed page number.
export const osodaManga: LiveMangaGallery = {
  id: 'osoda-ame',
  title: 'おそだアメ',
  description: '对应11月13日后半学习的「おそだアメ」，共9张漫画原图。按图片顺序收录第290—297页和末页；第290页含篇名与故事开头，最后一张未显示页码。可逐页对照笔记，点击图片或“打开原图”查看原始尺寸。',
  pages: [
    { id: 'page-290', file: 'osoda-ame/page-290.jpg', label: '第290页（标题与开头）', alt: '「おそだアメ」第290页：篇名与故事开头，大雄回家寻找约好比瞪眼的哆啦A梦', width: 1352, height: 1920, originalFilename: 'IMG_3406.JPG' },
    { id: 'page-291', file: 'osoda-ame/page-291.jpg', label: '第291页', alt: '「おそだアメ」第291页：大雄听见哆啦A梦留下的声音，却找不到他', width: 1352, height: 1920, originalFilename: 'IMG_3407.JPG' },
    { id: 'page-292', file: 'osoda-ame/page-292.jpg', label: '第292页', alt: '「おそだアメ」第292页：大雄与静香谈起胖虎的演唱会', width: 1352, height: 1920, originalFilename: 'IMG_3408.JPG' },
    { id: 'page-293', file: 'osoda-ame/page-293.jpg', label: '第293页', alt: '「おそだアメ」第293页：大雄向哆啦A梦求助，哆啦A梦介绍延迟声音传播的糖果', width: 1352, height: 1920, originalFilename: 'IMG_3409.JPG' },
    { id: 'page-294', file: 'osoda-ame/page-294.jpg', label: '第294页', alt: '「おそだアメ」第294页：用糖果做实验，声音过了一段时间才传来', width: 1352, height: 1920, originalFilename: 'IMG_3410.JPG' },
    { id: 'page-295', file: 'osoda-ame/page-295.jpg', label: '第295页', alt: '「おそだアメ」第295页：妈妈唱歌时，大雄先前说的话延迟传来', width: 1352, height: 1920, originalFilename: 'IMG_3411.JPG' },
    { id: 'page-296', file: 'osoda-ame/page-296.jpg', label: '第296页', alt: '「おそだアメ」第296页：演唱会当天，大雄和哆啦A梦把糖果交给胖虎', width: 1352, height: 1920, originalFilename: 'IMG_3412.JPG' },
    { id: 'page-297', file: 'osoda-ame/page-297.jpg', label: '第297页', alt: '「おそだアメ」第297页：胖虎吃下全部糖果，大家听完无声的演唱会', width: 1352, height: 1920, originalFilename: 'IMG_3413.JPG' },
    { id: 'ending', file: 'osoda-ame/osoda-ending.jpg', label: '末页（未标页码）', alt: '「おそだアメ」末页：延迟的歌声在深夜响起，邻居们准备抗议；图片未显示页码', width: 1352, height: 1920, originalFilename: 'IMG_3414.JPG' },
  ],
}

// The supplied originals alternate Chinese color and Japanese monochrome for
// each matching page: two covers, then seven pairs of story pages. Only the
// Japanese second through seventh story pages show printed numbers (506–511).
// Keep the opening unnumbered and preserve both versions byte-for-byte.
export const otonaWanshoManga: LiveMangaGallery = {
  id: 'otona-wo-shikaru-wansho',
  title: '大人をしかる腕章',
  description: '对应11月18日学习的「大人をしかる腕章」（批评大人的袖章），共16张中日对照漫画图片：标题页2张、正文7组各2张。按上传顺序，每组先中文彩色、后日文黑白，方便逐页对照。日文正文首张未显示页码，后续可见页码为第506—511页；中文正文按故事顺序编号。点击图片或“打开原图”可查看原始尺寸。',
  pages: [
    { id: 'cover-zh', file: 'otona-wo-shikaru-wansho/wansho-cover-zh.jpg', label: '标题页 · 中文彩色', alt: '「批评大人的袖章」中文彩色标题页：哆啦A梦、大雄与妈妈', width: 1280, height: 1815, originalFilename: 'IMG_3415(1).JPG' },
    { id: 'cover-ja', file: 'otona-wo-shikaru-wansho/wansho-cover-ja.jpg', label: '标题页 · 日文黑白', alt: '「大人をしかる腕章」日文黑白标题页：哆啦A梦、大雄与妈妈', width: 1352, height: 1920, originalFilename: 'IMG_3416(1).JPG' },
    { id: 'opening-zh', file: 'otona-wo-shikaru-wansho/wansho-opening-zh.jpg', label: '正文1 · 中文彩色', alt: '「批评大人的袖章」中文正文1：大雄打扫门前，劝阻乱扔烟头的男子', width: 1280, height: 1815, originalFilename: 'IMG_3417(1).JPG' },
    { id: 'opening-ja', file: 'otona-wo-shikaru-wansho/wansho-opening-ja.jpg', label: '正文1 · 日文黑白（未标页码）', alt: '「大人をしかる腕章」日文正文开头：大雄打扫门前，劝阻乱扔烟头的男子；图片未显示页码', width: 1352, height: 1920, originalFilename: 'IMG_3418(1).JPG' },
    { id: 'page-506-zh', file: 'otona-wo-shikaru-wansho/wansho-page-506-zh.jpg', label: '正文2 · 中文彩色', alt: '「批评大人的袖章」中文正文2：哆啦A梦介绍腕章，大雄去寻找乱扔烟头的男子', width: 1280, height: 1815, originalFilename: 'IMG_3419(1).JPG' },
    { id: 'page-506-ja', file: 'otona-wo-shikaru-wansho/wansho-page-506-ja.jpg', label: '第506页 · 日文黑白', alt: '「大人をしかる腕章」日文第506页：哆啦A梦介绍腕章，大雄去寻找乱扔烟头的男子', width: 1352, height: 1920, originalFilename: 'IMG_3420(1).JPG' },
    { id: 'page-507-zh', file: 'otona-wo-shikaru-wansho/wansho-page-507-zh.jpg', label: '正文3 · 中文彩色', alt: '「批评大人的袖章」中文正文3：乱扔烟头的男子道歉，大雄遇到在公交站插队的人', width: 1280, height: 1815, originalFilename: 'IMG_3421(1).JPG' },
    { id: 'page-507-ja', file: 'otona-wo-shikaru-wansho/wansho-page-507-ja.jpg', label: '第507页 · 日文黑白', alt: '「大人をしかる腕章」日文第507页：乱扔烟头的男子道歉，大雄遇到在公交站插队的人', width: 1352, height: 1920, originalFilename: 'IMG_3422(1).JPG' },
    { id: 'page-508-zh', file: 'otona-wo-shikaru-wansho/wansho-page-508-zh.jpg', label: '正文4 · 中文彩色', alt: '「批评大人的袖章」中文正文4：插队者道歉，大雄劝阻踩踏草坪和乱扔垃圾的人', width: 1280, height: 1815, originalFilename: 'IMG_3423(1).JPG' },
    { id: 'page-508-ja', file: 'otona-wo-shikaru-wansho/wansho-page-508-ja.jpg', label: '第508页 · 日文黑白', alt: '「大人をしかる腕章」日文第508页：插队者道歉，大雄劝阻踩踏草坪和乱扔垃圾的人', width: 1352, height: 1920, originalFilename: 'IMG_3424(1).JPG' },
    { id: 'page-509-zh', file: 'otona-wo-shikaru-wansho/wansho-page-509-zh.jpg', label: '正文5 · 中文彩色', alt: '「批评大人的袖章」中文正文5：大雄劝告小夫的妈妈和胖虎的妈妈', width: 1280, height: 1815, originalFilename: 'IMG_3425(1).JPG' },
    { id: 'page-509-ja', file: 'otona-wo-shikaru-wansho/wansho-page-509-ja.jpg', label: '第509页 · 日文黑白', alt: '「大人をしかる腕章」日文第509页：大雄劝告小夫的妈妈和胖虎的妈妈', width: 1352, height: 1920, originalFilename: 'IMG_3426(1).JPG' },
    { id: 'page-510-zh', file: 'otona-wo-shikaru-wansho/wansho-page-510-zh.jpg', label: '正文6 · 中文彩色', alt: '「批评大人的袖章」中文正文6：大雄用腕章顶撞妈妈，并拒绝归还腕章', width: 1280, height: 1815, originalFilename: 'IMG_3427(1).JPG' },
    { id: 'page-510-ja', file: 'otona-wo-shikaru-wansho/wansho-page-510-ja.jpg', label: '第510页 · 日文黑白', alt: '「大人をしかる腕章」日文第510页：大雄用腕章顶撞妈妈，并拒绝归还腕章', width: 1352, height: 1920, originalFilename: 'IMG_3428(1).JPG' },
    { id: 'page-511-zh', file: 'otona-wo-shikaru-wansho/wansho-page-511-zh.jpg', label: '正文7 · 中文彩色', alt: '「批评大人的袖章」中文正文7：胖虎变得更嚣张，大雄发现腕章对小孩不起作用', width: 1280, height: 1815, originalFilename: 'IMG_3429(1).JPG' },
    { id: 'page-511-ja', file: 'otona-wo-shikaru-wansho/wansho-page-511-ja.jpg', label: '第511页 · 日文黑白', alt: '「大人をしかる腕章」日文第511页：胖虎变得更嚣张，大雄发现腕章对小孩不起作用', width: 1352, height: 1920, originalFilename: 'IMG_3430(1).JPG' },
  ],
}

export const mujintoManga: LiveMangaGallery = {
  id: 'mujinto-e-iede',
  title: '無人島へ家出',
  description: '12月1日直播条反的13张漫画原图。先看日文标题页，再按第224—229页逐页对照，每页先中文彩色、后日文黑白。点击图片或“打开原图”可查看原始尺寸。',
  pages: [
    { id: 'mujinto-cover-ja', file: 'mujinto-e-iede/mujinto-cover-ja.jpg', label: '标题页 · 日文黑白', alt: '「無人島へ家出」标题页 · 日文黑白：标题页：无人的小岛与哆啦A梦', width: 1352, height: 1920, originalFilename: 'IMG_3488.JPG' },
    { id: 'mujinto-page-224-zh', file: 'mujinto-e-iede/mujinto-page-224-zh.jpg', label: '第224页对应 · 中文彩色', alt: '「無人島へ家出」第224页对应 · 中文彩色：大雄晚归受到父母训斥', width: 1280, height: 1815, originalFilename: 'IMG_3489.JPG' },
    { id: 'mujinto-page-224-ja', file: 'mujinto-e-iede/mujinto-page-224-ja.jpg', label: '第224页 · 日文黑白', alt: '「無人島へ家出」第224页 · 日文黑白：大雄晚归受到父母训斥', width: 1352, height: 1920, originalFilename: 'IMG_3490.JPG' },
    { id: 'mujinto-page-225-zh', file: 'mujinto-e-iede/mujinto-page-225-zh.jpg', label: '第225页对应 · 中文彩色', alt: '「無人島へ家出」第225页对应 · 中文彩色：大雄决定离家出走并带走道具', width: 1280, height: 1815, originalFilename: 'IMG_3491.JPG' },
    { id: 'mujinto-page-225-ja', file: 'mujinto-e-iede/mujinto-page-225-ja.jpg', label: '第225页 · 日文黑白', alt: '「無人島へ家出」第225页 · 日文黑白：大雄决定离家出走并带走道具', width: 1352, height: 1920, originalFilename: 'IMG_3492.JPG' },
    { id: 'mujinto-page-226-zh', file: 'mujinto-e-iede/mujinto-page-226-zh.jpg', label: '第226页对应 · 中文彩色', alt: '「無人島へ家出」第226页对应 · 中文彩色：大雄找到无人岛', width: 1280, height: 1815, originalFilename: 'IMG_3493.JPG' },
    { id: 'mujinto-page-226-ja', file: 'mujinto-e-iede/mujinto-page-226-ja.jpg', label: '第226页 · 日文黑白', alt: '「無人島へ家出」第226页 · 日文黑白：大雄找到无人岛', width: 1352, height: 1920, originalFilename: 'IMG_3494.JPG' },
    { id: 'mujinto-page-227-zh', file: 'mujinto-e-iede/mujinto-page-227-zh.jpg', label: '第227页对应 · 中文彩色', alt: '「無人島へ家出」第227页对应 · 中文彩色：大雄被闹钟叫醒，准备探索岛屿', width: 1280, height: 1815, originalFilename: 'IMG_3495.JPG' },
    { id: 'mujinto-page-227-ja', file: 'mujinto-e-iede/mujinto-page-227-ja.jpg', label: '第227页 · 日文黑白', alt: '「無人島へ家出」第227页 · 日文黑白：大雄被闹钟叫醒，准备探索岛屿', width: 1352, height: 1920, originalFilename: 'IMG_3496.JPG' },
    { id: 'mujinto-page-228-zh', file: 'mujinto-e-iede/mujinto-page-228-zh.jpg', label: '第228页对应 · 中文彩色', alt: '「無人島へ家出」第228页对应 · 中文彩色：大雄从岩石上眺望岛屿', width: 1280, height: 1815, originalFilename: 'IMG_3497.JPG' },
    { id: 'mujinto-page-228-ja', file: 'mujinto-e-iede/mujinto-page-228-ja.jpg', label: '第228页 · 日文黑白', alt: '「無人島へ家出」第228页 · 日文黑白：大雄从岩石上眺望岛屿', width: 1352, height: 1920, originalFilename: 'IMG_3499.JPG' },
    { id: 'mujinto-page-229-zh', file: 'mujinto-e-iede/mujinto-page-229-zh.jpg', label: '第229页对应 · 中文彩色', alt: '「無人島へ家出」第229页对应 · 中文彩色：大雄尝试使用带来的道具', width: 1280, height: 1815, originalFilename: 'IMG_3500.JPG' },
    { id: 'mujinto-page-229-ja', file: 'mujinto-e-iede/mujinto-page-229-ja.jpg', label: '第229页 · 日文黑白', alt: '「無人島へ家出」第229页 · 日文黑白：大雄尝试使用带来的道具', width: 1352, height: 1920, originalFilename: 'IMG_3501.JPG' },
  ],
}

// User-supplied WebP originals, preserved byte for byte.
export const yokanManga: LiveMangaGallery = {
  "id": "yokan-mushi",
  "title": "よかん虫",
  "description": "用户提供的17张漫画原图：中文彩色标题页，以及藤子・F・不二雄大全集第5卷第361—368页对应的中文彩色／日文黑白各8张。按封面、每页中文彩色、日文黑白排列；未提供日文标题页，不补造。可打开原图逐页对照。",
  "pages": [
    {
      "id": "yokan-cover-zh",
      "file": "yokan-mushi/yokan-cover-zh.webp",
      "label": "标题页 · 中文彩色",
      "alt": "「よかん虫」标题页 · 中文彩色：彩色封面：大雄、哆啦A梦与预感虫",
      "width": 1280,
      "height": 1815,
      "originalFilename": "IMG_3601.webp"
    },
    {
      "id": "yokan-page-361-zh",
      "file": "yokan-mushi/yokan-page-361-zh.webp",
      "label": "第361页对应 · 中文彩色",
      "alt": "「よかん虫」第361页对应 · 中文彩色：大雄眼皮跳，认为是不幸的前兆",
      "width": 1280,
      "height": 1815,
      "originalFilename": "IMG_3602.webp"
    },
    {
      "id": "yokan-page-361-ja",
      "file": "yokan-mushi/yokan-page-361-ja.webp",
      "label": "第361页 · 日文黑白",
      "alt": "「よかん虫」第361页 · 日文黑白：大雄眼皮跳，认为是不幸的前兆",
      "width": 1352,
      "height": 1920,
      "originalFilename": "IMG_3603.webp"
    },
    {
      "id": "yokan-page-362-zh",
      "file": "yokan-mushi/yokan-page-362-zh.webp",
      "label": "第362页对应 · 中文彩色",
      "alt": "「よかん虫」第362页对应 · 中文彩色：大雄读到星座运势",
      "width": 1280,
      "height": 1815,
      "originalFilename": "IMG_3604.webp"
    },
    {
      "id": "yokan-page-362-ja",
      "file": "yokan-mushi/yokan-page-362-ja.webp",
      "label": "第362页 · 日文黑白",
      "alt": "「よかん虫」第362页 · 日文黑白：大雄读到星座运势",
      "width": 1352,
      "height": 1920,
      "originalFilename": "IMG_3605.webp"
    },
    {
      "id": "yokan-page-363-zh",
      "file": "yokan-mushi/yokan-page-363-zh.webp",
      "label": "第363页对应 · 中文彩色",
      "alt": "「よかん虫」第363页对应 · 中文彩色：哆啦A梦拿出预感虫",
      "width": 1280,
      "height": 1815,
      "originalFilename": "IMG_3606.webp"
    },
    {
      "id": "yokan-page-363-ja",
      "file": "yokan-mushi/yokan-page-363-ja.webp",
      "label": "第363页 · 日文黑白",
      "alt": "「よかん虫」第363页 · 日文黑白：哆啦A梦拿出预感虫",
      "width": 1352,
      "height": 1920,
      "originalFilename": "IMG_3607.webp"
    },
    {
      "id": "yokan-page-364-zh",
      "file": "yokan-mushi/yokan-page-364-zh.webp",
      "label": "第364页对应 · 中文彩色",
      "alt": "「よかん虫」第364页对应 · 中文彩色：大雄预感捡钱，找到一日元",
      "width": 1280,
      "height": 1815,
      "originalFilename": "IMG_3608.webp"
    },
    {
      "id": "yokan-page-364-ja",
      "file": "yokan-mushi/yokan-page-364-ja.webp",
      "label": "第364页 · 日文黑白",
      "alt": "「よかん虫」第364页 · 日文黑白：大雄预感捡钱，找到一日元",
      "width": 1352,
      "height": 1920,
      "originalFilename": "IMG_3609.webp"
    },
    {
      "id": "yokan-page-365-zh",
      "file": "yokan-mushi/yokan-page-365-zh.webp",
      "label": "第365页对应 · 中文彩色",
      "alt": "「よかん虫」第365页对应 · 中文彩色：大雄获得勇气，向胖虎挑战",
      "width": 1280,
      "height": 1815,
      "originalFilename": "IMG_3610.webp"
    },
    {
      "id": "yokan-page-365-ja",
      "file": "yokan-mushi/yokan-page-365-ja.webp",
      "label": "第365页 · 日文黑白",
      "alt": "「よかん虫」第365页 · 日文黑白：大雄获得勇气，向胖虎挑战",
      "width": 1352,
      "height": 1920,
      "originalFilename": "IMG_3611.webp"
    },
    {
      "id": "yokan-page-366-zh",
      "file": "yokan-mushi/yokan-page-366-zh.webp",
      "label": "第366页对应 · 中文彩色",
      "alt": "「よかん虫」第366页对应 · 中文彩色：大雄打跑胖虎，期待静香示好",
      "width": 1280,
      "height": 1815,
      "originalFilename": "IMG_3612.webp"
    },
    {
      "id": "yokan-page-366-ja",
      "file": "yokan-mushi/yokan-page-366-ja.webp",
      "label": "第366页 · 日文黑白",
      "alt": "「よかん虫」第366页 · 日文黑白：大雄打跑胖虎，期待静香示好",
      "width": 1352,
      "height": 1920,
      "originalFilename": "IMG_3613.webp"
    },
    {
      "id": "yokan-page-367-zh",
      "file": "yokan-mushi/yokan-page-367-zh.webp",
      "label": "第367页对应 · 中文彩色",
      "alt": "「よかん虫」第367页对应 · 中文彩色：发现运势是上周的，坏预感应验",
      "width": 1280,
      "height": 1815,
      "originalFilename": "IMG_3614.webp"
    },
    {
      "id": "yokan-page-367-ja",
      "file": "yokan-mushi/yokan-page-367-ja.webp",
      "label": "第367页 · 日文黑白",
      "alt": "「よかん虫」第367页 · 日文黑白：发现运势是上周的，坏预感应验",
      "width": 1352,
      "height": 1920,
      "originalFilename": "IMG_3615.webp"
    },
    {
      "id": "yokan-page-368-zh",
      "file": "yokan-mushi/yokan-page-368-zh.webp",
      "label": "第368页对应 · 中文彩色",
      "alt": "「よかん虫」第368页对应 · 中文彩色：大雄预感暴雨，两人淋雨",
      "width": 1280,
      "height": 1815,
      "originalFilename": "IMG_3616.webp"
    },
    {
      "id": "yokan-page-368-ja",
      "file": "yokan-mushi/yokan-page-368-ja.webp",
      "label": "第368页 · 日文黑白",
      "alt": "「よかん虫」第368页 · 日文黑白：大雄预感暴雨，两人淋雨",
      "width": 1352,
      "height": 1920,
      "originalFilename": "IMG_3617.webp"
    }
  ]
}

export const weddingEveManga: LiveMangaGallery = {
  id: 'nobita-no-kekkon-zenya',
  title: 'のび太の結婚前夜',
  description: '《大雄的结婚前夜》共20张原图。中文标题页后按故事顺序排列，对照页先中文彩色、后日文黑白。页码以日文版为准，第616—618页仅有日文。',
  pages: [
    { id: 'cover-zh', file: 'nobita-no-kekkon-zenya/wedding-cover-zh.jpg', label: '标题页 · 中文彩色', alt: '标题页 · 中文彩色，大雄和哆啦A梦望着静香父女', width: 1280, height: 1815, originalFilename: 'IMG_3732.JPG' },
    { id: 'page-611-zh', file: 'nobita-no-kekkon-zenya/wedding-page-611-zh.jpg', label: '开篇 · 中文彩色', alt: '开篇 · 中文彩色，大雄误会了静香和出木杉的《白雪公主》排练', width: 1280, height: 1815, originalFilename: 'IMG_3733.JPG' },
    { id: 'page-611-ja', file: 'nobita-no-kekkon-zenya/wedding-page-611-ja.jpg', label: '开篇 · 日文黑白', alt: '开篇 · 日文黑白，大雄误会了静香和出木杉的《白雪公主》排练', width: 1352, height: 1920, originalFilename: 'IMG_3734.JPG' },
    { id: 'page-612-zh', file: 'nobita-no-kekkon-zenya/wedding-page-612-zh.jpg', label: '第612页 · 中文彩色', alt: '第612页 · 中文彩色，大雄坐上时光机去看未来的婚礼', width: 1280, height: 1815, originalFilename: 'IMG_3735.JPG' },
    { id: 'page-612-ja', file: 'nobita-no-kekkon-zenya/wedding-page-612-ja.jpg', label: '第612页 · 日文黑白', alt: '第612页 · 日文黑白，大雄坐上时光机去看未来的婚礼', width: 1352, height: 1920, originalFilename: 'IMG_3736.JPG' },
    { id: 'page-613-zh', file: 'nobita-no-kekkon-zenya/wedding-page-613-zh.jpg', label: '第613页 · 中文彩色', alt: '第613页 · 中文彩色，未来的大雄穿着礼服，提前一天赶到会场', width: 1280, height: 1815, originalFilename: 'IMG_3737.JPG' },
    { id: 'page-613-ja', file: 'nobita-no-kekkon-zenya/wedding-page-613-ja.jpg', label: '第613页 · 日文黑白', alt: '第613页 · 日文黑白，未来的大雄穿着礼服，提前一天赶到会场', width: 1352, height: 1920, originalFilename: 'IMG_3738.JPG' },
    { id: 'page-614-zh', file: 'nobita-no-kekkon-zenya/wedding-page-614-zh.jpg', label: '第614页 · 中文彩色', alt: '第614页 · 中文彩色，大雄谎称去看场地，想起了胖虎的邀约', width: 1280, height: 1815, originalFilename: 'IMG_3741.JPG' },
    { id: 'page-614-ja', file: 'nobita-no-kekkon-zenya/wedding-page-614-ja.jpg', label: '第614页 · 日文黑白', alt: '第614页 · 日文黑白，大雄谎称去看场地，想起了胖虎的邀约', width: 1352, height: 1920, originalFilename: 'IMG_3742.JPG' },
    { id: 'page-615-zh', file: 'nobita-no-kekkon-zenya/wedding-page-615-zh.jpg', label: '第615页 · 中文彩色', alt: '第615页 · 中文彩色，老朋友举杯，叮嘱大雄要让静香幸福', width: 1280, height: 1815, originalFilename: 'IMG_3743.JPG' },
    { id: 'page-615-ja', file: 'nobita-no-kekkon-zenya/wedding-page-615-ja.jpg', label: '第615页 · 日文黑白', alt: '第615页 · 日文黑白，老朋友举杯，叮嘱大雄要让静香幸福', width: 1352, height: 1920, originalFilename: 'IMG_3744.JPG' },
    { id: 'page-616-ja', file: 'nobita-no-kekkon-zenya/wedding-page-616-ja.jpg', label: '第616页 · 日文黑白', alt: '第616页 · 日文黑白，夜已深，静香和妈妈收拾告别晚餐的餐具', width: 1352, height: 1920, originalFilename: 'IMG_3745.JPG' },
    { id: 'page-617-ja', file: 'nobita-no-kekkon-zenya/wedding-page-617-ja.jpg', label: '第617页 · 日文黑白', alt: '第617页 · 日文黑白，静香向爸爸道晚安，想说的话没有说出口', width: 1352, height: 1920, originalFilename: 'IMG_3746.JPG' },
    { id: 'page-618-ja', file: 'nobita-no-kekkon-zenya/wedding-page-618-ja.jpg', label: '第618页 · 日文黑白', alt: '第618页 · 日文黑白，哆啦A梦打开诚实电波，静香说出心里话', width: 1352, height: 1920, originalFilename: 'IMG_3747.JPG' },
    { id: 'page-619-zh', file: 'nobita-no-kekkon-zenya/wedding-page-619-zh.jpg', label: '第619页 · 中文彩色', alt: '第619页 · 中文彩色，爸爸回忆静香出生那天的星空', width: 1280, height: 1815, originalFilename: 'IMG_3748.JPG' },
    { id: 'page-619-ja', file: 'nobita-no-kekkon-zenya/wedding-page-619-ja.jpg', label: '第619页 · 日文黑白', alt: '第619页 · 日文黑白，爸爸回忆静香出生那天的星空', width: 1352, height: 1920, originalFilename: 'IMG_3749.JPG' },
    { id: 'page-620-zh', file: 'nobita-no-kekkon-zenya/wedding-page-620-zh.jpg', label: '第620页 · 中文彩色', alt: '第620页 · 中文彩色，爸爸说一起度过的时光就是最好的礼物', width: 1280, height: 1815, originalFilename: 'IMG_3750.JPG' },
    { id: 'page-620-ja', file: 'nobita-no-kekkon-zenya/wedding-page-620-ja.jpg', label: '第620页 · 日文黑白', alt: '第620页 · 日文黑白，爸爸说一起度过的时光就是最好的礼物', width: 1352, height: 1920, originalFilename: 'IMG_3751.JPG' },
    { id: 'page-621-zh', file: 'nobita-no-kekkon-zenya/wedding-page-621-zh.jpg', label: '第621页 · 中文彩色', alt: '第621页 · 中文彩色，大雄回到现在，含泪向静香许诺', width: 1280, height: 1815, originalFilename: 'IMG_3752.JPG' },
    { id: 'page-621-ja', file: 'nobita-no-kekkon-zenya/wedding-page-621-ja.jpg', label: '第621页 · 日文黑白', alt: '第621页 · 日文黑白，大雄回到现在，含泪向静香许诺', width: 1352, height: 1920, originalFilename: 'IMG_3753.JPG' },
  ],
}

export const robinsonManga: LiveMangaGallery = {
  id: 'robinson-crusoe-set',
  title: 'ロビンソンクルーソーセット',
  description: '《鲁滨逊漂流装置》共20张原图。中文封面和日文开篇之后，第340—348页按日文版页码排列，每页先看中文彩色版，再看日文黑白版。',
  pages: [
    { id: 'cover-zh', file: 'robinson-crusoe-set/robinson-cover-zh.jpg', label: '封面 · 中文彩色', alt: '封面 · 中文彩色，《鲁滨逊漂流装置》，大雄和静香在椰子树下，哆啦A梦从水里探出头', width: 1280, height: 1815, originalFilename: 'IMG_3824.JPG' },
    { id: 'opening-ja', file: 'robinson-crusoe-set/robinson-opening-ja.jpg', label: '开篇 · 日文黑白', alt: '开篇 · 日文黑白，大雄和静香在打羽毛球，胖虎和小夫也来加入', width: 1352, height: 1920, originalFilename: 'IMG_3825.JPG' },
    { id: 'page-340-zh', file: 'robinson-crusoe-set/robinson-page-340-zh.jpg', label: '第340页 · 中文彩色', alt: '第340页 · 中文彩色，哆啦A梦拿出木桶，介绍鲁滨逊漂流套装', width: 1280, height: 1815, originalFilename: 'IMG_3826.JPG' },
    { id: 'page-340-ja', file: 'robinson-crusoe-set/robinson-page-340-ja.jpg', label: '第340页 · 日文黑白', alt: '第340页 · 日文黑白，哆啦A梦拿出木桶，介绍鲁滨逊漂流套装', width: 1352, height: 1920, originalFilename: 'IMG_3827.JPG' },
    { id: 'page-341-zh', file: 'robinson-crusoe-set/robinson-page-341-zh.jpg', label: '第341页 · 中文彩色', alt: '第341页 · 中文彩色，大雄和静香在公园划船，大雄悄悄按下木桶的按钮', width: 1280, height: 1815, originalFilename: 'IMG_3828.JPG' },
    { id: 'page-341-ja', file: 'robinson-crusoe-set/robinson-page-341-ja.jpg', label: '第341页 · 日文黑白', alt: '第341页 · 日文黑白，大雄和静香在公园划船，大雄悄悄按下木桶的按钮', width: 1352, height: 1920, originalFilename: 'IMG_3829.JPG' },
    { id: 'page-342-zh', file: 'robinson-crusoe-set/robinson-page-342-zh.jpg', label: '第342页 · 中文彩色', alt: '第342页 · 中文彩色，浓雾散去，小船漂到了海上，两人望见远处的陆地', width: 1280, height: 1815, originalFilename: 'IMG_3830.JPG' },
    { id: 'page-342-ja', file: 'robinson-crusoe-set/robinson-page-342-ja.jpg', label: '第342页 · 日文黑白', alt: '第342页 · 日文黑白，浓雾散去，小船漂到了海上，两人望见远处的陆地', width: 1352, height: 1920, originalFilename: 'IMG_3831.JPG' },
    { id: 'page-343-zh', file: 'robinson-crusoe-set/robinson-page-343-zh.jpg', label: '第343页 · 中文彩色', alt: '第343页 · 中文彩色，两人登上无人岛，大雄决定先盖一间房子', width: 1280, height: 1815, originalFilename: 'IMG_3832.JPG' },
    { id: 'page-343-ja', file: 'robinson-crusoe-set/robinson-page-343-ja.jpg', label: '第343页 · 日文黑白', alt: '第343页 · 日文黑白，两人登上无人岛，大雄决定先盖一间房子', width: 1352, height: 1920, originalFilename: 'IMG_3833.JPG' },
    { id: 'page-344-zh', file: 'robinson-crusoe-set/robinson-page-344-zh.jpg', label: '第344页 · 中文彩色', alt: '第344页 · 中文彩色，大雄用喷雾让树干变得轻巧，搭起一间木屋', width: 1280, height: 1815, originalFilename: 'IMG_3834.JPG' },
    { id: 'page-344-ja', file: 'robinson-crusoe-set/robinson-page-344-ja.jpg', label: '第344页 · 日文黑白', alt: '第344页 · 日文黑白，大雄用喷雾让树干变得轻巧，搭起一间木屋', width: 1352, height: 1920, originalFilename: 'IMG_3835.JPG' },
    { id: 'page-345-zh', file: 'robinson-crusoe-set/robinson-page-345-zh.jpg', label: '第345页 · 中文彩色', alt: '第345页 · 中文彩色，大雄用树叶做成衣服，雨停后两人出门找食物', width: 1280, height: 1815, originalFilename: 'IMG_3836.JPG' },
    { id: 'page-345-ja', file: 'robinson-crusoe-set/robinson-page-345-ja.jpg', label: '第345页 · 日文黑白', alt: '第345页 · 日文黑白，大雄用树叶做成衣服，雨停后两人出门找食物', width: 1352, height: 1920, originalFilename: 'IMG_3837.JPG' },
    { id: 'page-346-zh', file: 'robinson-crusoe-set/robinson-page-346-zh.jpg', label: '第346页 · 中文彩色', alt: '第346页 · 中文彩色，大雄戴上眼镜辨认可食用的果实，又把鱼形鱼糕撒进水里', width: 1280, height: 1815, originalFilename: 'IMG_3838.JPG' },
    { id: 'page-346-ja', file: 'robinson-crusoe-set/robinson-page-346-ja.jpg', label: '第346页 · 日文黑白', alt: '第346页 · 日文黑白，大雄戴上眼镜辨认可食用的果实，又把鱼形鱼糕撒进水里', width: 1352, height: 1920, originalFilename: 'IMG_3839.JPG' },
    { id: 'page-347-zh', file: 'robinson-crusoe-set/robinson-page-347-zh.jpg', label: '第347页 · 中文彩色', alt: '第347页 · 中文彩色，两人吃完烤鱼，在海边看夕阳，大雄再次按下木桶的按钮', width: 1280, height: 1815, originalFilename: 'IMG_3840.JPG' },
    { id: 'page-347-ja', file: 'robinson-crusoe-set/robinson-page-347-ja.jpg', label: '第347页 · 日文黑白', alt: '第347页 · 日文黑白，两人吃完烤鱼，在海边看夕阳，大雄再次按下木桶的按钮', width: 1352, height: 1920, originalFilename: 'IMG_3841.JPG' },
    { id: 'page-348-zh', file: 'robinson-crusoe-set/robinson-page-348-zh.jpg', label: '第348页 · 中文彩色', alt: '第348页 · 中文彩色，两人平安回到公园，租船人向大雄家收取五小时的超时费', width: 1280, height: 1815, originalFilename: 'IMG_3842.JPG' },
    { id: 'page-348-ja', file: 'robinson-crusoe-set/robinson-page-348-ja.jpg', label: '第348页 · 日文黑白', alt: '第348页 · 日文黑白，两人平安回到公园，租船人向大雄家收取五小时的超时费', width: 1352, height: 1920, originalFilename: 'IMG_3843.JPG' },
  ],
}
