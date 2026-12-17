// 示例回忆：首次打开时放进书架，用户删除后不再出现
export function SEED_MEMORIES() {
  return [
    {
      id: 'seed-1',
      title: '外婆的蒲扇',
      content:
        '夏天的午后，外婆摇着蒲扇给我讲她年轻时候的事。风扇很响，她的声音很轻，我记得竹席的凉和绿豆汤的甜。',
      emotionTags: ['温暖', '思念'],
      sceneTags: ['故地'],
      customTags: ['童年', '夏天'],
      createdAt: 1765000000000,
    },
    {
      id: 'seed-2',
      title: '最后一班地铁',
      content:
        '毕业那晚，和室友坐最后一班地铁回学校。车厢里没人，我们没怎么说话，灯光把影子拉得很长。到站的时候他说：走吧。',
      emotionTags: ['怅惘', '孤独'],
      sceneTags: ['深夜', '告别'],
      customTags: ['毕业'],
      createdAt: 1765100000000,
    },
    {
      id: 'seed-3',
      title: '楼下的猫',
      content:
        '独居的那一年，楼下便利店门口有只橘猫。加班回来它总在，我蹲下来摸它，呼噜声比店里的暖气还让人安心。',
      emotionTags: ['温暖', '欢愉'],
      sceneTags: ['独处'],
      customTags: ['橘猫'],
      createdAt: 1765200000000,
    },
  ]
}
