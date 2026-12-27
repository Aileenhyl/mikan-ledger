export type Extra = { attrs: Record<string, string>; tags: string[]; project: string };
export const blankExtra: Extra = { attrs: {}, tags: [], project: '' };
export type Dimension = { name: string; options: string[] };

function group(name: string, ...options: string[]): Dimension { return { name, options }; }

// Attribute choices supplement a single category. No combination changes the amount.
export function dimensions(path: string[]): Dimension[] {
  const has = (re: RegExp) => path.some(name => re.test(name));
  const brand = group('品牌');
  const channel = group('购买渠道', '线上', '线下');
  const use = group('用途', '日常', '学习', '工作', '兴趣', '送礼');
  const who = group('使用人', '自己', '伴侣', '孩子', '父母', '全家');
  const method = group('授课方式', '线下', '直播', '录播', '混合');
  if (has(/工资|薪酬|收入|兼职|补贴|奖金|酬金|奖学金|零花钱|生活费/)) return [group('来源')];
  if (has(/烹饪食材|买菜|生鲜/)) return [group('采购地点', '菜市场', '超市', '生鲜店', '农场'), channel];
  if (has(/宠物|猫咪|狗狗|宠粮/)) return [group('宠物名'), channel];
  if (has(/餐饮|饮食|早饭|午饭|晚饭|早餐|午餐|晚餐|夜宵|三餐|工作餐|食堂|外卖|堂食|咖啡|奶茶/)) return [
    group('餐食来源', '食堂', '餐厅', '便利店', '家里', '路边摊', '超市', '烘焙店', '饮品店'),
    group('获取方式', '堂食', '外卖配送', '外带', '自制')
  ];
  if (has(/用车|加油|保养|停车|车险/)) return [group('车辆'), group('地点')];
  if (has(/^交通$|交通出行|^出行$|公交|地铁|打车|通勤|骑行|车票|机票|用车|家校往返/)) return [
    group('行程', '单程', '往返'),
    group('同行人', '独自出行', '家人', '朋友', '同事', '同学', '伴侣')
  ];
  if (has(/书籍|图书|教材|教辅|读物|文学作品|电子书|有声书/)) return [
    group('载体', '纸质书', '电子书', '有声书'), channel
  ];
  if (has(/课程|网课|培训|兴趣班|音乐课/)) return [method, who];
  if (has(/化妆|美妆|护肤|彩妆/)) return [brand, channel, group('使用场景', '日常', '工作', '旅行', '演出')];
  if (has(/服装|服饰|穿搭|上装|下装|外套|衣物|鞋靴|^鞋$|童装/)) return [
    group('适用季节', '春季', '夏季', '秋季', '冬季', '四季'), brand, channel
  ];
  if (has(/数码|手机|电脑|平板|耳机|相机|镜头|电子设备|游戏设备/)) return [
    brand, group('新旧程度', '全新', '二手', '翻新'), use
  ];
  if (has(/医疗|门诊|药品|体检|住院|^健康$|就医/)) return [
    group('就医对象', '自己', '孩子', '父母', '伴侣'),
    group('报销情况', '自费', '待报销', '部分报销', '全部报销')
  ];
  if (has(/人情|社会关系|礼物|礼金|约会|纪念日|礼品|恋爱生活/)) return [
    group('往来对象', '朋友', '伴侣', '家人', '同学', '同事'),
    group('场合', '生日', '纪念日', '节日', '婚礼', '日常往来')
  ];
  if (has(/论文|科研|实验|项目材料|工作差旅|业务开销|职场开销/)) return [
    group('报销情况', '自费', '待报销', '部分报销', '全部报销'), group('经费来源')
  ];
  if (has(/订阅|会员/)) return [group('计费周期', '月付', '季付', '年付', '一次性'), group('平台')];
  if (has(/房租|水电|物业费|通讯网络|生活缴费|住宿费/)) return [
    group('账期')
  ];
  if (has(/居家用品|日用|母婴|购物|居家生活|形象|手工|画材|文具|饰品|箱包|育儿|玩具/)) return [channel, who];
  return [];
}

// Common contexts remain optional and are never counted as separate expenses.
export function tagOptions(path: string[]) {
  const names = path.join('/');
  if (/宠物/.test(names)) return ['日常养护', '囤货', '出游'];
  if (/烹饪食材|买菜|生鲜/.test(names)) return ['日常', '家庭', '聚餐', '囤货'];
  if (/房租|水电|物业费|通讯网络|生活缴费|住宿费/.test(names)) return ['合租分摊', '家用分摊', '居家'];
  if (/餐饮|饮食|早餐|午餐|晚餐|工作餐|食堂|外卖/.test(names)) return ['工作餐', '约会', '聚餐', '旅行', '校园生活'];
  if (/出行|公交|地铁|打车|骑行|机票/.test(names)) return ['上班通勤', '出差', '旅行', '上学', '家校往返', '探亲', '约会'];
  if (/礼物|人情|社会关系|恋爱/.test(names)) return ['约会', '纪念日', '节日', '家庭聚会'];
  if (/收入|工资|兼职|奖学金|奖金/.test(names)) return ['固定收入', '临时收入'];
  if (/学习|教育|科研|书籍|阅读/.test(names)) return ['自学', '备考', '科研', '工作'];
  return ['日常', '家庭', '工作', '旅行'];
}
