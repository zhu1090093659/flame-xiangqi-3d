import type { BattleIntensity, Move, PieceType, Side } from './types';
import { getHeroName, getPieceChar, getSignatureSkill } from './pieceArt';
import { hasCrossedRiver } from './xiangqiRules';

interface PieceLineBank {
  move: string[];
  capture: string[];
  check: string[];
}

const RED_LINES: Record<PieceType, PieceLineBank> = {
  general: {
    move: [
      '太阳神翼赤龙降临决斗场！炙热神威覆盖九宫！',
      '神之领域展开！在赤炎龙翼之下俯首称臣吧！',
      '煌炎龙座微动，胜负的天平已经倾斜！',
      '以神兽之名宣告——九宫之内，绝无退路！',
    ],
    capture: [
      '竟敢直视神龙真身？尝尝神火焚尽一切的审判吧！',
      '超新星龙息全开！将亵渎神域的怪兽彻底粉碎！',
      '赤龙神罚降临——直接破坏敌方怪兽！',
    ],
    check: [
      '双神龙隔空对峙！太阳神翼赤龙发动飞将审判——将军！',
      '神龙展翼直逼主核！吃我这一记神炎将军！',
    ],
  },
  chariot: {
    move: [
      '爆炎重装机龙全功率推进！前方航道统统清空！',
      '涡轮熔炉超载启动！直线战场由我机龙彻底接管！',
      '钢铁龙轮高速轰鸣，直插敌阵核心！',
      '攻击表示突进！感受 3600 攻击力的绝对压迫！',
    ],
    capture: [
      '爆炎贯阵破！任何防线在机龙铁轮下都如薄纸！',
      '熔岩冲击炮全开！把你的怪兽连同残影一起碾碎！',
      '全速撞击！这就是炽炎机龙的粉碎一击！',
      '战斗破坏成立！给对方生命值造成毁灭冲击！',
    ],
    check: [
      '重装机龙锁死九宫中枢！将军！你还能抽到翻盘卡吗？',
      '炎轮压境直取龙喉！将军！接受绝命冲击吧！',
      '贯穿防线直逼主神！吃我爆炎机龙绝杀将军！',
    ],
  },
  cannon: {
    move: [
      '焚天龙首魔导炮锁定中线！三重炮口开始蓄能！',
      '魔导瞄准环展开，全盘都在我的射界之内！',
      '龙首炮台架设完毕，下一回合就是爆裂审判！',
      '熔岩充能 100%！谁敢站在我的炮架之后？',
    ],
    capture: [
      '隔山魔导炮·焚天龙息爆裂破！轰得连渣都不剩！',
      '借子为架，魔导炮火超距贯穿——目标完全蒸发！',
      '三重龙首齐射！躲在护盾后面也救不了你！',
      '超高温等离子龙息直击！敌方怪兽全息粉碎！',
    ],
    check: [
      '当头魔导炮全功率发射！将军！接住这发焚天爆裂破！',
      '隔空锁定敌方神龙！将军！准备承受直接冲击吧！',
      '龙首炮口直指主核！将军！',
    ],
  },
  horse: {
    move: [
      '烈焰天马魔骑振翼跃空！日字闪袭撕裂阵型！',
      '炽炎晶枪充能完毕，敌阵破绽一览无余！',
      '踏火凌空，以雷霆之速切入侧翼！',
      '疾风日字突袭，下一击直刺要害！',
    ],
    capture: [
      '流火天马穿刺！一枪贯穿敌方怪兽核心！',
      '烈焰龙骑俯冲斩击——目标已化作全息碎片！',
      '防不胜防的空中奇袭！这一枪燃起来了吧！',
    ],
    check: [
      '卧槽烈焰龙骑降临！将军！看我晶枪封喉！',
      '天马展翼直刺九宫！将军！',
      '炽炎突袭锁死退路——将军！',
    ],
  },
  elephant: {
    move: [
      '圣金重岳巨象神飞田镇守！河界结界固若金汤！',
      '黄金巨神展开六角圣盾，此阵坚不可摧！',
      '大地轰鸣！巨象神踏碎一切来犯企图！',
    ],
    capture: [
      '敢踏入炽炎结界？吃我巨象神一记泰山压顶！',
      '黄金晶牙重击！把擅闯者彻底撞碎！',
      '圣金壁垒反击发动！敌方怪兽粉碎！',
    ],
    check: [
      '重岳神象怒吼震天！反手将军！',
    ],
  },
  advisor: {
    move: [
      '炽阳双刃魔导圣骑展开剑阵！九宫守护滴水不漏！',
      '魔导符文运转，此步已看穿对手杀机！',
      '双刃浮游剑待命，主神尽管放心进攻！',
    ],
    capture: [
      '发动速攻魔导反击！双刃十字斩，瞬间破坏！',
      '敢逼近神域？在炽阳双剑下化为灰烬吧！',
      '魔导剑光一闪，扰阵怪兽即刻退场！',
    ],
    check: [
      '魔导奇谋逆转！反手将军！',
    ],
  },
  soldier: {
    move: [
      '炎刃先锋魔兵全速冲锋！决不后退半步！',
      '别小看四星先锋，燃烧斗志一样能斩杀高星怪兽！',
      '熔岩战戟在手，一步步逼近楚河防线！',
      '向前突进！跨过楚河我就是觉醒战神！',
    ],
    capture: [
      '以弱胜强！四星炎刃先锋逆天斩杀强敌！',
      '炽焰战戟直穿核心！小兵也能改写决斗结局！',
      '先锋舍身强攻，成功破坏敌方怪兽！',
    ],
    check: [
      '过河炎刃死士杀入九宫！将军！颤抖吧，小兵也能弑神！',
      '觉醒先锋直指主龙！将军！',
    ],
  },
};

const BLACK_LINES: Record<PieceType, PieceLineBank> = {
  general: {
    move: [
      '冥渊青眼魔神龙睁开冰蓝双瞳！全盘笼罩于雷霆威压之下！',
      '冷眼俯瞰决斗盘，等待红方自投罗网！',
      '暗影龙翼微震，局势已落入我的绝对计算！',
    ],
    capture: [
      '毁灭的喷射白光——将敢于冒犯的怪兽彻底抹消！',
      '青眼魔神龙亲自出手！在极寒雷火中灰飞烟灭吧！',
    ],
    check: [
      '双龙对峙，青眼压境！冥渊魔神龙宣告——将军！',
    ],
  },
  chariot: {
    move: [
      '暗影雷霆终结龙超频启动！银黑钢躯撕裂空气！',
      '高压电弧全开！这条直线已归暗影军团支配！',
      '终结机龙高速滑行，死亡阴影锁定红阵！',
      '雷霆铁骑压上，准备迎接毁灭吧！',
    ],
    capture: [
      '永恒进化光束！你的阵型在我终结龙面前不堪一击！',
      '暗银镰刃瞬杀！下一只祭品轮到谁？',
      '雷霆碾压！直接将敌方怪兽化为数据尘埃！',
    ],
    check: [
      '终结机龙直抵九宫咽喉！将军！你已无路可逃！',
      '雷电重锋贯入帅域！将军！',
    ],
  },
  cannon: {
    move: [
      '虚空魔眼轨道砲兽锁定坐标！紫电充能开始！',
      '三联磁轨炮筒校准完毕，红方准备迎接雷劫！',
      '魔眼观测全盘，暗影炮线已经成形！',
    ],
    capture: [
      '虚空轨道爆裂破！隔山穿透，轰成全息碎片！',
      '磁轨三连轰鸣！连装甲带核心彻底蒸发！',
      '借子为架，冥雷天降——目标完全破坏！',
    ],
    check: [
      '轨道重砲锁定敌方主神！将军！接得住这发虚空雷击吗？',
      '魔眼雷光直贯九宫！将军！',
    ],
  },
  horse: {
    move: [
      '暗黑雷影魔骏踏电跃空！鬼魅轨迹无人能测！',
      '冰蓝雷枪闪现，暗影骑士已至阵前！',
      '跨越封锁线，彻底锁死你的反击空间！',
    ],
    capture: [
      '幽影雷枪突刺！一击洞穿敌方核心！',
      '黑骑掠过，只留电弧残影与碎裂全息！',
      '踏雷斩杀，干净利落！',
    ],
    check: [
      '暗黑魔骏直逼九宫！将军！看看你的防御还剩多少！',
      '雷影长枪挑碎护盾！将军！',
    ],
  },
  elephant: {
    move: [
      '冥铁冰晶巨神象横亘河岸！寒冰结界万法不侵！',
      '黑曜巨神展开符文冰盾，北境稳如磐石！',
      '极寒巨足踏地，冻结一切进犯之路！',
    ],
    capture: [
      '擅闯暗影领地者，冰晶巨神踏碎无赦！',
      '霜雷巨力正面撞碎敌锋！',
    ],
    check: [
      '冰晶巨神怒吼震荡！反震将军！',
    ],
  },
  advisor: {
    move: [
      '黑魔导暗影剑士现身护驾！暗黑魔导阵展开！',
      '双柄影晶魔剑浮空戒备，九宫无懈可击！',
      '暗影剑幕已成，来犯之敌必受制裁！',
    ],
    capture: [
      '黑魔导斩击发动！敢近主龙者，一剑封喉！',
      '影晶双剑交错，红方刺客瞬间消灭！',
    ],
    check: [
      '黑魔导逆袭奇招！反手将军！',
    ],
  },
  soldier: {
    move: [
      '冥界铁甲魔卒无畏推进！只进不退！',
      '暗影死士压上，步步紧逼河界！',
      '跨过汉界，暗黑镰刃将横扫一切！',
    ],
    capture: [
      '魔卒镰刃绝杀！以低星之躯强斩高星巨兽！',
      '冥界先锋浴血突袭，撕碎敌方防线！',
    ],
    check: [
      '黑卒突入九宫！将军！感受绝望的逼近吧！',
      '以小博大，冥镰直指主龙——将军！',
    ],
  },
};

const CROSS_RIVER_LINES = [
  '跨越楚河汉界！先锋魔兵触发觉醒进化，解锁横扫斩击！',
  '界限突破！过河战魂觉醒，攻击范围全面扩张！',
  '冲破楚河防线！热血斗魂沸腾，给我杀穿敌阵！',
];

const CHECKMATE_LINES: Record<Side, string[]> = {
  red: [
    '决斗终结！炽炎神域全功率爆发——红方绝杀大获全胜！',
    '对方生命值归零！太阳神翼赤龙主宰九霄决斗场！',
  ],
  black: [
    '决斗终结！冥渊青眼魔神龙吞没战场——黑方傲视群雄！',
    '对方生命值归零！暗影雷霆宣告这场决斗的最终胜利！',
  ],
};

let lineRotationCounter = 0;

function pickRotating(items: string[], salt: number): string {
  const idx = Math.abs(salt + lineRotationCounter++) % items.length;
  return items[idx];
}

export interface GeneratedBattleCallout {
  intensity: BattleIntensity;
  skillName: string;
  dialogue: string;
  damageNumber: number;
  heroTitle: string;
  pieceChar: string;
  capturedChar: string | null;
  capturedTitle: string | null;
}

export function generateBattleCallout(
  move: Move,
  options: { isCheck: boolean; isCheckmate: boolean; turnNumber: number },
): GeneratedBattleCallout {
  const side = move.piece.side;
  const type = move.piece.type;
  const bank = side === 'red' ? RED_LINES[type] : BLACK_LINES[type];
  const baseSkill = getSignatureSkill(type, side);
  const heroTitle = getHeroName(type, side);
  const pieceChar = getPieceChar(type, side);
  const capturedChar = move.captured ? getPieceChar(move.captured.type, move.captured.side) : null;
  const capturedTitle = move.captured ? getHeroName(move.captured.type, move.captured.side) : null;

  const salt = options.turnNumber * 7 + move.to.row * 3 + move.to.col;

  const soldierJustCrossed =
    type === 'soldier' &&
    !hasCrossedRiver(move.from.row, side) &&
    hasCrossedRiver(move.to.row, side);

  if (options.isCheckmate) {
    return {
      intensity: 'checkmate',
      skillName: `${baseSkill} · 终结奥义`,
      dialogue: pickRotating(CHECKMATE_LINES[side], salt),
      damageNumber: 99999,
      heroTitle,
      pieceChar,
      capturedChar,
      capturedTitle,
    };
  }

  if (options.isCheck) {
    return {
      intensity: 'check',
      skillName: move.captured ? `${baseSkill} · 斩兽逼宫` : `${baseSkill} · 将军宣告`,
      dialogue: pickRotating(bank.check, salt),
      damageNumber: move.captured ? 6888 : 3600,
      heroTitle,
      pieceChar,
      capturedChar,
      capturedTitle,
    };
  }

  if (move.captured) {
    const isCannon = type === 'cannon';
    const powerMap: Record<PieceType, number> = {
      general: 9999,
      chariot: 4800,
      cannon: 3900,
      horse: 3600,
      elephant: 2400,
      advisor: 2400,
      soldier: 1850,
    };
    const dmg = powerMap[move.captured.type] + ((salt * 137) % 450);
    return {
      intensity: isCannon ? 'cannonBlast' : 'capture',
      skillName: isCannon ? `${baseSkill} · 隔山爆裂破` : `${baseSkill} · 战斗破坏`,
      dialogue: pickRotating(bank.capture, salt),
      damageNumber: dmg,
      heroTitle,
      pieceChar,
      capturedChar,
      capturedTitle,
    };
  }

  if (soldierJustCrossed) {
    return {
      intensity: 'crossRiver',
      skillName: '觉醒进化 · 过河成龙',
      dialogue: pickRotating(CROSS_RIVER_LINES, salt),
      damageNumber: 0,
      heroTitle,
      pieceChar,
      capturedChar: null,
      capturedTitle: null,
    };
  }

  return {
    intensity: 'move',
    skillName: baseSkill,
    dialogue: pickRotating(bank.move, salt),
    damageNumber: 0,
    heroTitle,
    pieceChar,
    capturedChar: null,
    capturedTitle: null,
  };
}
