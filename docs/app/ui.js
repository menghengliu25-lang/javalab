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
// All data and scoring stay in this browser, including when the optional worker is on.
function loadCourse(data,training){
    const extra=training.extra.map(q=>({...q,reserve:true}));
    const rounds=Array.from({length:19},()=>[]);
    extra.forEach((q,i)=>rounds[i%rounds.length].push(q.id));
    course={...data,bank:[...data.bank,...extra].map(prepare),sets:data.sets.concat(rounds),
        skills:training.skills,skillCount:training.skills.length};
    bank=Object.assign(Object.create(null),Object.fromEntries(course.bank.map(q=>[q.id,q])));
}
async function request(kind,body){
    if(kind==='submit'){
        const record=await markSubmission(body,bank,progress);
        await attempts.save(record);
        return record;
    }
    if(kind==='learn')return JavaTraining.learn(bank,course.skills,records,body.uid,body.index,prepared);
    if(kind==='ask')return JavaCoach.ask(body);
    throw Error('Unknown action');
}
const rallyQuotes=[
    ['我要战斗到最后一个球','新华社 · 巴黎奥运会','https://www.news.cn/sports/20240802/9bd30f71d44d4ffc9b1f51d9fdb4a5c8/c.html'],
    ['每一分都是积极应对','中国体育报 · 国家体育总局','https://www.sport.gov.cn/n20001280/n20744752/c21007493/content.html'],
    ['那个时候我也一直在想办法，没有放弃','中国体育报 · 国家体育总局','https://www.sport.gov.cn/n20001280/n20744752/c21007493/content.html']
];
function quotation(i){
    const [text,source,url]=rallyQuotes[i];
    return `<figure class="quote"><blockquote>“${text}”</blockquote><figcaption>樊振东　<a href="${url}" target="_blank" rel="noopener noreferrer" title="查看采访原文">${source} ${icon('ArrowUpRight',13)}</a></figcaption></figure>`;
}
function rally(record){
    const clean=record.score===record.total;
    const text=clean?'这一轮全对。换一套题，试试能否保持手感。':'选一道失分题，说清自己错在哪一步，再独立做一遍。';
    return `<section class="finishBanner"><div><span>东哥精神　/　赛后复盘</span>${quotation(clean?1:2)}<p>${pending(record)?'需要重新判题时，先保留作答，再继续复盘。':text}</p></div></section>`;
}
function lessons(week){
    const selected=topic(week);
    const cards=course.topics.filter(t=>!selected||t===selected).map(t=>{
        const items=course.skills.filter(skill=>skill.ids.some(id=>bank[id]?.week===t.week));
        return `<section class="card lessonStack panel"><div class="head spread"><h2>${pad(t.week)}　${esc(t.title)}</h2>${ribbon('进入专题','bank/'+t.week)}</div>
        ${items.map(s=>`<details><summary>${esc(s.name)} ${icon('ChevronDown',17)}</summary>
        <div class="explain"><p>${esc(s.rule)}</p>${pre(s.example)}<p class="note">${esc(s.trap)}</p>
        ${s.ids.map(id=>bank[id]).filter(q=>q.week===t.week).slice(0,3).map(questionRow).join('')}</div></details>`).join('')}</section>`;
    }).join('');
    shell('lessons','考点精讲',heading('考点精讲','按专题查看规则、例子和易错点。一个知识点可以出现在多个专题中。')+cards+(selected?button('查看全部专题','lessons','light'):''));
}

const button=(text,hash,style='')=>`<a href="#${hash}" class="btn ${style}">${text}</a>`;
const external=(url,label)=>`<a class="textlink" href="${esc(url)}" target="_blank" rel="noopener">${esc(label)} ${icon('ArrowUpRight',15)}</a>`;
const pre=text=>text?`<pre>${esc(text)}</pre>`:'';
const topic=w=>course.topics.find(t=>t.week===Number(w));
const done=q=>latest[q.id]?.score===q.points;
const wrong=q=>!!latest[q.id]&&!done(q)&&!latest[q.id].pending;
const totalDone=list=>list.filter(done).length;
const track=(a,b)=>`<div class="track"><i style="width:${b?a*100/b:0}%"></i></div>`;
const heading=(title,desc='')=>`<div class="title"><h1>${esc(title)}</h1>${desc?`<p>${esc(desc)}</p>`:''}</div>`;
const tile=(name,colour='')=>`<span class="round ${colour}">${icon(name,22)}</span>`;
function refreshStats(){
    prepared=JavaTraining.prepare(bank,course.skills,records);
    latest={};
    for(const record of records){
        for(const row of record.rows) latest[row.id]??=row;
    }
}
const mainNav=[
    ['home','首页','首页','LayoutDashboard'],['bank','练习中心','练习','BookOpen'],
    ['exam','模拟考试','模考','ClipboardList'],['wrong','错题本','错题','BookMarked'],['insights','学习分析','分析','ChartColumn'],['coach','AI 助教','助教','BrainCircuit']
];
const pad=n=>String(n).padStart(2,'0');
const starred=q=>local.get('star:'+q.id,false);
const hasDraft=q=>filled(local.get('draft'+q.id));
const stamp=ms=>new Date(ms).toLocaleDateString('zh-CN',{month:'numeric',day:'numeric'});
const duration=sec=>sec>=60?Math.floor(sec/60)+' 分 '+Math.floor(sec%60)+' 秒':Math.round(sec)+' 秒';
const action=(title,key,css='btn')=>`<button class="${css}" data-action="${key}">${title}</button>`;
const ribbon=(text,href)=>`<a class="textlink" href="#${href}">${text}</a>`;
const modeTitle=r=>r.mode==='written'?'40 分大题专项':r.mode==='retry'?'错题回练':r.batch?'盲练 · 第 '+pad(r.batch)+' 组':'闭卷模拟考试';
const starButton=q=>`<button class="saveItem ${starred(q)?'chosen':''}" data-star="${q.id}" aria-pressed="${starred(q)}">${icon('Bookmark',17)}${starred(q)?'已收藏':'收藏'}</button>`;
function shell(page,title,body,week){
    document.body.className=session?'exam':page==='home'?'dashboard':'';
    const logo=`<span class="mark">${icon('GraduationCap',26)}</span><span>Java<b>Lab</b></span>`;
    const wordmark=session?`<span class="brand">${logo}</span>`:`<a class="brand" href="#home">${logo}</a>`;
    let bar;
    if(session){
        bar=`<div class="account flex">${session.deadline?`<div class="flex">${icon('Clock')}<b id="timer"></b></div>`:action('保存退出','pause','textlink')}${action('交卷','finish')}</div>`;
    }else{
        const sections=mainNav.map(([key,name])=>`<a class="${key===page?'active':''}" href="#${key}">${name}</a>`).join('');
        bar=`<nav>${sections}</nav><div class="account flex"><a href="#saved" title="我的收藏" aria-label="我的收藏">${icon('Bookmark',19)}</a><a class="core" href="${repository}" target="_blank" rel="noreferrer">${icon('CodeXml',17)} GitHub</a><a class="avatar" href="#history" aria-label="作答记录">${icon('History',18)}</a></div>`;
    }
    const side=(key,name,symbol)=>`<a class="${page===key&&!week?'selected':''}" href="#${key}">${icon(symbol,17)}${name}</a>`;
    const links=course.topics.map(t=>{
        const complete=course.bank.filter(q=>q.week===t.week).every(done);
        return `<a href="#bank/${t.week}" class="weeklink ${week==t.week?'selected':''}"><span>${pad(t.week)}</span>${t.title}${complete?icon('CircleCheck',15):''}</a>`;
    }).join('');
    const aside=`<div class="shade" data-action="menu"></div><aside><h3>课程目录${action(icon('X',19),'menu','toggle')}</h3>
        ${side('home','课程概览','LayoutDashboard')}${side('blind','全题库盲练','ListChecks')}${side('plan','复习计划','CalendarDays')}
        ${side('lessons','考点精讲','BookOpenCheck')}${side('resources','开源与帮助','FolderOpen')}${side('history','作答记录','History')}
        <hr>${links}</aside>`;
    const bottom=`<div class="dock">${mainNav.map(([key,large,name,symbol])=>`<a class="${key===page?'on':''}" href="#${key}">${icon(symbol,20)}${name}</a>`).join('')}</div>`;
    app.innerHTML=`<header>${session?'':`<button class="toggle" data-action="menu" aria-label="打开课程目录">${icon('Menu',22)}</button>`}${wordmark}${bar}</header>
        ${session?'':aside}<main><div class="wrap">${session||page==='home'?'':`<div class="crumbs"><a href="#home">JavaLab</a> / ${esc(title)}</div>`}${body}</div></main>${session?'':bottom}`;
    document.title=title+' · JavaLab';
    window.scrollTo(0,0);
}
function summaryByWeek(pool=course.bank){
    return course.topics.map(t=>{
        const all=pool.filter(q=>q.week===t.week);
        const attempted=all.filter(q=>latest[q.id]);
        const lost=attempted.reduce((a,q)=>a+q.points-latest[q.id].score,0);
        const n=totalDone(attempted),bad=attempted.length-n;
        const first=all.find(wrong)||all.find(q=>!latest[q.id]);
        return {...t,all,attempted,n,bad,lost:+lost.toFixed(1),first};
    });
}
function coverage(){
    const rows=summaryByWeek().map(t=>`<div class="row chapter"><div class="desc"><strong>${pad(t.week)}　${t.title}</strong>
            <small>通过 ${t.n} / ${t.all.length}　·　待订正 ${t.bad}　·　未练 ${t.all.length-t.attempted.length}</small>${track(t.n,t.all.length)}</div>
            ${ribbon('题库','bank/'+t.week)}${ribbon('精讲','lessons/'+t.week)}
            ${t.first?button(t.bad?'订正':'练习','solve/'+t.first.id,'light'):'<span class="badge pass">已完成</span>'}</div>`).join('');
    shell('bank','知识点覆盖',heading('知识点覆盖','按每道题最近一次作答统计。基础题和变式题一起计入。')+`<div class="card">${rows}</div>`);
}
function home(){
    const all=course.bank,n=totalDone(all),bad=reviewedItems().filter(wrong).length,answered=all.filter(q=>latest[q.id]).length;
    const batches=course.sets.map((ids,i)=>({num:i+1,ids,submitted:records.some(r=>r.batch===i+1),draft:local.get('batch'+(i+1))}));
    const next=batches.find(g=>g.draft)||batches.find(g=>!g.submitted);
    const draft=next?.draft;
    const finished=batches.filter(g=>g.submitted).length;
    const last=bank[local.get('last')],resume=last&&hasDraft(last)?last:all.find(hasDraft);
    const recently=records.slice(0,3).map(recordRow).join('');
    const lead=next?`<button class="btn white" data-batch="${next.num}">${draft?'继续':'开始'}第 ${pad(next.num)} 组盲练</button>`:button('重温盲练','blind','white');
    const typesGrid=Object.entries(types).map(([key,[label,symbol,colour]])=>{
        const group=all.filter(q=>q.type===key);
        const count=totalDone(group);
        return `<a class="studyTile" href="#bank/all/${key}">${tile(symbol,colour)}<div><strong>${label}</strong><small>${count} / ${group.length} 通过</small></div>${icon('ChevronRight',16)}</a>`;
    }).join('');
    const needs=reviewedItems().filter(wrong);
    const quick=resume?`<a href="#solve/${resume.id}" class="row">${tile('PencilLine')}<div class="desc"><small>继续上次草稿</small><strong>${esc(resume.title)}</strong></div>${icon('ChevronRight')}</a>`:'';
    const left=steps().findIndex((d,i)=>!local.get('day'+i));
    const dayCount=steps().filter((d,i)=>local.get('day'+i)).length;
    const segment=batches.map(g=>`<i class="${g.submitted?'complete':g.draft?'started':''}"></i>`).join('');
    shell('home','课程概览',`<section class="rallyHero">
        <div class="heroCopy"><div class="rallyLabel"><span>JAVA 17</span>东哥精神　/　考前加油</div>
        <h1>Java Programming</h1>${quotation(0)}
        <div class="flex wrapline">${lead}${button('模拟考试','exam','glass')}${button('AI 助教','coach','glass')}</div></div></section>
        <section class="overview card">
        ${[['insights','学习进度',Math.round(n*100/all.length)+'%'],['bank','已通过',n],['wrong','待订正',bad],['unseen','未作答',all.length-answered]].map(([url,name,val],i)=>`<a href="#${url}" class="m${i}"><small>${name}</small><b>${val}</b></a>`).join('')}
        </section>
        <div class="grid homegrid"><div class="stack">
        <section><div class="spread headingrow"><h2>专项练习</h2>${ribbon('全部 '+all.length+' 题','bank')}</div><div class="tilegrid">${typesGrid}</div></section>
        <section><div class="spread headingrow"><h2>闭卷训练</h2>${ribbon('查看分组','blind')}</div>
        <div class="card">${quick}
        <a href="#blind" class="row">${tile('Layers','blue')}<div class="desc"><strong>全题库盲练</strong><small>基础 11 组 · 变式 19 组 · 每组 20 题</small><div class="segments">${segment}</div></div><span class="counter">${finished} / ${batches.length}</span>${icon('ChevronRight',16)}</a>
        <a class="row" href="#written">${tile('Braces','violet')}<div class="desc"><strong>40 分大题专项</strong><small>两道填空 · 一道编程 · 自选时长</small></div>${icon('ChevronRight',16)}</a>
        ${bad||local.get('retrySession')?`<a href="#wrong" class="row">${tile('RotateCcw','gold')}<div class="desc"><strong>错题回练</strong><small>${needs.length} 道待订正，整组提交后查看解析</small></div>${icon('ChevronRight',16)}</a>`:''}</div></section>
        <section><div class="spread headingrow"><h2>${recently?'最近作答':'重点训练'}</h2>${ribbon('作答记录','history')}</div><div class="card">${recently||['digitCount','product','missingRuns'].map(id=>questionRow(bank[id])).join('')}</div></section></div>
        <div class="stack">
        <section class="card pad helperPromo"><div class="flex">${tile('BrainCircuit','violet')}<div><h3>Java 学习助教</h3><small>65 个考点 · 可选 Qwen3 模型</small></div></div><p>从常错题开始，换个例子再练一次。</p>${button('打开助教','coach','light full')}</section>
        <section><div class="spread headingrow"><h2>复习计划</h2>${ribbon('全部计划','plan')}</div>
        <div class="card pad schedule"><div class="spread"><span class="eyebrow">${left<0?'已完成':'DAY '+pad(left+1)}</span><small>已完成 ${dayCount} / 13 天</small></div>
        <h3>${left<0?'已完成全部复习':esc(steps()[left].title)}</h3>${track(dayCount,13)}
        <a class="btn light full" href="#plan">查看当天任务</a></div></section>
        <section><div class="spread headingrow"><h2>学习工具</h2></div><div class="card tools">${[['coach','BrainCircuit','AI 助教与常错考点'],['coverage','Target','按专题查漏补缺'],['lessons','BookOpenCheck','考点精讲'],['resources','FolderOpen','开源与帮助'],['saved','Bookmark','收藏与笔记']].map(([k,symbol,title])=>`<a class="row" href="#${k}">${icon(symbol,18)}<div class="desc">${title}</div>${icon('ChevronRight',15)}</a>`).join('')}</div></section>
        </div></div>`);
}

function insights(){
    const all=reviewedItems(),seen=all.filter(q=>latest[q.id]),passed=totalDone(seen);
    const weeks=summaryByWeek(all).filter(t=>t.bad).sort((a,b)=>b.lost-a.lost||b.bad-a.bad);
    const rounds=records.filter(r=>r.mode==='exam'||r.mode==='written').slice(0,6);
    const rate=seen.length?Math.round(passed*100/seen.length)+'%':'—';
    const total=records.reduce((n,r)=>n+r.rows.length,0);
    const corrected=all.filter(q=>done(q)&&records.some(r=>r.rows.some(v=>v.id===q.id&&v.score<q.points))).length;
    const performance=Object.entries(types).map(([type,[title,sym,colour]])=>{
        const part=seen.filter(q=>q.type===type);
        const number=totalDone(part),sec=records.flatMap(r=>r.rows.filter(t=>bank[t.id].type===type&&t.seconds).map(t=>t.seconds));
        const avg=sec.length?'平均用时 '+duration(sec.reduce((s,v)=>s+v,0)/sec.length):'暂无用时';
        return `<a class="row" href="#bank/all/${type}">${tile(sym,colour)}<div class="desc"><strong>${title}</strong><small>${avg} · ${part.length-number} 题待改</small>${track(number,part.length)}</div><b>${part.length?number+' / '+part.length:'未练习'}</b></a>`;
    }).join('');
    const low=weeks.slice(0,3).map(t=>`<div class="row chapter"><div class="desc"><strong>${pad(t.week)}　${t.title}</strong><small>${t.bad} 题待订正 · 累计失 ${t.lost} 分</small></div>${ribbon('精讲','lessons/'+t.week)}${button('订正','solve/'+t.first.id,'light')}</div>`).join('');
    shell('insights','学习分析',heading('学习分析','含基础题和变式题，按每道题的最新提交统计。')+
        `<section class="card overview">${[['通过率',rate,'coverage'],['已练题目',seen.length,'bank'],['已订正',corrected,'history'],['作答次数',total,'history']].map(([s,n,url],i)=>`<a class="m${i}" href="#${url}"><small>${s}</small><b>${n}</b></a>`).join('')}</section>
        <div class="grid homegrid"><div class="stack">
        <section><div class="spread headingrow"><h2>优先复习</h2>${ribbon('错题本','wrong')}</div><div class="card">${low||empty(seen.length?'当前没有待订正题目，可以继续做未练题。':'完成一次盲练后，这里会列出失分最多的三个专题。') }<div class="pad">${weeks.length?action('开始错题回练','retry'):button('进入盲练','blind')}</div></div></section>
        <section><div class="spread headingrow"><h2>题型表现</h2>${ribbon('按专题查看','coverage')}</div><div class="card">${performance}</div></section></div>
        <div class="stack"><section><div class="spread headingrow"><h2>限时成绩</h2>${ribbon('全部记录','history')}</div><div class="card">
        ${rounds.map(r=>`<a class="row" href="#record/${r.uid}"><div class="desc"><strong>${modeTitle(r)}</strong><small>${stamp(r.time)}</small>${track(r.score,r.total)}</div><b>${gradeLabel(r)}</b></a>`).join('')||empty('完成大题专项或整卷模考后查看成绩。')}</div></section>
        <section><div class="spread headingrow"><h2>学习记录</h2></div><div class="card tools">
        <a class="row" href="#history">${icon('History')}作答记录</a><a class="row" href="#saved">${icon('Bookmark')}收藏与笔记</a><a class="row" href="#plan">${icon('CalendarDays')}13 天复习计划</a></div></section></div></div>`);
}
function savedPage(){
    const qs=allItems().filter(q=>starred(q)||local.get('memo:'+q.id,'').trim());
    queue=qs.map(q=>q.id);
    const cards=qs.map(q=>`<div class="memoItem">${questionRow(q)}<div class="memoBar">${starButton(q)}${latest[q.id]?ribbon('上次批改','record/'+lastRecord(q)):''}</div>
        <textarea rows="2" data-memo="${q.id}" aria-label="错因笔记" maxlength="2000">${esc(local.get('memo:'+q.id,''))}</textarea></div>`).join('');
    shell('saved','收藏与笔记',heading('收藏与笔记','在题目页收藏，或在批改后写笔记。内容会保存在当前浏览器里。')+`<div class="card">${cards||empty('暂时没有收藏或笔记。')}</div>`);
}
function lastRecord(q){
    const r=records.find(r=>r.rows.some(row=>row.id===q.id));
    return r.uid+'/'+r.rows.findIndex(row=>row.id===q.id);
}
function questionRow(q){
    const r=latest[q.id], [name,symbol,colour]=types[q.type];
    return `<a class="row" href="#solve/${q.id}">${tile(symbol,colour)}<div class="desc"><strong>${esc(q.title)} ${starred(q)?icon('Bookmark',14):''}</strong><small>${pad(q.week)} · ${q.reserve?'变式 · ':''}${name} · ${q.points} 分</small></div><span class="badge ${done(q)?'pass':r?'fail':''}">${hasDraft(q)?'有草稿':r?.pending?'待判题':r?done(q)?'已通过':'待订正':'未作答'}</span>${icon('ChevronRight',16)}</a>`;
}
const empty=text=>`<div class="pad"><p class="muted">${text}</p></div>`;
function library(w='all',type='all',errors=false,unseen=false){
    const section=topic(w);
    const list=(errors?reviewedItems():course.bank).filter(q=>(!section||q.week===section.week)&&(!errors||wrong(q))&&(!unseen||!latest[q.id]));
    const title=errors?'错题本':unseen?'未作答题目':section?'专题 '+w+' · '+section.title:'练习中心';
    const path=errors?'wrong/':unseen?'unseen/':'bank/'+w+'/';
    const options=course.topics.map(t=>`<option value="${t.week}" ${t===section?'selected':''}>专题 ${t.week} · ${t.title}</option>`).join('');
    const tabs=Object.keys(types).map(k=>`<a class="${type===k?'active':''}" href="#${path+k}">${types[k][0]} ${list.filter(q=>q.type===k).length}</a>`).join('');
    const retry=errors&&(list.length||local.get('retrySession'))?`<div class="noticeBox spread"><div><b>闭卷回练</b><p>每轮最多 10 题，优先重做多次失分的题。整组提交后看解析。</p></div>${action(local.get('retrySession')?'继续回练':'开始回练','retry')}</div>`:'';
    shell(errors?'wrong':'bank',title,`${errors?'<div class="coachLink">'+ribbon('查看反复出错的考点 '+icon('ArrowUpRight',15),'coach')+'</div>':''}${heading(title,errors?'按最后一次提交统计，重新答对后自动移出。':'选择题目独立作答，提交后查看分数、错因和参考解。')}${retry}
    <div class="filter flex">${errors||unseen?'':`<select aria-label="专题" id="weekpick"><option value="all">全部周次</option>${options}</select>`}
    <input type="search" placeholder="搜索题目、代码或知识点" id="search" aria-label="搜索题目">
    <select id="pool" aria-label="题库"><option value="any">全部题库</option><option value="base">基础 220 题</option><option value="reserve">变式 380 题</option></select>
    ${errors||unseen?'':'<select id="status" aria-label="状态"><option value="all">全部状态</option><option value="new">未作答</option><option value="pass">已通过</option><option value="wrong">待订正</option><option value="draft">有草稿</option><option value="star">已收藏</option></select>'}</div>
    <div class="tabs"><a class="${type==='all'?'active':''}" href="#${path}all">全部 ${list.length}</a>${tabs}</div>
    <div class="spread hits"><small id="hits"></small>${ribbon('收藏与笔记','saved')}</div>
    <section class="card" id="rows"></section>`,section?.week);
    function refresh(){
        const value=$('search').value.toLowerCase().trim();
        const status=$('status')?.value||'all',pool=$('pool').value;
        const rows=list.filter(q=>(type==='all'||q.type===type)&&
            [q.title,q.prompt,q.code,q.signature,topic(q.week).title].join(' ').toLowerCase().includes(value)&&
            (!pool||pool==='any'||(pool==='reserve'?q.reserve:!q.reserve))&&
            (status==='all'||(status==='pass'?done(q):status==='new'?!latest[q.id]:status==='draft'?hasDraft(q):status==='star'?starred(q):wrong(q))));
        queue=rows.map(q=>q.id);
        $('hits').textContent='当前 '+rows.length+' 题 · 已通过 '+totalDone(rows)+' 题';
        $('rows').innerHTML=rows.map(q=>errors?`<div class="errorRow">${questionRow(q)}<div class="errorTools">${ribbon('查看上次批改','record/'+lastRecord(q))}${ribbon('本专题精讲','lessons/'+q.week)}</div></div>`:questionRow(q)).join('')||empty(errors&&!list.length?'暂无待订正的题目。可以进入练习中心继续作答。':'没有匹配题目，试试调整筛选条件。');
    }
    if(!errors&&!unseen){
        $('weekpick').onchange=e=>location.hash='bank/'+e.target.value+'/'+type;
        $('status').onchange=refresh;
    }
    $('pool').onchange=refresh;
    $('search').oninput=refresh;
    refresh();
}

function resources(){
    shell('resources','开源与帮助',heading('开源与帮助')+`
    <section class="card about">
        <h2>JavaLab · 开源 Java 练习站</h2>
        <p>600 道英文练习，覆盖 12 个专题。题库、前端和本地判题服务随项目公开，欢迎提交题目、勘误和改进建议。</p>
        <div class="actions" style="justify-content:flex-start">
            <a class="btn" href="${repository}" target="_blank" rel="noreferrer">查看 GitHub 仓库</a>
            <a class="btn light" href="${repository}/archive/refs/heads/main.zip" rel="noreferrer">下载源码</a>
            <a class="textlink" href="${repository}/issues" target="_blank" rel="noreferrer">反馈问题</a>
        </div>
    </section>
    <section class="card about">
        <h2>怎样使用</h2>
        <p>选「全题库盲练」可以分 30 次做完全部题目。选「模拟考试」可以练习时间分配。只想做某类题目时，打开「练习中心」。</p>
        <h2>判题方式</h2>
        <p>选择题核对选项，短答题检查文本，填空题按预设写法和部分等价表达式计分。编程题在你的设备上编译并运行测试，按测试通过比例计分。自动检查可能遗漏等价写法或未测试的边界情况。</p>
        <p>${JavaEngine.native?'当前使用本机 JDK 判题。':'首次批改编程题会从 Ristretto 官方站点加载约 35 MB 的运行组件。建议使用新版桌面浏览器。网络中断时可从作答记录重新判题。'}</p>
        <h2>浏览器助教</h2>
        <p>不开模型也能查看规则、例子、标准解和同类题。模型由你选择启用，使用 WebLLM 在浏览器运行。下载会访问模型托管站点，不上传作答。AI 可能讲错，请以独立判题和代码验证为准。</p>
        <h2>给备考的你</h2><p>本站从樊振东公开采访中节选短句，鼓励大家专注下一题。引文旁附有原文链接。本站由学习者独立制作，与运动员本人及其团队无合作或代言关系。乒乓球插图为本项目原创。</p>
        <h2>数据和许可</h2>
        <p>记录和草稿只保存在当前浏览器，不会同步到其他设备。清除网站数据会删除进度。此站用于自学，题库包含参考答案，模拟考试只在作答界面隐藏答案。</p>
        <p>项目采用 <a class="textlink" href="${repository}/blob/main/LICENSE" target="_blank" rel="noreferrer">MIT 许可证</a>。图标来自 <a class="textlink" href="./app/lucide-license.txt">Lucide</a>。浏览器运行环境由 <a class="textlink" href="https://github.com/theseus-rs/ristretto" target="_blank" rel="noreferrer">Ristretto</a> 提供。浏览器模型运行库保留 <a class="textlink" href="./app/vendor/webllm-license.txt">WebLLM 许可</a>，模型权重与采访引文各自遵循原有许可或权利归属。</p>
    </section>`);
}
function steps(){
    return [...course.sets.slice(0,11).map((ids,i)=>({title:'完成第 '+(i+1)+' 组盲练',desc:'20 道混合练习，交卷后记录最容易丢分的两处。',n:i+1})),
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
        inputs=`<p class="muted">请写出完整方法或指定的嵌套类。已导入 java.util.*，无需外层类和 main 方法。请通过返回值作答，勿使用 System 输出。</p>${pre(q.signature)}
        ${pre(q.examples.map(t=>t.call+' → '+(t.expected===''?'""':t.expected)).join('\n'))}
        ${codeEditor(value,readonly)}`;
    }else{
        inputs=`<div class="${q.type==='gap'?'gaps':''}">${Array.from({length:q.size},(_,i)=>`<label>${q.type==='gap'?'①②③④⑤'[i]:''}<input class="mono" style="width:100%" type="text" maxlength="400" aria-label="第 ${i+1} 空" value="${esc(value?.[i])}" autocapitalize="off" spellcheck="false" autocomplete="off" autocorrect="off" ${lock}></label>`).join('')}</div>`;
    }
    return `<p class="prompt" lang="en">${esc(q.prompt)}</p>${gapCode(q,readonly)}<div id="inputs">${inputs}</div>`;
}
function gapCode(q,readonly){
    if(q.type!=='gap'||readonly)return pre(q.code);
    return `<pre class="gapCode">${esc(q.code).replace(/[①②③④⑤]/g,c=>`<button class="slot" type="button" data-gap="${'①②③④⑤'.indexOf(c)}" aria-label="定位空格 ${c}">${c}</button>`)}</pre>`;
}
function codeEditor(value,readonly){
    const text=String(value??'');
    const count=text.split('\n').length;
    const lines=Array.from({length:count},(_,i)=>i+1).join('\n');
    return `<div class="editor"><div class="editBar spread"><b>${icon('CodeXml',17)} &nbsp; Java 17</b>
    <div class="flex"><span id="position">${count} 行</span><button data-action="size" type="button" aria-label="调整代码字号">Aa</button>
    <button data-action="expand" type="button">展开</button></div></div>
    <div class="editorBody"><div class="lineNos" aria-hidden="true"><div id="gutter">${lines}</div></div>
    <textarea class="code" aria-label="Java 作答区" maxlength="14000" rows="13" wrap="off" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" ${readonly?'readonly':''}>${esc(text)}</textarea></div></div>`;
}
function syncEditor(){
    const area=$('inputs')?.querySelector('textarea');
    if(!area)return;
    const rows=area.value.split('\n').length;
    if($('gutter').dataset?.rows!==String(rows)){
        $('gutter').textContent=Array.from({length:rows},(_,i)=>i+1).join('\n');
        $('gutter').dataset.rows=rows;
    }
    const prefix=area.value.slice(0,area.selectionStart).split('\n');
    $('position').textContent='行 '+prefix.length+' · 列 '+(prefix[prefix.length-1].length+1);
    $('gutter').style.transform='translateY(-'+area.scrollTop+'px)';
}
function setupEditor(){
    const area=$('inputs')?.querySelector('textarea');
    if(!area)return;
    area.closest('.editor').style.setProperty('--code-size',local.get('font',15)+'px');
    for(const name of ['scroll','keyup','click','input','select'])area.addEventListener(name,syncEditor);
    syncEditor();
}
function attachInput(q,fn){
    $('inputs').oninput=()=>fn(readAnswer(q));
    if(q.type==='gap'){
        const nodes=document.querySelectorAll('[data-gap]');
        const inputs=$('inputs').querySelectorAll('input');
        inputs.forEach((el,i)=>{
            el.onfocus=()=>nodes.forEach(n=>n.classList.toggle('focused',+n.dataset.gap===i));
            el.onblur=()=>nodes.forEach(n=>n.classList.remove('focused'));
        });
    }
    const ta=$('inputs').querySelector('textarea');
    if(ta){
        setupEditor();
        ta.onkeydown=e=>{
            if(e.key==='Tab'&&!e.shiftKey){
                e.preventDefault();
                ta.setRangeText('    ',ta.selectionStart,ta.selectionEnd,'end');
                ta.dispatchEvent(new Event('input',{bubbles:true}));
            }
        };
    }
}
function notesFor(q){
    return `<div class="notesBox"><div class="spread"><strong>${icon('NotebookPen')}　错因笔记</strong>${starButton(q)}</div>
        <textarea rows="2" aria-label="本题笔记" data-memo="${q.id}" maxlength="2000" placeholder="记下这次漏掉的条件或易错点">${esc(local.get('memo:'+q.id,''))}</textarea>
        <div class="spread"><small>在本浏览器自动保存</small>${ribbon('查看本专题精讲','lessons/'+q.week)}</div></div>`;
}
function feedback(q,r){
    if(r.pending)return `<div class="feedback"><h2>待判题</h2><p>${esc(r.message)}</p>${ribbon('查看记录并重试','history')}</div>`;
    const passed=r.score===q.points;
    const checks=(r.checks||[]).map((c,i)=>`<div class="result ${c.ok?'pass':'fail'}"><b>${q.type==='gap'?'①②③④⑤'[i]+' ':''}${c.ok?'正确':'需订正'}　</b>${esc(c.reason)}${c.ok?'':`<code>你的答案　${esc(r.answer[i]||'（空白）')}</code>`}<code>参考答案　${esc(c.correct)}</code></div>`).join('');
    const show=t=>`<div class="result ${t.ok?'pass':'fail'}"><b>${t.ok?'通过':'未通过'}　</b><code>${esc(t.call)}</code>预期　${esc(t.expected||'""')}　　实际　${esc(t.actual||'""')}</div>`;
    const fails=(r.cases||[]).filter(c=>!c.ok),hits=(r.cases||[]).filter(c=>c.ok);
    const cases=fails.map(show).join('')+(hits.length?`<details><summary>已通过的测试 (${hits.length}) ${icon('ChevronDown')}</summary><div>${hits.map(show).join('')}</div></details>`:'');
    const sol=r.solution?(q.type==='java'?`<details><summary>查看参考代码 ${icon('ChevronDown')}</summary>${pre(r.solution)}</details>`:`<p>参考答案　<b>${esc(r.solution)}</b></p>`):'';
    return `<div class="feedback" tabindex="-1"><div class="spread"><h2 class="flex ${passed?'green':'red'}">${icon(passed?'CircleCheck':'CircleX')}${passed?'回答正确':'需要订正'}</h2><b>${r.score} / ${q.points} 分</b></div>
    ${r.message?`<p style="white-space:pre-wrap">${esc(r.message)}</p>`:''}${checks}${cases}${sol}
    ${q.type==='gap'?'<p class="muted">按预设答案及常见等价写法逐空计分。其他等价表达式可在作答记录中复核。</p>':''}
    ${notesFor(q)}</div>`;
}

function readAnswer(q){
    const box=$('inputs');
    if(q.type==='choice')return box.querySelector(':checked')?.value??'';
    if(q.type==='java')return box.querySelector('textarea').value;
    return Array.from(box.querySelectorAll('input'),e=>e.value);
}
const filled=a=>Array.isArray(a)?a.some(x=>x.trim()):!!a?.trim();
const complete=a=>Array.isArray(a)?a.every(x=>x.trim()):!!a?.trim();
let practiceStart=0;
function practice(id){
    const q=bank[id];
    if(!q)return home();
    local.set('last',id);
    if(!queue?.includes(id))queue=course.bank.filter(x=>x.type===q.type).map(x=>x.id);
    const next=queue[(queue.indexOf(id)+1)%queue.length];
    const draft=local.get('draft'+id);
    shell('bank',types[q.type][0],`<div class="spread title"><h1>${types[q.type][0]}</h1><a class="textlink" href="#bank/${q.week}">返回本专题题库 ${icon('ChevronRight')}</a></div>
    <section class="card question"><div class="spread"><b>专题 ${q.week}　<small>${q.reserve?'变式 · ':''}${q.points} 分</small></b>${starButton(q)}</div>
    ${question(q,draft)}<div class="actions"><small id="saved" style="margin-right:auto">${filled(draft)?'已恢复草稿':'提交后显示解析'}</small><button class="btn light" data-action="clear">清空</button><button class="btn" id="check" data-action="check">${icon('CheckCheck')}提交批改</button></div>
    <div id="verdict" aria-live="polite"></div></section>
    <div class="spread panel"><a class="textlink" href="#history">${icon('History')}作答记录</a>${next!==id?button('下一题','solve/'+next,'light','ArrowRight'):button('全部题目','bank','light')}</div>`,q.week);
    current=q;
    practiceStart=Date.now();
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
        return `<div class="row">${tile(last?'CircleCheck':'FileCode2',last?'aqua':'')}<div class="desc"><strong>第 ${pad(batch)} 组</strong><small>${state}</small></div>
        ${last?ribbon('成绩单','record/'+last.uid):''}
        <button class="btn ${last&&!draft?'light':''}" data-batch="${batch}">${draft?'继续':last?'重练':'开始'}</button></div>`;
    });
    shell('blind','全题库盲练',heading('全题库盲练','30 组覆盖全部 600 道题，组间不重复。每组 20 题，不限时，可保存退出。整组交卷后查看批改。')+
        `<section class="card pad"><div class="spread"><h2>已交卷 ${covered/20} / 30 组</h2><small>已覆盖 ${covered} / 600 题</small></div><p></p>${track(covered,course.bank.length)}</section>
        <h2 class="panel">基础练习 <small>11 组 · 220 题</small></h2><section class="card">${rows.slice(0,11).join('')}</section>
        <h2 class="panel">变式练习 <small>19 组 · 380 题</small></h2><section class="card">${rows.slice(11).join('')}</section>`);
}
function newRound(ids,minutes,extra={}){
    const timed=minutes?{deadline:Date.now()+minutes*60000,minutes}:{};
    return {uid:crypto.randomUUID(),ids,...timed,...extra,index:0,answers:{},flags:{},seconds:{}};
}
function enterRound(){
    saveExam();
    if(location.hash==='#testing')testing();
    else location.hash='testing';
}
function startBatch(batch){
    const ids=course.sets[batch-1];
    if(!ids)return;
    session=local.get('batch'+batch)||newRound(ids,0,{batch});
    enterRound();
}
function startRetry(){
    const tally={};
    for(const record of records)for(const r of record.rows){
        if(!r.pending&&r.score!==bank[r.id].points)tally[r.id]=(tally[r.id]||0)+1;
    }
    let programs=0;
    const list=randomOrder(reviewedItems().filter(wrong)).sort((a,b)=>tally[b.id]-tally[a.id]).filter(q=>q.type!=='java'||++programs<=2).slice(0,10);
    session=local.get('retrySession')||(list.length?newRound(list.map(q=>q.id),0,{retry:true}):null);
    if(!session)return notify('当前没有待订正的题目。');
    enterRound();
}
function intro(written=false){
    const title=written?'40 分大题专项':'闭卷模拟考试';
    shell('exam',title,`<section class="hero"><div class="kicker">JavaLab　/　${written?'Coding Practice':'Final Exam'}</div><h1>${title}</h1><div>${written?'3 道大题　·　40 分　·　自选时长':'120 分钟　·　33 道题　·　100 分'}</div></section>
    <section class="card intro" style="margin:22px 0;max-width:none">
    <div class="tabs"><a href="#exam" class="${written?'':'active'}">整卷模考</a><a href="#written" class="${written?'active':''}">大题专项</a></div>
    ${readyInfo(written)}<div class="matchQuote">${quotation(1)}</div><h2>${written?'专项说明':'考试说明'}</h2><ul>
    <li>${written?'':'30 道单选共 60 分。'}两道代码填空分别为 15 分、10 分，一道独立编程 15 分。</li>
    <li>交卷后自动换卷，同一模式前 14 套不重复题号。此后相邻两套不重题，优先复测薄弱考点。英文题干，使用 Java 17。</li>
    <li>考试期间没有提示。交卷后助教讲解常错题。填空按预设答案评分，编程按测试通过比例计分。</li>
    ${JavaEngine.native?'':'<li>首次批改编程题时会加载约 35 MB 的 Java 运行组件。代码只在本机执行。</li>'}
    <li>开始后持续计时，刷新可继续。到时自动交卷，关闭页面后在下次打开时补交。</li></ul>
    <div class="flex wrapline">${written?`<label for="limit">专项时长</label><select id="limit"><option value="45">45 分钟</option><option selected value="60">60 分钟</option><option value="75">75 分钟</option></select>`:''}
    ${action(written?'开始专项':'开始考试',written?'written':'start')}</div></section>`);
}
function startExam(written=false,minutes=60){
    const plan=prepared[written?'written':'exam'];
    if(!plan)return notify('试卷准备中，请稍后刷新。');
    session=newRound(plan.ids.slice(),written?minutes:120,{written});
    enterRound();
}
function saveExam(){
    if(session.batch)local.set('batch'+session.batch,session);
    if(session.retry)local.set('retrySession',session);
    local.set('exam',session);
}
let activeSince=0,activeKey='',activeUID='';
function countTime(){
    if(!activeSince)return;
    const now=Date.now();
    const lapse=(Math.min(now,session?.deadline||now)-activeSince)/1000;
    if(session&&activeUID===session.uid&&lapse>0){
        session.seconds??={};
        session.seconds[activeKey]=(session.seconds[activeKey]||0)+lapse;
        saveExam();
    }
    activeSince=0;
}
function trackTime(){
    countTime();
    if(!session||busy||document.hidden)return;
    activeSince=Date.now();
    activeKey=session.ids[session.index];
    activeUID=session.uid;
}
function showTiles(){
    const {ids,answers,flags,index}=session;
    const count=ids.filter(id=>complete(answers[id])).length;
    const n=ids.filter(id=>flags[id]).length;
    const remaining=ids.findIndex(id=>!complete(answers[id]));
    const marked=ids.map((_,i)=>(index+i+1)%ids.length).find(i=>flags[ids[i]]);
    $('map').innerHTML=`<div class="spread"><h3>${session.batch?'第 '+pad(session.batch)+' 组':session.retry?'错题回练':session.written?'大题专项':'答题卡'}</h3><small>已答 ${count} / ${ids.length}</small></div>
    ${track(count,ids.length)}
    <div class="tiles">${ids.map((id,i)=>`<button data-index="${i}" class="${index===i?'current':complete(answers[id])?'filled':''} ${flags[id]?'flagged':''}" aria-label="第 ${i+1} 题">${i+1}</button>`).join('')}</div>
    <div class="spread"><button class="textlink" data-index="${remaining}" ${remaining<0?'disabled':''}>未完成 ${ids.length-count}</button><button class="textlink" data-index="${marked??-1}" ${n?'':'disabled'}>${icon('Flag',15)}标记 ${n}</button></div>`;
}
function testing(){
    const i=session.index,id=session.ids[i],q=bank[id];
    shell('exam','闭卷考试',`<div class="grid examGrid"><section class="card question">
    <div class="spread"><h2>第 ${i+1} 题　<small>${types[q.type][0]} · ${q.points} 分</small></h2><button class="textlink" data-action="flag">${icon('Flag')}${session.flags[id]?'取消标记':'标记'}</button></div>
    ${question(q,session.answers[id])}
    <div class="spread pager">${i?`<button class="btn light" data-index="${i-1}">上一题</button>`:'<span></span>'}
    <small>${i+1} / ${session.ids.length}</small>
    ${i<session.ids.length-1?`<button class="btn" data-index="${i+1}">下一题</button>`:action('交卷','finish')}</div>
    </section><div class="card pad board" id="map"></div></div>`);
    showTiles();
    attachInput(q,value=>{
        if(session.deadline&&Date.now()>=session.deadline)return tick();
        session.answers[id]=value;saveExam();showTiles();
    });
    trackTime();
    tick();
}

function recordRow(r){
    const single=r.mode==='practice'?bank[r.rows[0].id]:null;
    const symbol=single?types[single.type][1]:'ClipboardList';
    const date=new Date(r.time).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});
    return `<a class="row" href="#record/${r.uid}">${tile(symbol,single?types[single.type][2]:'violet')}<div class="desc"><strong>${single?esc(single.title):modeTitle(r)}</strong><small>${date}　·　${single?types[single.type][0]:r.rows.length+' 题'}</small></div><b>${gradeLabel(r)}</b>${icon('ChevronRight',16)}</a>`;
}
function historyPage(){
    shell('history','作答记录',heading('作答记录','作答记录保存在当前浏览器。点击记录查看当时的答案和批改结果。')+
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
    const rows=order.slice(0,3).map(g=>`<a class="row" href="#record/${record.uid}/${g.first}"><div class="desc"><strong>W${g.week}　${esc(topic(g.week).title)}</strong><small>${g.count} 题未得满分　·　先看「${esc(bank[record.rows[g.first].id].title)}」</small></div><b class="red">失 ${+g.lost.toFixed(1)} 分</b>${icon('ChevronRight',16)}</a>`).join('');
    return `<section class="card panel"><div class="head"><h2>优先复习</h2><small>按本次失分从高到低排列，点击查看第一道错题。</small></div>${rows}</section>`;
}
function review(uid,index){
    const record=records.find(r=>r.uid===uid);
    if(!record)return historyPage();
    const retry=pending(record)?`<div class="note warn spread">有编程题尚未判分，暂计成绩不含待判题。<button class="btn light" data-retry="${record.uid}">重新判题</button></div>`:'';
    const exam=record.mode!=='practice';
    const rows=record.rows;
    const elapsed=rows.reduce((sum,row)=>sum+(row.seconds||0),0);
    if(exam&&index===undefined){
        const answers=rows.map((r,i)=>{
            const q=bank[r.id],pass=r.score===q.points;
            return `<a class="row" href="#record/${uid}/${i}"><span class="${r.pending?'':pass?'green':'red'}">${icon(r.pending?'Clock':pass?'CircleCheck':'CircleX')}</span><div class="desc"><strong>${i+1}. ${esc(q.title)}</strong><small>专题 ${q.week} · ${types[q.type][0]}${r.seconds?' · '+duration(r.seconds):''}${r.flagged?' · 已标记':''}</small></div><b>${r.pending?'待判题':r.score+' / '+q.points}</b>${icon('ChevronRight')}</a>`;
        }).join('');
        const scoreFor=type=>+rows.filter(r=>bank[r.id].type===type).reduce((s,r)=>s+r.score,0).toFixed(1);
        const metrics=(record.mode==='exam'?'选择 '+scoreFor('choice')+'/60　·　填空 '+scoreFor('gap')+'/25　·　编程 '+(pending(record)?'待判题':scoreFor('java')+'/15'):
            '完全答对 '+rows.filter(r=>r.score===bank[r.id].points).length+' / '+rows.length+' 题')+(elapsed?'　·　用时 '+duration(elapsed):'');
        const controls=record.batch?`<div class="spread panel">${button('返回分组','blind','light')}${button('查看错题','wrong','light')}</div>`:
            record.mode==='retry'?button('查看错题本','wrong','light'):readyInfo(record.mode==='written',true);
        shell(record.batch?'blind':'history','成绩报告',heading(modeTitle(record)+'　'+gradeLabel(record),metrics)+
            `${retry}${controls}${tutorArea()}${priorities(record)}${rally(record)}<section class="card">${answers}</section>`);
        loadLesson(record);
        return;
    }
    const r=rows[Number(index)||0]||rows[0],q=bank[r.id];
    shell('history','批改详情',`<div class="spread title"><h1>${esc(q.title)}</h1>${button(exam?'返回成绩单':'作答记录',exam?'record/'+uid:'history','light')}</div>${retry}<section class="card question">${r.seconds?`<small>页面用时 ${duration(r.seconds)}</small>`:''}${question(q,r.answer,true)}${feedback(q,r)}<div class="actions">${button('重新练习','solve/'+q.id)}</div></section>${r.pending?'':tutorArea()}`);
    if(!r.pending)loadLesson(record,rows.indexOf(r));
    if(q.type==='java')setupEditor();
}

function randomOrder(list){
    const a=list.slice();
    for(let i=a.length-1;i>0;i--){
        const j=Math.floor(Math.random()*(i+1));
        [a[j],a[i]]=[a[i],a[j]];
    }
    return a;
}

let blocked=false;
function tick(){
    if(!session?.deadline||!$('timer'))return;
    const left=Math.max(0,Math.ceil((session.deadline-Date.now())/1000));
    $('timer').textContent=[Math.floor(left/3600),Math.floor(left/60)%60,left%60].map(i=>String(i).padStart(2,'0')).join(':');
    if(left<=300)$('timer').className='red';
    if(!left)document.querySelectorAll('#inputs input,#inputs textarea').forEach(el=>el.disabled=true);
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
    if(exam)countTime();
    const payload=exam?{...session,mode:session.batch?'blind':session.retry?'retry':session.written?'written':'exam'}:
        {uid:crypto.randomUUID(),mode:'practice',ids:[q.id],answers:{[q.id]:value},seconds:{[q.id]:(Date.now()-practiceStart)/1000}};
    busy=true;
    const inputs=document.querySelectorAll('#inputs input,#inputs textarea,main button,header button');
    inputs.forEach(el=>el.disabled=true);
    const check=$('check');
    if(check)check.textContent=q.type==='java'?'正在编译与测试…':'正在批改…';
    if(exam)notify('正在批改整张试卷…');
    try{
        const record=await request('submit',payload);

        if(!records.find(r=>r.uid===record.uid)) records.unshift(record);
        refreshStats();
        if(exam){
            if(session.batch)local.set('batch'+session.batch,null);
            if(session.retry)local.set('retrySession',null);
            session=null;blocked=false;
            local.set('exam',null);
            $('notice').hidden=true;
            location.hash='record/'+record.uid;
        }else if(check.isConnected){
            local.set('draft'+q.id,null);
            $('verdict').innerHTML=feedback(q,record.rows[0])+(record.rows[0].pending?'':tutorArea());
            loadLesson(record,0);
            $('verdict').scrollIntoView({behavior:'smooth',block:'nearest'});
            $('saved').textContent='已保存本次作答';
        }
    }catch(e){
        if(exam&&session?.deadline&&Date.now()>=session.deadline){
            blocked=true;
            document.querySelectorAll('[data-action="finish"]').forEach(el=>el.textContent='重试交卷');
            setTimeout(()=>{if(session?.uid===payload.uid){blocked=false;tick()}},20000);
        }
        notify('提交未完成，草稿已保留。请检查浏览器存储后重新提交。');
    }finally{
        busy=false;
        inputs.forEach(el=>{if(!session?.deadline||Date.now()<session.deadline||el.tagName==='BUTTON')el.disabled=false});
        if(check)check.textContent='再次批改';
        if(session)trackTime();
    }
}
function route(){
    const [page,a,b]=location.hash.slice(1).split('/').map(k=>/^[a-zA-Z0-9_-]+$/.test(k)?k:undefined);
    if(session){
        if(busy)return;
        if(page!=='testing')window.history.replaceState(null,'','#testing');
        return testing();
    }
    switch(page){
        case 'written':return intro(true);
        case 'saved':return savedPage();
        case 'lessons':return lessons(a);
        case 'insights':return insights();
        case 'coach':return coach();
        case 'unseen':return library('all',a,false,true);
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
app.addEventListener('input',e=>{
    if(!session&&e.target.dataset.memo)local.set('memo:'+e.target.dataset.memo,e.target.value);
});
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
    if(item.dataset.star&&!session){
        const id=item.dataset.star;
        const val=!starred(bank[id]);
        local.set('star:'+id,val);
        document.querySelectorAll('[data-star]').forEach(el=>{if(el.dataset.star===id)el.outerHTML=starButton(bank[id])});
        if(location.hash==='#saved'&&!val&&!local.get('memo:'+id,''))savedPage();
        return notify(val?'已加入收藏与笔记':'已取消收藏');
    }
    if(item.dataset.gap!==undefined){
        const input=$('inputs').querySelectorAll('input')[Number(item.dataset.gap)];
        if(input)input.focus();
        return;
    }
    if(item.dataset.batch&&!session)return startBatch(Number(item.dataset.batch));
    if(item.dataset.index!==undefined&&session){
        if(session.deadline<=Date.now())return tick();
        const i=Number(item.dataset.index);
        if(!session.ids[i])return;
        countTime();
        session.index=i;saveExam();return testing();
    }
    switch(item.dataset.action){
        case 'expand':{
            const box=item.closest('.editor');
            item.textContent=box.classList.toggle('large')?'收起':'展开';
            syncEditor();return;
        }
        case 'size':{
            const size=local.get('font',15),value=size>=19?13:size+2;
            local.set('font',value);item.closest('.editor').style.setProperty('--code-size',value+'px');
            syncEditor();return;
        }
        case 'written':return startExam(true,Number($('limit').value));
        case 'retry':return startRetry();
        case 'menu':return document.body.classList.toggle('open');
        case 'check':return submit(false);
        case 'start':return startExam();
        case 'pause':{
            if(!session||session.deadline)return;
            const back=session.retry?'wrong':'blind';
            countTime();saveExam();
            session=null;blocked=false;
            local.set('exam',null);
            location.hash=back;
            return;
        }
        case 'flag':{
            const id=session.ids[session.index];
            session.flags[id]=!session.flags[id];saveExam();return testing();
        }
        case 'finish':{
            if(blocked&&session?.deadline&&Date.now()>=session.deadline)return submit(true);
            const n=session.ids.filter(id=>!complete(session.answers[id])).length;
            return confirmAction('确认交卷？',n?'还有 '+n+' 题尚未填完，未作答的部分按零分计算。':'提交后将生成成绩和逐题解析。','确认交卷',()=>submit(true));
        }
        case 'clear':return confirmAction('清空当前草稿？','此前提交的答案可在作答记录中查看。','清空',()=>{local.set('draft'+current.id,null);practice(current.id)});
    }
});

// Coaching is available on completed work only. A live exam has no tutor controls.
let prepared={};
const allItems=()=>course.bank;
const reviewedItems=()=>course.bank;
function readyInfo(written,report=false){
    const p=prepared[written?'written':'exam'];
    if(!p)return '';
    const detail=p.number===1?(written?'两道填空和一道编程':'单选覆盖 12 个专题'):'与上套重复 '+p.overlap+' 题';
    const fresh=p.number>1?'　·　'+p.new+' 题首次出现在'+(written?'专项':'整卷'):'';
    const start=written?button('选择时长','written','light'):action('开始下一套 '+icon('ArrowRight',16),'start');
    return `<div class="paperReady ${report?'report':''}">${tile('BookCopy')}<div class="desc"><b>第 ${pad(p.number)} 套已${p.number>1?'自动':''}备好</b>
      <small>${detail}${fresh}</small>${report&&p.focus?`<small>含 ${p.focus} 个薄弱考点，开始后计时</small>`:''}</div>${report?start:''}</div>`;
}
const tutorArea=()=>'<div id="tutorArea" class="panel"><small>正在整理错题…</small></div>';
const quickQuestions=['我最常错哪些知识点？请用一道小例子教我。','charAt(0) 和 substring(0, 1) 的返回值有什么区别？','递归里什么时候返回 0，什么时候返回 true？','为什么 7 / 2 赋给 double 后还是 3.0？'];
function dialogue(free=false){
    return `<div class="dialogue">
        <div class="answersAI" aria-live="polite"></div>
        ${free?`<div class="suggestions">${quickQuestions.map((v,i)=>!i&&!records.length?'':`<button class="suggest" data-suggestion="${i}">${esc(v)}${icon('ArrowUpRight',15)}</button>`).join('')}</div>`:''}
        <form class="askForm"><textarea aria-label="向 Java 助教提问" rows="2" maxlength="450" placeholder="${free?'输入 Java 问题，或粘贴一小段代码…':'继续追问这道题，例如「换个例子再讲一遍」'}" required></textarea>
        <button type="submit" class="btn">${icon('Send',16)}提问</button></form>
        <div class="aiHint">未启用模型时查阅考点卡。AI 讲解可能有误，请结合批改结果核对。</div>
        </div>`;
}
const inFlight=new Map();
function connectTutor(box,lesson,automatic=false){
    const form=box.querySelector('form'),feed=box.querySelector('.answersAI'),input=form.querySelector('textarea');
    const enable=active=>box.querySelectorAll('button,textarea').forEach(el=>el.disabled=!active);
    const fields=lesson?{uid:lesson.uid,index:lesson.index}:{};
    const cache=lesson&&JavaCoach.ready()?'coach:'+JavaCoach.model()+':'+lesson.uid+':'+lesson.index:'';
    let previous='',pending=false;
    function line(content,cls){
        const p=document.createElement('div');
        p.className=cls;p.textContent=content;feed.appendChild(p);return p;
    }
    async function send(text){
        if(pending||session||!box.isConnected)return;
        if(!text&&cache&&local.get(cache)){
            previous=local.get(cache);
            line(previous,'explain');return;
        }
        if(text){
            line(text,'asked');
            input.value='';
            const picks=box.querySelector('.suggestions');if(picks)picks.hidden=true;
        }
        const block=line('正在整理讲解…','thinking');
        pending=true;enable(false);
        try{
            let task=!text&&cache&&inFlight.get(cache);
            if(!task){
                task=request('ask',{...fields,question:text,previous});
                if(!text&&cache)inFlight.set(cache,task);
            }
            const result=await task;
            block.className=result.ready?'explain':'aiError';
            block.textContent=(result.reference?'考点卡 · ':'')+result.message;
            if(result.ready){
                previous=result.message;
                if(!text&&cache)local.set(cache,result.message);
            }else{
                if(text)input.value=text;
                const retry=document.createElement('button');retry.className='textlink';retry.textContent='重试';
                retry.onclick=()=>{block.remove();send(text)};block.appendChild(retry);
            }
        }catch(e){
            block.textContent='未能连接本机助教。可以先看考点卡或稍后重试。';block.className='aiError';
            if(text)input.value=text;
        }finally{
            if(!text&&cache)inFlight.delete(cache);
            pending=false;enable(true);
        }
    }
    form.onsubmit=e=>{e.preventDefault();const value=input.value.trim();if(value)send(value)};
    input.onkeydown=e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)&&!e.isComposing){e.preventDefault();form.requestSubmit()}};
    for(const btn of box.querySelectorAll('[data-suggestion]'))btn.onclick=()=>send(quickQuestions[Number(btn.dataset.suggestion)]);
    if(automatic)send('');
}
function skillLinks(list,limit){
    return list.slice(0,limit).map(t=>`<a href="#record/${t.uid}/${t.index}" class="row">
        <div class="desc"><strong>${esc(t.name)}</strong><small>${t.count} 次作答中错 ${t.errors} 次　·　${esc(bank[t.id].title)}</small></div>${icon('ChevronRight',16)}</a>`).join('');
}
function answerLabel(q,r){
    if(!filled(r.answer))return '未作答';
    if(q.type==='choice')return 'ABCD'[r.answer]+'. '+q.options[r.answer];
    if(r.checks)return r.checks.map((v,i)=>!v.ok?('①②③④⑤'[i]||'')+' '+(r.answer[i]||'空白'):'').filter(Boolean).join('　');
    return r.answer;
}
function lessonHTML(t,detail){
    const rec=records.find(r=>r.uid===t.uid);
    if(!rec)return '';
    const r=rec.rows[t.index],q=bank[t.id],correct=r.score===q.points;
    const badge=t.blank?'未作答':correct?'回答正确':t.exact?'这道题累计错 '+t.exact+' 次':'有空白项';
    const demo=t.drill&&bank[t.drill].type!=='choice'?button(t.unseen?'练一道新题':'同考点再练','solve/'+t.drill,'light'):'';
    return `<section class="card tutorCard"><div class="tutorTop">
        <div class="spread"><b class="flex">${icon('BrainCircuit',20)}AI 助教 · ${detail?'本题讲解':'先弄懂这一题'}</b>${ribbon('全部薄弱点','coach')}</div>
        <h2>${esc(t.name)}</h2><small>这个考点 ${t.count} 次作答中错 ${t.errors} 次　·　${badge}</small></div>
        <div class="tutorBody">
        ${detail?'':`<a class="focusQuestion" href="#record/${t.uid}/${t.index}"><span>第 ${t.index+1} 题　${esc(q.title)}</span>${icon('ChevronRight',17)}</a>
          <div class="yourAnswer">你的作答　<code>${esc(answerLabel(q,r).slice(0,210))}</code></div>`}
        <p>${esc(t.rule)}</p>
        <details class="example"><summary>${icon('CodeXml',17)}看一个例子 ${icon('ChevronDown',16)}</summary>${pre(t.example)}<p>${esc(t.trap)}</p></details>
        <div class="coachActions">${demo}${ribbon('本专题精讲','lessons/'+q.week)}${ribbon('重做原题','solve/'+q.id)}</div>
        <div class="explainTitle">${icon('BrainCircuit',18)} ${JavaCoach.ready()?'Qwen3 本机讲解':'考点讲解　'+ribbon('启用 AI','coach')}</div>
        ${dialogue()}${recallBox(t)}</div></section>`;
}
async function loadLesson(record,index){
    const area=$('tutorArea');
    if(!area?.isConnected||session)return;
    try{
        const d=await request('learn',{uid:record.uid,index});
        if(!area.isConnected||session)return;
        const t=d.lesson;
        if(!t&&pending(record)){area.innerHTML=empty('待判题不计入常错统计，完成判题后再查看。');return}
        if(!t){
            const full=record.score===record.total;
            area.innerHTML=`<div class="card row">${tile(full?'Trophy':'BookOpenCheck',full?'gold':'')}<div class="desc"><b>${full?'本次全部答对':'本次还有未填的答案'}</b><small>${full?'可以继续挑战下一套，或向助教提问。':'空白部分按规则扣分，单独统计。点开对应题目学习考点。'}</small></div>${ribbon('问助教','coach')}</div>`;
            return;
        }
        const others=index===undefined?d.top.slice(1):[];
        area.innerHTML=lessonHTML(t,index!==undefined)+(others.length?`<section class="card panel"><div class="head"><h3>本次还可以复习</h3></div>${skillLinks(others,2)}</section>`:'');
        const q=bank[t.id],r=record.rows[t.index];
        attachRecall(area,t,record);
        connectTutor(area.querySelector('.dialogue'),t,!t.blank&&r.score<q.points);
    }catch(e){if(area.isConnected)area.innerHTML='<small>考点卡暂时未能载入，仍可查看逐题批改。</small>'}
}
function coach(){
    shell('coach','AI 助教',`<section class="coachHero"><div class="spread"><div class="flex">${icon('BrainCircuit',24)}<b>JavaLab　/　JAVA</b></div><span class="modelBadge" id="modelBadge">考点讲解可用</span></div>
        <h1>Java 学习助教</h1><p>提一个问题，或从反复出错的考点开始。</p></section>
        <div class="coachGrid"><div class="stack">
            ${JavaCoach.panel()}<section class="card coachAsk"><div class="spread"><h2 id="askLabel">查考点、看例子</h2><small>Java 17</small></div>${dialogue(true)}</section>
            <section class="card"><div class="head spread"><h2>常错知识点</h2>${ribbon('错题本','wrong')}</div><div id="skillList"></div></section>
        </div><div class="stack">
        <section class="card pad coachTip"><span class="eyebrow">下一次模考</span><h3>第 ${pad(prepared.exam.number)} 套 · 100 分</h3><p>交卷后自动换卷。新卷会优先用不同题目复测薄弱点。</p>${button('进入模拟考试','exam','full')}</section>
        <section class="card pad coachTip"><span class="eyebrow">一分钟复习</span><h3>一个字母，两种类型</h3><p>${esc('设 String s = "Ab";')}</p>${pre("char c = s.charAt(0);      // 'A'\nString t = s.substring(0, 1); // \"A\"")}<p>先看接收方需要什么类型。Character.isUpperCase 可以接收 c，不能直接接收 t。</p>${ribbon('练习递归计数','solve/digitCount')}</section>
        </div></div>`);
    const badge=$('modelBadge'),list=$('skillList');
    if(!badge?.isConnected)return;
    connectTutor(document.querySelector('.coachAsk .dialogue'),null);
    JavaCoach.mount();
    request('learn',{}).then(d=>{
        list.innerHTML=d.top.length?`<p class="skillSummary">按累计答错次数排序，已订正的题会移出。空白题另计。</p>${skillLinks(d.top,d.top.length)}`:
            `<div class="noSkills">${tile('Target')}<div><strong>${d.errors?'已订正全部错题':'暂时没有待讲解的错题'}</strong><p>完成练习或交卷后，助教会从 ${course.skillCount} 个考点里找出你反复出错的地方。未答题不计入错次。</p>${ribbon('查看作答记录','history')}</div></div>`;
    }).catch(()=>list.innerHTML=empty('暂时无法载入作答记录。'));
}


function recallBox(t){
    const item=bank[t.drill];
    if(!item||item.type!=='choice')return '';
    return `<details class="recall"><summary>${icon('Target',18)}${t.unseen?'练一道新题':'同考点再练'} ${icon('ChevronDown',16)}</summary>
        <div><small>这道题单独记为练习，不影响原卷分数。选择后立即批改。</small>
        <p class="prompt" lang="en">${esc(item.prompt)}</p>${pre(item.code)}
        <div class="recallChoices">${item.options.map((text,i)=>`<button data-pick="${i}"><b>${'ABCD'[i]}</b>${esc(text)}</button>`).join('')}</div>
        <div class="recalled" aria-live="polite"></div></div></details>`;
}
function attachRecall(area,t,record){
    const block=area.querySelector('.recall');
    if(!block)return;
    const item=bank[t.drill],result=block.querySelector('.recalled'),picks=block.querySelectorAll('[data-pick]');
    const uid=crypto.randomUUID();
    let sending=false;
    const lock=v=>picks.forEach(btn=>btn.disabled=v);
    for(const btn of picks)btn.onclick=async()=>{
        if(busy||sending||session)return;
        const value=btn.dataset.pick;
        sending=true;lock(true);
        result.textContent='正在核对答案…';
        try{
            const r=await request('submit',{uid,mode:'practice',ids:[item.id],answers:{[item.id]:value}});
            if(!records.some(q=>q.uid===uid))records.unshift(r);

            refreshStats();
            if(!block.isConnected||session)return;
            const answer=r.rows[0],ok=answer.score===item.points;
            const currentPlan=document.querySelector('.paperReady.report');
            if(currentPlan)currentPlan.outerHTML=readyInfo(record.mode==='written',true);
            picks[Number(answer.answer)].classList.add(ok?'rightPick':'wrongPick');
            result.innerHTML=`<div class="result ${ok?'pass':'fail'}"><b>${ok?'答对了':'再看这一步'}</b>
               <p>${esc(answer.message)}</p>${ok?'':`<p>参考答案　${esc(answer.solution)}</p>`}
               ${ribbon('查看本次批改','record/'+uid)}</div>`;
        }catch{
            sending=false;lock(false);
            result.textContent='这次未能确认提交结果，请重试。';
        }
    };
}


async function init(){
    if(location.protocol==='file:'){
        app.innerHTML=`<div class="card intro"><h1>JavaLab</h1><p>请通过 HTTP 服务打开本项目。可在项目目录使用下方命令，然后打开 http://127.0.0.1:8000/。</p><pre>python3 -m http.server 8000 --bind 127.0.0.1 --directory docs</pre><a class="btn" href="${repository}">项目说明</a></div>`;
        return;
    }
    try{
        const read=async file=>{
            const response=await fetch('./app/'+file);
            if(!response.ok)throw Error(file);
            return response.json();
        };
        const [data,training,history]=await Promise.all([read('data.json'),read('training.json'),attempts.all()]);
        loadCourse(data,training);
        records=history;
        refreshStats();
        session=local.get('exam');
        if(session&&records.some(r=>r.uid===session.uid)){
            if(session.batch)local.set('batch'+session.batch,null);
            if(session.retry)local.set('retrySession',null);
            session=null;local.set('exam',null)
        }
        document.addEventListener('visibilitychange',()=>{if(session){trackTime();tick()}});
        window.addEventListener('pagehide',countTime);
        window.addEventListener('hashchange',route);
        setInterval(tick,1000);
        route();
    }catch(e){
        app.innerHTML=`<div class="card intro"><h2>未能载入课程</h2><p>请检查网络连接后刷新。</p><a class="btn" href="./">重新加载</a></div>`;
        console.error(e);
    }
}
init();
