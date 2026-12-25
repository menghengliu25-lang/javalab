'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');

(async()=>{
    const root=path.join(__dirname,'../docs/app');
    const {prebuiltAppConfig,isValidSRI}=await import('../docs/app/vendor/webllm.js');
    const src=fs.readFileSync(path.join(root,'model-worker.js'),'utf8').replace(/^import .*$/m,'');
    const events=[],cleared=[];
    const self={postMessage:data=>events.push(data)};
    let fp16=true;
    const navigator={gpu:{requestAdapter:async()=>({features:new Set(fp16?['shader-f16']:[])})}};
    const deleteModelAllInfoInCache=async id=>cleared.push(id);
    const CreateMLCEngine=async (id,opts)=>{
        const model=opts.appConfig.model_list[0];
        assert.equal(model.model_id,id);
        assert.match(id,fp16?/q4f16_1/:/q4f32_1/);
        assert.match(model.model,/^https:\/\/huggingface\.co\/mlc-ai\/Qwen3-.*\/resolve\/[a-f0-9]{40}\/$/);
        assert(isValidSRI(model.integrity.model_lib));
        opts.initProgressCallback({progress:0.5,text:'test'});
        return {chat:{completions:{create:async request=>{
            assert.equal(request.extra_body.enable_thinking,false);
            return {choices:[{message:{content:'<think>test</think>OK'}}]};
        }}}};
    };
    vm.runInNewContext(src,{self,prebuiltAppConfig,CreateMLCEngine,deleteModelAllInfoInCache,navigator});
    for(const size of ['0.6','4']){
        for(fp16 of [true,false]){
            await self.onmessage({data:{type:'load',size}});
            assert.equal(events.at(-1).type,'ready');
            assert.equal(events.at(-2).fraction,0.5);
            await self.onmessage({data:{type:'ask',id:9,messages:[]}});
            assert.equal(events.at(-1).answer,'OK');
        }
        await self.onmessage({data:{type:'clear',size}});
        assert.equal(events.at(-1).type,'cleared');
    }
    assert.equal(new Set(cleared).size,4);
    navigator.gpu=null;
    await self.onmessage({data:{type:'load',size:'0.6'}});
    assert.equal(events.at(-1).type,'failure');
    console.log('OK: WebLLM model definitions and simulated worker events. No weight download or GPU required.');
})().catch(e=>{console.error(e);process.exitCode=1});
