---
id: ch06-Form-Introduction
title: 表单介绍
description: Flowable 表单介绍文档详细解释了 JSON 表单定义结构、字段属性与结果（outcome）变量映射，以及 text、dropdown、upload、expression 等 11 种表单字段类型的渲染方式。
keywords: Flowable,表单引擎,表单定义,表单字段,JSON表单,表单结果,outcome,表单类型
---

## 什么是表单定义？

对于 BPMN 引擎，我们遵循 BPMN 规范；对于 DMN 引擎，我们使用 DMN 规范。而对于开始表单和任务表单，并没有可以使用的 Oasis 规范。因此，我们定义了一个基于 JSON 的表单定义结构，它既作为 Flowable 表单编辑器的输出格式，也用于在 Flowable Task 应用中渲染开始表单和任务表单。

## 定义表单

使用你喜欢的文本编辑器或 JSON 编辑器创建一个新的 JSON 文件并命名。请确保文件**以 .form 结尾**，否则表单引擎将不会拾取该文件进行部署。

表单定义 JSON 以 *key*、*name* 和 *description* 开头。*key* 属性用于表单引擎在整个表单引擎范围内标识表单定义。版本系统同样基于 *key* 属性——具有相同来源的表单定义其 *key* 属性也相同。第二部分是定义表单定义中表单字段的字段数组。可选的第三部分定义表单的结果（outcomes）。

    {
        "key": "form1",
        "name": "My first form",
        "fields": [
            {
                "id": "input1",
                "name": "Input1",
                "type": "text",
                "required": false,
                "placeholder": "empty"
            }
        ],
        "outcomes": [
            {
                "id": "null",
                "name": "Accept"
            },
            {
                "id": "null",
                "name": "Reject"
            }
        ]
    }

每个表单字段都有 *id*、*name* 和 *type* 属性。*id* 在同一表单定义内应当唯一，并在用户完成表单时用作变量名。在这个小示例中，将创建一个值为用户所填文本字段内容的 *input1* 流程变量。结果也会基于表单的标识符映射到一个变量，格式为 "form\_&lt;form-identifier&gt;\_outcome"。对于上面的示例，所选结果将被设置到名为 "form\_form1\_outcome" 的变量中。在表达式中，你可以使用 ${form\_form1\_outcome == "Accept"} 来判断结果是否为 'Accept'。

支持以下表单字段类型：

- text：渲染为文本字段

- multi-line-text：渲染为文本区域字段

- integer：渲染为文本字段，但只允许数值

- boolean：渲染为复选框字段

- date：渲染为日期字段

- dropdown：渲染为下拉选择字段，选项值在字段定义中配置

- radio-buttons：渲染为单选按钮字段，选项值在字段定义中配置

- people：渲染为下拉选择字段，可以从 Identity 用户表中选择一个人

- functional-group：渲染为下拉选择字段，可以从 Identity 用户组表中选择一个组

- upload：渲染为上传字段

- expression：渲染为标签，并允许你在标签文本中使用 JUEL 表达式来引用变量和/或其他动态值
