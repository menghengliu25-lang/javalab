// This module and the WebLLM runtime load only after the user opts in.
import {CreateMLCEngine,prebuiltAppConfig,deleteModelAllInfoInCache} from './vendor/webllm.js';

const pinned={
    '0.6-16':['8c14ce481d4c692769976ad52afea453a102df19','snd5f/8SQLqrpngre6Zxg0+GECK5KDyT/LS7fAbQNz0='],
    '0.6-32':['9b4f0b05b08c692ea86fe151ea878406ad22f428','YTxOjXlIzzVcAz6GGLeSXDHvNB/cbsOK77sQVAJLk/c='],
    '4-16':['a5c9fab855e3ccbdfed2e7e69683d75f30332161','Kvw5ntAdiuZBvqwFKFZ8jOIujJxyA7oIJ8ROE8Yr6Zw='],
    '4-32':['b7e4eb1ba80728187fb5df44055cc1a7c32310e0','9tjGx1tQrtEYnzZGw6OKBt8W/gX0JT1/UaO8+TavSFk=']
};
function configFor(size,bits){
    const id=`Qwen3-${size}B-q4f${bits}_1-MLC`;
    const entry=prebuiltAppConfig.model_list.find(x=>x.model_id===id);
    const [revision,hash]=pinned[size+'-'+bits];
    const model={...entry,model:entry.model+'/resolve/'+revision+'/',integrity:{model_lib:'sha256-'+hash}};
    return [id,{...prebuiltAppConfig,model_list:[model]}];
}

let engine;
self.onmessage=async ({data})=>{
    const {type,id,size}=data;
    try{
        if(type==='clear'){
            for(const bits of [16,32])await deleteModelAllInfoInCache(...configFor(size,bits));
            self.postMessage({type:'cleared'});
        }else if(type==='load'){
            const gpu=await navigator.gpu?.requestAdapter({powerPreference:'high-performance'});
            if(!gpu){
                self.postMessage({type:'failure',message:'没有检测到可用的 WebGPU 设备。考点卡、错题回练和换卷仍可使用。'});
                return;
            }
            const [name,appConfig]=configFor(size,gpu.features.has('shader-f16')?16:32);
            engine=await CreateMLCEngine(name,{appConfig,logLevel:'ERROR',
                initProgressCallback:({progress,text})=>self.postMessage({type:'progress',fraction:progress,text})});
            self.postMessage({type:'ready'});
        }else if(type==='ask'&&engine){
            const answer=await engine.chat.completions.create({messages:data.messages,temperature:0.15,
                max_tokens:420,extra_body:{enable_thinking:false},stream:false});
            const text=answer.choices[0].message.content||'';
            const cleaned=text.replace(/<think>[\s\S]*?<\/think>/gi,'').replace(/<think>[\s\S]*/i,'').replace(/^[\s\S]*?<\/think>/i,'').trim();
            self.postMessage({type:'answer',id,answer:cleaned.slice(0,1400)});
        }
    }catch{
        self.postMessage(type==='ask'?{type:'answer',id,answer:''}:{type:'failure',message:type==='clear'?'清理未完成，请检查浏览器存储权限。':''});
    }
};
