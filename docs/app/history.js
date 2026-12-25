'use strict';
// Answers are keyed by submission, so two tabs cannot overwrite each other's records.
const attempts = (() => {
    let db;
    function open(){
        return new Promise((resolve,reject)=>{
            const r=indexedDB.open('javalab-open-v1',1);
            r.onupgradeneeded=()=>r.result.createObjectStore('attempts',{keyPath:'uid'});
            r.onsuccess=()=>resolve(r.result);
            r.onerror=()=>reject(r.error);
        });
    }
    async function transaction(fn){
        const tx=db.transaction('attempts','readwrite');
        const result=fn(tx.objectStore('attempts'));
        return new Promise((resolve,reject)=>{
            tx.oncomplete=()=>resolve(result.result);
            tx.onabort=()=>reject(tx.error);
        });
    }
    async function all(){
        try{ db=await open();return (await transaction(store=>store.getAll())).sort((a,b)=>b.time-a.time); }
        catch{ db=null;return local.get('saved',[]); }
    }
    async function save(record){
        if(db)return transaction(store=>store.put(record));
        const list=local.get('saved',[]).filter(r=>r.uid!==record.uid);
        localStorage.setItem('javalab:1:saved',JSON.stringify([record,...list]));
    }
    return {all,save};
})();

function prepare(q){
    if(q.tests)q.examples=q.tests.slice(0,2);
    if(q.answers)q.size=q.answers.length;
    return q;
}

async function markSubmission(payload,bank,progress){
    const rows=[];
    for(const id of payload.ids){
        const q=bank[id],answer=payload.answers[id]??(q.size?Array(q.size).fill(''):'');
        rows.push({id,answer,flagged:!!payload.flags?.[id],seconds:Math.round(payload.seconds?.[id]||0),...await scoreAnswer(q,answer,progress)});
    }
    const {uid,mode,batch}=payload;
    return {uid,mode,batch,time:Date.now(),rows,score:totalScore(rows),
        total:rows.reduce((a,r)=>a+bank[r.id].points,0)};
}
const totalScore=rows=>Math.round(rows.reduce((a,r)=>a+r.score,0)*10)/10;
const pending=r=>r.rows.some(x=>x.pending);
const gradeLabel=r=>(pending(r)?'暂计 ':'')+r.score+' / '+r.total;
