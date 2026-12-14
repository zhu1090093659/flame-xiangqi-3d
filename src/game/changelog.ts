export const APP_VERSION = '0.1.1';
export const CHANGELOG_SEEN_STORAGE_KEY = 'flame_xiangqi_seen_changelog_v1';

export type ReleaseChangeKind = 'feature' | 'improve' | 'fix';

export interface ReleaseChangeItem {
  kind: ReleaseChangeKind;
  title: string;
  detail: string;
  credit?: string;
}

export interface ReleaseEntry {
  version: string;
  date: string;
  headline: string;
  summary: string;
  changes: ReleaseChangeItem[];
}

export const RELEASE_NOTES: readonly ReleaseEntry[] = [
  {
    version: '0.1.1',
    date: '2026-12-14',
    headline: '怪兽透视全息与 3D 拖拽挪子上线',
    summary: '采纳玩家社区建议，全面优化棋盘视线通透度与 3D 棋子操控手感。',
    changes: [
      {
        kind: 'feature',
        title: '怪兽半透明全息投影与多档透视',
        detail:
          '怪兽模型默认调整为 68% 全息半透，可透过怪兽清晰查看后方棋格与棋子圆盘；底栏一键切换 68% / 42% / 22% / 100%（快捷键 T），暂停菜单支持 20%–100% 精细调节并自动记忆偏好。',
        credit: '玄甲谋士#8683',
      },
      {
        kind: 'feature',
        title: '支持拖拽挪动棋子行棋',
        detail:
          '按住己方棋子即可直接拖起悬空移动，附带目标格磁吸准星环、抛物引导线、贴地投影阴影与非法落点平滑回弹；完整保留点击走棋，空白处与多指操作照常控制 3D 视角。',
        credit: '玄甲谋士#8683',
      },
      {
        kind: 'feature',
        title: '首页与对局设置中心',
        detail:
          '新增统一设置弹窗，支持主音量、BGM 与战斗音效独立音量调节、战吼朗读开关、怪兽全息透明度微调，以及直接修改展示昵称与查看个人战绩，全部偏好自动持久化。',
      },
      {
        kind: 'improve',
        title: '3D 落点拾取防遮挡与网站体验升级',
        detail:
          '收紧棋子碰撞柱高度并优先识别合法落点，改善斜视角下前排棋子误挡后方落点点击的问题；新增版本更新说明入口、专属站点图标与资源分包缓存优化。',
      },
    ],
  },
  {
    version: '0.1.0',
    date: '2026-12-14',
    headline: '怪兽象棋 3D 首个线上版本发布',
    summary: '十四大立体影像决斗怪兽降临楚河汉界，上线独立 AI 引擎与社区榜单留言墙。',
    changes: [
      {
        kind: 'feature',
        title: '十四大专属 3D 决斗怪兽与热血演出',
        detail:
          '红黑双阵营 14 种立体投影怪兽登场，支持炮击、吃子、将军与绝杀 PK 切入动画、动态摇滚交响 BGM 与分层打击音效。',
      },
      {
        kind: 'feature',
        title: 'Web Worker 高速象棋 AI 引擎',
        detail:
          '内置 Alpha-Beta 剪枝搜索与开局库，独立线程计算不卡画面，提供见习 / 大师 / 决斗王三档难度。',
      },
      {
        kind: 'feature',
        title: '决斗榜单与留言反馈墙',
        detail:
          '接入 Cloudflare D1 游客档案、活跃时长与积分排行，支持在线改名、提交建议与作者回复互动。',
      },
    ],
  },
];

export function hasUnreadChangelog(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(CHANGELOG_SEEN_STORAGE_KEY) !== APP_VERSION;
  } catch {
    return false;
  }
}

export function markChangelogSeen(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CHANGELOG_SEEN_STORAGE_KEY, APP_VERSION);
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}
