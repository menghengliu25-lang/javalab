'use strict';
const $ = id => document.getElementById(id);
const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const esc = escapeHTML;
function icon(name, size=18) {
    const parts = icons[name].map(([tag,attrs]) => {
        const attr = Object.entries(attrs).map(([k,v])=>k+'="'+esc(v)+'"').join(' ');
        return '<'+tag+' '+attr+'/>';
    });
    return '<svg width="'+size+'" height="'+size+'" viewBox="0 0 24 24" aria-hidden="true" stroke="currentColor" fill="none" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">'+parts.join('')+'</svg>';
}
let course, bank, records, latest, session, current, queue;
let busy=false, noticeTimer;
const app=$('app');
const repository='https://github.com/menghengliu25-lang/javalab';
const types={
    choice:['单项选择','ListChecks','','基础概念与代码阅读'],
    short:['代码短答','SquarePen','aqua','跟踪执行过程与输出'],
    gap:['代码填空','FileCode2','violet','补全 Java 代码'],
    java:['独立编程','CodeXml','gold','Java 17 编译与测试']
};
const nav=[['home','课程首页'],['bank','练习中心'],['exam','模拟考试'],['wrong','错题本'],['plan','复习计划']];
const local={
    get(key,fallback=null){try{return JSON.parse(localStorage.getItem('javalab:1:'+key))??fallback}catch{return fallback}},
    set(key,value){try{localStorage.setItem('javalab:1:'+key,JSON.stringify(value))}catch{notify('浏览器未能保存草稿，请保留当前页面。')}}
};
function notify(text){
    clearTimeout(noticeTimer);
    $('notice').textContent=text;
    $('notice').hidden=false;
    noticeTimer=setTimeout(()=>$('notice').hidden=true,4000);
}
function confirmAction(title,description,label,callback){
    const box=$('confirm');
    box.innerHTML=`<h2>${title}</h2><p>${description}</p><div class="actions"><button class="btn light" id="cancel">取消</button><button class="btn" id="yes">${label}</button></div>`;
    $('cancel').onclick=()=>box.close();
    $('yes').onclick=()=>{box.close();callback()};
    box.showModal();
}
function progress(message){
    clearTimeout(noticeTimer);
    $('notice').textContent=message;
    $('notice').hidden=false;
}
const button=(text,hash,style='')=>`<a href="#${hash}" class="btn ${style}">${text}</a>`;
const pre=text=>text?`<pre>${esc(text)}</pre>`:'';
const topic=w=>course.topics.find(t=>t.week===Number(w));
const done=q=>latest[q.id]?.score===q.points;
const wrong=q=>!!latest[q.id]&&!done(q)&&!latest[q.id].pending;
const totalDone=list=>list.filter(done).length;
const track=(a,b)=>`<div class="track"><i style="width:${b?a*100/b:0}%"></i></div>`;
const heading=(title,desc='')=>`<div class="title"><h1>${esc(title)}</h1>${desc?`<p>${esc(desc)}</p>`:''}</div>`;
const tile=(name,colour='')=>`<span class="round ${colour}">${icon(name,22)}</span>`;
function refreshStats(){
    latest={};
    for(const record of records){
        for(const row of record.rows) latest[row.id]??=row;
    }
}
function shell(page,title,body,week){
    document.body.className=session?'exam':'';
    const menu=nav.map(([key,name])=>`<a class="${key===page?'active':''}" href="#${key}">${name}</a>`).join('');
    const side=(key,name,symbol)=>`<a class="${page===key&&!week?'selected':''}" href="#${key}">${icon(symbol)}${name}</a>`;
    const links=course.topics.map(t=>`<a href="#bank/${t.week}" class="weeklink ${week==t.week?'selected':''}"><span>${String(t.week).padStart(2,'0')}</span>${t.title}${course.bank.filter(q=>q.week===t.week).every(done)?icon('CircleCheck',14):''}</a>`).join('');
    app.innerHTML=`<header>
        ${session?'':`<button class="toggle" aria-label="展开课程目录" data-action="menu">${icon('Menu',22)}</button>`}
        <a class="brand" href="#home"><span class="mark">${icon('GraduationCap',27)}</span><span>Java<b>Lab</b></span></a>
        ${session?'':`<nav>${menu}</nav>`}
        <div class="account flex">${session?`${session.batch?`<button class="textlink" data-action="pause">保存退出</button>`:`<div class="flex">${icon('Clock')}<b id="timer"></b></div>`}<button class="btn" data-action="finish">交卷</button>`:`<a class="nav-source" target="_blank" rel="noopener noreferrer" href="${repository}">${icon('CodeXml',18)}GitHub</a><a class="avatar" aria-label="我的学习记录" href="#history">${icon('History')}</a>`}</div>
        </header>
        ${session?'':`<div class="shade" data-action="menu"></div><aside>
        <h3>课程目录${icon('PanelLeft',17)}</h3>
        ${side('home','课程概览','LayoutDashboard')}
        <div class="mobile-only" style="flex-direction:column;gap:0">${side('bank','练习中心','BookOpen')}${side('exam','模拟考试','Clock')}${side('wrong','错题本','BookMarked')}${side('plan','复习计划','CalendarDays')}</div>
        ${side('blind','全题库盲练','ListChecks')}${side('resources','开源与帮助','FolderOpen')}${side('history','作答记录','History')}
        <hr>${links}<div class="aside-info">JavaLab · MIT License<br>进度保存在当前浏览器</div></aside>`}
        <main><div class="wrap">${session?'':`<div class="crumbs"><a href="#home">JavaLab</a><span aria-hidden="true">/</span>${esc(title)}</div>`}${body}</div></main>`;
    document.title=title+' · JavaLab';
    window.scrollTo(0,0);
}
function typeRow(key){
    const [label,symbol,colour,sub]=types[key];
    const group=course.bank.filter(q=>q.type===key);
    const n=totalDone(group);
    return `<a href="#bank/all/${key}" class="row">${tile(symbol,colour)}<div class="desc"><strong>${label}</strong><small>${sub}</small></div><div class="tally">${n} / ${group.length}${track(n,group.length)}</div></a>`;
}
function coverage(){
    const rows=course.topics.map(t=>{
        const list=course.bank.filter(q=>q.week===t.week);
        const n=totalDone(list);
        const attempted=list.filter(q=>latest[q.id]).length;
        const more=list.find(wrong)||list.find(q=>!done(q));
        return `<div class="row"><div class="desc"><strong>专题 ${t.week}　${t.title}</strong><small>已答 ${attempted} / ${list.length}　·　待订正 ${list.filter(wrong).length}</small></div>
            <div class="tally">${n} / ${list.length} 通过${track(n,list.length)}</div>
            <a class="textlink" href="#bank/${t.week}">查看</a>
            ${more?button('去练习','solve/'+more.id,'light'):'<span class="badge pass">已完成</span>'}</div>`;
    }).join('');
    shell('bank','知识点覆盖',heading('知识点覆盖','按最近一次提交统计。每个专题优先订正错题，再补齐未答题。')+`<div class="card">${rows}</div>`);
}
function home(){
    const all=course.bank, n=totalDone(all), percent=Math.round(n*100/all.length), bad=all.filter(wrong).length;
    const last=bank[local.get('last')];
    const next=last&&!done(last)?last:all.find(wrong)||all.find(q=>q.id==='digitCount'&&!done(q))||all.find(q=>!done(q))||all[0];
    const recent=records.slice(0,3).map(recordRow).join('');
    shell('home','课程概览',`<section class="hero"><div class="kicker">OPEN SOURCE <span>/</span> JAVA 17</div><h1>Java Programming</h1>
    <div class="flex wrapline">${button('全题库盲练','blind','white')}${button(last||n?'继续单题练习':'单题练习','solve/'+next.id,'glass')}</div></section>
    <div class="grid"><div class="stack">
        <section class="card"><div class="spread head"><h2>专项练习</h2><a class="textlink" href="#bank">全部 ${all.length} 题 </a></div>
        ${Object.keys(types).map(typeRow).join('')}</section>
        <section class="card"><div class="spread head"><h2>${recent?'最近作答':'重点训练'}</h2>${recent?'<a class="textlink" href="#history">查看记录</a>':''}</div>
        ${recent||['digitCount','product','missingRuns'].map(id=>questionRow(bank[id])).join('')}</section>
    </div><div class="stack">
    <section class="card pad"><div class="spread"><h2>学习进度</h2><a class="textlink" href="#coverage">专题进度 </a></div>
      <div class="flex stats"><div class="ring" style="--pct:${n*100/all.length}%"><div><b>${percent}%</b><small>完成度</small></div></div>
      <div class="numbers">${[['已通过',n,'#315bd0'],['待订正',bad,'#ee9b43'],['未作答',all.filter(q=>!latest[q.id]).length,'#dbe3f3'],...(all.some(q=>latest[q.id]?.pending)?[['待判题',all.filter(q=>latest[q.id]?.pending).length,'#8d64cb']]:[])].map(([s,c,col])=>`<div class="spread"><span><i class="dot" style="background:${col}"></i>${s}</span><b>${c}</b></div>`).join('')}</div></div>
      ${button('查看错题本','wrong','light full')}</section>
    <section class="card examcard"><h2>${icon('ClipboardList',21)}期末模拟考试</h2><p>120 分钟 · 33 题 · 满分 100 分<br>闭卷作答，交卷后统一批改。</p>${button('进入模拟考试','exam','full')}</section>
    <section class="card pad"><div class="spread"><h3>13 天复习计划</h3><a class="textlink" href="#plan">查看 </a></div><p class="muted">${steps().find((d,i)=>!local.get('day'+i))?.title||'已完成全部复习计划'}</p>${track(steps().filter((d,i)=>local.get('day'+i)).length,13)}</section>
    </div></div>`);
}
function questionRow(q){
    const r=latest[q.id], [name,symbol,colour]=types[q.type];
    return `<a class="row" href="#solve/${q.id}">${tile(symbol,colour)}<div class="desc"><strong>${esc(q.title)}</strong><small>专题 ${q.week}　·　${name}　·　${q.points} 分</small></div><span class="badge ${done(q)?'pass':r?'fail':''}">${r?.pending?'待判题':r?done(q)?'已通过':'待订正':local.get('draft'+q.id)?'草稿':'未作答'}</span></a>`;
}
const empty=text=>`<div class="pad"><p class="muted">${text}</p></div>`;
function library(w='all',type='all',errors=false){
    const section=topic(w);
    const list=course.bank.filter(q=>(!section||q.week===section.week)&&(!errors||wrong(q)));
    const title=errors?'错题本':section?'专题 '+w+' · '+section.title:'练习中心';
    const path=errors?'wrong/':'bank/'+w+'/';
    const options=course.topics.map(t=>`<option value="${t.week}" ${t===section?'selected':''}>专题 ${t.week} · ${t.title}</option>`).join('');
    const tabs=Object.keys(types).map(k=>`<a class="${type===k?'active':''}" href="#${path+k}">${types[k][0]} ${list.filter(q=>q.type===k).length}</a>`).join('');
    shell(errors?'wrong':'bank',title,`${heading(title,errors?'按最近一次提交统计。重新作答并通过后，这道题将移出错题本。':'选择题目独立作答，提交后查看分数、错因和参考解。')}
    <div class="filter flex">${errors?'':`<select aria-label="专题" id="weekpick"><option value="all">全部专题</option>${options}</select>`}
    <input type="search" placeholder="搜索题目或知识点" id="search" aria-label="搜索题目">
    ${errors?'':'<select id="status" aria-label="状态"><option value="all">全部状态</option><option value="new">未作答</option><option value="pass">已通过</option><option value="wrong">待订正</option></select>'}</div>
    <div class="tabs"><a class="${type==='all'?'active':''}" href="#${path}all">全部 ${list.length}</a>${tabs}</div>
    <section class="card" id="rows"></section>`,section?.week);
    function refresh(){
        const value=$('search').value.toLowerCase().trim();
        const status=$('status')?.value||'all';
        const rows=list.filter(q=>(type==='all'||q.type===type)&&
            [q.title,q.prompt,q.code,q.signature].join(' ').toLowerCase().includes(value)&&
            (status==='all'||(status==='pass'?done(q):status==='new'?!latest[q.id]:wrong(q))));
        queue=rows.map(q=>q.id);
        $('rows').innerHTML=rows.map(questionRow).join('')||empty(errors&&!list.length?'暂无待订正的题目。可以进入练习中心继续作答。':'没有匹配题目，试试调整筛选条件。');
    }
    if(!errors){
        $('weekpick').onchange=e=>location.hash='bank/'+e.target.value+'/'+type;
        $('status').onchange=refresh;
    }
    $('search').oninput=refresh;
    refresh();
}
function resources(){
    shell('resources','开源与帮助',heading('开源与帮助')+`
    <section class="card about">
        <h2>JavaLab · 开源 Java 练习站</h2>
        <p>220 道英文练习，覆盖 12 个专题。题库、前端和本地判题服务随项目公开，欢迎提交题目、勘误和改进建议。</p>
        <div class="actions" style="justify-content:flex-start">
            <a class="btn" href="${repository}" target="_blank" rel="noreferrer">查看 GitHub 仓库</a>
            <a class="btn light" href="${repository}/archive/refs/heads/main.zip" rel="noreferrer">下载源码</a>
            <a class="textlink" href="${repository}/issues" target="_blank" rel="noreferrer">反馈问题</a>
        </div>
    </section>
    <section class="card about">
        <h2>怎样使用</h2>
        <p>选「全题库盲练」可以分 11 次做完全部题目。选「模拟考试」可以练习时间分配。只想做某类题目时，打开「练习中心」。</p>
        <h2>判题方式</h2>
        <p>选择题核对选项，短答题检查文本，填空题按预设写法和部分等价表达式计分。编程题在你的设备上编译并运行测试，按测试通过比例计分。自动检查可能遗漏等价写法或未测试的边界情况。</p>
        <p>${JavaEngine.native?'当前使用本机 JDK 判题。':'首次批改编程题会从 Ristretto 官方站点加载约 35 MB 的运行组件。建议使用新版桌面浏览器。网络中断时可从作答记录重新判题。'}</p>
        <h2>数据和许可</h2>
        <p>记录和草稿只保存在当前浏览器，不会同步到其他设备。清除网站数据会删除进度。此站用于自学，题库包含参考答案，模拟考试只在作答界面隐藏答案。</p>
        <p>项目采用 <a class="textlink" href="${repository}/blob/main/LICENSE" target="_blank" rel="noreferrer">MIT 许可证</a>。图标来自 <a class="textlink" href="./app/lucide-license.txt">Lucide</a>。浏览器运行环境由 <a class="textlink" href="https://github.com/theseus-rs/ristretto" target="_blank" rel="noreferrer">Ristretto</a> 提供。</p>
    </section>`);
}
function steps(){
    return [...course.sets.map((ids,i)=>({title:'完成第 '+(i+1)+' 组盲练',desc:'20 道混合练习，交卷后记录最容易丢分的两处。',n:i+1})),
        {title:'闭卷模拟考试',desc:'用 120 分钟完成 33 道题，检查各题型的时间分配。',url:'exam'},
        {title:'重做易错题',desc:'不看上次答案，独立通过全部错题。',url:'wrong'}];
}
function plan(){
    const rows=steps().map(({title,desc,n,url},i)=>`<div class="planline spread"><label><input type="checkbox" data-day="${i}" ${local.get('day'+i)?'checked':''}>第 ${i+1} 天　${title}<small>${desc}</small></label>${n?`<button class="btn light" data-batch="${n}">${local.get('batch'+n)?'继续':'练习'}</button>`:button('进入',url,'light')}</div>`).join('');
    shell('plan','复习计划',heading('13 天复习计划','前 11 天读题和编程，最后两天模拟考试与订正。完成后勾选当天任务。')+`<div class="card">${rows}</div>
    <section class="panel card pad"><h2>错题笔记</h2><p class="muted">记录触发错误的输入、原因和下次检查项。</p><textarea id="notes" rows="5">${esc(local.get('notes',''))}</textarea></section>`);
    $('notes').oninput=e=>local.set('notes',e.target.value);
    document.querySelectorAll('[data-day]').forEach(el=>el.onchange=()=>local.set('day'+el.dataset.day,el.checked));
}
function question(q,value,readonly=false){
    const lock=readonly?'disabled':'';
    let inputs='';
    if(q.type==='choice'){
        inputs=`<div class="options">${q.options.map((choice,i)=>`<label><input type="radio" name="answer" value="${i}" ${value===String(i)?'checked':''} ${lock}><b>${'ABCD'[i]}.</b><span>${esc(choice)}</span></label>`).join('')}</div>`;
    }else if(q.type==='java'){
        inputs=`<p class="muted">请写出完整方法或指定的嵌套类。已导入 java.util.*，无需外层类和 main 方法。请通过返回值作答，勿使用 System 输出。${JavaEngine.native?'':'首次判题需加载约 35 MB 的运行组件。'}</p>${pre(q.signature)}
        ${pre(q.examples.map(t=>t.call+' → '+(t.expected===''?'""':t.expected)).join('\n'))}
        <textarea class="code" aria-label="Java 作答区" maxlength="14000" rows="14" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" ${lock}>${esc(value)}</textarea>`;
    }else{
        inputs=`<div class="${q.type==='gap'?'gaps':''}">${Array.from({length:q.size},(_,i)=>`<label>${q.type==='gap'?'①②③④⑤'[i]:''}<input class="mono" style="width:100%" type="text" maxlength="400" aria-label="第 ${i+1} 空" value="${esc(value?.[i])}" autocapitalize="off" spellcheck="false" autocomplete="off" autocorrect="off" ${lock}></label>`).join('')}</div>`;
    }
    return `<p class="prompt" lang="en">${esc(q.prompt)}</p>${pre(q.code)}<div id="inputs">${inputs}</div>`;
}
function feedback(q,r){
    const passed=r.score===q.points;
    const checks=(r.checks||[]).map((c,i)=>`<div class="result ${c.ok?'pass':'fail'}"><b>${q.type==='gap'?'①②③④⑤'[i]+' ':''}${c.ok?'正确':'需订正'}　</b>${esc(c.reason)}<code>参考答案　${esc(c.correct)}</code></div>`).join('');
    const cases=(r.cases||[]).map(c=>`<div class="result ${c.ok?'pass':'fail'}"><b>${c.ok?'通过':'未通过'}　</b><code>${esc(c.call)}</code>预期　${esc(c.expected||'""')}　　实际　${esc(c.actual||'""')}</div>`).join('');
    const sol=r.solution?(q.type==='java'?`<details><summary>查看参考代码 ${icon('ChevronDown')}</summary>${pre(r.solution)}</details>`:`<p>参考答案　<b>${esc(r.solution)}</b></p>`):'';
    return `<div class="feedback" tabindex="-1"><div class="spread"><h2 class="flex ${passed?'green':'red'}">${icon(passed?'CircleCheck':'CircleX')}${r.pending?'等待判题':passed?'回答正确':'需要订正'}</h2><b>${r.pending?'待判题':r.score+' / '+q.points+' 分'}</b></div>
    ${r.message?`<p style="white-space:pre-wrap">${esc(r.message)}</p>`:''}${checks}${cases}${sol}
    ${q.type==='gap'?'<p class="muted">按预设答案及常见等价写法逐空计分。其他等价表达式可在作答记录中复核。</p>':''}
    </div>`;
}
function readAnswer(q){
    const box=$('inputs');
    if(q.type==='choice')return box.querySelector(':checked')?.value??'';
    if(q.type==='java')return box.querySelector('textarea').value;
    return Array.from(box.querySelectorAll('input'),e=>e.value);
}
const filled=a=>Array.isArray(a)?a.some(x=>x.trim()):!!a?.trim();
const complete=a=>Array.isArray(a)?a.every(x=>x.trim()):!!a?.trim();
function attachInput(q,fn){
    $('inputs').oninput=()=>fn(readAnswer(q));
    const ta=$('inputs').querySelector('textarea');
    if(ta) ta.onkeydown=e=>{
        if(e.key==='Tab'&&!e.shiftKey){
            e.preventDefault();
            ta.setRangeText('    ',ta.selectionStart,ta.selectionEnd,'end');
            ta.dispatchEvent(new Event('input',{bubbles:true}));
        }
    };
}
function practice(id){
    const q=bank[id];
    if(!q)return home();
    local.set('last',id);
    if(!queue?.includes(id))queue=course.bank.filter(x=>x.type===q.type).map(x=>x.id);
    const next=queue[(queue.indexOf(id)+1)%queue.length];
    const draft=local.get('draft'+id);
    shell('bank',types[q.type][0],`<div class="spread title"><h1>${types[q.type][0]}</h1><a class="textlink" href="#bank/${q.week}">返回专题题库 </a></div>
    <section class="card question"><div class="spread"><b>专题 ${q.week}</b><span class="badge">${q.points} 分</span></div>
    ${question(q,draft)}<div class="actions"><small id="saved" style="margin-right:auto">${filled(draft)?'已恢复草稿':'提交后显示解析'}</small><button class="btn light" data-action="clear">清空</button><button class="btn" id="check" data-action="check">${icon('CheckCheck')}提交批改</button></div>
    <div id="verdict" aria-live="polite"></div></section>
    <div class="spread panel"><a class="textlink" href="#history">${icon('History')}作答记录</a>${next!==id?button('下一题','solve/'+next,'light'):button('全部题目','bank','light')}</div>`,q.week);
    current=q;
    attachInput(q,answer=>{
        local.set('draft'+id,answer);$('saved').textContent='已保存草稿';
        $('verdict').innerHTML='';
    });
}
function blind(){
    let covered=0;
    const rows=course.sets.map((ids,i)=>{
        const batch=i+1;
        const last=records.find(r=>r.batch===batch);
        const draft=local.get('batch'+batch);
        const count=draft?ids.filter(id=>complete(draft.answers[id])).length:0;
        if(last)covered+=ids.length;
        const pass=last?.rows.filter(r=>r.score===bank[r.id].points).length;
        const state=draft?'已填完 '+count+' / '+ids.length+' 题':last?'上次全对 '+pass+' / '+ids.length+' 题':'未开始';
        return `<div class="row">${tile(last?'CircleCheck':'FileCode2',last?'aqua':'')}<div class="desc"><strong>第 ${String(batch).padStart(2,'0')} 组</strong><small>${state}</small></div>
        ${last?'<a class="textlink" href="#record/'+last.uid+'">成绩单</a>':''}
        <button class="btn ${last&&!draft?'light':''}" data-batch="${batch}">${draft?'继续':last?'重练':'开始'} </button></div>`;
    }).join('');
    shell('blind','全题库盲练',heading('全题库盲练','每组 20 道混合题，11 组覆盖全部 220 道题，组间不重复。不限时，可保存退出，整组提交后查看批改。')+
        `<div class="note">13 天速练　·　前 11 天每天完成一组，交卷后订正。第 12 天做一次 <a class="textlink" href="#exam">120 分钟模拟考试</a>，第 13 天重做 <a class="textlink" href="#wrong">错题本</a>。</div><section class="card"><div class="pad"><div class="spread"><h2>已交卷 ${covered/20} / 11 组</h2><small>已覆盖 ${covered} / 220 题</small></div><p></p>${track(covered,course.bank.length)}</div>${rows}</section>`);
}
function startBatch(batch){
    const ids=course.sets[batch-1];
    session=local.get('batch'+batch)||{batch,uid:crypto.randomUUID(),ids,index:0,answers:{},flags:{}};
    saveExam();
    location.hash='testing';
}
function recordRow(r){
    const single=r.mode==='practice'?bank[r.rows[0].id]:null;
    const symbol=single?types[single.type][1]:'ClipboardList';
    const date=new Date(r.time).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});
    return `<a class="row" href="#record/${r.uid}">${tile(symbol,single?types[single.type][2]:'violet')}<div class="desc"><strong>${single?esc(single.title):r.batch?'全题库盲练 · 第 '+r.batch+' 组':'闭卷模拟考试'}</strong><small>${date}　·　${single?types[single.type][0]:r.rows.length+' 题'}</small></div><b>${gradeLabel(r)}</b></a>`;
}
function historyPage(){
    shell('history','作答记录',heading('作答记录','每次提交单独保存在本机。点击记录查看当时的答案和批改结果。')+
    `<section class="card">${records.map(recordRow).join('')||empty('还没有提交记录。试着完成第一道题吧。')}</section>`);
}
function priorities(record){
    const groups=new Map();
    record.rows.forEach((r,i)=>{
        const q=bank[r.id];
        if(r.pending||r.score===q.points)return;
        const item=groups.get(q.week)||{lost:0,week:q.week,count:0,first:i};
        item.lost+=q.points-r.score;
        item.count++;
        groups.set(q.week,item);
    });
    const order=Array.from(groups.values()).sort((a,b)=>b.lost-a.lost||b.count-a.count);
    if(!order.length&&pending(record))return '';
    if(!order.length)return '<div class="note">本次所有题目均已通过。</div>';
    const rows=order.slice(0,3).map(g=>`<a class="row" href="#record/${record.uid}/${g.first}"><div class="desc"><strong>专题 ${g.week}　${esc(topic(g.week).title)}</strong><small>${g.count} 题未得满分　·　先看「${esc(bank[record.rows[g.first].id].title)}」</small></div><b class="red">失 ${+g.lost.toFixed(1)} 分</b></a>`).join('');
    return `<section class="card panel"><div class="head"><h2>优先复习</h2><small>按本次失分从高到低排列，点击查看第一道错题。</small></div>${rows}</section>`;
}
function review(uid,index){
    const record=records.find(r=>r.uid===uid);
    if(!record)return historyPage();
    const retry=pending(record)?`<div class="note warn spread">有编程题尚未判分，当前显示暂计成绩。<button class="btn light" data-retry="${record.uid}">重新判题</button></div>`:'';
    const exam=record.mode!=='practice';
    const rows=record.rows;
    const answers=rows.map((r,i)=>{
        const q=bank[r.id];
        return `<a class="row" href="#record/${uid}/${i}"><span class="${r.score===q.points?'green':'red'}">${icon(r.score===q.points?'CircleCheck':'CircleX')}</span><div class="desc"><strong>${i+1}. ${esc(q.title)}</strong><small>专题 ${q.week} · ${types[q.type][0]}</small></div><b>${r.pending?'待判题':r.score+' / '+q.points}</b></a>`;
    }).join('');
    if(exam&&index===undefined){
        if(record.batch){
            const pass=rows.filter(r=>r.score===bank[r.id].points).length;
            shell('blind','盲练报告',heading('第 '+record.batch+' 组　'+gradeLabel(record)+' 分','完全答对 '+pass+' / '+rows.length+' 题。点开每道题查看作答与解析。')+
            `<div class="spread panel">${button('返回分组','blind','light')}${button('查看错题','wrong','light')}</div>${retry}${priorities(record)}<section class="card">${answers}</section>`);
            return;
        }
        const scoreFor=type=>rows.filter(r=>bank[r.id].type===type).reduce((s,r)=>s+r.score,0);
        const metrics='选择 '+scoreFor('choice')+'/60　·　填空 '+scoreFor('gap')+'/25　·　编程 '+(pending(record)?'待判题':scoreFor('java')+'/15');
        shell('history','模拟报告',heading('模拟成绩　'+gradeLabel(record),metrics)+`<div class="note">点击题目查看本次回答与解析。编程分数按通过测试的比例估算，填空按预设答案评分。</div>${retry}${priorities(record)}<section class="card">${answers}</section>`);
        return;
    }
    const r=rows[Number(index)||0]||rows[0],q=bank[r.id];
    shell('history','批改详情',`<div class="spread title"><h1>${esc(q.title)}</h1>${button(exam?'返回成绩单':'作答记录',exam?'record/'+uid:'history','light')}</div>${retry}<section class="card question">${question(q,r.answer,true)}${feedback(q,r)}<div class="actions">${button('重新练习','solve/'+q.id,'')}</div></section>`);
}
function intro(){
    shell('exam','模拟考试',`<section class="hero"><div class="kicker">JavaLab　/　Final Exam</div><h1>闭卷模拟考试</h1><div>120 分钟　·　33 道题　·　100 分</div></section>
    <section class="card intro" style="margin:22px 0;max-width:none"><h2>考试说明</h2><ul>
    <li>30 道单选题共 60 分，两道代码填空分别为 15 分、10 分，一道独立编程 15 分。</li>
    <li>按专题抽题，优先安排未练过的题目。所有题目采用英文题干，假设使用 Java 17 并已导入所需库。</li>
    <li>答题时隐藏资料、考点标签和运行结果。代码区为空白，交卷后统一批改。填空按预设答案评分，编程按通过的测试比例计分。</li>
    ${JavaEngine.native?'':'<li>首次批改编程题会下载约 35 MB 的 Java 运行组件，代码仅在浏览器中执行。</li>'}
    <li>开始后持续计时。刷新页面可继续，时间结束自动交卷。关闭页面后会在下次打开时补交。</li></ul>
    <button class="btn" data-action="start">开始考试 </button></section>`);
}
function randomOrder(list){
    const a=list.slice();
    for(let i=a.length-1;i>0;i--){
        const j=Math.floor(Math.random()*(i+1));
        [a[j],a[i]]=[a[i],a[j]];
    }
    return a;
}
function startExam(){
    const all=randomOrder(course.bank).sort((a,b)=>Number(!!latest[a.id])-Number(!!latest[b.id]));
    const chosen=[];
    const counts=[2,3,2,3,3,2,2,4,3,2,3,1];
    course.topics.forEach((t,i)=>chosen.push(...all.filter(q=>q.type==='choice'&&q.week===t.week).slice(0,counts[i])));
    const gaps=[15,10].map(points=>all.find(q=>q.type==='gap'&&q.points===points));
    const program=all.find(q=>q.type==='java');
    session={uid:crypto.randomUUID(),ids:[...randomOrder(chosen),...gaps,program].map(q=>q.id),deadline:Date.now()+7200000,index:0,answers:{},flags:{}};
    saveExam();
    location.hash='testing';
}
function saveExam(){
    if(session.batch)local.set('batch'+session.batch,session);
    local.set('exam',session);
}
function showTiles(){
    const {ids,answers,flags,index}=session;
    const count=ids.filter(id=>complete(answers[id])).length;
    $('map').innerHTML=`<div class="spread"><h3>${session.batch?'第 '+session.batch+' 组':'答题卡'}</h3><small>已答 ${count} / ${ids.length}</small></div>
    <div class="tiles">${ids.map((id,i)=>`<button data-index="${i}" class="${index===i?'current':complete(answers[id])?'filled':''}" style="${flags[id]?'box-shadow:inset 0 -3px #e89c27':''}" aria-label="第 ${i+1} 题">${i+1}</button>`).join('')}</div><small>浅蓝为已答，橙色下划线为标记。</small>`;
}
function testing(){
    const i=session.index,id=session.ids[i],q=bank[id];
    shell('exam','闭卷考试',`<div class="grid"><section class="card question">
    <div class="spread"><h2>第 ${i+1} 题　<small>${types[q.type][0]} · ${q.points} 分</small></h2><button class="textlink" data-action="flag">${icon('Flag')}${session.flags[id]?'取消标记':'标记'}</button></div>
    ${question(q,session.answers[id])}
    <div class="spread panel">${i?`<button class="btn light" data-index="${i-1}">上一题</button>`:'<span></span>'}
    ${i<session.ids.length-1?`<button class="btn" data-index="${i+1}">下一题 </button>`:'<button class="btn" data-action="finish">交卷</button>'}</div>
    </section><div class="card pad board" id="map"></div></div>`);
    showTiles();
    attachInput(q,value=>{session.answers[id]=value;saveExam();showTiles()});
    tick();
}
let blocked=false;
function tick(){
    if(!session||session.batch||!$('timer'))return;
    const left=Math.max(0,Math.ceil((session.deadline-Date.now())/1000));
    $('timer').textContent=[Math.floor(left/3600),Math.floor(left/60)%60,left%60].map(i=>String(i).padStart(2,'0')).join(':');
    if(left<=300)$('timer').className='red';
    if(!left&&!busy&&!blocked){
        $('confirm').close();
        submit(true);
    }
}
async function submit(exam){
    if(busy)return;
    const q=current;
    const value=exam?null:readAnswer(q);
    if(!exam&&!filled(value))return notify('请先填写答案。');
    const payload=exam?{...session,mode:session.batch?'blind':'exam'}:{uid:crypto.randomUUID(),mode:'practice',ids:[q.id],answers:{[q.id]:value}};
    busy=true;
    const inputs=document.querySelectorAll('#inputs input,#inputs textarea,main button,header button');
    inputs.forEach(el=>el.disabled=true);
    const check=$('check');
    if(check)check.textContent=q.type==='java'?'正在编译与测试…':'正在批改…';
    if(exam)notify('正在批改整张试卷…');
    try{
        const record=await markSubmission(payload,bank,progress);
        await attempts.save(record);
        $('notice').hidden=true;
        if(!records.find(r=>r.uid===record.uid)) records.unshift(record);
        refreshStats();
        if(exam){
            if(session.batch)local.set('batch'+session.batch,null);
            session=null;blocked=false;
            local.set('exam',null);
            $('notice').hidden=true;
            location.hash='record/'+record.uid;
        }else if(check.isConnected){
            local.set('draft'+q.id,null);
            $('verdict').innerHTML=feedback(q,record.rows[0]);
            $('verdict').scrollIntoView({behavior:'smooth',block:'nearest'});
            $('saved').textContent='已保存本次作答';
        }
    }catch(e){
        if(exam&&!session?.batch)blocked=true;
        notify('提交未完成，草稿已保留。请检查浏览器存储空间并重试。');
    }finally{
        busy=false;
        inputs.forEach(el=>{if(!session||session.batch||Date.now()<session.deadline||el.tagName==='BUTTON')el.disabled=false});
        if(check)check.textContent='再次批改';
    }
}
function route(){
    const [page,a,b]=location.hash.slice(1).split('/').map(part=>/^[a-zA-Z0-9-]*$/.test(part)?part:undefined);
    if(session){
        if(busy)return;
        if(page!=='testing')window.history.replaceState(null,'','#testing');
        return testing();
    }
    switch(page){
        case 'blind':return blind();
        case 'coverage':return coverage();
        case 'bank':return library(a,b);
        case 'wrong':return library('all',a,true);
        case 'solve':return practice(a);
        case 'exam':return intro();
        case 'record':return review(a,b);
        case 'history':return historyPage();
        case 'resources':return resources();
        case 'plan':return plan();
        default:return home();
    }
}
app.addEventListener('click',event=>{
    const item=event.target.closest('button,a,[data-action]');
    if(!item)return;
    if(item.tagName==='A')document.body.classList.remove('open');
    if(busy){event.preventDefault();return}
    if(item.dataset.retry&&!session){
        const record=records.find(r=>r.uid===item.dataset.retry);
        if(!record)return;
        busy=true;
        item.disabled=true;
        (async()=>{
            try{
                for(const r of record.rows.filter(r=>r.pending)){
                    const result=await scoreAnswer(bank[r.id],r.answer,progress);
                    Object.assign(r,{pending:false},result);
                }
                record.score=totalScore(record.rows);
                await attempts.save(record);
                refreshStats();
                $('notice').hidden=true;
            }catch{notify('未能保存成绩，请检查浏览器可用空间。')}
            finally{busy=false;route()}
        })();
        return;
    }
    if(item.dataset.batch&&!session)return startBatch(Number(item.dataset.batch));
    if(item.dataset.index!==undefined&&session){
        if(session.deadline<=Date.now())return tick();
        session.index=Number(item.dataset.index);saveExam();return testing();
    }
    switch(item.dataset.action){
        case 'menu':return document.body.classList.toggle('open');
        case 'check':return submit(false);
        case 'start':return startExam();
        case 'pause':{
            if(!session?.batch)return;
            saveExam();
            session=null;blocked=false;
            local.set('exam',null);
            location.hash='blind';
            return;
        }
        case 'flag':{
            const id=session.ids[session.index];
            session.flags[id]=!session.flags[id];saveExam();return testing();
        }
        case 'finish':{
            const n=session.ids.filter(id=>!complete(session.answers[id])).length;
            return confirmAction('确认交卷？',n?'还有 '+n+' 题尚未填完，未作答的部分按零分计算。':'提交后将生成成绩和逐题解析。','确认交卷',()=>submit(true));
        }
        case 'clear':return confirmAction('清空当前草稿？','此前提交的答案可在作答记录中查看。','清空',()=>{local.set('draft'+current.id,null);practice(current.id)});
    }
});
async function init(){
    if(location.protocol==='file:'){
        app.innerHTML=`<div class="card intro"><h1>JavaLab</h1><p>请通过 HTTP 服务打开本项目。可在项目目录使用下方命令，然后打开 http://127.0.0.1:8000/。</p><pre>python3 -m http.server 8000 --bind 127.0.0.1 --directory docs</pre><a class="btn" href="${repository}">项目说明</a></div>`;
        return;
    }
    try{
        [course,records]=await Promise.all([fetch('./app/data.json').then(r=>r.json()),attempts.all()]);
        course.bank.forEach(prepare);
        bank=Object.assign(Object.create(null),Object.fromEntries(course.bank.map(q=>[q.id,q])));
        refreshStats();
        session=local.get('exam');
        if(session&&records.some(r=>r.uid===session.uid)){
            if(session.batch)local.set('batch'+session.batch,null);
            session=null;local.set('exam',null)
        }
        window.addEventListener('hashchange',route);
        setInterval(tick,1000);
        route();
    }catch(e){
        app.innerHTML=`<div class="card intro"><h2>未能载入课程</h2><p>请检查网络连接后再试。</p><a class="btn" href="./">重新加载</a></div>`;
        console.error(e);
    }
}
init();
