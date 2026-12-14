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
      '中军稳坐如山，尔等看清谁才是天下共主！',
      '本帅御驾亲临，三军士气给我燃起来！',
      '微移龙座，风云已定！',
      '九宫之内步步杀机，放马过来吧！',
    ],
    capture: [
      '竟敢逼近帅帐？本帅亲自送你归西！',
      '龙戟所指，逆贼灰飞烟灭！',
      '犯我帅营者，斩！',
    ],
    check: [
      '白脸飞将，直取敌首！这就是霸王之威！',
      '两军对峙，本帅亲自将你一军！',
    ],
  },
  chariot: {
    move: [
      '烈焰战车出鞘！前方挡路者统统碾碎！',
      '铁轮滚滚，疾如雷霆，直插敌军腹地！',
      '杀声震天！这一路全归本车接管！',
      '全速突进！让对面尝尝十步杀一人的压迫感！',
    ],
    capture: [
      '炎轮贯阵！区区小辈也敢挡我战车铁蹄？',
      '一击贯穿！把你的防线彻底撞成粉碎！',
      '挡我者死！这一车直接带你上天！',
      '烈火吞城，拿命来换这一格吧！',
    ],
    check: [
      '重车压境，直抵龙喉！将军！！我看你往哪儿逃！',
      '烈焰铁骑锁死中宫！将军！给我跪下接招！',
      '双轮碾碎九宫门，吃本车一记绝命将军！',
    ],
  },
  cannon: {
    move: [
      '中炮架起！全军听我号令，锁定敌阵中枢！',
      '龙口已张，炮火蓄能，下一秒就是雷霆一击！',
      '炮位已占，这盘棋的节奏由我来主宰！',
      '引信点燃！谁敢站在我的射界之内？',
    ],
    capture: [
      '隔山打牛，轰天烈焰！吃我一记焚天龙息炮！',
      '借子为架，十里穿云！轰得你片甲不留！',
      '炮声一响，黄金万两——这一炮直接蒸发！',
      '赤龙吐息！躲在人后也救不了你！',
    ],
    check: [
      '当头炮响，震碎山河！将军！！接住这一发烈焰轰雷！',
      '隔空锁命，九宫颤抖！将军！你躲得过炮火吗？',
      '龙息炮口直指主将！将军！！',
    ],
  },
  horse: {
    move: [
      '赤兔踏火，日字腾空！看我斜刺杀出！',
      '八面威风，跃马扬枪！敌阵破绽已被我看穿！',
      '马蹄生电，疾风突袭！',
      '飞身越阵，下一枪直取要害！',
    ],
    capture: [
      '流火龙枪，一骑斩将！收下你的首级！',
      '踏火飞跃，枪出如龙——敌将已被挑落马下！',
      '神驹突袭，防不胜防！这一枪够痛快吗？',
    ],
    check: [
      '卧槽马到，天崩地裂！将军！！看我一枪封喉！',
      '飞骑凌空，直刺帅帐！将军！！',
      '马踏连营，雷霆一击——将军！！',
    ],
  },
  elephant: {
    move: [
      '巨象飞田，稳如泰山！河界固若金汤！',
      '雷铠战象归位，此阵无人能破！',
      '山岳震颤，护我半壁江山！',
    ],
    capture: [
      '敢踏入我方领地？吃我巨象一记泰山压顶！',
      '铁蹄轰鸣，把擅闯者踩成齑粉！',
      '镇岳神象在此，岂容贼子撒野！',
    ],
    check: [
      '巨象震天，铁壁反击！将军！',
    ],
  },
  advisor: {
    move: [
      '御前双剑，贴身护驾！九宫之内滴水不漏！',
      '天机已算，此步化险为夷！',
      '剑阵展开，主帅尽管运筹帷幄！',
    ],
    capture: [
      '刺客受死！敢犯帅帐，双剑斩你于阶前！',
      '寒光一闪，扰阵之徒已被清除！',
      '近卫出剑，片刻便决生死！',
    ],
    check: [
      '御前奇谋，反手将军！',
    ],
  },
  soldier: {
    move: [
      '赤血先锋，有进无退！一步一步踏碎敌营！',
      '别小看小兵，热血烧起来我也能斩大将！',
      '长戟在前，誓死不退半步！',
      '冲锋！跨过楚河，老子就是半辆战车！',
    ],
    capture: [
      '小兵立大功！哪怕是大将也照斩不误！',
      '一戟封喉！谁说小卒不能逆天改命？',
      '先锋死战，换你一命血赚！',
    ],
    check: [
      '孤勇死士杀入九宫！将军！！颤抖吧，小兵也能弑君！',
      '过河神兵，直逼主将！将军！！',
    ],
  },
};

const BLACK_LINES: Record<PieceType, PieceLineBank> = {
  general: {
    move: [
      '玄渊霸王在此，区区红军也敢造次？',
      '稳坐中军，静待尔等自投罗网！',
      '一步移形，乾坤逆转！',
    ],
    capture: [
      '自寻死路！本王亲手送你入幽冥！',
      '敢近我玄铁帅帐？灰飞烟灭吧！',
    ],
    check: [
      '双王对视，玄威镇世！将军！！',
    ],
  },
  chariot: {
    move: [
      '玄甲战车启动！所到之处，万军辟易！',
      '寒铁碾压，杀气已锁定你的咽喉！',
      '纵横九洲，这一线归我黑军掌控！',
      '钢铁洪流，滚滚压上！',
    ],
    capture: [
      '玄铁破岳！你的阵型在我车轮下脆弱如纸！',
      '冰冷铁锋，一击斩碎！下一位是谁？',
      '重车无情，直接碾平！',
    ],
    check: [
      '玄车压顶，绝命锁喉！将军！！你已无路可退！',
      '黑甲重锋直插九宫！将军！！',
    ],
  },
  cannon: {
    move: [
      '惊雷砲已就位，静候绝杀良机！',
      '玄火蓄势，苍穹为之变色！',
      '暗影炮线已成，红军准备迎接雷劫吧！',
    ],
    capture: [
      '冥雷破空！隔山震杀，灰飞烟灭！',
      '砲火轰鸣，连人带甲轰成碎渣！',
      '借力打力，雷霆天降——给我破！',
    ],
    check: [
      '重砲轰天，直贯帅营！将军！！接得住吗？',
      '惊雷掣电，炮锁中宫！将军！！',
    ],
  },
  horse: {
    move: [
      '绝影踏雷，鬼魅突袭！你猜得到我下一步吗？',
      '寒枪所向，黑骑已至！',
      '跃过千山，锁死你的退路！',
    ],
    capture: [
      '逐电寒枪，一击毙命！',
      '黑骑掠过，只留残影与败将！',
      '踏雷斩敌，干净利落！',
    ],
    check: [
      '绝影铁骑直逼帅位！将军！！看招！',
      '寒枪挑落帅旗！将军！！',
    ],
  },
  elephant: {
    move: [
      '雷铠圣象横亘河岸，坚不可摧！',
      '玄冰护阵，万法不侵！',
      '步步生雷，守死北疆！',
    ],
    capture: [
      '擅闯玄境者，雷象踏平！',
      '巨力震碎敌锋，给我滚回去！',
    ],
    check: [
      '圣象怒吼，反震将军！',
    ],
  },
  advisor: {
    move: [
      '玄策近卫，寸步不离！',
      '暗锋藏影，护主周全！',
      '布下剑幕，来者必诛！',
    ],
    capture: [
      '犯我禁宫？一剑封喉！',
      '冷锋出鞘，尔等妄想近主公半步！',
    ],
    check: [
      '玄策奇兵，反手将军！',
    ],
  },
  soldier: {
    move: [
      '铁骨死士，誓死向前！绝不回头！',
      '黑卒压境，步步紧逼！',
      '跨过汉界，就是我的天下！',
    ],
    capture: [
      '死士浴血，强斩敌将！',
      '哪怕身为小卒，也要撕下你一块肉！',
    ],
    check: [
      '黑卒闯宫，死战将军！！感受绝望吧！',
      '以小博大，直取帅首——将军！！',
    ],
  },
};

const CROSS_RIVER_LINES = [
  '踏破楚河汉界！从此刻起，我便是无双杀神！',
  '大江已渡，锋芒觉醒！横扫左右，谁人能挡？',
  '过河之卒顶半车！热血沸腾，给我杀穿敌阵！',
];

const CHECKMATE_LINES: Record<Side, string[]> = {
  red: [
    '绝杀无解！！赤炎照耀天下，这一战——红方大获全胜！',
    '尘埃落定！九宫已破，楚河汉界今日由赤军称王！',
  ],
  black: [
    '绝杀封喉！！玄铁吞没山河，这一战——黑军傲视群雄！',
    '棋局已终！帅旗倒下之时，唯我玄渊霸王独尊！',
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
      skillName: `${baseSkill} · 绝杀奥义`,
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
      skillName: move.captured ? `${baseSkill} · 斩将逼宫` : `${baseSkill} · 将军`,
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
      skillName: isCannon ? `${baseSkill} · 隔山打牛` : `${baseSkill} · 破敌斩`,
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
      skillName: '觉醒 · 过河成龙',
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
