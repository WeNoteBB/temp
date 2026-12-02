# 会话归档

换机器接手用的。记录的是 2026-11-26 这场 M2 开发会话。

| 文件 | 大小 | 是什么 |
|---|---|---|
| `2026-11-26-m2-capture.md` | 14KB | 纯文字版：用户/助手文本 + 关键选择。**回顾决策看这个** |
| `2026-11-26-m2-capture.jsonl.gz` | 358KB | 原始快照：主会话全部 message + part（含工具调用、推理、子代理返回结果） |

> ⚠ **这是快照，不是实时文件。** 导出时会话还在进行，之后新聊的内容不在里面。

## 来源

opencode 把会话存在 `~/.local/share/opencode/opencode.db`（SQLite）。本目录两份文件来自同一条主会话：

- 会话 ID：`ses_de9299c62ffeeF7GNJ7rkHVmvm`
- 标题：继续上次的话题
- 模型：`opencode-go / deepseek-v4.1-flash`

子代理有各自独立的会话，**不在本快照里**；这里只保留主会话对子代理的任务描述和子代理最终返回的结果。

## 在新机器上继续

```sh
git clone <父仓库>
cd temp/pet-reading            # 或直接 cd temp/cuotiben
git switch feat/cuotiben-m2
cd cuotiben && npm install
```

然后按顺序看：

1. `README.md` —— 项目安装、启动、M1/M2 范围、Pad 检查清单
2. `docs/superpowers/plans/2026-11-26-m2-capture.md` —— M2 实施计划与完成状态
3. `docs/superpowers/specs/2026-11-26-m2-capture-design.md` —— M2 设计口径
4. 本目录的 `.md` —— 当时为什么这么定

opencode 没有 `claude --resume` 那样的一键导入命令。这份归档用于审阅与接手；真要恢复成可继续的会话，需要对应的 `opencode.db`，而不是这里的 JSONL。

## 重新导出

当前 opencode 版本的会话在 SQLite 里，导出时按 `session.id` 查 `message` 和 `part` 两张表，`part.data` 是 JSON。纯文字版只取 `type="text"` 的 part；关键选择从 `tool="question"` 的 `state.metadata.answers` 提取。
