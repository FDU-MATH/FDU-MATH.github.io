(() => {
  "use strict";
  const root = document.getElementById("course-catalog");
  if (!root) return;
  const $ = id => document.getElementById(id);
  const search = $("course-search"), term = $("course-term"), unconfirmed = $("course-unconfirmed");
  const results = $("course-results"), summary = $("course-summary");
  const state = $("catalog-private-status"), unlock = $("catalog-unlock"), lock = $("catalog-lock");
  let publicData, data;
  const elem = (tag, text, className) => {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (className) node.className = className;
    return node;
  };
  const statusLabels = {historical:"历史归档", approved:"源表审核通过", unconfirmed:"尚未确认"};
  function valid(d) {
    return d?.schema_version === 1 && Array.isArray(d.courses) && Array.isArray(d.classes)
      && Array.isArray(d.code_relations);
  }
  function use(d) {
    if (!valid(d)) throw new Error("不支持的数据格式");
    data = d;
    const previous = term.value;
    term.replaceChildren(new Option("全部学期", ""));
    for (const t of [...new Set(d.classes.map(c => c.term))].sort().reverse())
      term.add(new Option(t,t));
    if ([...term.options].some(o => o.value === previous)) term.value = previous;
    render();
  }
  function render() {
    if (!data) return;
    const q = search.value.trim().toLocaleLowerCase();
    const groups = new Map(), all = new Map();
    for (const c of data.classes) {
      if (!all.has(c.course_code)) all.set(c.course_code, []);
      all.get(c.course_code).push(c);
      if (term.value && c.term !== term.value) continue;
      if (!unconfirmed.checked && c.status === "unconfirmed") continue;
      if (!groups.has(c.course_code)) groups.set(c.course_code, []);
      groups.get(c.course_code).push(c);
    }
    results.replaceChildren();
    const fragment = document.createDocumentFragment();
    let count = 0, classCount = 0;
    for (const course of data.courses) {
      const classes = groups.get(course.code) || [];
      if (term.value && !classes.length) continue;
      const courseMatch = !q || [course.code,course.name,course.name_en].filter(Boolean).join(" ").toLocaleLowerCase().includes(q);
      const matching = courseMatch ? classes : classes.filter(c =>
        [c.class_number,c.course_name,...(c.teachers || [])].join(" ").toLocaleLowerCase().includes(q));
      if (!courseMatch && !matching.length) continue;
      if (!matching.length && all.has(course.code) && !unconfirmed.checked) continue;
      count++; classCount += matching.length;
      const card = elem("article",null,"catalog-course");
      const heading = elem("h2",course.name || "课程名称待核");
      card.append(elem("span",course.code,"catalog-code"),heading);
      if (course.name_en) card.append(elem("p",course.name_en,"catalog-muted"));
      if (course.credits) card.append(elem("p","课程学分："+course.credits,"catalog-muted"));
      const relations = data.code_relations.filter(r => r.from_code===course.code || r.to_code===course.code);
      if (relations.length) {
        const relationBox = elem("div",null,"catalog-relation");
        relationBox.append(elem("strong","代码沿革（来源表记载，尚非等价认定）"));
        for (const r of relations) relationBox.append(elem("p",r.from_code+" → "+r.to_code+
          (r.status==="ambiguous"?"（映射待核）":"")));
        card.append(relationBox);
      }
      if (course.source==="unmatched_offering") card.append(elem("p","当前课程目录中尚未匹配，保留独立记录。","catalog-muted"));
      const termGroups = new Map();
      for (const c of matching) {
        if (!termGroups.has(c.term)) termGroups.set(c.term,[]);
        termGroups.get(c.term).push(c);
      }
      for (const [t, list] of [...termGroups].sort((a,b)=>b[0].localeCompare(a[0]))) {
        const block = elem("section",null,"catalog-term");
        block.append(elem("h3",t+" · "+list.length+" 个教学班"));
        for (const c of list) {
          const row = elem("details",null,"catalog-class");
          const header = elem("summary");
          header.append(elem("span",c.class_number,"catalog-code"),
            elem("strong",(c.teachers || []).join("、") || "教师待核"),
            elem("span",statusLabels[c.status] || "状态待核","catalog-badge"));
          row.append(header);
          const details = elem("dl",null,"catalog-details");
          for (const [key,val] of [["该学期课程名",c.course_name],["学分",c.credits],["授课语言",c.language],
              ["考核方式",c.assessment],["教材",Array.isArray(c.textbooks)?c.textbooks.join("、"):c.textbooks]]) {
            details.append(elem("dt",key),elem("dd",val || "待补充"));
          }
          row.append(details); block.append(row);
        }
        card.append(block);
      }
      if (!matching.length) card.append(elem("p","尚无该课程的教学班记录。","catalog-muted"));
      fragment.append(card);
    }
    results.append(fragment);
    summary.textContent = (data===publicData?"公开历史归档":"本机已解密数据")+" · "+count+" 个课程代码，"+classCount+" 个教学班";
    if (!count) results.append(elem("p","没有符合条件的课程。"));
  }
  function b64(value) { return Uint8Array.from(atob(value), c=>c.charCodeAt(0)); }
  async function decode(envelope, keyBytes) {
    if (envelope.version!==1 || envelope.algorithm!=="AES-256-GCM" || keyBytes.byteLength!==32)
      throw new Error("文件格式或密钥无效");
    const iv=b64(envelope.nonce), cipher=b64(envelope.ciphertext), tag=b64(envelope.tag);
    if (iv.byteLength!==12 || tag.byteLength!==16) throw new Error("加密文件无效");
    const key=await crypto.subtle.importKey("raw",keyBytes,"AES-GCM",false,["decrypt"]);
    const packed=new Uint8Array(cipher.length+tag.length);
    packed.set(cipher);packed.set(tag,cipher.length);
    const clear=await crypto.subtle.decrypt({name:"AES-GCM",iv,
      additionalData:new TextEncoder().encode("FDU-MATH-course-catalog/v1"),tagLength:128},key,packed);
    return JSON.parse(new TextDecoder().decode(clear));
  }
  unlock.addEventListener("click",async () => {
    const file=$("catalog-envelope").files[0], keyFile=$("catalog-key").files[0];
    if (!file || !keyFile || keyFile.size!==32) {state.textContent="请选择加密数据与 32 字节密钥文件。";return;}
    unlock.disabled=true;state.textContent="本机解密中…";
    try {
      const keyBytes=new Uint8Array(await keyFile.arrayBuffer());
      try {use(await decode(JSON.parse(await file.text()),keyBytes));}
      finally {keyBytes.fill(0);}
      state.textContent="解密成功。内部记录仅在本机显示，未确认教学班默认隐藏。";
      lock.hidden=false;
    } catch (_) {state.textContent="解密失败：请核对密钥、文件或文件完整性。";}
    finally {$("catalog-key").value="";unlock.disabled=false;}
  });
  lock.addEventListener("click",() => {
    use(publicData); lock.hidden=true; $("catalog-envelope").value="";
    $("catalog-key").value="";state.textContent="已恢复公开历史索引。";
  });
  search.addEventListener("input",render);term.addEventListener("change",render);
  unconfirmed.addEventListener("change",render);
  fetch(root.dataset.url).then(r => {if(!r.ok) throw new Error("fetch");return r.json();})
    .then(d=>{publicData=d;if(!data) use(d);})
    .catch(()=>{summary.textContent="暂时无法打开公开索引，请查看原始归档。";});
})();
