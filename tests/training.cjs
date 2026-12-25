'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const load = filename => JSON.parse(fs.readFileSync(filename, 'utf8'));
const here = filename => path.join(__dirname, '../docs/app',filename);
const training = vm.runInNewContext(fs.readFileSync(here('training.js'), 'utf8') + '\nJavaTraining;');
const course = load(here('data.json'));
const quota = [2, 3, 2, 3, 3, 2, 2, 4, 3, 2, 3, 1];

// A minimum-sized fixture checks that even the final unused questions form a valid paper.
function minimumBank() {
    const questions = [...course.bank];
    function extend(pool, threshold) {
        for (let i = pool.length; i < threshold; i++) {
            questions.push({...pool[i % pool.length], id:'fixture' + questions.length});
        }
    }
    quota.forEach((n, i) => extend(questions.filter(q => q.type === 'choice' && q.week === i + 1), 14 * n));
    for (const points of [10, 15]) extend(questions.filter(q => q.type === 'gap' && q.points === points), 14);
    const groups = new Map();
    for (const q of questions) {
        const name = q.type + '-' + q.week + '-' + (q.id.length % 2);
        if (!groups.has(name)) groups.set(name, {name, rule:'r', example:'e', trap:'t', ids:[]});
        groups.get(name).ids.push(q.id);
    }
    return {extra:questions.slice(course.bank.length), skills:[...groups.values()]};
}

function run(label, {skills,extra}) {
    const questions = [...course.bank, ...extra];
    const bank = Object.fromEntries(questions.map(q => [q.id,q]));
    assert.equal(Object.keys(bank).length, questions.length);
    assert.deepEqual(skills.flatMap(s => s.ids).sort(), Object.keys(bank).sort());
    assert.equal(new Set(skills.map(s=>s.name)).size, skills.length);
    const history = [];
    const modes = ['exam','written'];
    const first = {exam:new Set(), written:new Set()};
    const prior = {exam:new Set(), written:new Set()};
    const papers = {exam:new Set(), written:new Set()};

    for (let round = 1; round <= 50; round++) {
        for (const mode of modes) {
            const p = training.prepare(bank,skills,history)[mode];
            assert.deepEqual(p,training.prepare(bank,skills,history)[mode]);
            const points = mode === 'exam' ? 100 : 40;
            const expectedCount = mode === 'exam' ? 33 : 3;
            assert.equal(p.number,round);
            assert.equal(p.parent,round === 1 ? null : mode + (round - 1));
            assert.equal(p.ids.length,expectedCount);
            assert.equal(new Set(p.ids).size,expectedCount);
            assert.equal(p.ids.reduce((sum,id) => sum + bank[id].points,0),points);
            assert.equal(p.overlap,0);
            assert.ok(p.ids.every(id => !prior[mode].has(id)));
            assert.equal(p.ids.slice(-3).map(id => bank[id].type + bank[id].points).join(','),'gap15,gap10,java15');
            if (mode === 'exam') {
                const counts = quota.map(() => 0);
                for (const id of p.ids.slice(0,-3)) {
                    assert.equal(bank[id].type,'choice');
                    counts[bank[id].week - 1]++;
                }
                assert.deepEqual(counts,quota);
            }
            const key = [...p.ids].sort().join('|');
            assert.ok(!papers[mode].has(key));
            papers[mode].add(key);
            if (round <= 14) {
                assert.equal(p.new,expectedCount);
                for (const id of p.ids) {
                    assert.ok(!first[mode].has(id));
                    first[mode].add(id);
                }
            }
            prior[mode] = new Set(p.ids);
            const rows = p.ids.map((id,i) => ({id, answer:i % 5 ? 'A' : '', score:i % 3 ? 0 : bank[id].points}));
            history.unshift({uid:mode+round,mode,rows});
        }
    }

    const gap = questions.find(q => q.type === 'gap');
    const java = questions.find(q => q.type === 'java');
    const choice = questions.find(q => q.type === 'choice');
    const record = (uid, rows) => ({uid,mode:'practice',rows});
    const badGap = {id:gap.id,answer:['bad',''],score:0,checks:[{ok:false},{ok:false}]};
    const partial = {id:gap.id,answer:['good',''],score:3,checks:[{ok:true},{ok:false}]};
    const failed = {id:java.id,answer:'bad',score:0};
    const retrying = {...failed,pending:true};
    const skipped = {id:choice.id,answer:'',score:0};
    const rows = [
        record('new',[partial,retrying,skipped]),
        record('second',[badGap,failed]),
        record('first',[badGap])
    ];
    const ask = (uid,index) => training.learn(bank,skills,rows,uid,index,training.prepare(bank,skills,rows));
    const view = ask();
    assert.equal(view.errors,3);
    assert.equal(view.blanks,2);
    assert.equal(view.top[0].id,gap.id);
    assert.equal(view.top[0].exact,2);
    assert.equal(view.top[0].uid,'second');
    assert.equal(ask('new').top.length,0);
    assert.equal(ask('new',0).lesson.blank,true);
    assert.equal(ask('new',1).lesson,undefined);
    assert.equal(ask('new',2).lesson.blank,true);
    assert.equal(ask('second',1).lesson.id,java.id);
    rows.unshift(record('fixed',[{...badGap,answer:['good','good'],score:gap.points},{...failed,score:java.points}]));
    assert.equal(ask().top.length,0);
    assert.equal(ask().errors,3);
    assert.equal(ask('second').top[0].unresolved,0);
    assert.equal(ask('fixed',0).lesson.blank,false);

    const target = skills.find(skill => skill.ids.filter(id=>bank[id].type==='choice').length>=7);
    assert.ok(target);
    const id = target.ids.find(k => bank[k].type === 'choice');
    const attempts = Array.from({length:5},(_,i)=>record(String(i),[{id,score:0,answer:'1'}]));
    const ready = training.prepare(bank,skills,attempts);
    assert.ok(ready.exam.focus > 0);
    const before = training.learn(bank,skills,attempts,undefined,undefined,ready);
    assert.ok(before.lesson.unseen);
    assert.equal(before.top[0].errors,5);
    assert.ok(target.ids.includes(before.lesson.drill));
    assert.ok(![id,...ready.exam.ids,...ready.written.ids].includes(before.lesson.drill));
    assert.equal(before.lesson.rule,target.rule);
    assert.equal(before.lesson.trap,target.trap);
    assert.equal(before.lesson.example,target.example);
    assert.equal(training.learn(bank,skills,[]).lesson,undefined);
    console.log(label, questions.length, 'questions. Passed 50 exams + 50 written rounds and learner-state checks.');
}

run('Minimum bank:',minimumBank());
if (fs.existsSync(here('training.json'))) run('Actual bank:',load(here('training.json')));
