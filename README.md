# JavaLab

[在线练习](https://menghengliu25-lang.github.io/javalab/) · [AI 助教](https://menghengliu25-lang.github.io/javalab/#coach) · [全题库盲练](https://menghengliu25-lang.github.io/javalab/#blind) · [模拟考试](https://menghengliu25-lang.github.io/javalab/#exam) · [报告问题](https://github.com/menghengliu25-lang/javalab/issues)

JavaLab 是一套面向 Java 初学者的开源练习网站。英文题干配中文解析，免注册。可以按专题练习，也可以先闭卷完成一组题，再看分数、失败用例和优先复习的知识点。

![JavaLab 原创乒乓球插图](docs/app/rally.svg)

## 先做题，再看讲解

- 600 道练习归入 65 个考点。原来的 220 道题和 11 个分组保留了原 ID，另有 380 道变式题。打开练习中心即可筛选。
- 整卷和大题专项分别轮换。每种模式从头开始的前 14 套没有重复题号，之后相邻两套不重复。相同知识点可有多种相近问法。交卷后自动备好下一套，主动开始后才计时。
- 报告按过往答错次数推荐考点，展示规则、例子与同类题。未作答和待判题不会增加常错次数。加练单独记分。练习还有收藏、错因笔记、标记、用时和代码编辑器。
- 进入 [大题专项](https://menghengliu25-lang.github.io/javalab/#written) 可自选 45、60 或 75 分钟完成两道代码填空和一道编程题，合计 40 分。

## 可选的浏览器模型

在「AI 助教」选择轻量版或完整版，点「启用模型」。轻量版下载量约 360 MB，完整版约 2.3 GB。使用 [WebLLM](https://github.com/mlc-ai/web-llm) 在支持 WebGPU 的用户设备上运行 [Qwen3-0.6B](https://huggingface.co/Qwen/Qwen3-0.6B) 或 [Qwen3-4B](https://huggingface.co/Qwen/Qwen3-4B)。GitHub Pages 托管前端和模型加载程序，权重从 MLC 的 Hugging Face 仓库按指定版本获取。首次启用会向 Hugging Face 和 GitHub 发起文件请求。无需密钥，答题内容和推理不发给远程模型服务。缓存可单独清除。

启用后，交卷时会针对优先复习的错题自动讲解，也可以在批改详情追问。生成内容有可能出错，评分仍由题库和 Java 测试完成。未启用或加载失败时仍有本地考点检索、例题、订正和换卷。

## 考前加油

「东哥精神」栏目用原创乒乓球插图和樊振东公开采访短句鼓励学习者。采访来源见[新华社巴黎奥运会报道](https://www.news.cn/sports/20240802/9bd30f71d44d4ffc9b1f51d9fdb4a5c8/c.html)和[国家体育总局转载的《中国体育报》采访](https://www.sport.gov.cn/n20001280/n20744752/c21007493/content.html)。本站与运动员及其团队无合作或代言关系。

## 题库与练习方式

| 题型 | 数量 | 评分方式 |
| --- | ---: | --- |
| 单选 | 492 | 核对选项并说明原因 |
| 代码短答 | 64 | 比对输出，保留内容中的空格与大小写 |
| 代码填空 | 28 | 每题五个空，匹配预设答案及部分等价写法 |
| Java 编程 | 16 | 编译后按 140 个用例中各题通过的比例计分 |

12 个专题涵盖数据、类型、控制流、数组、字符串、面向对象、异常、集合、文件、JavaFX、递归和职业伦理。全部题目分成 30 组，每组 20 题，组间不重复。限时模拟卷为 120 分钟，每次抽取 30 道单选、2 道填空、1 道编程，共 100 分。

题库随源代码公开。盲练和模拟考试在交卷前隐藏答案，适合个人自测。自动评分可能遗漏等价表达式或边界情况。

## 本地运行

网站使用 HTML、CSS 和原生 JavaScript，静态版无需构建。在仓库根目录运行以下命令，然后打开 [本地首页](http://127.0.0.1:8000/)。

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory docs
```

公开部署时将 `docs/` 设为静态根目录并启用 HTTPS。GitHub Pages 可直接使用 main 分支下的 /docs。答题记录保存在当前浏览器的 IndexedDB，草稿与计划保存在 localStorage。清除站点数据会清除进度。

### Java 判题

网页版首次批改编程题会从 [Ristretto](https://github.com/theseus-rs/ristretto) 的官方站点加载约 35 MB 的运行组件。组件经 SHA-256 校验后在 Web Worker 中运行，支持缓存。提交的代码留在本机。第三方站点会收到常规静态文件请求。加载失败时题目标为待判题，可到作答记录重试。

建议使用新版桌面浏览器。WebAssembly、浏览器存储、网络或上游组件变化都可能影响编程题批改。静态版默认设置单次执行超时，浏览器编译结果和原生 JDK 可能有差异。

macOS 用户也可以选择本地 JDK 判题。在配有 Python 3.9+、JDK 17+ 和 sandbox-exec 的 Mac 上运行下面的命令，然后在地址栏打开 [本地 JDK 版](http://127.0.0.1:18765/)。

```sh
python3 -B macos/server.py
```

此可选服务仅供单人在自己的 Mac 上使用，监听回环地址。请勿将该服务开放到公网或运行来源不明的代码。静态版和本地 JDK 版的浏览器存储彼此独立。

## 参与维护

- 题库位于 [data.json](docs/app/data.json) 和 [training.json](docs/app/training.json)。每题使用唯一的 id，所属专题由 week 字段指定。修改题目时同步检查 sets 分组和模拟卷抽题配额。
- [engine.js](docs/app/engine.js) 负责判题，[history.js](docs/app/history.js) 负责保存记录，[ui.js](docs/app/ui.js) 负责组卷和界面。
- 提交勘误时请附题目标题、最小复现输入和预期结果。请只贡献允许公开再分发的内容，勿提交考试文件、个人信息或学习记录。

使用 Node.js 22+ 运行前端逻辑检查。最后一条命令仅用于配置了本地 JDK 的 macOS。

```sh
node tests/check.cjs
node tests/training.cjs
node tests/model.cjs
python3 -B tests/check_macos.py
```

## 许可

自行编写的源代码、原创题目以及 rally.svg 与 rally-mini.svg 采用 [MIT 许可证](LICENSE)。图标来自 [Lucide](https://lucide.dev/)，保留其[许可声明](docs/app/lucide-license.txt)。校园插画由 AI 生成。外部加载的 Ristretto 和 Java 运行组件各自遵循其上游许可，未打包进仓库。

WebLLM 0.2.89 的浏览器运行库取自 npm 官方包中的 lib/index.js，原样保留，并附 [Apache 2.0 许可](docs/app/vendor/webllm-license.txt)。模型权重与模型运行文件由上游单独提供，不包含在本站的 MIT 许可内。采访引文亦不适用本仓库的 MIT 许可。
