import type { PieceType, Side } from './types';

export interface PieceArchetypeMeta {
  type: PieceType;
  redChar: string;
  blackChar: string;
  redHeroName: string;
  blackHeroName: string;
  roleLabel: string;
  ruleSummary: string;
  combatPower: number;
  attackStat: number;
  defenseStat: number;
  imageUrl: string;
  signatureSkillRed: string;
  signatureSkillBlack: string;
  mottoRed: string;
  mottoBlack: string;
}

// Bespoke matching guofeng ink-and-gold portrait SVG for the 7th piece archetype (Advisor / 天机剑卫)
const ADVISOR_PORTRAIT_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <radialGradient id="bg" cx="50%" cy="38%" r="68%">
      <stop offset="0%" stop-color="#5c2112"/>
      <stop offset="48%" stop-color="#1e1214"/>
      <stop offset="100%" stop-color="#07070a"/>
    </radialGradient>
    <radialGradient id="fireGlow" cx="50%" cy="44%" r="44%">
      <stop offset="0%" stop-color="#fbbf24" stop-opacity="0.52"/>
      <stop offset="55%" stop-color="#dc2626" stop-opacity="0.22"/>
      <stop offset="100%" stop-color="#000000" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="gold" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#fff3b0"/>
      <stop offset="35%" stop-color="#eab308"/>
      <stop offset="70%" stop-color="#b45309"/>
      <stop offset="100%" stop-color="#451a03"/>
    </linearGradient>
    <linearGradient id="crimson" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#b91c1c"/>
      <stop offset="52%" stop-color="#6b1114"/>
      <stop offset="100%" stop-color="#260608"/>
    </linearGradient>
    <linearGradient id="armorDark" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#374151"/>
      <stop offset="50%" stop-color="#18181f"/>
      <stop offset="100%" stop-color="#09090d"/>
    </linearGradient>
    <linearGradient id="blade" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#cbd5e1"/>
      <stop offset="42%" stop-color="#ffffff"/>
      <stop offset="58%" stop-color="#64748b"/>
      <stop offset="100%" stop-color="#e2e8f0"/>
    </linearGradient>
    <linearGradient id="skin" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#f3c69f"/>
      <stop offset="65%" stop-color="#c98e62"/>
      <stop offset="100%" stop-color="#7c472b"/>
    </linearGradient>
    <filter id="glow" x="-30%" y="-30%" width="160%" height="160%">
      <feGaussianBlur stdDeviation="6" result="blur"/>
      <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
  </defs>
  <rect width="512" height="512" fill="url(#bg)"/>
  <circle cx="256" cy="224" r="228" fill="url(#fireGlow)"/>
  <!-- Dramatic ink-wash smoke swirls & speed strokes -->
  <path d="M40 310 C55 150, 148 48, 286 58 C416 68, 476 184, 444 316 C422 406, 326 456, 212 454" fill="none" stroke="#040407" stroke-width="34" stroke-linecap="round" opacity="0.78"/>
  <path d="M68 292 C82 162, 168 82, 276 86 C392 92, 438 192, 412 296" fill="none" stroke="#f97316" stroke-width="3" opacity="0.45"/>
  <path d="M48 164 L132 108 M454 140 L376 96 M42 360 L124 334 M462 368 L374 338" stroke="#08080c" stroke-width="10" stroke-linecap="round" opacity="0.65"/>
  <!-- Floating Twin Imperial Guard Broadswords -->
  <g transform="translate(256 238) rotate(-36)">
    <polygon points="0,-212 15,-154 11,98 -11,98 -15,-154" fill="url(#blade)" stroke="#0f172a" stroke-width="3"/>
    <line x1="0" y1="-194" x2="0" y2="92" stroke="#f59e0b" stroke-width="2.5" opacity="0.75"/>
    <path d="M-40,94 L40,94 L28,114 L-28,114 Z" fill="url(#gold)" stroke="#2b1406" stroke-width="2.5"/>
    <rect x="-8" y="114" width="16" height="46" rx="4" fill="#7f1d1d" stroke="url(#gold)" stroke-width="2"/>
    <circle cx="0" cy="168" r="11" fill="url(#gold)"/>
  </g>
  <g transform="translate(256 238) rotate(36)">
    <polygon points="0,-212 15,-154 11,98 -11,98 -15,-154" fill="url(#blade)" stroke="#0f172a" stroke-width="3"/>
    <line x1="0" y1="-194" x2="0" y2="92" stroke="#f59e0b" stroke-width="2.5" opacity="0.75"/>
    <path d="M-40,94 L40,94 L28,114 L-28,114 Z" fill="url(#gold)" stroke="#2b1406" stroke-width="2.5"/>
    <rect x="-8" y="114" width="16" height="46" rx="4" fill="#7f1d1d" stroke="url(#gold)" stroke-width="2"/>
    <circle cx="0" cy="168" r="11" fill="url(#gold)"/>
  </g>
  <!-- Flowing Battle Cloak behind shoulders -->
  <path d="M46 512 C62 372, 124 294, 256 286 C388 294, 450 372, 466 512 Z" fill="url(#crimson)" stroke="#1b0708" stroke-width="4"/>
  <!-- Ornate Gilded Shoulder Pauldrons -->
  <path d="M98 378 C108 308, 162 284, 214 300 L194 374 Z" fill="url(#gold)" stroke="#271205" stroke-width="3.5"/>
  <path d="M414 378 C404 308, 350 284, 298 300 L318 374 Z" fill="url(#gold)" stroke="#271205" stroke-width="3.5"/>
  <path d="M114 364 C124 322, 162 304, 198 312" fill="none" stroke="#fef3c7" stroke-width="3" opacity="0.7"/>
  <path d="M398 364 C388 322, 350 304, 314 312" fill="none" stroke="#fef3c7" stroke-width="3" opacity="0.7"/>
  <!-- Armored Strategist Torso & Layered Collar -->
  <path d="M138 512 L168 312 L256 340 L344 312 L374 512 Z" fill="url(#armorDark)" stroke="url(#gold)" stroke-width="4.5"/>
  <path d="M174 314 L256 420 L338 314 L356 338 L256 462 L156 338 Z" fill="url(#crimson)" stroke="url(#gold)" stroke-width="3.5"/>
  <!-- Central Jade & Gold Imperial Medallion -->
  <polygon points="256,342 298,386 256,430 214,386" fill="url(#gold)" stroke="#291406" stroke-width="3"/>
  <polygon points="256,356 284,386 256,416 228,386" fill="#0f766e" stroke="#99f6e4" stroke-width="2"/>
  <circle cx="256" cy="386" r="10" fill="#5eead4" filter="url(#glow)"/>
  <!-- High Fur/Gold Armored Collar -->
  <path d="M192 316 L210 248 L256 276 L302 248 L320 316 Z" fill="#181217" stroke="url(#gold)" stroke-width="3.5"/>
  <!-- Hair Flowing Behind Neck -->
  <path d="M194 218 C176 266, 174 314, 198 340 L314 340 C338 314, 336 266, 318 218 Z" fill="#0d0d13"/>
  <!-- Sculpted Heroic Face & Jawline -->
  <path d="M214 198 C214 158, 298 158, 298 198 L294 246 C288 272, 272 284, 256 286 C240 284, 224 272, 218 246 Z" fill="url(#skin)" stroke="#3f1e10" stroke-width="3"/>
  <!-- Forehead Hairline & Sharp Strands -->
  <path d="M208 206 C206 144, 306 144, 304 206 C290 176, 268 178, 256 196 C244 178, 222 176, 208 206 Z" fill="#0e0e14"/>
  <!-- Fierce Focused Strategist Brows & Glowing Amber Eyes -->
  <path d="M222 214 L249 221 M290 214 L263 221" stroke="#160c09" stroke-width="5" stroke-linecap="round"/>
  <path d="M226 226 Q238 220 248 226 Q238 232 226 226 Z" fill="#160c09"/>
  <path d="M286 226 Q274 220 264 226 Q274 232 286 226 Z" fill="#160c09"/>
  <circle cx="239" cy="226" r="2.6" fill="#fbbf24" filter="url(#glow)"/>
  <circle cx="273" cy="226" r="2.6" fill="#fbbf24" filter="url(#glow)"/>
  <!-- Nose Bridge, Cheek Shadow & Determined Mouth -->
  <path d="M256 224 L253 246 L260 248" fill="none" stroke="#854d30" stroke-width="2.5" stroke-linecap="round"/>
  <path d="M242 262 Q256 256 270 262" fill="none" stroke="#5c2817" stroke-width="3.2" stroke-linecap="round"/>
  <!-- Imperial Dragon-Wing Gold Crown & Hairpin -->
  <path d="M214 172 L226 112 L246 140 L256 96 L266 140 L286 112 L298 172 Z" fill="url(#gold)" stroke="#2b1406" stroke-width="3"/>
  <circle cx="256" cy="150" r="10" fill="#14b8a6" stroke="#fef08a" stroke-width="2.5"/>
  <line x1="184" y1="146" x2="328" y2="146" stroke="url(#gold)" stroke-width="4.5" stroke-linecap="round"/>
  <!-- Blazing Embers & Sparks -->
  <g filter="url(#glow)">
    <circle cx="104" cy="138" r="5" fill="#fde047"/>
    <circle cx="408" cy="148" r="4.5" fill="#fb923c"/>
    <circle cx="136" cy="348" r="4" fill="#f97316"/>
    <circle cx="386" cy="306" r="5" fill="#facc15"/>
    <circle cx="256" cy="64" r="4.5" fill="#fef08a"/>
    <circle cx="88" cy="244" r="3.5" fill="#ef4444"/>
    <circle cx="424" cy="248" r="4" fill="#fbbf24"/>
  </g>
</svg>`;

export const ADVISOR_IMAGE_URL = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(ADVISOR_PORTRAIT_SVG)}`;

export const PIECE_ARCHETYPES: Record<PieceType, PieceArchetypeMeta> = {
  general: {
    type: 'general',
    redChar: '帅',
    blackChar: '将',
    redHeroName: '赤龙大元帅',
    blackHeroName: '玄渊霸王将',
    roleLabel: '三军统帅 · 九宫镇魂',
    ruleSummary: '九宫之内步步为营，直行一格；将帅遥相对峙则触发“飞将绝杀”。',
    combatPower: 10000,
    attackStat: 92,
    defenseStat: 99,
    imageUrl: '/src/assets/images/xiangqi_general_1797225955091.jpg',
    signatureSkillRed: '赤龙御驾',
    signatureSkillBlack: '霸王临阵',
    mottoRed: '天命在我，三军随本帅踏破楚河！',
    mottoBlack: '玄铁之下，岂容尔等放肆！',
  },
  chariot: {
    type: 'chariot',
    redChar: '俥',
    blackChar: '车',
    redHeroName: '烈焰破阵车',
    blackHeroName: '玄甲冲锋车',
    roleLabel: '纵横无敌 · 破军主力',
    ruleSummary: '直来直往纵横全盘，无阻之时一击贯阵，乃棋盘最强杀器。',
    combatPower: 900,
    attackStat: 99,
    defenseStat: 85,
    imageUrl: '/src/assets/images/xiangqi_chariot_1797225937400.jpg',
    signatureSkillRed: '炎轮贯阵斩',
    signatureSkillBlack: '玄铁破岳冲',
    mottoRed: '铁轮所过，寸草不生，给我碾碎他们！',
    mottoBlack: '千军挡路，一车平推！',
  },
  cannon: {
    type: 'cannon',
    redChar: '炮',
    blackChar: '砲',
    redHeroName: '焚天龙息炮',
    blackHeroName: '惊雷震天砲',
    roleLabel: '隔山打牛 · 远程轰杀',
    ruleSummary: '直行如风，攻敌必借一子为架，隔空轰杀防不胜防。',
    combatPower: 450,
    attackStat: 94,
    defenseStat: 66,
    imageUrl: '/src/assets/images/xiangqi_cannon_1797225933631.jpg',
    signatureSkillRed: '赤龙隔山轰',
    signatureSkillBlack: '冥雷破空击',
    mottoRed: '架起炮台！隔山打牛，轰他个天翻地覆！',
    mottoBlack: '瞄准目标，雷火倾泻，灰飞烟灭！',
  },
  horse: {
    type: 'horse',
    redChar: '傌',
    blackChar: '马',
    redHeroName: '赤兔追风骑',
    blackHeroName: '绝影踏雷骑',
    roleLabel: '八面威风 · 突袭奇兵',
    ruleSummary: '行日字跃阵突袭，若前路紧贴棋子则受“蹩马腿”之制。',
    combatPower: 420,
    attackStat: 89,
    defenseStat: 72,
    imageUrl: '/src/assets/images/xiangqi_horse_1797225931750.jpg',
    signatureSkillRed: '流火卧槽刺',
    signatureSkillBlack: '逐电踏雪斩',
    mottoRed: '骏马腾空，一枪挑翻敌阵！',
    mottoBlack: '踏雷穿阵，无人能挡本将锋芒！',
  },
  elephant: {
    type: 'elephant',
    redChar: '相',
    blackChar: '象',
    redHeroName: '镇岳护国相',
    blackHeroName: '雷铠圣战象',
    roleLabel: '固若金汤 · 河界壁垒',
    ruleSummary: '飞田字镇守己方半壁江山，不得过河，中心有子则塞象眼。',
    combatPower: 250,
    attackStat: 70,
    defenseStat: 95,
    imageUrl: '/src/assets/images/xiangqi_elephant_1797225931198.jpg',
    signatureSkillRed: '飞田镇山印',
    signatureSkillBlack: '重岳惊雷踏',
    mottoRed: '河界之前，有我巨象镇守，休想越雷池一步！',
    mottoBlack: '铜墙铁壁，来犯者必撞得粉身碎骨！',
  },
  advisor: {
    type: 'advisor',
    redChar: '仕',
    blackChar: '士',
    redHeroName: '天机御前仕',
    blackHeroName: '玄策近卫士',
    roleLabel: '贴身护驾 · 剑阵卫士',
    ruleSummary: '九宫之内斜行护主，寸步不离帅帐，化险为夷。',
    combatPower: 240,
    attackStat: 74,
    defenseStat: 92,
    imageUrl: ADVISOR_IMAGE_URL,
    signatureSkillRed: '双剑护驾阵',
    signatureSkillBlack: '玄锋斩刺客',
    mottoRed: '想伤我主帅？先问过我手中双剑！',
    mottoBlack: '九宫重地，擅闯者立斩无赦！',
  },
  soldier: {
    type: 'soldier',
    redChar: '兵',
    blackChar: '卒',
    redHeroName: '赤血先锋兵',
    blackHeroName: '铁骨死士卒',
    roleLabel: '一往无前 · 过河成龙',
    ruleSummary: '未过河只进不退；一旦跨越楚河汉界，可横扫左右，小兵亦可立大功！',
    combatPower: 140,
    attackStat: 76,
    defenseStat: 68,
    imageUrl: '/src/assets/images/xiangqi_soldier_1797225943381.jpg',
    signatureSkillRed: '破河死战斩',
    signatureSkillBlack: '舍身突阵刺',
    mottoRed: '小兵过河顶半车！宁战死，不后退！',
    mottoBlack: '有进无退，杀出一条血路！',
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
