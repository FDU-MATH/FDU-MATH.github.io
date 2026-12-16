# 校邮认证与资源授权

校邮是此学生平台的身份门槛，而不是在读资格或学校官方 SSO。只验证实际接收验证码的
`@m.fudan.edu.cn`（复旦云邮箱）和 `@fudan.edu.cn`（复旦电子邮箱）邮箱；
依据[云邮箱服务条款](https://icampus.fudan.edu.cn/fdyyx/list.htm)及
[电子邮箱服务条款](https://xxb.fudan.edu.cn/dzyj_33121/list.htm)。
别名可能是同一邮箱，本系统不收集学号、不推断人员身份。

- 游客浏览静态 GitHub Pages，不发认证请求。
- 已验证校邮用户只能读取、下载明确批准校内共享的资源。
- 管理员由数据库维护名单，不能由用户自选；可审核、发布、取消发布。
- 未确认的内部课程数据不能因校邮认证而自动共享。真实内部数据仍在本机加密保存；
  不向 GitHub 上传原表、未加密导出、密钥或个人身份信息。任何共享对象的授权和
  加密方案（独立密钥传递或受控密钥服务）须另行确认。本阶段未启用真实数据上传。

## 部署步骤（需实际托管账户与邮件发送配置）

1. 创建专用于本平台的 Supabase 项目，核对组织所有者、区域、费用和隐私政策。
   不复用拥有其他数据权限的项目。仅使用公开 publishable key，不将 secret key
   或 SMTP 密码放入仓库。
2. 执行 `migrations/202612120001_campus_access.sql`。启用 RLS 的资源表与
   非公开 bucket；在 Auth Hooks 中启用 `public.campus_signup_hook`，只开启
   邮箱认证、保持 Confirm Email 开启。管理名单由数据库所有者录入已经验证的
   Auth 用户 UUID；不得向客户端授予名单读写权限。
3. 使用[官方 OTP 方案](https://supabase.com/docs/guides/auth/auth-email-passwordless)：
   Email 模板使用 `{{ .Token }}`；设置短验证码有效期（如 10 分钟）、合理发送/验证
   限额，站点 URL 设为 `https://fdu-math.github.io/members/`。关闭不使用的认证
   provider。生产需要[自定义 SMTP](https://supabase.com/docs/guides/auth/auth-smtp)，
   内置服务只能向项目成员发送且每小时仅 2 封；不能用站点公开的邮箱地址冒充发件人。
4. 先使用完全虚构的测试资料，管理员将经过加密和审批的文件存入
   private bucket `campus-resources`，录入资源表草稿，验证授权后批准发布。
   避免缓存机密文件和长期签名 URL；文件下载后无法从用户设备远程撤回。
   删除或撤销访问后确认服务端权限和缓存行为。
5. 仅在完整真实端到端验收后，将 `assets/portal/campus-config.json` 配置为
   `enabled: true`、项目 HTTPS URL、公开 key。默认 false 不连接任何服务。
   验收：有效校邮收信、错误/过期码拒绝、刷新保持会话、退出、校外邮箱拒绝、
   普通用户只能查阅已经批准的资源、管理员撤销后不再可下载；客户端绕不开 RLS，
   实际对照浏览器、网络/API及数据库权限，验证非认证状态不读取资源。

静态代码只在成员页面启动 SDK；公开课程索引和首页不加载 SDK。
授权实际查询当前已确认邮箱及管理员表，避免信任用户自由填写的 metadata。
管理员名单和资源对象键均以主键或唯一索引查询。公开访问性能与认证服务无关。
浏览器保存 SDK 会话用于后续访问；退出、过期/撤销时重新验证。配置短 access-token
有效期并保留 refresh 机制。登录只允许控制本人的邮箱，不要求学校密码。

SDK vendored from npm package `@supabase/supabase-js@2.120.0`,
`package/dist/umd/supabase.js`, SHA-256
`41d8bb734a812c41b876a55beb410fe817b5f3910effa2c0cae5199efdd1e474`;
license adjacent. Only loaded after opt-in backend configuration.


## 本地回归检查

在 `_backend` 运行 `npm ci --ignore-scripts && npm test`。SQL 检查在实际 PostgreSQL
引擎（PGlite）上使用合成的 Auth/Storage schema，验证三类角色、未确认邮箱、草稿和撤销；
浏览器 DOM 流程使用合成 SDK 服务，核对登录、错误码、登出、发布和禁用状态。
这不替代真实 SMTP 和托管 Auth/Storage 的端到端验收。
