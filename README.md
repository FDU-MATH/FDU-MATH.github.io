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

### Course catalog and private teaching data

The public course index is generated solely from the existing published 2022–2023
Fall archive. Its identity is the exact course code; each teaching class is keyed
by course code, academic term and class number. Parallel classes retain their own
teachers, textbooks and assessment records. Missing details remain unknown.

Run `python3 scripts/build_course_catalog.py --check` to verify the public index.
The optional offline workbook import retains reported old-code relationships
without assuming equivalence, preserves unmatched historical courses, and marks
unconfirmed teaching records separately. It intentionally excludes employee
identifiers, enrollment figures, rooms, schedules, internal notes and creator
metadata. Its output must remain outside this public repository.

For confidential data, the local importer and `encrypt_course_catalog.mjs`
produce an AES-256-GCM authenticated envelope using an independent 32-byte
random key. Keep the key offline and never commit the source workbooks,
unencrypted import, or key. A separately authorized recipient can select the
encrypted file and key on `/learn/courses/`; decryption and rendering are local
to the browser, without an upload or browser storage. Publishing a ciphertext
or distributing a key requires an explicit data-access decision.


### 校邮认证（尚未启用）

`/members/` 提供独立认证入口，公开页面仍静态访问。详细部署、授权与验证步骤见
[`_backend/README.md`](_backend/README.md)。真实用户及资料不在 GitHub 中存储。
