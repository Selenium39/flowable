---
id: ch05-Deployment
title: 部署
description: 本文档详细介绍如何在 Flowable 中部署表单定义，包括 .form 文件的编程部署方法、表单定义的版本控制机制、分类设置以及与流程引擎业务存档的集成要点。
keywords: Flowable,表单引擎,表单定义,部署,业务存档,版本控制,form文件,分类
---

## 表单定义

扩展名为 .form 的表单定义可以部署到表单引擎。

当表单引擎集成到流程引擎时，表单定义可以与其他流程相关资源一起打包到业务存档(BAR)中。当使用 flowable-form-engine-configurator 或 flowable-form-spring-configurator 模块时，流程引擎部署服务将负责将表单资源部署到表单引擎。

### 表单定义

一个表单定义由一个或多个表单字段定义组成。
部署表单定义时，新的定义将被插入到 ACT\_FO\_FORM\_DEFINITION 表中。

### 以编程方式部署

部署表单定义可以这样做：

    String formDefinition = "path/to/definition-one.form";
    ZipInputStream inputStream = new ZipInputStream(new FileInputStream(barFileName));

    formRepositoryService.createDeployment()
        .name("definition-one")
        .addClasspathResource(formDefinition)
        .deploy();

## 表单定义的版本控制

表单定义的版本在部署期间创建，Flowable 会在将表单定义存储到 Flowable 表单数据库之前为其分配版本。

对于每个表单定义，执行以下步骤来初始化属性 key、version、name 和 id：

- 定义 JSON 文件中的表单定义 key 属性用作表单定义 key 属性。

- JSON 文件中的表单定义 name 属性用作表单定义 name 属性。

- 首次部署具有特定 key 的表单定义时，分配版本 1。对于具有相同 key 的表单定义的所有后续部署，版本将设置为当前部署的最大版本加 1。key 属性用于区分表单定义。

- id 属性是一个唯一数字，用于保证集群环境中表单定义缓存里表单定义标识符的唯一性。

以以下表单定义为例：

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
        ]
    }

部署此表单定义时，数据库中的表单定义表将如下所示：

<table>
<colgroup>
<col style="width: 25%" />
<col style="width: 25%" />
<col style="width: 25%" />
<col style="width: 25%" />
</colgroup>
<thead>
<tr class="header">
<th>id</th>
<th>key</th>
<th>name</th>
<th>version</th>
</tr>
</thead>
<tbody>
<tr class="odd">
<td><p>e29d4126-ed4d-11e6-9e00-7282cbd6ce64</p></td>
<td><p>form1</p></td>
<td><p>My first form</p></td>
<td><p>1</p></td>
</tr>
</tbody>
</table>

假设我们现在部署同一表单定义的更新版本（例如，修改文本字段），但表单定义的 key 保持不变。表单定义表现在将包含以下条目：

<table>
<colgroup>
<col style="width: 25%" />
<col style="width: 25%" />
<col style="width: 25%" />
<col style="width: 25%" />
</colgroup>
<thead>
<tr class="header">
<th>id</th>
<th>key</th>
<th>name</th>
<th>version</th>
</tr>
</thead>
<tbody>
<tr class="odd">
<td><p>e29d4126-ed4d-11e6-9e00-7282cbd6ce64</p></td>
<td><p>form1</p></td>
<td><p>My first form</p></td>
<td><p>1</p></td>
</tr>
<tr class="even">
<td><p>e9c2a6c0-c085-11e6-9096-6ab56fad108a</p></td>
<td><p>form1</p></td>
<td><p>My first form</p></td>
<td><p>2</p></td>
</tr>
</tbody>
</table>

如果我们创建第二个表单定义（如下所示）并将其部署到 Flowable 表单引擎，将向表中添加第三行。

    {
        "key": "form2",
        "name": "My second form",
        "fields": [
            {
                "id": "input2",
                "name": "Input2",
                "type": "text",
                "required": false,
                "placeholder": "empty"
            }
        ]
    }

表将如下所示：

<table>
<colgroup>
<col style="width: 25%" />
<col style="width: 25%" />
<col style="width: 25%" />
<col style="width: 25%" />
</colgroup>
<thead>
<tr class="header">
<th>id</th>
<th>key</th>
<th>name</th>
<th>version</th>
</tr>
</thead>
<tbody>
<tr class="odd">
<td><p>e29d4126-ed4d-11e6-9e00-7282cbd6ce64</p></td>
<td><p>form1</p></td>
<td><p>My first form</p></td>
<td><p>1</p></td>
</tr>
<tr class="even">
<td><p>e9c2a6c0-c085-11e6-9096-6ab56fad108a</p></td>
<td><p>form1</p></td>
<td><p>My first form</p></td>
<td><p>2</p></td>
</tr>
<tr class="odd">
<td><p>d317d3f7-e948-11e6-9ce6-b28c070b517d</p></td>
<td><p>form2</p></td>
<td><p>My second form</p></td>
<td><p>1</p></td>
</tr>
</tbody>
</table>

注意新表单定义的 key 与我们的第一个表单定义不同。Flowable 表单引擎在区分表单定义时只考虑 key 属性。因此，新的表单定义部署时版本为 1。

## 分类

表单部署和表单定义都可以有用户自定义的分类。
部署分类可以在 API 中这样指定：

    formRepository
        .createDeployment()
        .category("yourCategory")
        ...
        .deploy();

表单定义分类可以在 API 中这样指定：

    formRepository.setFormDefinitionCategory("e9c2a6c0-c085-11e6-9096-6ab56fad108a", "yourCategory");
