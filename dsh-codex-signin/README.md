# Codex 登录 · @zephor/dsh-codex-signin

在 DeepSeek Harness 自带的模型目录里配置 ChatGPT 账号可用的 Codex 模型，在聊天输入框切换模型和思考强度。0.3.4 自动跟随 Codex 稳定版获取模型目录，包括账号可用的 GPT-6.3-Astra。兼容 DSH 0.3.0-rc.1，保留对 0.2.2-rc.3 起旧版配置的支持。

## 安装与使用

1. 在「插件」中安装此包，或用新版安装包更新旧版。若桌面端提示重启，请先重启。
2. 打开「设置 → 模型 → openai-codex」。如果没有这一行，通过「添加模型提供商」选择它。首次点击「登录 ChatGPT」完成授权，之前用本机脚本保存的授权可以直接使用。
3. 点「编辑」→「获取可用模型」，勾选要使用的模型，点「更新列表」。旧版需先展开「自定义设置 → 模型目录」。选中的新行带有账号报告的上下文窗口，保留的行沿用之前的设置。
4. 展开模型右侧的「模型选项」，可以手动编辑「上下文窗口」。新版的「推理等级」用于指定可选档位和 API 参数值，关闭该开关可移除已有模型的档位覆盖。点编辑器底部的「保存」，所有选中的模型一起生效。关闭编辑器或取消选择弹窗，遵循 Harness 原有的草稿行为。
5. 在展开的模型行中选择「默认思考等级」。每个模型按 ID 独立保存，只列出该模型支持的档位。这个下拉框会立即保存；容量、名称和模型列表仍由底部「保存」按钮提交。选择「跟随提供方」可以清除该模型的指定档位。
6. 打开聊天输入框的模型菜单，在 OpenAI Codex 下切换已保存的模型。思考强度按当前模型与 Harness 共同支持的档位显示；切换到模型时会带入它的默认档位。在聊天中手动选择其他档位后，该会话使用手动选择。保存模型目录不更改其他会话的默认选择。

## 模型目录版本

ChatGPT 会按请求中的 `client_version` 筛选模型。插件无需安装本机 Codex，也不读取它的账号或模型缓存。模型是否可用以 ChatGPT 为当前账号返回的目录为准。

默认使用 `auto`。首次获取已登录账号的目录时，插件会匿名查询 `registry.npmjs.org` 上 `@openai/codex` 的最新稳定版号，最多等 2 秒。只向 ChatGPT 发送账号凭据。DSH Host 在内存中缓存版本号 6 小时，查询失败时沿用上次的版本，首次失败则使用随包快照。若模型接口对新版本返回 HTTP 400，插件会用随包快照重试一次。失败后 5 分钟再获取目录时会重新查询版本。

不希望访问 npm 时，在当前 profile 的 `cordis.patch.yml` 中为已有插件项添加以下配置，保留原来的 `modelDefaults`。用 `bundled` 选择随包快照，也可以填写明确的三段式版本号。两种方式均跳过 npm 查询。修改后重新加载 profile。

```yaml
- id: dsh-codex-signin
  config:
    catalogClientVersion: bundled
```

## 实现与开发

从旧包 `dsh-codex-signin` 迁移时，如果模型的默认思考等级没有恢复，检查当前 profile 的 `cordis.patch.yml`。找到 `id: dsh-codex-signin` 对应的配置项。若下面仍有 `name: dsh-codex-signin`，将这一行改为 `name: "@zephor/dsh-codex-signin"`，保留原有的 `id` 和 `config.modelDefaults`。重新加载 profile 后，DSH 会将已有设置应用到新包。

登录窗口复用 Host 的授权服务，凭据位于 Harness 的 `llm-pi-ai/openai-codex` 记录。账号列表来自 ChatGPT 的 `/backend-api/codex/models`。本机启用自定义 API 地址、协议或密钥的路由继续使用原有发现逻辑。

模型发现通过当前 Host 的 `llm.discoverModels` 接入，使用 `llm-pi-ai` 命名空间。保存时按 `llm.listConfigurableProviders()` 返回的生效配置位置写入，兼容原有的 `providers.openai-codex.models` 和独立 `@deepseek-ai/dsh-llm-pi-ai/provider` 配置行的 `models`。原生候选格式不携带思考档位，插件只为尚未指定档位的新增模型补齐账号数据，保留已有模型的设置。

默认档位保存在当前 profile 的 `dsh-codex-signin.config.modelDefaults`，按模型 ID 查找。客户端在 Codex 卡片展开的模型行内挂载下拉框。Host 在 `llm.normalizeModelInfo` 中提供 `defaultEffort`，聊天菜单和请求准备共用这份元数据。宿主升级后应复核模型行的 DOM 结构、原生多选保存和会话切换。

使用 Node.js 22.19 或更高版本，执行 `npm ci` 后运行 `node --test`。发版前用 `npm run update:catalog-version` 生成并验证随包快照 `catalog-version.json`，随源码提交以便重复打包。运行 `npm pack` 生成可安装的 tgz。
