'use strict';
// All scoring runs on the learner's device. Never evaluate submission text as JS.
const JavaEngine = (() => {
    const native = location.origin === 'http://127.0.0.1:18765';
    const host = 'https://theseus-rs.github.io/ristretto/';
    const files =
{
  "runner.conditional-suspending-1-i32-to-i32.wasm": [
    "runtime/84e0e4b98fc97c74-runner.conditional-suspending-1-i32-to-i32.wasm",
    "84e0e4b98fc97c749ba967a311969f7f7c9e6025e1aa3815fd80493ecd5a9918"
  ],
  "runner.conditional-suspending-2-i32-to-i32.wasm": [
    "runtime/0c0a2eaa48930cc7-runner.conditional-suspending-2-i32-to-i32.wasm",
    "0c0a2eaa48930cc76dc81b93f481fa90594bd5ca153feaf8a712504dc346fbb0"
  ],
  "runner.core.wasm": [
    "runtime/e5f238c89301ae93-runner.core.wasm",
    "e5f238c89301ae9383ab2218dbac295d0f635b696f3785c3fccb57cf01573475"
  ],
  "runner.core2.wasm": [
    "runtime/5d448c2685120375-runner.core2.wasm",
    "5d448c268512037517a2bcdfedce7d6fcb33c5296a88fe4f3316054c995efa98"
  ],
  "runner.core3.wasm": [
    "runtime/8040a4bd15752bb8-runner.core3.wasm",
    "8040a4bd15752bb847d490874c106093d37784fb66ef6561269baadb8b29421f"
  ],
  "runner.stack-pointer.wasm": [
    "runtime/c7d1bfad876d6cac-runner.stack-pointer.wasm",
    "c7d1bfad876d6cacf1ca831912d7b655d08559cceb7edb82c60b0a347ad2aede"
  ],
  "jdk.zip": [
    "runtime/80910459e288969a-jdk-17.zip",
    "80910459e288969a3e1c8b82e354c5ef83e68622bcfc980a3ca32513b119b35a"
  ],
  "runner.js": [
    "assets/runner.worker-CNuHccLn.js",
    "018f0d591218563624c55bf8e6074bd37cef11dd92f82acdef09c0c0237489f9"
  ]
};
    let vm;
    const digest = async bytes => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),
        n => n.toString(16).padStart(2,'0')).join('');

    async function loadAsset(name) {
        const [file,hash]=files[name], url=host+file;
        let cache;
        try { cache=await caches.open('javalab-ristretto-1'); } catch {}
        const cached=await cache?.match(url).catch(()=>null);
        const config={credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(210000)};
        // Parallel ranges keep large first loads responsive on slower connections.
        const length={'jdk.zip':13055371,'runner.core.wasm':23042984}[name];
        let response=cached;
        if(!response && length){
            const pieces=4,step=Math.ceil(length/pieces);
            try{
                const buffers=await Promise.all(Array.from({length:pieces},async(_,i)=>{
                    const start=step*i,end=Math.min(length-1,start+step-1);
                    const part=await fetch(url,{...config,headers:{Range:'bytes='+start+'-'+end}});
                    if(part.status!==206)throw Error('Range unavailable');
                    const data=await part.arrayBuffer();
                    if(data.byteLength!==end-start+1)throw Error('Range incomplete');
                    return data;
                }));
                response=new Response(new Blob(buffers));
            }catch{ /* Some CDNs serve only complete files. */ }
        }
        response??=await fetch(url,config);
        if(!response.ok)throw Error('Java 组件暂时无法下载。');
        const bytes=new Uint8Array(await response.arrayBuffer());
        if(await digest(bytes)!==hash){
            await cache?.delete(url);
            throw Error('Java 组件校验失败。');
        }
        if(!cached && cache)await cache.put(url,new Response(bytes)).catch(()=>{});
        return [name,bytes];
    }
    async function preload(){
        const entries=await Promise.all(Object.keys(files).map(loadAsset));
        const worker=entries.find(([k])=>k==='runner.js')[1];
        return {worker,assets:entries.filter(([k])=>k!=='runner.js')};
    }

    function source(q,code) {
        const type=q.id==='Ticket'?'int':q.signature.slice(0,q.signature.indexOf('(')).replace(/^public static /,'').replace(/ \w+$/,'');
        const blocks=q.tests.map(({call},i)=>`try {
            ${type} value = ${call};
            System.out.println("RESULT${i}=" + String.valueOf(value));
        } catch (Throwable t) {
            System.out.println("ERROR${i}=" + t.getClass().getSimpleName());
        }`);
        return 'import java.util.*;\npublic class Main {\n'+code+
            '\npublic static void main(String[] args){\n'+blocks.join('\n')+'\n}\n}';
    }

    function restriction(q,code) {
        const bare=code.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g,' ');
        if(code.length>14000||code.includes('\\u')||/\b(System|Runtime|import|package|native|ProcessBuilder|Thread|ClassLoader|reflect|nio|net|io|Process|Unsafe|javafx|javax|jdk|sun|concurrent)\b/.test(bare))
            return '请只提交方法或题目指定的类。不要写 import、系统调用或输出语句。';
        if(q.recursive){
            if(/\b(for|while|do|stream|parallelStream|forEach|IntStream|Stream)\b/.test(bare))
                return '题目要求递归，不能使用循环或流。';
            const methods=[...bare.matchAll(/\bstatic\s+(?:final\s+)?[\w<>[\], ]+?\s+(\w+)\s*\([^(){};]*\)\s*\{/g)];
            if(q.helper && methods.length<2)return '需要单独定义递归辅助方法。';
            if(!methods.some((m,i)=>new RegExp('\\b'+m[1]+'\\s*\\(').test(bare.slice(m.index+m[0].length,methods[i+1]?.index))))
                return '未检测到递归调用。';
        }
        if(['foldsFlat','countLeaps','expandMarks','splitLabel'].includes(q.id)&&/\b(matches|replaceAll|replaceFirst|Pattern|Matcher|regex)\b/.test(bare))return '本题限制使用正则表达式。';
        if(q.id==='splitLabel'&&/\b(StringBuilder|StringBuffer|append)\b/.test(bare))return '请按题意使用 String 方法。';
        return '';
    }

    function evaluate(q,events) {
        const output=events.filter(e=>e.type==='output'&&e.stream==='stdout').map(e=>e.text).join('');
        const rows=output.split(/\r?\n/);
        const failure=events.find(e=>e.type==='error');
        const diagnostic=events.filter(e=>e.type==='diagnostic'||e.stream==='stderr').map(e=>e.text||e.message||e.diagnostic?.message).join('\n');
        if(failure||!rows.some(s=>/^(RESULT|ERROR)\d+=/.test(s))){
            const message=[diagnostic,failure?.message].filter(Boolean).join('\n').replace(/\x1b\[[\d;]*m/g,'').slice(0,850);
            if(!events.some(e=>e.phase==='compiling')&&!events.some(e=>e.type==='compiled'))throw Error('运行组件加载失败。');
            if(failure?.fatal&&!diagnostic)throw Error('运行组件中断。');
            return {score:0,message:'请检查方法名、参数、返回类型与语法。编译器行号包含开头的两行包装代码。\n'+message};
        }
        const cases=q.tests.map((t,i)=>{
            const error=rows.find(s=>s.startsWith('ERROR'+i+'='));
            const row=error||rows.find(s=>s.startsWith('RESULT'+i+'='));
            const actual=row?(error?'!':'')+row.slice(row.indexOf('=')+1):'（无返回值）';
            return {...t,actual:actual.slice(0,360),ok:actual===t.expected};
        });
        const n=cases.filter(t=>t.ok).length;
        return {score:Math.round(q.points*n*10/cases.length)/10,cases,
            message:n+' / '+cases.length+' 个测试通过。'+(n===cases.length?'':'请对照未通过用例的输入、预期和实际结果。')};
    }

    async function run(q,code,report){
        if(native){
            const result=await fetch('/api/java',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:q.id,code})});
            if(!result.ok)throw Error('本机服务暂时不可用。');
            return result.json();
        }
        const reason=restriction(q,code);
        if(reason)return {score:0,message:reason};
        report('加载 Java 17 环境，首次约 35 MB，完成后会缓存…');
        vm??=preload().catch(e=>{vm=null;throw e});
        const {worker,assets}=await vm;
        report('正在编译并运行测试…');
        const url=URL.createObjectURL(new Blob([worker],{type:'text/javascript'}));
        let runner,timeout;
        try{
            runner=new Worker(url,{type:'module'});
            const events=await new Promise((resolve,reject)=>{
                const logs=[];
                timeout=setTimeout(()=>reject(Error('运行超时，检查循环或递归终止条件后再试。')),30000);
                runner.onerror=()=>reject(Error('当前浏览器无法启动 Java 运行环境。'));
                runner.onmessageerror=()=>reject(Error('无法读取运行结果。'));
                runner.onmessage=({data})=>{
                    if(data.type==='worker-ready'){
                        runner.postMessage({assets,request:{id:1,action:'run',language:'java',javaVersion:17,
                            compiler:'ristretto',className:'Main',source:source(q,code)}});
                        return;
                    }
                    logs.push(data);
                    if(data.type==='done'||data.type==='error')resolve(logs);
                };
            });
            return evaluate(q,events);
        }finally{
            clearTimeout(timeout);
            runner?.terminate();
            URL.revokeObjectURL(url);
        }
    }
    return {run,native,source,restriction,evaluate};
})();

const scoreAnswer=async(q,value,report=()=>{})=>{
    const points=q.points;
    if(q.type==='choice')return {score:value===String(q.correct)?points:0,message:q.why,
        solution:'ABCD'[q.correct]+'. '+q.options[q.correct]};
    if(q.type==='java'){
        try{
            const result=value.trim()?await JavaEngine.run(q,value,report):{score:0,message:'未作答。'};
            return {...result,solution:q.solution};
        }catch{
            return {pending:true,score:0,solution:q.solution,message:'Java 判题暂未完成。可能是网络、浏览器兼容性或运行超时。答案已保留，可从作答记录重试，或下载源码使用 macOS 本地版。'};
        }
    }
    // Keep whitespace inside literals and between identifiers.
    const tokenize=s=>JSON.stringify(s.match(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[\w$]+|==|!=|>=|<=|\+\+|--|\+=|-=|&&|\|\||\S/g));
    const checks=q.answers.map((choices,i)=>{
        const text=(value[i]||'').trim();
        const ok=choices.includes(text)||(q.type==='gap'&&choices.some(s=>tokenize(s)===tokenize(text)));
        return {ok,reason:q.reasons[i],correct:choices[0]};
    });
    return {score:points*checks.filter(c=>c.ok).length/checks.length,checks};
};
