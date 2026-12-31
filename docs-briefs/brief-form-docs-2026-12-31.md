# 简报：Flowable Form 文档补齐

日期：2026-12-31。现状：站内 docs 有 bpmn/cmmn/dmn/eventregistry，缺 form（流程表单引擎）。

## 范围
- 新增 docs/form/ 目录，结构与 dmn/eventregistry 一致（sidebar 注册、章节编号）
- 内容：官方 Form 文档（form engine、form definition、form instance、REST API、Spring Boot 集成）翻译整理为中文，代码块/配置原样保留
- 首页/oss-introduction 补 Form 入口与内链
- sitemap/llms.txt 同步（如有）

## 规则
- 译文术语与站内现有译法一致（先 grep 现有章节对齐）
- 不改现有四块文档内容

## 验收
- build 成功，新章节可访问，sidebar 顺序正确
- 内链无 404
