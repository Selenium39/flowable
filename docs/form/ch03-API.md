---
id: ch03-API
title: Flowable 表单 API
description: Flowable 表单 API 文档详解核心服务与使用方法，包括 FormEngine 创建、表单定义部署管理、表单实例读写、异常策略、查询 API 及单元测试，适用于开发者在集群环境中高效集成表单能力。
keywords: Flowable,表单引擎,API文档,FormEngine,表单定义,表单实例,FormRepositoryService,FormService,单元测试
---

## 表单引擎 API 和服务

表单引擎 API 是与 Flowable 表单交互最常用的方式。核心起点是 FormEngine，它可以通过[配置章节](form/ch02-Configuration.md#创建表单引擎)中描述的几种方式创建。通过 FormEngine，你可以获取各种其他服务。
FormEngine 和服务对象都是线程安全的。因此你可以在整个服务器中保持对其中一个的引用。

![api.services](assets/form/api.services.png)

    FormEngine formEngine = FormEngines.getDefaultFormEngine();
    FormRuleService formRuleService = formEngine.getFormRuleService();
    FormRepositoryService formRepositoryService = formEngine.getFormRepositoryService();
    FormService formService = formEngine.getFormService();
    FormManagementService formManagementService = formEngine.getFormManagementService();

FormEngines.getDefaultFormEngine() 在第一次调用时会初始化并构建一个表单引擎，之后总是返回相同的表单引擎。可以通过 FormEngines.init() 和 FormEngines.destroy() 来正确创建和关闭所有表单引擎。

FormEngines 类会扫描所有的 flowable.form.cfg.xml 和 flowable-form-context.xml 文件。对于所有的 flowable.form.cfg.xml 文件，表单引擎将以典型的 Flowable 方式构建：FormEngineConfiguration.createFormEngineConfigurationFromInputStream(inputStream).buildFormEngine()。对于所有的 flowable-form-context.xml 文件，表单引擎将以 Spring 方式构建：首先创建 Spring 应用上下文，然后从该应用上下文中获取表单引擎。

所有服务都是无状态的。这意味着你可以轻松地在集群中的多个节点上运行 Flowable 表单，每个节点都连接到相同的数据库，而不必担心哪台机器实际执行了之前的调用。对任何服务的任何调用都是幂等的，无论在哪里执行。

**FormRepositoryService** 可能是使用 Flowable 表单引擎时最先需要的服务。该服务提供了管理和操作部署以及表单定义的操作。表单定义是表单模型的根概念（表单定义的主要概念在[表单介绍章节](form/ch06-Form-Introduction.md)中解释）。
部署是 Flowable 表单引擎中的打包单位。一个部署可以包含多个表单定义 JSON 文件。部署一个部署包意味着将其上传到引擎，在那里所有表单定义都会被检查和解析，然后存储在数据库中。从那时起，系统就知道了该部署，部署中包含的任何表单现在都可以使用。

此外，该服务允许你：

- 查询引擎已知的部署和表单定义。

- 获取表单定义的 POJO 版本，可以使用 Java 而不是 JSON 来进行内省。

**FormService** 提供了使用用户为特定表单定义填写的数据来创建表单实例的方法。它也可以用于查询表单实例。

在使用 Flowable 表单编写自定义应用程序时，通常不需要 **FormManagementService**。它允许你检索有关引擎版本、数据库表和表元数据的信息。

## 异常策略

Flowable 中的基本异常是 org.flowable.engine.FlowableException，这是一个未检查异常。API 可以随时抛出此异常，但特定方法中发生的"预期"异常在 [javadocs](http://www.flowable.org/docs/javadocs/index.html) 中有文档说明。

尽管我们想避免庞大的异常层次结构，但在特定情况下会抛出以下子类。在执行或 API 调用期间发生的所有其他错误，如果不符合以下可能的异常，都将作为常规 FlowableExceptions 抛出。

- FlowableOptimisticLockingException：当由于同一数据条目的并发访问导致数据存储中发生乐观锁定时抛出。

- FlowableClassLoadingException：当请求加载的类未找到或加载时发生错误时抛出。

- FlowableObjectNotFoundException：当请求或操作的对象不存在时抛出。

- FlowableIllegalArgumentException：表示在 Flowable 表单 API 调用中提供了非法参数，在引擎配置中配置了非法值或提供了非法值时抛出的异常。

## 查询 API

从引擎查询数据有两种方式：查询 API 和原生查询。查询 API 允许使用流畅的 API 编程完全类型安全的查询。你可以向查询添加各种条件（所有条件都作为逻辑 AND 一起应用）并精确指定一个排序。以下代码显示了一个示例：

    List<FormDeployment> formDeployments = formRepositoryService.createDeploymentQuery()
        .deploymentNameLike("deployment%")
        .orderByDeployTime()
        .list();

有时你需要更强大的查询，例如使用 OR 运算符的查询，或使用查询 API 无法表达的限制条件。对于这些情况，我们引入了原生查询，它允许你编写自己的 SQL 查询。返回类型由你使用的 Query 对象定义，数据会被映射到正确的对象中，例如 Deployment、FormInstance 等。由于查询将直接发送到数据库，你必须使用数据库中定义的表名和列名；这需要了解内部数据结构，建议谨慎使用原生查询。可以通过 API 获取表名，以尽可能减少依赖。

    long count = formRepositoryService.createNativeDeploymentQuery()
        .sql("SELECT count(*) FROM " + formManagementService.getTableName(FormDeploymentEntity.class) + " D1, "
            + formManagementService.getTableName(FormDefinitionEntity.class) + " D2 "
            + "WHERE D1.ID_ = D2.DEPLOYMENT_ID_ "
            + "AND D1.ID_ = #{deploymentId}")
        .parameter("deploymentId", deployment.getId())
        .count();

## 单元测试

由于 Flowable 表单是一个可嵌入的 Java 引擎，为表单定义编写单元测试就像编写常规单元测试一样简单。

Flowable 支持 JUnit 4 和 JUnit 5 风格的单元测试。

编写 JUnit 5 单元测试时，可以使用 org.flowable.form.engine.test.FlowableFormExtension 扩展。
通过此扩展，表单引擎和服务可作为参数在测试和生命周期方法中使用。
使用此扩展将启用 org.flowable.form.engine.test.FormDeploymentAnnotation 注解（其用法和配置见下文说明），并且它将在类路径上查找默认配置文件。
当配置资源相同时，表单引擎在多个单元测试中静态缓存。

当测试方法使用 @FormDeploymentAnnotation 注解时，在每次测试之前，FormDeploymentAnnotation#resources 中定义的表单文件将被部署。
如果没有定义资源，将部署与测试类在同一包中的形式为 testClassName.testMethod.form 的资源文件。
在测试结束时，部署将被删除，包括所有相关的表单实例、定义等。
有关更多信息，请参见 FormDeploymentAnnotation 类。

编写 JUnit 4 单元测试时，可以使用 org.flowable.form.engine.test.FlowableFormRule 规则。通过此规则，表单引擎和服务可以通过 getter 获取。引入此规则将启用 org.flowable.form.engine.test.FormDeploymentAnnotation 注解（其用法和配置见上文说明），并且它将在类路径上查找默认配置文件。当配置资源相同时，表单引擎在多个单元测试中静态缓存。
也可以向该规则提供自定义的引擎配置。

以下代码片段展示了使用 JUnit 5 风格测试的示例。

**JUnit 5 测试。**

    @ExtendWith(FlowableFormExtension.class)
    // 如果需要自定义表单配置，应该取消下面这行的注释
    //@FormConfigurationResource("custom1.flowable.form.cfg.xml")
    class MyFormDefinitionTest {

      private FormEngine formEngine;

      @BeforeEach
      void setUp(FormEngine formEngine) {
        this.formEngine = formEngine;
      }

      @Test
      @FormDeploymentAnnotation
      void formUsageExample() {
        FormService formService = formEngine.getFormService();

        FormInstance result = formService.getFormInstanceModelById(
            "f7689f79-f1cc-11e6-8549-acde48001122", null);

        Assertions.assertNotNull(result);
      }
    }

以下代码片段展示了使用 JUnit 4 风格测试以及使用 FlowableFormRule 的示例（并传入可选的自定义配置）

**JUnit 4 测试。**

    public class MyFormDefinitionTest {

      @Rule
      public FlowableFormRule flowableFormRule = new FlowableFormRule("custom1.flowable.form.cfg.xml");

      @Test
      @FormDeploymentAnnotation
      public void formUsageExample() {
        FormEngine formEngine = flowableFormRule.getFormEngine();
        FormService formService = dmnEngine.getFormService();

        FormInstance result = formService.getFormInstanceModelById(
            "f7689f79-f1cc-11e6-8549-acde48001122", null);

        Assert.assertNotNull(result));
      }
    }

## Web 应用程序中的表单引擎

FormEngine 是一个线程安全的类，可以轻松地在多个线程之间共享。在 Web 应用程序中，这意味着可以在容器启动时创建表单引擎一次，并在容器关闭时关闭引擎。

以下代码片段显示了如何编写一个简单的 ServletContextListener 来在普通 Servlet 环境中初始化和销毁表单引擎：

    public class FormEnginesServletContextListener implements ServletContextListener {

      public void contextInitialized(ServletContextEvent servletContextEvent) {
        FormEngines.init();
      }

      public void contextDestroyed(ServletContextEvent servletContextEvent) {
        FormEngines.destroy();
      }

    }

contextInitialized 方法将委托给 FormEngines.init()。这将在类路径上查找 flowable.form.cfg.xml 资源文件，并为给定的配置创建一个 FormEngine（例如，具有配置文件的多个 JAR）。如果在类路径上有多个这样的资源文件，请确保它们都有不同的名称。当需要表单引擎时，可以使用以下方式获取：

    FormEngines.getDefaultFormEngine()

或：

    FormEngines.getFormEngine("myName");

当然，也可以使用创建表单引擎的任何变体，
如[配置章节](form/ch02-Configuration.md#创建表单引擎)中所述。

上下文监听器的 contextDestroyed 方法委托给 FormEngines.destroy()。这将正确关闭所有已初始化的表单引擎。
