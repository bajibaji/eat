/* 更新公告记录：每次更新往数组末尾新增一条（版本号 + 用户提的需求 + 我们改了什么）。
   打开页面时和本地记的已看版本号对比，没看过的合并成一个弹窗展示，关掉才记已看。
   这份记录随成品一起发布在 GitHub 仓库 bajibaji/eat 里。 */
export type UpdateEntry = {
  version: string;
  asked: string[];
  changed: string[];
};

export const UPDATES: UpdateEntry[] = [
  {
    version: "2026-12-14-v9",
    asked: [
      "配色改成 EVA 紫色那种",
      "深浅色切换做成一个按钮，再优化一下移动端排版",
      "加个反馈问题的入口，填完直接记到 eat 仓库里",
      "成品部署到 GitHub 的 eat 仓库，不用只放这个空间",
      "每次更新后弹窗说清提了什么需求、改了什么，看过就别再弹，下次更新再弹",
    ],
    changed: [
      "全站换 EVA 初号机紫：浅色紫白底、深色深紫底，荧光绿和橙点缀，3D 小碗也换成紫碗绿光",
      "深浅切换合成一个按钮，点一下循环：自动 → 浅色 → 深色",
      "按移动端规范放大点按区：步进、关闭、收藏、评分等小按钮都到 44px 以上，底栏页签加高，分类和买菜清单的胶囊都更好按",
      "顶栏加了「反馈问题」：填好标题和情况，点提交跳到 GitHub，在 eat 仓库建一条 Issue 记下来（带 feedback 标签）",
      "发布到 GitHub 仓库 bajibaji/eat 的成品已备好，还差 bajibaji 账号授权一步：授权后立即建仓推送并开 Pages",
      "加了这个更新公告弹窗：没看过的更新合并成一次弹，关掉才算看过，下次更新再弹",
    ],
  },
  {
    version: "2026-12-14-v10",
    asked: [
      "eat 仓库我自己建好了，代码放 eat 仓库，网站部署到 Cloudflare，我那边都连好了，你 git 上去就行",
      "共用数据保住，两个人看到同一份菜谱和点单",
      "反馈填完确认提交后，直接变成 eat 仓库里的条目",
    ],
    changed: [
      "成品代码已推到 GitHub 仓库 bajibaji/eat 的 main 分支，带了 Cloudflare 部署配置，你连好的 eat 项目会自动部署上线",
      "数据没搬家：菜谱和点单还存在原来的地方，两台手机打开看到的还是同一份，没有各存各的",
      "反馈：在应用里填好点提交，GitHub 会打开并把标题、内容都填好，你点一下创建，就以你的账号在 eat 仓库里记一条 Issue",
    ],
  },
  {
    version: "2026-12-14-v11",
    asked: [
      "Cloudflare 构建失败了：依赖全是本机 file: 路径，装不上，修好 eat 仓库的依赖让 Cloudflare 能部署",
    ],
    changed: [
      "eat 仓库的依赖清单换成 npm 官方源的正式版本号（three、gsap、motion、lenis、HeroUI 等都和空间里实际用的版本对齐），删掉了只对本机路径生效的 overrides，装依赖实测能一次装通",
      "Muse 内部包 @hatch/space-sdk 没有发布到 npm，清单里不再列它：Cloudflare 只发成品站、不从源码构建，用不到它，README 里写清了原因",
      "修好的清单已推到 bajibaji/eat 的 main，Cloudflare 重新部署即可",
    ],
  },
  {
    version: "2026-12-14-v12",
    asked: [
      "Cloudflare 构建又失败了：依赖装通了，但它跑 npm run build 时报缺 build 脚本，修好让它能部署",
    ],
    changed: [
      "eat 仓库的 package.json 补上了 build 脚本：成品本来就构建好放在 public/ 里，这个脚本只做一次校验（确认成品文件在）就通过，不再报缺脚本",
      "补好的清单已推到 bajibaji/eat 的 main，Cloudflare 重新部署即可",
    ],
  },
  {
    version: "2026-12-14-v13",
    asked: [
      "反馈不要点一下跳去 GitHub 手动建：在应用里填完确认提交，就自动在 eat 仓库生成 PR 条目",
      "自动生成 PR 用 Cloudflare 的接口实现，GitHub 令牌放 Cloudflare 的密钥里，不要写进代码",
    ],
    changed: [
      "反馈改成应用内直接提交：填好标题和情况点「确认提交」，Cloudflare 上的接口会自动在 eat 仓库建一个分支、把反馈写成一条 PR，提交完当场给你 PR 链接，不用再跳 GitHub 页面点创建",
      "令牌只存在 Cloudflare 的密钥设置里（密钥名 GITHUB_TOKEN），代码和仓库里都没有；在 Cloudflare 里把这个密钥填好之前，反馈提交会提示接口还没配好，不会假装提交成功",
      "改好的成品已推到 bajibaji/eat 的 main，Cloudflare 会自动重新部署",
    ],
  },
];

export const LATEST_VERSION = UPDATES[UPDATES.length - 1]?.version ?? "";
