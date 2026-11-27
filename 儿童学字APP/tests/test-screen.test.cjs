const test=require('node:test'),assert=require('node:assert/strict');
const {create}=require('../app/src/main/assets/www/model.js');
const chars=['一','二','三','四','五','六'],data=chars.map(char=>({char}));
function counted(){const s=create(null,chars);for(let i=0;i<6;i++){if(i<3)s.toggle('一');if(i<5)s.toggle('二');s.toggle('三');if(i<2)s.toggle('五');if(i<4)s.toggle('六');if(i<5)s.nextRound();}return s;}

test('reset cancels all current selections once while preserving history and round identity',()=>{
 const s=create(null,chars);s.toggle('一');s.nextRound();s.toggle('一');s.toggle('二');
 const history=s.snapshot().rounds[0],id=s.current().id,started=s.current().startedAt;
 s.setOption('heat',true);s.setOption('testCountFilter','3');
 assert.equal(s.resetCurrent(),2);assert.equal(s.knownCount(),0);assert.equal(s.count('一'),1);assert.equal(s.count('二'),0);assert.equal(s.everCount(),1);
 assert.deepEqual(s.snapshot().rounds[0],history);assert.equal(s.current().id,id);assert.equal(s.current().startedAt,started);assert.equal(s.options().heat,true);assert.equal(s.options().testCountFilter,'3');
 assert.equal(s.resetCurrent(),0);assert.equal(s.count('一'),1);
});

test('fixed presets exclude counts at or above the threshold; 5+ keeps exactly five',()=>{
 const s=counted();s.setOption('testCountFilter','3');assert.deepEqual(s.testList(data).map(d=>d.char),['四','五']);
 s.setOption('testCountFilter','4');assert.deepEqual(s.testList(data).map(d=>d.char),['一','四','五']);
 s.setOption('testCountFilter','5');assert.deepEqual(s.testList(data).map(d=>d.char),['一','四','五','六']);
 s.setOption('testCountFilter','5+');assert.deepEqual(s.testList(data).map(d=>d.char),['一','二','四','五','六']);
 s.setOption('testCountFilter','all');assert.deepEqual(s.testList(data),data);
});

test('recognition crossing threshold hides character and reset restores it without changing history',()=>{
 const s=counted();s.setOption('testCountFilter','4');assert.ok(s.testList(data).some(d=>d.char==='一'));
 s.toggle('一');assert.ok(!s.testList(data).some(d=>d.char==='一'));
 const history=s.snapshot().rounds.slice(0,-1);s.resetCurrent();assert.equal(s.count('三'),5);assert.equal(s.count('一'),3);assert.deepEqual(s.snapshot().rounds.slice(0,-1),history);
 assert.ok(s.testList(data).some(d=>d.char==='一'));
});

test('legacy threshold backups retain all records and default to all counts',()=>{
 const s=counted(),old=s.snapshot();delete old.options.testCountFilter;old.options.testSkipEnabled=true;old.options.testSkipCount=4;
 const n=create(old,chars);assert.equal(n.options().testCountFilter,'all');assert.deepEqual(n.testList(data),data);assert.deepEqual(n.snapshot().rounds,old.rounds);
 n.setOption('testCountFilter','5+');n.setOption('learnSkipCount',3);const restored=create(n.snapshot(),chars);
 assert.equal(restored.options().testCountFilter,'5+');assert.equal(restored.options().learnSkipCount,3);assert.equal(restored.count('三'),6);
});

test('test filters reject unsupported choices and sanitize malformed backup preferences',()=>{
 const s=create(null,chars);for(const n of [-1,3,'2','6','>=5','',null]){assert.throws(()=>s.setOption('testCountFilter',n));const bad=s.snapshot();bad.options.testCountFilter=n;assert.equal(create(bad,chars).options().testCountFilter,'all');}
});

test('test pronunciation defaults off in fresh state and older backups',()=>{
 const s=create(null,chars);assert.equal(s.options().testAudioEnabled,false);s.toggle('一');
 const old=s.snapshot();delete old.options.testAudioEnabled;
 const restored=create(old,chars);assert.equal(restored.options().testAudioEnabled,false);assert.equal(restored.count('一'),1);
});

test('pronunciation switch survives backup restore and new rounds independently of counts',()=>{
 const s=create(null,chars);s.toggle('一');s.setOption('testAudioEnabled',true);
 const restored=create(s.snapshot(),chars);assert.equal(restored.options().testAudioEnabled,true);assert.equal(restored.count('一'),1);
 restored.nextRound();assert.equal(restored.options().testAudioEnabled,true);assert.equal(restored.count('一'),1);
 restored.setOption('testAudioEnabled',false);assert.equal(create(restored.snapshot(),chars).options().testAudioEnabled,false);
});

test('malformed pronunciation values cannot accidentally enable audio on restore',()=>{
 for(const value of ['true','false',1,null]){const saved=create(null,chars).snapshot();saved.options.testAudioEnabled=value;assert.equal(create(saved,chars).options().testAudioEnabled,false);}
});
