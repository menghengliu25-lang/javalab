const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const path = require('node:path');
const load = name=>fs.readFileSync(path.join(__dirname,'../docs/app',name),'utf8');
const elements={},memory={};
const element=()=>({value:'',dataset:{},checked:false,addEventListener(){},querySelector(){return null},querySelectorAll(){return []},classList:{remove(){}}});
const document={body:element(),getElementById(id){return elements[id]??=element()},querySelectorAll(){return []}};
const context=vm.createContext({console,document,assert,localStorage:{getItem(k){return memory[k]},setItem(k,v){memory[k]=v}},
    window:{scrollTo(){}},location:{hash:'',origin:'https://example.org'},crypto:require('node:crypto'),data:JSON.parse(load('data.json')),extra:JSON.parse(load('training.json'))});
for(const name of ['icons','engine','history','training','assistant','ui'])
    vm.runInContext(load(name+'.js').replace(/init\(\);\s*$/,''),context,{filename:name+'.js'});
vm.runInContext(`(async()=>{
loadCourse(data,extra);
assert.equal(course.bank.length,600);
assert.equal(course.topics.length,12);
assert.equal(Object.keys(bank).length,600);
assert.equal(course.sets.length,30);
assert.equal(new Set(course.sets.flat()).size,600);
records=[];refreshStats();
home();assert(app.innerHTML.includes('樊振东'));resources();historyPage();plan();coverage();blind();lessons();insights();savedPage();coach();assert(app.innerHTML.includes('Qwen3-4B'));
assert.equal(course.skillCount,65);
assert((await JavaCoach.ask({question:'substring'})).message.includes('substring'));
intro(true);startExam(true,45);assert.equal(session.ids.length,3);assert.equal(session.minutes,45);session=null;intro();
assert(app.innerHTML.includes('120'));
for(const topic of course.topics)library(topic.week);
let tests=0;
for(const q of course.bank){
    assert(q.prompt.trim()&&q.title.trim());
    assert(/^[a-zA-Z0-9-]+$/.test(q.id));
    assert(q.week>=1&&q.week<=12);
    assert(q.points>0);
    location.hash='#solve/'+q.id; route();assert.equal(current.id,q.id);
    assert(!app.innerHTML.includes('undefined'));
    assert(!app.innerHTML.includes('参考答案'));
    if(q.type==='java'){
        assert.equal(JavaEngine.restriction(q,q.solution),'');
        tests+=q.tests.length;
        const simulated=q.tests.map((t,i)=>({type:'output',stream:'stdout',text:
            (t.expected.startsWith('!')?'ERROR'+i+'='+t.expected.slice(1):'RESULT'+i+'='+t.expected)+'\\n'}));
        assert.equal(JavaEngine.evaluate(q,simulated).score,q.points);
        continue;
    }
    if(q.type==='choice'){
        assert.equal(new Set(q.options).size,4);
        assert(Number.isInteger(q.correct)&&!!q.options[q.correct]&&!!q.why);
    }else{
        assert.equal(q.answers.length,q.type==='gap'?5:1);
        assert.equal(q.answers.length,q.reasons.length);
    }
    const value=q.type==='choice'?String(q.correct):q.answers.map(a=>a[0]);
    assert.equal((await scoreAnswer(q,value)).score,q.points);
    assert.equal((await scoreAnswer(q,q.size?Array(q.size).fill(''):'')).score,0);
}
assert.equal(tests,140);
for(let i=0;i<100;i++){
    startExam();
    assert.equal(session.ids.length,33);
    assert.equal(new Set(session.ids).size,33);
    assert.equal(session.ids.reduce((s,id)=>s+bank[id].points,0),100);
    assert.equal(new Set(session.ids.map(id=>bank[id].week)).size,12);
}
const checkView=()=>{
    testing();
    for(const text of ['<aside>','<nav>','参考答案','查看参考代码','开源与帮助','专题 ','AI 助教','樊振东','modelToggle','考点精讲'])
        assert(!app.innerHTML.includes(text),text);
};
for(let i=0;i<33;i++){session.index=i;checkView()}
session.answers[session.ids[0]]='3';
saveExam();
assert.equal(local.get('exam').answers[session.ids[0]],'3');
const mock=await markSubmission({...session,answers:{},mode:'exam'},bank,()=>{});
assert.equal(mock.score,0);
records.push(mock);
session=null;
review(mock.uid);
assert(app.innerHTML.includes('优先复习'));assert(app.innerHTML.includes('下一套'));
const mistaken=await markSubmission({uid:'repeated',mode:'practice',ids:['variant001'],answers:{variant001:String((bank.variant001.correct+1)%4)}},bank);
records.unshift(mistaken);refreshStats();
const lesson=(await request('learn',{uid:mistaken.uid,index:0})).lesson;
assert.equal(lesson.id,'variant001');
assert(lessonHTML(lesson,true).includes('考点讲解'));
assert(!lessonHTML(lesson,true).includes('undefined'));
const rules=await JavaCoach.ask({uid:mistaken.uid,index:0,question:''});
assert(rules.reference&&rules.message.includes(bank.variant001.why));
for(let i=0;i<30;i++){
    startBatch(i+1);
    assert.equal(session.ids.length,20);
    if(i<11)assert.equal(new Set(session.ids.map(id=>bank[id].type)).size,4);
    for(let j=0;j<20;j++){
        session.index=j;
        checkView();
        assert(!app.innerHTML.includes('id="timer"'));
    }
    saveExam();
    session=null;
    startBatch(i+1);
    assert.equal(session.index,19);
    const rec=await markSubmission({...session,mode:'blind'},bank,()=>{});
    session=null;
    records.push(rec);
    review(rec.uid);
    for(let i=0;i<20;i++)review(rec.uid,i);
}
refreshStats();home();historyPage();blind();
assert(app.innerHTML.includes('已覆盖 600 / 600 题'));
const pendingRecord=await markSubmission({uid:'sample',mode:'practice',ids:['rides'],answers:{rides:bank.rides.solution}},bank,()=>{});
assert(pending(pendingRecord));
records.unshift(pendingRecord);refreshStats();home();library();questionRow(bank.rides);review('sample');
assert(app.innerHTML.includes('重新判题'));
assert(!wrong(bank.rides));
console.log('OK: 600 questions, 30 blind sets, 100 mock draws, answers, reports and retry states.');
})()`,context).catch(error=>{console.error(error);process.exitCode=1});
