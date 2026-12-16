(() => {
  "use strict";
  const root = document.getElementById("campus-access");
  if (!root) return;
  const $ = id => document.getElementById(id);
  const status = $("campus-status"), form = $("campus-email-form"), codeForm = $("campus-code-form");
  const session = $("campus-session"), library = $("campus-library"), list = $("campus-resources");
  const allowed = email => /^[^@\s]+@(m\.fudan\.edu\.cn|fudan\.edu\.cn)$/i.test(email);
  const message = text => { status.textContent = text; };
  let client, pendingEmail, generation = 0;
  function conceal() {
    generation++;
    library.hidden = true; session.hidden = true; list.replaceChildren();
  }
  function signInView(text) {
    conceal(); pendingEmail = null; $("campus-code").value = "";
    form.hidden = false; codeForm.hidden = true;
    message(text);
  }
  const node = (tag, txt) => { const n=document.createElement(tag); n.textContent=txt;return n; };
  async function updateSession() {
    conceal();
    const ticket = generation;
    const {data:{user},error} = await client.auth.getUser();
    if (ticket !== generation) return;
    if (error || !user || !allowed(user.email || "")) {
      signInView("请使用复旦邮箱完成认证。");
      return;
    }
    const {data:role,error:roleError} = await client.rpc("campus_current_role");
    if (ticket !== generation) return;
    if (roleError || !["campus","admin"].includes(role)) {
      signInView("当前账号没有校内资源访问权限。"); return;
    }
    form.hidden = true; codeForm.hidden = true; session.hidden = false;
    message(role === "admin" ? "已验证 · 管理员" : "已验证 · 校内用户");
    const {data:rows,error:readError} = await client.from("campus_resources")
      .select("id,title,description,object_key,filename,published").order("title");
    if (ticket !== generation) return;
    if (readError) {message("认证成功，但暂时无法读取资源。");return;}
    library.hidden = false;
    if (!rows.length) list.append(node("p","暂无获准共享的资料。"));
    for (const row of rows) {
      const item=node("article","");item.className="catalog-course";
      item.append(node("h3",row.title),node("p",row.description));
      if (role === "admin") item.append(node("p",row.published?"已发布":"草稿（仅管理员可见）"));
      const button=node("button","下载资料");button.type="button";button.className="btn";
      button.addEventListener("click",async () => {
        button.disabled=true;
        try {
          const {data,error}=await client.storage.from("campus-resources").download(row.object_key);
          if (ticket!==generation) return;
          if (error || !data) {message("资料无法下载或访问权限已变更。");return;}
          const url=URL.createObjectURL(data), a=document.createElement("a");
          a.href=url;a.download=row.filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
        } catch (_) {message("下载失败，请稍后再试。");}
        finally {button.disabled=false;}
      });
      item.append(button);
      if (role === "admin") {
        const publish=node("button",row.published?"取消发布":"批准校内共享");
        publish.type="button";publish.className="btn";
        publish.addEventListener("click",async () => {
          if (!row.published && !window.confirm("确认此资料已获准向所有校邮认证用户共享，并符合加密要求？")) return;
          publish.disabled=true;
          try {
            const approved=await client.from("campus_resources").update({published:!row.published,
              updated_at:new Date().toISOString()}).eq("id",row.id).select("id").single();
            if (approved.error) throw new Error("update");
            await updateSession();
          } catch (_) {message("更新失败，权限或记录可能发生变化。");publish.disabled=false;}
        });item.append(publish);
      }
      list.append(item);
    }
  }
  form.addEventListener("submit",async e => {
    e.preventDefault();
    const email=$("campus-email").value.trim().toLowerCase();
    if (!allowed(email)) {message("请输入 @m.fudan.edu.cn 或 @fudan.edu.cn 邮箱。");return;}
    const button=form.querySelector("button");button.disabled=true;
    try {
      const {error}=await client.auth.signInWithOtp({email,options:{shouldCreateUser:true}});
      if (error) {message("验证码暂未发送成功，请稍后重试。");return;}
      pendingEmail=email;codeForm.hidden=false;message("请查收校邮并输入验证码。");
    } catch (_) {message("目前无法连接认证服务。");}
    finally {button.disabled=false;}
  });
  codeForm.addEventListener("submit",async e => {
    e.preventDefault();
    const token=$("campus-code").value.trim(),button=codeForm.querySelector("button");
    if (!pendingEmail || !/^\d{6,10}$/.test(token)) return;
    button.disabled=true;
    try {
      const {error}=await client.auth.verifyOtp({email:pendingEmail,token,type:"email"});
      $("campus-code").value="";
      if (error) {message("验证码无效或已过期。");return;}
      pendingEmail=null;
      await updateSession();
    } catch (_) {message("验证失败，请稍后再试。");}
    finally {button.disabled=false;}
  });
  $("campus-logout").addEventListener("click",async () => {
    conceal();
    try {
      const {error}=await client.auth.signOut({scope:"local"});
      if (error) {message("退出未完成，请重试。");session.hidden=false;return;}
      signInView("已退出登录。");
    } catch (_) {message("退出未完成，请重试。");session.hidden=false;}
  });
  async function start() {
    const response=await fetch(root.dataset.config,{cache:"no-store"});
    if (!response.ok) throw new Error("config");
    const config=await response.json();
    if (!config.enabled) {message("校邮认证暂未开放；公开资源不受影响。");return;}
    if (!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(config.url)
      || !/^sb_publishable_[A-Za-z0-9_-]+$/.test(config.publishableKey)) throw new Error("config");
    await new Promise((resolve,reject) => {
      const script=document.createElement("script");script.src=root.dataset.sdk;script.onload=resolve;script.onerror=reject;
      document.head.append(script);
    });
    client=window.supabase.createClient(config.url,config.publishableKey,{
      auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false,storageKey:"fdu-math-campus-auth"}
    });
    client.auth.onAuthStateChange(event => {
      if (event==="SIGNED_OUT") signInView("已退出登录。");
      if (event==="TOKEN_REFRESHED" && !session.hidden) setTimeout(()=>updateSession().catch(()=>signInView("请重新认证。")),0);
    });
    await updateSession();
  }
  start().catch(()=>{conceal();message("认证服务暂不可用；公开资源不受影响。");});
})();
