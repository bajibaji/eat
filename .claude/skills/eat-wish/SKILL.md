---
name: eat-wish
description: 处理应用里「许愿」提交的愿望 PR（bajibaji/eat 仓库 feedback/* 分支、标题「愿望：…」）：列出未处理的愿望、切到那条分支改代码、跑 check 和构建、推回同一个 PR 并留言。用户说「处理许愿」「看看有什么愿望」「把许愿做一下」时使用。
---

# eat-wish：把许愿变成代码改动

家里人点应用里的「许愿」后，Worker 会在 GitHub 仓库 `bajibaji/eat` 从 `main` 开一条 `feedback/<时间>-<随机>` 分支、写一个 `feedback/*.md`，并开一条标题以 `愿望：` 开头的 PR。

仓库里的 `.github/workflows/wish.yml` 在配好 AI 密钥（`ANTHROPIC_API_KEY` 或 `CLAUDE_CODE_OAUTH_TOKEN`）时会自动处理愿望 PR；没配或想在本机处理时，用这个技能手动走一遍：

## 步骤

1. 列出打开的愿望 PR：
   ```
   gh pr list --repo bajibaji/eat --state open --search "愿望 in:title" --json number,title,headRefName,url
   ```
   只处理标题以 `愿望：` 开头、分支以 `feedback/` 开头的。没有就告诉用户现在没有待处理的愿望，结束。
2. 看愿望原文：
   ```
   gh pr view <number> --repo bajibaji/eat --json title,body,files
   ```
3. 先 `git status` 确认当前工作区干净；然后切到愿望分支：
   ```
   gh pr checkout <number> --repo bajibaji/eat
   ```
4. 按愿望改代码。动手前先读 `.claude/skills/eat-ui-ux/SKILL.md`（UI/UX、公告口吻和交付纪律）；源码严禁任何注释。
5. 验证：
   ```
   npm run check
   npm run build:app
   git checkout -- public/assets
   ```
   构建会删掉旧 hash 文件，`git checkout -- public/assets` 把旧的恢复回来，只保留新生成的 hash 文件和 `public/index.html` 的变更。
6. 在 `client/src/updates.ts` 末尾追加新版本公告（口吻要过 `npm run check` 第 10 项），并在 `ROADMAP.md` 进度记录里记一笔。
7. 提交并推回同一条 PR 分支（提交信息用中文），切回 `main`：
   ```
   git add <改动的文件>
   git commit -m "…"
   git push
   git checkout main
   ```
8. 在 PR 里用家里人看得懂的中文留言总结改了什么：
   ```
   gh pr comment <number> --repo bajibaji/eat --body "…"
   ```

## 注意

- 一条愿望做完再做下一条；每条都在自己的 `feedback/` 分支上，不要动 `main`。
- 不要合并 PR、不要删 PR，改完留给用户看过再合并。
- 愿望说得不清楚或做不到：不要改代码，直接在 PR 里留言问清楚或说明原因，然后 `git checkout main`。
