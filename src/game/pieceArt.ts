import type { PieceType, Side } from './types';

import redGeneralImg from '../assets/monsters/red_general.png';
import redChariotImg from '../assets/monsters/red_chariot.png';
import redCannonImg from '../assets/monsters/red_cannon.png';
import redHorseImg from '../assets/monsters/red_horse.png';
import redElephantImg from '../assets/monsters/red_elephant.png';
import redAdvisorImg from '../assets/monsters/red_advisor.png';
import redSoldierImg from '../assets/monsters/red_soldier.png';

import blackGeneralImg from '../assets/monsters/black_general.png';
import blackChariotImg from '../assets/monsters/black_chariot.png';
import blackCannonImg from '../assets/monsters/black_cannon.png';
import blackHorseImg from '../assets/monsters/black_horse.png';
import blackElephantImg from '../assets/monsters/black_elephant.png';
import blackAdvisorImg from '../assets/monsters/black_advisor.png';
import blackSoldierImg from '../assets/monsters/black_soldier.png';

export interface PieceArchetypeMeta {
  type: PieceType;
  redChar: string;
  blackChar: string;
  redHeroName: string;
  blackHeroName: string;
  level: number;
  attributeRed: string;
  attributeBlack: string;
  tribeRed: string;
  tribeBlack: string;
  roleLabel: string;
  ruleSummary: string;
  combatPower: number;
  attackStat: number;
  defenseStat: number;
  atkPoints: number;
  defPoints: number;
  imageUrl: string;
  redImageUrl: string;
  blackImageUrl: string;
  signatureSkillRed: string;
  signatureSkillBlack: string;
  mottoRed: string;
  mottoBlack: string;
}

export const PIECE_ARCHETYPES: Record<PieceType, PieceArchetypeMeta> = {
  general: {
    type: 'general',
    redChar: '帅',
    blackChar: '将',
    redHeroName: '太阳神翼赤龙',
    blackHeroName: '冥渊青眼魔神龙',
    level: 12,
    attributeRed: '神',
    attributeBlack: '神',
    tribeRed: '幻神兽族 · 炎',
    tribeBlack: '龙族 · 暗雷',
    roleLabel: '主神级怪兽 · 九宫神域',
    ruleSummary: '镇守九宫核心，直行一格；两方主神遥相对峙时触发“飞将直接攻击”。',
    combatPower: 10000,
    attackStat: 96,
    defenseStat: 99,
    atkPoints: 4000,
    defPoints: 4000,
    imageUrl: redGeneralImg,
    redImageUrl: redGeneralImg,
    blackImageUrl: blackGeneralImg,
    signatureSkillRed: '神炎超新星',
    signatureSkillBlack: '毁灭喷射白光',
    mottoRed: '天穹赤焰降临，凡躯皆在神翼下颤栗！',
    mottoBlack: '青眼闪耀之时，胜负早已注定！',
  },
  chariot: {
    type: 'chariot',
    redChar: '俥',
    blackChar: '车',
    redHeroName: '爆炎重装机龙',
    blackHeroName: '暗影雷霆终结龙',
    level: 10,
    attributeRed: '炎',
    attributeBlack: '暗',
    tribeRed: '机械族 · 重装',
    tribeBlack: '机械族 · 雷霆',
    roleLabel: '十星主力 · 纵横粉碎',
    ruleSummary: '直线纵横无阻突进，拥有全盘最高机动与贯穿破坏力。',
    combatPower: 900,
    attackStat: 99,
    defenseStat: 85,
    atkPoints: 3600,
    defPoints: 2800,
    imageUrl: redChariotImg,
    redImageUrl: redChariotImg,
    blackImageUrl: blackChariotImg,
    signatureSkillRed: '爆炎贯阵破',
    signatureSkillBlack: '永恒进化光束',
    mottoRed: '涡轮熔炉全开，碾碎前方一切怪兽！',
    mottoBlack: '高压电弧加速，直线战域尽归暗影！',
  },
  cannon: {
    type: 'cannon',
    redChar: '炮',
    blackChar: '砲',
    redHeroName: '焚天龙首魔导炮',
    blackHeroName: '虚空魔眼轨道砲兽',
    level: 8,
    attributeRed: '炎',
    attributeBlack: '暗',
    tribeRed: '机械族 · 炎炮',
    tribeBlack: '恶魔机械族',
    roleLabel: '八星重炮 · 隔山爆裂',
    ruleSummary: '直线迅捷移动，攻击时借一子为魔导炮架，隔空超距爆裂破坏。',
    combatPower: 450,
    attackStat: 94,
    defenseStat: 68,
    atkPoints: 3000,
    defPoints: 2200,
    imageUrl: redCannonImg,
    redImageUrl: redCannonImg,
    blackImageUrl: blackCannonImg,
    signatureSkillRed: '焚天龙息爆裂破',
    signatureSkillBlack: '虚空轨道雷击砲',
    mottoRed: '三重龙口充能完毕，隔山轰碎敌阵！',
    mottoBlack: '魔眼坐标锁定，磁轨雷火即刻倾泻！',
  },
  horse: {
    type: 'horse',
    redChar: '傌',
    blackChar: '马',
    redHeroName: '烈焰天马魔骑',
    blackHeroName: '暗黑雷影魔骏',
    level: 7,
    attributeRed: '炎',
    attributeBlack: '暗',
    tribeRed: '兽战士族',
    tribeBlack: '不死骑士族',
    roleLabel: '七星奇兵 · 日字闪袭',
    ruleSummary: '跃行日字切入侧翼突袭；前方紧邻格有子时受“蹩马腿”封锁。',
    combatPower: 420,
    attackStat: 89,
    defenseStat: 72,
    atkPoints: 2800,
    defPoints: 2100,
    imageUrl: redHorseImg,
    redImageUrl: redHorseImg,
    blackImageUrl: blackHorseImg,
    signatureSkillRed: '流火天马穿刺',
    signatureSkillBlack: '幽影雷枪突袭',
    mottoRed: '炽翼腾空，一枪贯穿敌方防线！',
    mottoBlack: '踏雷瞬闪，化作暗影直刺核心！',
  },
  elephant: {
    type: 'elephant',
    redChar: '相',
    blackChar: '象',
    redHeroName: '圣金重岳巨象神',
    blackHeroName: '冥铁冰晶巨神象',
    level: 7,
    attributeRed: '地',
    attributeBlack: '水',
    tribeRed: '岩石神兽族',
    tribeBlack: '寒冰机械族',
    roleLabel: '七星壁垒 · 河界结界',
    ruleSummary: '飞田字镇守本方半场，不得跨越楚河；田心有子则触发“塞象眼”。',
    combatPower: 250,
    attackStat: 70,
    defenseStat: 96,
    atkPoints: 2300,
    defPoints: 3200,
    imageUrl: redElephantImg,
    redImageUrl: redElephantImg,
    blackImageUrl: blackElephantImg,
    signatureSkillRed: '圣金重岳镇压',
    signatureSkillBlack: '极寒巨神震踏',
    mottoRed: '六角圣盾展开，休想越过楚河一步！',
    mottoBlack: '冰晶壁垒矗立，来犯者必撞得粉碎！',
  },
  advisor: {
    type: 'advisor',
    redChar: '仕',
    blackChar: '士',
    redHeroName: '炽阳双刃魔导圣骑',
    blackHeroName: '黑魔导暗影剑士',
    level: 6,
    attributeRed: '光',
    attributeBlack: '暗',
    tribeRed: '魔法师族',
    tribeBlack: '魔法师族',
    roleLabel: '六星护卫 · 魔导双剑',
    ruleSummary: '在九宫之内斜行一格贴身护主，以速攻魔导剑阵反制刺客。',
    combatPower: 240,
    attackStat: 76,
    defenseStat: 92,
    atkPoints: 2500,
    defPoints: 2900,
    imageUrl: redAdvisorImg,
    redImageUrl: redAdvisorImg,
    blackImageUrl: blackAdvisorImg,
    signatureSkillRed: '炽阳双刃十字斩',
    signatureSkillBlack: '黑魔导影晶剑阵',
    mottoRed: '想触碰神龙领域？先接我魔导双剑！',
    mottoBlack: '九宫结界已成，擅闯者即刻退场！',
  },
  soldier: {
    type: 'soldier',
    redChar: '兵',
    blackChar: '卒',
    redHeroName: '炎刃先锋魔兵',
    blackHeroName: '冥界铁甲魔卒',
    level: 4,
    attributeRed: '炎',
    attributeBlack: '暗',
    tribeRed: '炎族 · 战士',
    tribeBlack: '恶魔族 · 先锋',
    roleLabel: '四星先锋 · 过河觉醒',
    ruleSummary: '未过河只进不退；一旦跨越楚河汉界便觉醒横扫能力，以小博大！',
    combatPower: 140,
    attackStat: 76,
    defenseStat: 68,
    atkPoints: 1900,
    defPoints: 1600,
    imageUrl: redSoldierImg,
    redImageUrl: redSoldierImg,
    blackImageUrl: blackSoldierImg,
    signatureSkillRed: '破河炎戟斩',
    signatureSkillBlack: '冥界镰刃突刺',
    mottoRed: '跨过楚河便觉醒！四星也能斩杀巨龙！',
    mottoBlack: '有进无退，以冥镰撕碎敌方防线！',
  },
};

export const PIECE_ORDER: PieceType[] = [
  'general',
  'chariot',
  'cannon',
  'horse',
  'elephant',
  'advisor',
  'soldier',
];

export function getPieceChar(type: PieceType, side: Side): string {
  return side === 'red' ? PIECE_ARCHETYPES[type].redChar : PIECE_ARCHETYPES[type].blackChar;
}

export function getHeroName(type: PieceType, side: Side): string {
  return side === 'red' ? PIECE_ARCHETYPES[type].redHeroName : PIECE_ARCHETYPES[type].blackHeroName;
}

export function getSignatureSkill(type: PieceType, side: Side): string {
  return side === 'red'
    ? PIECE_ARCHETYPES[type].signatureSkillRed
    : PIECE_ARCHETYPES[type].signatureSkillBlack;
}

export function getPieceImageUrl(type: PieceType, side: Side): string {
  return side === 'red'
    ? PIECE_ARCHETYPES[type].redImageUrl
    : PIECE_ARCHETYPES[type].blackImageUrl;
}
