'use strict';

// Each timed mode has its own rotation. All feedback uses actual graded attempts.
const JavaTraining = (() => {
    const quota = [2, 3, 2, 3, 3, 2, 2, 4, 3, 2, 3, 1];
    const filled = value => String(value ?? '').trim().length > 0;

    function verdict(row, q) {
        if (row.pending) return 'pending';
        const answers = Array.isArray(row.answer) ? row.answer : [row.answer];
        if (!answers.some(filled)) return 'blank';
        if (row.score === q.points) return 'pass';
        // A partial form with only correct entries must not close a previous error.
        if (row.checks && !row.checks.some((check, i) => !check.ok && filled(answers[i]))) {
            return 'blank';
        }
        return 'wrong';
    }

    function analyse(bank, skills, records) {
        const topics = new Map();
        const stats = new Map();
        for (const skill of skills) {
            const topic = {skill, count: 0, errors: 0, unresolved: 0};
            for (const id of skill.ids) topics.set(id, topic);
        }
        let errors = 0;
        let blanks = 0;
        for (const record of records) {
            record.rows.forEach((row, index) => {
                const q = bank[row.id];
                const topic = topics.get(row.id);
                if (!q || !topic) return;
                if (!stats.has(row.id)) stats.set(row.id, {errors: 0, latest: null});
                const item = stats.get(row.id);
                const result = verdict(row, q);
                if (result === 'pending') return;
                if (result === 'blank') {
                    blanks++;
                    return;
                }
                topic.count++;
                if (result === 'wrong') {
                    errors++;
                    topic.errors++;
                    item.errors++;
                    if (!item.latest) topic.unresolved++;
                }
                // Records arrive newest first. Keep the most recent conclusive mark.
                item.latest ??= {record, index, result};
            });
        }
        return {topics, stats, errors, blanks};
    }

    // Stable jitter breaks ties without changing the next paper when the page reloads.
    function randomFor(seed) {
        let state = 1;
        for (const ch of seed) state = (Math.imul(state, 31) + ch.charCodeAt(0)) >>> 0;
        return () => {
            state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
            return state / 4294967296;
        };
    }

    const paperKey = ids => [...ids].sort().join('|');
    const pattern = q => [q.type, q.week, q.title].join('|');

    function paper(mode, bank, records, analysis) {
        const {topics, stats} = analysis;
        const rounds = records.filter(record => record.mode === mode);
        const parent = rounds[0]?.uid ?? null;
        const random = randomFor(mode + ':' + (parent ?? 'first'));
        const previous = new Set(rounds[0]?.rows.map(row => row.id));
        const lastTimed = records.find(r => r.mode === 'written' || r.mode === 'exam');
        const recent = new Set(lastTimed?.rows.map(row => row.id));
        const previousPatterns = new Set([...previous].filter(id => bank[id]).map(id => pattern(bank[id])));
        const usage = new Map();
        const oldPapers = new Set();
        for (const record of rounds) {
            const ids = record.rows.map(row => row.id);
            oldPapers.add(paperKey(ids));
            for (const id of ids) usage.set(id, (usage.get(id) || 0) + 1);
        }
        const lastErrors = new Set();
        for (const row of rounds[0]?.rows || []) {
            if (bank[row.id] && verdict(row, bank[row.id]) === 'wrong') {
                lastErrors.add(topics.get(row.id));
            }
        }

        const pools = new Map();
        for (const q of Object.values(bank)) {
            if (q.type === 'short' || previous.has(q.id)) continue;
            const key = q.type === 'choice' ? q.week : q.type + q.points;
            if (!pools.has(key)) pools.set(key, []);
            pools.get(key).push(q);
        }
        const chosen = [];
        const chosenTopics = new Set();
        const patterns = new Set();
        function pick(pool) {
            let best;
            let bestScore = -Infinity;
            for (const q of pool) {
                const topic = topics.get(q.id);
                const seen = usage.get(q.id) || 0;
                let score = random() * 3;
                // Rotation outranks all bonuses. Within it favor new examples of weak skills.
                score -= seen * 100;
                if (recent.has(q.id)) score -= 30;
                if (patterns.has(pattern(q))) score -= 20;
                if (chosenTopics.has(topic)) score -= 4;
                else if (topic?.unresolved) {
                    score += Math.min(5, topic.errors) + 2 * Math.min(3, topic.unresolved);
                    score += topic.errors / topic.count + (lastErrors.has(topic) ? 3 : 0);
                }
                if (previousPatterns.has(pattern(q))) score -= 2;
                if (stats.has(q.id)) score -= 3;
                if (score > bestScore) {
                    best = q;
                    bestScore = score;
                }
            }
            if (!best) throw Error('题库中可用的同类题目不足，请重新加载题库。');
            chosen.push(best.id);
            chosenTopics.add(topics.get(best.id));
            patterns.add(pattern(best));
            pool.splice(pool.indexOf(best), 1);
        }

        if (mode === 'exam') {
            quota.forEach((count, weekIndex) => {
                const pool = pools.get(weekIndex + 1);
                for (let i = 0; i < count; i++) pick(pool);
            });
            for (let i = chosen.length - 1; i > 0; i--) {
                const other = Math.floor(random() * (i + 1));
                [chosen[i], chosen[other]] = [chosen[other], chosen[i]];
            }
        }
        for (const key of ['gap15', 'gap10', 'java15']) pick(pools.get(key));

        // After a complete cycle, prevent an identical combination of reused questions.
        if (oldPapers.has(paperKey(chosen))) {
            for (let i = chosen.length - 1; i >= 0; i--) {
                const q = bank[chosen[i]];
                const key = q.type === 'choice' ? q.week : q.type + q.points;
                const pool = pools.get(key);
                const alternative = pool.find(candidate => {
                    const changed = chosen.slice();
                    changed[i] = candidate.id;
                    return !oldPapers.has(paperKey(changed));
                });
                if (alternative) {
                    chosen[i] = alternative.id;
                    break;
                }
            }
        }
        const focus = new Set(chosen.map(id => topics.get(id)).filter(topic => topic?.unresolved));
        return {
            ids: chosen, number: rounds.length + 1, parent,
            new: chosen.filter(id => !usage.has(id)).length,
            overlap: chosen.filter(id => previous.has(id)).length,
            focus: focus.size
        };
    }

    function prepare(bank, skills, records) {
        const analysis = analyse(bank, skills, records);
        return {
            exam: paper('exam', bank, records, analysis),
            written: paper('written', bank, records, analysis)
        };
    }

    function learn(bank, skills, records, uid, index, prepared) {
        const {topics, stats, errors, blanks} = analyse(bank, skills, records);
        const record = uid == null ? null : records.find(r => r.uid === uid);
        const result = {top: [], errors, blanks};
        if (uid != null && !record) return result;

        function summary(entry, i) {
            const id = entry.rows[i].id;
            const {skill, count, errors, unresolved} = topics.get(id);
            return {
                uid: entry.uid, index: i, name: skill.name, id, count, errors, unresolved,
                exact: stats.get(id).errors, week: bank[id].week
            };
        }
        const candidates = [];
        if (record) {
            record.rows.forEach((row, i) => {
                if (topics.has(row.id) && bank[row.id] && verdict(row, bank[row.id]) === 'wrong') {
                    candidates.push(summary(record, i));
                }
            });
        } else {
            for (const {latest} of stats.values()) {
                if (latest?.result === 'wrong') candidates.push(summary(latest.record, latest.index));
            }
        }
        candidates.sort((a, b) => b.errors - a.errors || b.exact - a.exact ||
            b.unresolved - a.unresolved || b.errors / b.count - a.errors / a.count);
        const included = new Set();
        for (const item of candidates) {
            if (included.has(item.name)) continue;
            included.add(item.name);
            result.top.push(item);
        }

        let selected = result.top[0];
        if (index != null && record) {
            const row = record.rows[index];
            if (!row || row.pending || !stats.has(row.id)) return result;
            selected = summary(record, index);
        }
        if (!selected) return result;
        const {id} = selected;
        const entry = record ?? stats.get(id).latest.record;
        const row = entry.rows[selected.index];
        const skill = topics.get(id).skill;
        const plan = prepared ?? prepare(bank, skills, records);
        const avoid = new Set([...plan.exam.ids, ...plan.written.ids, id]);
        let drill = null;
        let best = -1;
        for (const key of skill.ids) {
            if (avoid.has(key) || !bank[key]) continue;
            const other = stats.get(key);
            let rank = !other ? 8 : 0;
            if (bank[key].type === bank[id].type) rank += 4;
            if (other?.latest?.result === 'wrong') rank += 2;
            if (bank[key].type === 'choice') rank++;
            if (rank > best) {
                best = rank;
                drill = key;
            }
        }
        result.lesson = {
            ...selected, rule: skill.rule, example: skill.example, trap: skill.trap,
            drill, unseen: drill != null && !stats.has(drill),
            blank: verdict(row, bank[id]) === 'blank'
        };
        return result;
    }
    return {prepare, learn};
})();
