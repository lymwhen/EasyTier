# AGENTS.md — AI 编码代理须知

修改本仓库任何代码或文档之前，**必须先完整阅读 [CLAUDE.md](./CLAUDE.md)**。

## 强制红线（详见 CLAUDE.md「安全与脱敏规范」）

禁止将**真实用户名、密码、MAC 地址、个人域名、公网 IP、Token/密钥、设备主机名**写入仓库
（代码、文档、示例、测试数据、提交信息、Release notes 均包括）。
一律使用占位符或 RFC 保留示例：`AA:BB:CC:DD:EE:FF`、`example.com`、`198.51.100.x`、`<用户名>`、`your-secret-token`。

- 若发现真实凭据已入库：先在设备上轮换真实凭据，再用 `git filter-repo` 清洗历史，最后 force push 分支与 tag；只清洗历史是不够的。
- 未获用户明确授权不执行 commit / push / 发布。

## 构建与前端产物规范（Release CI）

- GUI 的自动导入插件（如 `unplugin-auto-import`）只能扫描源码，**不得扫描预构建或依赖产物**；`easytier-gui/vite.config.ts` 必须保留对 `node_modules`、`.git` 和 `easytier-web/frontend-lib/dist` 的 `exclude`。
- 原因：`easytier-frontend-lib` 压缩后的产物可能包含顶层局部标识符（例如 `tt`）；若被自动导入扫描，插件会向该产物注入 `import { tt, ... }`，触发 Rollup 的 `Identifier "tt" has already been declared`，使 Release 的 `Prepare build environment` 失败。
- 新增 workspace 预构建产物、依赖目录或自动导入源时，必须同步扩展 `exclude`，并在 `docs/project.md` 的上游变更清单中记录。
- 发布前至少完整执行一次 GUI 生产构建（不能只构建 `easytier-gui` 的前端依赖），确认 `vite build` 成功后再提交或发版。

## For agents

Read CLAUDE.md in full before changing anything. Credential hygiene is mandatory: never commit
real usernames, passwords, MAC addresses, domains, public IPs, tokens or hostnames; use placeholders
and RFC-reserved example values instead. If a secret was ever pushed: rotate the real credential
first, then rewrite history with git filter-repo and force-push branches and tags.