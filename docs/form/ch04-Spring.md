---
id: ch04-Spring
title: Spring 集成
description: 本文介绍 Flowable 表单引擎与 Spring 框架的集成方法，包括 FormEngineFactoryBean 配置、自动资源部署的 deploymentMode 策略和单元测试方式，帮助开发者高效管理表单引擎。
keywords: Flowable,表单引擎,Spring集成,FormEngineFactoryBean,自动部署,deploymentMode,单元测试
---

虽然你完全可以在不使用 Spring 的情况下使用 Flowable 表单，但我们提供了一些非常好的集成特性，本章将对此进行说明。

## FormEngineFactoryBean

FormEngine 可以配置为常规的 Spring bean。集成的起点是 org.flowable.form.spring.FormEngineFactoryBean 类。这个 bean 接收表单引擎配置并创建表单引擎。这意味着 Spring 的属性创建和配置与[配置章节](form/ch02-Configuration.md#创建表单引擎)中记录的相同。对于 Spring 集成，配置和引擎 bean 将如下所示：

    <bean id="formEngineConfiguration" class="org.flowable.form.spring.SpringFormEngineConfiguration">
        ...
    </bean>

    <bean id="formEngine" class="org.flowable.form.spring.FormEngineFactoryBean">
      <property name="formEngineConfiguration" ref="formEngineConfiguration" />
    </bean>

注意，formEngineConfiguration bean 现在使用 org.flowable.form.spring.SpringFormEngineConfiguration 类。

## 自动资源部署

Spring 集成还具有部署资源的特殊功能。在表单引擎配置中，你可以指定一组资源。当创建表单引擎时，所有这些资源都将被扫描并部署。系统中有过滤机制可以防止重复部署。只有当资源实际发生变化时，新的部署才会被部署到 Flowable 表单数据库中。这在很多用例中都很有意义，比如 Spring 容器经常重启的情况（例如，测试）。

这里有一个例子：

    <bean id="formEngineConfiguration" class="org.flowable.form.spring.SpringFormEngineConfiguration">
      ...
      <property name="deploymentResources"
        value="classpath*:/org/flowable/spring/test/autodeployment/autodeploy/*.form" />
    </bean>

    <bean id="formEngine" class="org.flowable.form.spring.FormEngineFactoryBean">
      <property name="formEngineConfiguration" ref="formEngineConfiguration" />
    </bean>

默认情况下，上述配置会将所有匹配过滤条件的资源分组到单个部署中，并部署到 Flowable 表单引擎。防止重新部署未更改资源的重复过滤适用于整个部署。在某些情况下，这可能不是你想要的。例如，如果你以这种方式部署一组表单资源，而这些资源中只有一个表单定义发生了变化，整个部署将被视为新的，部署中的所有表单定义都将被重新部署，导致每个表单定义都产生新版本，尽管只有一个实际发生了变化。

为了能够自定义确定部署的方式，你可以在 SpringFormEngineConfiguration 中指定一个额外的属性 deploymentMode。此属性定义了如何从匹配过滤器的资源集合中确定部署。默认情况下，此属性支持三个值：

- default：将所有资源分组到单个部署中，并对该部署应用重复过滤。这是默认值，如果你不指定值，将使用此值。

- single-resource：为每个单独的资源创建单独的部署，并对该部署应用重复过滤。如果你希望每个表单定义单独部署，并且只在发生更改时才创建新的表单定义版本，就使用这个值。

- resource-parent-folder：为共享相同父文件夹的资源创建单独的部署，并对该部署应用重复过滤。此值可用于为大多数资源创建单独的部署，但仍然可以通过将某些资源放在共享文件夹中来进行分组。以下是如何为 deploymentMode 指定 single-resource 配置的示例：

<!-- -->

    <bean id="formEngineConfiguration"
        class="org.flowable.form.spring.SpringFormEngineConfiguration">
      ...
      <property name="deploymentResources" value="classpath*:/flowable/*.form" />
      <property name="deploymentMode" value="single-resource" />
    </bean>

除了使用上述 deploymentMode 的值之外，你可能还想要自定义确定部署的行为。如果是这样，你可以创建 SpringFormEngineConfiguration 的子类，并重写 getAutoDeploymentStrategy(String deploymentMode) 方法。此方法确定对于 deploymentMode 配置的特定值使用哪种部署策略。

## 单元测试

在与 Spring 集成时，可以使用标准的 [Flowable 测试工具](form/ch03-API.md#单元测试) 非常容易地测试表单。
以下示例展示了如何在典型的基于 Spring 的 JUnit 4 和 JUnit 5 测试中测试表单：

**JUnit 5 测试。**

    @ExtendWith(FlowableFormSpringExtension.class)
    @ExtendWith(SpringExtension.class)
    @ContextConfiguration(classes = SpringJunitJupiterTest.TestConfiguration.class)
    public class SpringJunit4Test {

        @Autowired
        private FormEngine formEngine;

        @Autowired
        private FormService formService;

        @Test
        @FormDeploymentAnnotation
        public void simpleFormInstanceTest() {
            FormInstance result = formService.getFormInstanceModelById(
                "f7689f79-f1cc-11e6-8549-acde48001122", null);

            Assertions.assertNotNull(result));
        }
    }

使用 FlowableFormSpringExtension 可以启用部署注解。

**JUnit 4 测试。**

    @RunWith(SpringJUnit4ClassRunner.class)
    @ContextConfiguration("classpath:org/flowable/spring/test/junit4/springTypicalUsageTest-context.xml")
    public class SpringJunit4Test {

        @Autowired
        private FormEngine formEngine;

        @Autowired
        private FormService formService;

        @Autowired
        @Rule
        public FlowableFormRule flowableSpringRule;

        @Test
        @FormDeploymentAnnotation
        public void simpleFormInstanceTest() {
            FormInstance result = formService.getFormInstanceModelById(
                "f7689f79-f1cc-11e6-8549-acde48001122", null);

            Assert.assertNotNull(result));
        }
    }

请注意，要使其正常工作，你需要在 Spring 配置中定义一个 *org.flowable.form.engine.test.FlowableFormRule* bean（在上面的示例中通过自动装配注入）。

    <bean id="flowableFormRule" class="org.flowable.form.engine.test.FlowableFormRule">
        <property name="formEngine" ref="formEngine"/>
    </bean>
