# ST Memory 0.2.6

SillyTavern 单人聊天记忆扩展和服务端插件。需要支持 node:sqlite 的 Node.js，建议 Node 24 或 26。Git 仓库仅存源码。前端可在酒馆中安装和更新，后端单独运行在手机酒馆进程中。

## 首次使用 Git 更新

停止酒馆。私有仓库需先在 Termux 登录 GitHub，已配置 Git 凭据可跳过前三行。

```bash
pkg install git gh
gh auth login -h github.com -p https -w
gh auth setup-git
git clone https://github.com/lovekiki402/st-memory.git ~/st-memory-src
node ~/st-memory-src/install.cjs native
```

已有源码目录先运行 git -C ~/st-memory-src pull --ff-only。native 模式会将手动复制的旧前端移到备份目录，并写入 ~/st-memory/native-ui 标记。之后重启酒馆，在扩展管理器安装 https://github.com/lovekiki402/st-memory 。请勿重复安装。私有仓库要求酒馆进程可使用 Git 凭据。

默认酒馆目录为 ~/SillyTavern，可用 ST_DIR 指定。安装会备份现有插件、配置和数据库到 ~/st-memory/backups，并按需开启 enableServerPlugins。重启酒馆并刷新页面。打开单人聊天，发送 /stmemory 查看记录与召回设置。默认本地关键词召回，跳过最近四条。可选外部摘要会向配置的 HTTPS 服务逐条发送聊天片段。数据库和全库备份可能含密钥，请勿分享。

## 后续更新

前端在记忆面板点击「更新插件」，更新完成后保存设置并刷新网页。后端升级时停止酒馆后运行以下命令，再重启酒馆并刷新网页。

```bash
bash ~/st-memory-src/update.sh
```

仅拉取已提交的新版本。重复安装也会创建备份。检查使用 node ~/st-memory-src/install.cjs check，卸载使用 node ~/st-memory-src/install.cjs uninstall。由酒馆管理的前端需在酒馆内单独卸载。数据保留在 ~/st-memory/data。首次长聊天导入可能较慢，避免两端同时编辑。

## 验证

在仓库根目录运行 node test.cjs 和 node panel.test.cjs。后者使用临时目录和模拟接口。node bench.cjs 仅测内存数据库查询。

## 历史记忆导入

0.2.5 复用现有后端。打开单人聊天，发送 /stmemory，开启自动记录、关闭自动摘要，保存后点击开始导入。缺口大于 20 条时需手动启动。当前网页每批提交最多 20 条。关闭面板可继续，切换聊天、刷新或关闭网页会中断。再次打开原存档，点击继续导入。服务端按已提交条数保存进度，前端分批核对原文后追加，不重复写入。请勿同时在另一设备编辑或开启摘要。暂停仅控制导入，不关闭正常新消息记录。

导入期间请勿改写历史。记录较本页多或内容不符时停止导入，先核对存档。距末尾超过 20 条的旧消息发生编辑后，本页暂停自动同步和召回，避免覆盖旧记录。当前不提供冲突合并。清单页和进度显示的是原文记录数，不代表已生成 AI 摘要。
