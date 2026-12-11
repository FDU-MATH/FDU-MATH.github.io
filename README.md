# FDU-MATH 学生学术平台

面向复旦大学数学科学学院与上海数学中心学生的自主维护平台，非学校官方站点。

新版入口采用自定义 Jekyll 布局；原 Minimal Mistakes 主题继续用于历史页面，旧课程、活动和文章路径保留。首页恩内珀极小曲面为本地 Canvas 计算的三维网格，无第三方脚本或图像依赖，并提供暂停与低动态模式。

- `_data/events.json`：由官方公开页面提取并累积的活动元数据；主导航见 `_data/navigation.yml`。
- `_layouts/portal.html`、`_pages/*.html`：新版布局和栏目。
- `assets/portal/`：样式、交互与经批准的 FDU-MATH 组织标识。
- `_pages/home-2022.md`、`_pages/about-2022.md`、原课程及文章：保留历史与署名。

构建与验收：

```sh
bundle install
bundle exec jekyll build
python3 scripts/check_portal.py _site
node --check assets/portal/portal.js
```

CI 使用 GitHub 官方 Jekyll Pages 构建镜像，避免本地 Ruby/原生依赖版本漂移。学术活动由 GitHub Actions 每小时从两所官方公开网站更新，无变化不提交；只存标题、日期、来源链接和讲者（如官网公开），不复制正文或登录后资料。开发分支仅构建验证，不自动发布。模板源码在 fduthesis，使用资料与示例在 FDUMath-TeX-kit；本站只提供资源入口。

## LICENSE

1. Any digital files in the folders `_posts`, `_pages` and `assets/docs` under the root directory of this repository and the contents they present on their corresponding webpages apply to [CC-BY-NC-SA 4.0 License](https://creativecommons.org/licenses/by-nc-sa/4.0/) unless otherwise specified at the beginning of their main bodies.

2. Any other files under the root directory of this repository and the contents they present on their corresponding webpages apply to MIT License unless otherwise specified at the beginning of their main bodies.
