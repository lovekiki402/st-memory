# ST Memory 0.2.2

SillyTavern 单人聊天记忆扩展和服务端插件。需要支持 node:sqlite 的 Node.js，建议 Node 24 或 26。Git 仓库仅存源码。请勿把它克隆到数据库目录或直接用酒馆扩展管理器安装。

## 首次使用 Git 更新

停止酒馆。私有仓库需先在 Termux 登录 GitHub，已配置 Git 凭据可跳过前三行。

```bash
pkg install git gh
gh auth login -h github.com -p https -w
gh auth setup-git
git clone https://github.com/lovekiki402/st-memory.git ~/st-memory-src
node ~/st-memory-src/install.cjs
```

默认酒馆目录为 ~/SillyTavern，可用 ST_DIR 指定。安装会备份现有插件、配置和数据库到 ~/st-memory/backups，并按需开启 enableServerPlugins。重启酒馆并刷新页面。打开单人聊天，发送 /stmemory 查看记录与召回设置。默认本地关键词召回，跳过最近四条。可选外部摘要会向配置的 HTTPS 服务逐条发送聊天片段。数据库和全库备份可能含密钥，请勿分享。

## 后续更新

停止酒馆后运行以下命令，再重启酒馆并刷新网页。

```bash
bash ~/st-memory-src/update.sh
```

仅拉取已提交的新版本。重复安装也会创建备份。检查使用 node ~/st-memory-src/install.cjs check，卸载使用 node ~/st-memory-src/install.cjs uninstall。数据保留在 ~/st-memory/data。首次长聊天导入可能较慢，避免两端同时编辑。

## 验证

在仓库根目录运行 node test.cjs 和 node panel.test.cjs。后者使用临时目录和模拟接口。node bench.cjs 仅测内存数据库查询。
