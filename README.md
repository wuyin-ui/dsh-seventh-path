# dsh-seventh-path · 第七来路

DeepSeek Harness（DSH）插件：把每个对话产出的成品文件按「工作区 → 对话 → 文件」汇总成一棵树，并展示同目录下的 `.vN.bak` 备份链，可一键跳回产生它的对话。

## 功能

- **侧栏入口**：左侧栏图标打开面板，树状列出所有对话产出的文档、表格、图片等成品，按产出时间排序
- **备份链**：自动识别同目录的 `.vN.bak`，展开即可查看每次备份的时间与大小
- **跳回对话**：从任意文件回到产生它的会话
- **格式筛选**：按类型或扩展名决定面板显示哪些文件
- **顶端小窗**：会话标题栏右上角的独立入口（子包 `popover/`），可与侧栏入口分别开关
- **详情页开关**：滚动备份提示、默认折叠对话、默认渲染全部文件

## 安装

1. 把仓库放到任意目录：

   ```sh
   git clone <repo-url> ~/dsh-seventh-path
   ```

2. 在 DSH profile 的 `package.json` 里登记两个包（`popover/` 是主包里的子包，也要单独链接）：

   ```jsonc
   // ~/.dsh/profiles/<profile>/package.json
   {
     "dsh": { "profile": { "bundles": [/* ... */, "@wuyinui/dsh-seventh-path"] } },
     "dependencies": {
       "@wuyinui/dsh-seventh-path": "link:~/dsh-seventh-path",
       "@wuyinui/dsh-seventh-path-popover": "link:~/dsh-seventh-path/popover"
     }
   }
   ```

3. 在 profile 目录安装链接：

   ```sh
   cd ~/.dsh/profiles/<profile>
   pnpm install
   ```

   如果 `node_modules/@wuyinui/` 里没出现这两个包，手动建同样两级的目录链接：
   Windows `mklink /J node_modules\@wuyinui\dsh-seventh-path <仓库路径>`，macOS / Linux 用 `ln -s`。

4. 重启客户端，在「插件」页启用。设置保存在 `~/.dsh/plugins/seventh-path/settings.json`（跟随 `DSH_HOME`）。

两个包都要装：缺 `popover` 时 `cordis.patch.yml` 里的组件行解析不到，小窗入口不可用。

## 兼容性

- 依赖 DSH 内建的 `sessionPersistence`、`workspaceRegistry`、`webServer`、`systemPrompt` 服务；DSH 大版本升级后若服务签名变化，插件可能需要跟着更新
- 本插件跟随 DSH 的 `DSH_HOME` 定位数据目录，不写死任何机器路径；扫描根来自会话的工作目录

## 说明

- 扫描只读：不会修改、移动或删除任何文件
- MIT License
