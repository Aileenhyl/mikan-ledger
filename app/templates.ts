/** Template data includes category names only. No transaction history belongs here. */
export type Prefs = {
  age: string;
  roles: string[];
  life: string[];
  hobbies: string[];
  mode: 'simple' | 'standard' | 'fine' | 'free';
  base: 'personal' | 'excel' | 'blank';
};
export type Seed = { name: string; icon: number; income?: boolean; children: Seed[] };
export const defaultPrefs: Prefs = {
  age: '', roles: [], life: [], hobbies: [], mode: 'standard', base: 'personal'
};
export const ages = ['12 岁以下','12～17 岁','18～22 岁','23～30 岁','31～40 岁','41～55 岁','56～65 岁','65 岁以上'];
export const roles = ['中小学生','大学生','研究生','留学生','实习生','上班族','自由职业者','个体经营者','创业者','全职家庭成员','退休人员'];
export const life = ['学校住宿','与父母同住','独自租房','合租','独自居住','恋爱中','已婚','有孩子','需要赡养父母','养宠物','有汽车','有房贷','有其他贷款'];
export const hobbies = ['游戏','追星','摄影','运动健身','阅读','旅游','美妆穿搭','二次元','手工制作','收藏','数码产品','音乐','绘画','科研竞赛'];

type Item = string | [string, string[]];
function addNode(list: Seed[], name: string, icon: number, income = false) {
  const existing = list.find(n => n.name === name && !!n.income === income);
  if (existing) return existing;
  const n: Seed = { name, icon, children: [], ...(income ? {income:true} : {}) };
  list.push(n);
  return n;
}
function append(node: Seed, items: Item[]) {
  for (const entry of items) {
    const [name, children] = typeof entry === 'string' ? [entry, []] : entry;
    const sub = addNode(node.children, name, node.icon);
    for (const label of children) addNode(sub.children, label, node.icon);
  }
}

/** Offer context separately from the spending tree. Suggestions never create records. */
export function suggestions(p: Prefs): { tags: string[]; projects: string[] } {
  if (p.base === 'blank') return { tags: [], projects: [] };
  const tags = new Set<string>();
  const projects = new Set<string>();
  const selected = new Set([...p.roles, ...p.life, ...p.hobbies]);
  const offer = (options: string[], labels: string[], examples: string[] = []) => {
    if (!options.some(x => selected.has(x))) return;
    labels.forEach(x => tags.add(x));
    examples.forEach(x => projects.add(x));
  };
  for (const role of p.roles) if (!roles.includes(role) && role.trim()) tags.add(role.trim());
  offer(['中小学生'], ['校内','校外','课外学习'], ['新学期开学']);
  offer(['大学生','研究生','留学生','学校住宿'], ['校园生活','家校往返','宿舍','社团活动'], ['宿舍改造']);
  offer(['研究生','科研竞赛'], ['科研','可报销','学术会议'], ['科研比赛']);
  offer(['留学生'], ['留学','跨国出行'], ['留学准备']);
  offer(['实习生','上班族'], ['工作餐','通勤','出差','可报销'], ['工作差旅']);
  offer(['创业者','个体经营者','自由职业者'], ['工作用途','客户','经营','可报销'], ['客户项目']);
  offer(['全职家庭成员','与父母同住','已婚'], ['家庭采购','家用分摊','家人'], ['家庭出游']);
  offer(['退休人员'], ['养老','休闲','慢性病管理','社区活动']);
  offer(['独自居住','独自租房','合租'], ['居家','搬家'], ['新家布置']);
  offer(['合租'], ['合租分摊','室友']);
  offer(['恋爱中'], ['约会','纪念日','共同消费'], ['共同旅行']);
  offer(['有孩子'], ['孩子','亲子活动'], ['入学准备']);
  offer(['需要赡养父母'], ['父母','赡养','陪诊']);
  offer(['养宠物'], ['宠物'], ['宠物体检']);
  offer(['有汽车'], ['自驾'], ['自驾游']);
  offer(['有房贷'], ['住房还贷']);
  offer(['有其他贷款'], ['还款']);
  offer(['旅游'], ['旅行','旅途用餐'], ['假期旅行']);
  offer(['游戏','二次元','追星','音乐'], ['线下活动']);
  offer(['摄影'], ['拍摄'], ['摄影计划']);
  offer(['运动健身'], ['训练'], ['健身计划']);
  offer(['阅读'], ['自用','借阅']);
  offer(['美妆穿搭'], ['日常穿搭']);
  offer(['手工制作','绘画'], ['创作'], ['作品制作']);
  offer(['数码产品','收藏'], ['全新','二手']);
  for (const hobby of p.hobbies) if (hobby !== '旅游') tags.add(hobby);
  for (const label of ['日常','聚会','旅行']) tags.add(label);
  if (!projects.size) projects.add('假期旅行');
  return { tags: Array.from(tags), projects: Array.from(projects) };
}

/** The same paths are used at every detail level. Shorter modes only hide descendants. */
export function buildSeeds(p: Prefs): Seed[] {
  if (p.base === 'blank') return [];
  const fineLife = p.base === 'excel';
  const output: Seed[] = [];
  const group = (name: string, icon: number, ...items: Item[]) => {
    append(addNode(output, name, icon), items);
  };
  const income = (name: string, icon: number, ...items: Item[]) => {
    append(addNode(output, name, icon, true), items);
  };
  const has = (...labels: string[]) => labels.some(label => p.roles.includes(label));
  const lives = (...labels: string[]) => labels.some(label => p.life.includes(label));
  const likes = (...labels: string[]) => labels.some(label => p.hobbies.includes(label));
  const campus = has('大学生','研究生','留学生') || lives('学校住宿');
  const student = campus || has('中小学生');
  const job = has('实习生','上班族');
  const business = has('个体经营者','创业者');
  const research = has('研究生') || likes('科研竞赛');
  const [food, travel, shopping, home, fun, study] = fineLife
    ? ['饮食','出行','形象','品质生活','品质生活','自我提升']
    : ['餐饮美食','交通出行','购物消费','居家生活','休闲娱乐','学习教育'];
  const devices = fineLife ? home : shopping;
  const wardrobe = fineLife ? 9 : 2;
  const domestic = fineLife ? 17 : 3;

  // Preserve the habitual order of the two templates. Each option is an expense
  // type. Venue, delivery, purpose, medium, recipient and trip stay on the entry.
  if (fineLife) {
    group(food,0); group(shopping,wardrobe); group(travel,1); group(study,5);
    group(home,domestic); group('社会关系',11); group('其它',23);
  } else {
    group(food,0); group(travel,1); group(shopping,wardrobe);
    group(home,domestic); group(fun,4); group(study,5); group('社会关系',11);
  }

  group(food,0,
    ['日常三餐',['早餐','早午餐','午餐','晚餐']],
    ['幸福感饮食',['水果','零食','饮品']],
    ['烹饪食材',['粮油','肉蛋奶','蔬菜','水产','调味品']]);
  group(travel,1,
    ['公共交通',['公交','地铁','火车','飞机','长途客车','轮渡']],
    '打车',['骑行',['自行车','电动车']]);
  group(shopping,wardrobe,
    ['服装',['上装','外套','下装','连衣裙','贴身衣物','睡衣']],
    ['鞋包',['鞋','包']]);
  if (fineLife || likes('美妆穿搭')) {
    group(shopping,wardrobe,
      ['饰品',['头饰','项链','手饰','耳饰']],
      ['化妆品',['底妆','眼妆','唇妆','腮红']],
      '护肤品','美甲','美发');
  }
  group(study,5,
    ['书籍',['文学作品','专业书籍','科普读物','工具书']],
    '课程','文具');
  group(home,domestic,
    ['水电燃气',['水费','电费','燃气费']],
    ['通讯网络',['话费','网费']],
    ['居家用品',['收纳用品','清洁用品','个人卫生用品','家居装饰','家用工具']],
    ['健康',['门诊','住院','药品','体检']]);
  if (!fineLife || likes('数码产品','游戏'))
    group(devices,13,['数码产品',['手机','电脑','平板','耳机','数码配件','数码维修']]);
  group(fun,4,['电影演出',['电影','戏剧','演唱会']]);
  if (!fineLife || likes('游戏')) group(fun,4,'游戏');
  group('社会关系',11,'礼物','礼金');
  if (student) {
    group(study,5,['书籍',['教材','教辅']],'学费','打印装订');
    group(home,domestic,'住宿费',['生活服务',['洗澡','洗衣']]);
  }
  if (has('中小学生') || lives('有孩子')) {
    group(study,5,['课程',['兴趣班','辅导班']]);
    group(fun,4,'玩具');
  }
  if (campus) group(study,5,'考试报名费','社团会费');
  if (has('留学生')) group('证件手续',7,'签证','护照','公证');
  if (research) {
    group('科研竞赛',5,['项目材料',['实验耗材','零件']],'加工费','竞赛报名费');
    if (has('研究生')) group('科研竞赛',5,'论文发表费','会议注册费');
  }
  if (job || business || has('自由职业者') || research) {
    group('办公与业务',15,'办公耗材','软件订阅');
    if (business || has('自由职业者')) group('办公与业务',15,'场地租金','设备租金');
    if (business) group('办公与业务',15,'原料采购','人工','推广','物流');
  }
  if (lives('独自租房','合租')) group(home,domestic,'房租','物业费','房屋维修','中介费');
  if (lives('独自居住')) group(home,domestic,'房屋维修',['生活服务',['家政服务']]);
  if (lives('有孩子')) group('母婴用品',16,'奶粉','尿布','喂养用品','婴儿车');
  if (lives('需要赡养父母')) group('社会关系',11,'生活支持');
  if (lives('养宠物')) group('宠物生活',8,['宠物食品',['主粮','宠物零食']],'宠物用品','宠物玩具','宠物洗护','宠物医疗');
  if (lives('有汽车')) group(travel,1,['用车',['加油','充电','停车','车险','保养','高速通行']]);
  if (lives('有房贷') || lives('有其他贷款')) {
    if (lives('有房贷')) {
      group(home,domestic,'物业费');
      group('贷款还款',21,['房贷',['房贷本金','房贷利息']]);
    }
    if (lives('有其他贷款')) group('贷款还款',21,['其他贷款',['还款本金','利息']]);
  }

  // Interests extend the relevant branches. A trip, for example, reuses
  // existing food and transport types; the trip itself is a project.
  if (likes('游戏')) {
    group(fun,4,['游戏',['游戏购买','游戏充值','游戏会员']]);
    group(devices,13,['数码产品',['游戏设备']]);
  }
  if (likes('阅读')) group(study,5,'阅读会员');
  if (likes('旅游')) group(fun,7,'酒店住宿','景点门票','纪念品');
  if (likes('追星','二次元')) group(fun,18,['周边商品',['海报','徽章','手办']]);
  if (likes('追星','音乐')) group(fun,18,'唱片');
  if (likes('音乐')) {
    group(fun,18,'音乐会员','乐器');
    group(study,5,['课程',['音乐课']]);
  }
  if (likes('二次元')) {
    group(study,5,['书籍',['漫画']]);
    group(fun,4,'漫展门票');
  }
  if (likes('摄影')) group('摄影',7,['摄影器材',['相机','镜头','摄影配件']],'冲洗','拍摄场地');
  if (likes('运动健身')) {
    group('运动健身',10,'场地费','运动器材','健身房会员');
    group(study,5,['课程',['训练课程']]);
  }
  if (likes('手工制作')) {
    group('手工制作',17,'手工材料','手工工具','图纸');
    group(study,5,['课程',['手工课']]);
  }
  if (likes('收藏')) group('收藏',11,'藏品','展示柜','藏品维护');
  if (likes('绘画')) {
    group('绘画',17,'画材','绘画软件','约稿');
    group(study,5,['课程',['绘画课']]);
  }

  if (fineLife || campus || has('全职家庭成员')) income('生活费',21);
  if (has('中小学生')) income('零花钱',21,'日常零花钱','奖励');
  if (campus) income('奖助学金',5,'奖学金','助学金');
  if (research) income('科研竞赛收入',5,'项目酬金','竞赛奖金',...(has('研究生')?['导师补贴']:[]));
  if (has('实习生')) income('实习收入',15,'实习工资','实习补贴');
  if (has('上班族') || (!fineLife && !student && !job && !business && !has('退休人员','全职家庭成员','自由职业者')))
    income('工资薪金',22,'工资','奖金','津贴');
  if (has('自由职业者')) income('自由职业收入',15,'稿费','项目收入','平台收益');
  if (business) income('经营收入',15,'销售收入','服务收入');
  if (has('退休人员')) income('退休收入',22,'养老金','返聘收入');
  if (lives('有孩子')) income('育儿补贴',16);
  if (fineLife || campus || job || !p.roles.length) income('兼职收入',15);
  income('红包礼金',11);
  income('其它收入',22);

  const age = ages.indexOf(p.age);
  if (age >= 0) {
    const priority = [
      [study, food, '零花钱', '红包礼金'], [study, food, '零花钱', '生活费'],
      [food, study, travel, '生活费', '奖助学金'], [food, travel, home, '工资薪金'],
      [home, food, travel, '工资薪金'], [home, travel, food, '工资薪金'],
      [home, food, travel, '退休收入'], [home, food, '退休收入']
    ][age];
    const rank = (s:Seed) => (s.income ? 100 : 0) + (priority.includes(s.name) ? priority.indexOf(s.name) : 50);
    output.sort((a,b) => rank(a)-rank(b));
  }
  for (const root of output) {
    if (p.mode === 'simple') root.children=[];
    if (p.mode === 'standard') for (const sub of root.children) sub.children=[];
  }
  return output;
}

export function starterSeeds(): Seed[] {
  const seeds = buildSeeds({ ...defaultPrefs, mode: 'fine' });
  seeds.splice(seeds.findIndex(s => s.income), 0, { name:'生活费', icon:21, income:true, children:[] });
  return seeds;
}

const key = (s:string) => s.normalize('NFKC').trim().toLowerCase();
const rootAliases = [
  ['餐饮美食','饮食','餐饮','美食','餐饮消费'], ['交通出行','出行','交通'],
  ['购物消费','形象','购物'], ['学习教育','自我提升','学习','教育','学习提升'],
  ['居家生活','品质生活','居家','家居生活'], ['休闲娱乐','娱乐'],
  ['社会关系','人情往来','社交'], ['办公与业务','业务开销','职场开销'],
  ['其它','其他']
];
const incomeAliases = [['兼职收入','兼职'],['红包礼金','红包'],['其它收入','其他收入'],['工资薪金','工资']];
const names = (list:Seed[]) => list.map(s => key(s.name));
const match = (list:Seed[], name:string) => list.find(s => key(s.name) === key(name));
const includesOne = (list:string[], candidates:string[]) => candidates.some(n => list.includes(n));
const entertainment = ['电影演出','游戏','玩具','酒店住宿','景点门票','纪念品','周边商品','唱片','音乐会员','乐器','漫展门票'];
const mealNames = ['早餐','早午餐','午餐','晚餐','早饭','早点','午饭','中饭','晚饭'];
const mealSources = ['食堂','外卖','工作餐','外出堂食','堂食','外卖配送','其它（校园店，路边摊，速食）'].map(key);

// Only these known legacy paths have moved across domains. Avoid guessing by
// leaf name alone, e.g. pet treats and snacks for people must remain separate.
const oldPaths: Record<string,string[]> = {
  品质生活:['文具','房贷'], 购物消费:['玩具'], 形象:['玩具'], 育儿生活:['玩具'],
  科研竞赛:['软件订阅'], 留学生活:['学费','签证'], 恋爱生活:['礼物'],
  赡养父母:['生活支持'], 追星:['演唱会'], 运动健身:['训练课程'],
  二次元:['漫画','手办'], 音乐:['音乐会员','乐器','唱片','音乐课'],
  居家生活:['房贷'], 业务开销:['场地租金','人工','推广','物流'],
};
const legacyNames: Record<string,string[]> = {
  考试报名费:['考证报名'], 房屋维修:['维修'], 宠物食品:['饮食'],
  宠物用品:['用品'], 宠物玩具:['玩具'], 宠物洗护:['洗护'], 打车:['出租车'],
  服装:['衣服','服饰鞋包'], 鞋包:['服饰鞋包'], 公共交通:['公交地铁'],
  骑行:['校园电动车'], 用车:['加油停车'], 幸福感饮食:['零食饮品'],
  其他贷款:['还款本金','利息'], 日常三餐:mealNames,
};
const oldLeaves: Record<string,string[]> = {
  早餐:['早饭','早点'], 午餐:['中饭','午饭'], 晚餐:['晚饭'], 专业书籍:['技能学习'],
  数码配件:['配件'], 数码维修:['维修'], 游戏充值:['充值'], 游戏会员:['会员'],
  车险:['保险'], 实习补贴:['补贴'], 摄影配件:['配件'], 手工工具:['工具'],
  手工材料:['材料'], 藏品维护:['维护'], 竞赛报名费:['报名费'],
  头饰:['头'], 项链:['颈'], 手饰:['手'], 耳饰:['耳'],
};

/**
 * Combine only within a matching domain. The same word can describe unrelated
 * things elsewhere (pet food vs. groceries, income vs. expenditure). If a V1/V2
 * branch has incompatible dimensions, leave it for the explicit migration flow.
 */
export function seedsFor(p: Prefs, current: Seed[]): Seed[] {
  const seeds = buildSeeds(p);
  if (!current.length) return seeds;
  const result: Seed[] = [];
  const spending = current.filter(r => !r.income);
  const earnings = current.filter(r => r.income);
  const alreadyPlaced = new Set<string>();
  for (const root of spending) {
    const source = key(root.name);
    if (!Object.hasOwn(oldPaths,source)) continue;
    for (const n of names(root.children.concat(root.children.flatMap(s => s.children)))) {
      if (oldPaths[source].includes(n)) alreadyPlaced.add(n);
    }
  }
  function rootFor(name:string, income:boolean) {
    const list = income ? earnings : spending;
    const group = (income ? incomeAliases : rootAliases).find(pair => pair.includes(name));
    return match(list,name) || group?.map(alias=>match(list,alias)).find(Boolean);
  }
  for (const seed of seeds) {
    const income = !!seed.income;
    const same = rootFor(seed.name, income);
    const existing = same ?? (seed.name==='休闲娱乐' ? match(spending,'品质生活') : undefined);
    if (!seed.children.length) {
      if (!existing) addNode(result,seed.name,seed.icon,income);
      continue;
    }
    for (const branch of seed.children) {
      // Two templates split entertainment and digital purchases differently.
      let root = existing;
      if (seed.name==='品质生活' && entertainment.includes(branch.name))
        root = rootFor('休闲娱乐',false) ?? existing;
      if (branch.name==='数码产品')
        root = spending.find(r => ['购物消费','购物','形象','品质生活'].includes(key(r.name)) && match(r.children,'数码产品'))
          ?? match(spending,'购物消费') ?? match(spending,'品质生活') ?? existing;
      const siblings = root?.children ?? [];
      const direct = names(siblings);
      const previous = match(siblings,branch.name);
      const nested = names(siblings.flatMap(s => s.children));
      const before = names(previous?.children ?? []);
      if (!income && !previous && alreadyPlaced.has(branch.name)) continue;
      if (includesOne(direct, legacyNames[branch.name] ?? [])) continue;
      if (['日常三餐','幸福感饮食'].includes(branch.name) && includesOne(before,mealSources)) continue;
      if (branch.name==='书籍' && includesOne(before,['电子书','有声书','纸质书','阅读会员'])) continue;
      if (branch.name==='鞋包' && includesOne(nested,['鞋','包'])) continue;
      if (branch.name==='化妆品' && before.includes('彩妆')) continue;
      if (!previous && nested.includes(key(branch.name))) continue;
      const next = branch.children.filter(c => {
        if (direct.includes(key(c.name)) || nested.includes(key(c.name))) return false;
        if (!income && alreadyPlaced.has(c.name)) return false;
        if (includesOne(before,oldLeaves[c.name] ?? [])) return false;
        if (c.name==='贴身衣物' && before.some(v=>v.startsWith('贴身衣物'))) return false;
        if (c.name==='游戏设备' && [...(rootFor('休闲娱乐',false)?.children ?? []),...(match(spending,'品质生活')?.children ?? [])]
          .some(s=>key(s.name)==='游戏设备' || (key(s.name)==='游戏' && match(s.children,'游戏设备')))) return false;
        return true;
      });
      if (previous && !next.length) continue;
      const g = addNode(result,root?.name ?? seed.name,root?.icon ?? seed.icon,income);
      append(g,[[previous?.name ?? branch.name, next.map(s=>s.name)]]);
    }
  }
  return result;
}
