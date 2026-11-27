(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory(require('./phonetics.js'));else root.ZiyaModel=factory(root.ZiyaPhonetics);})(typeof window!=='undefined'?window:globalThis,function(phonetics){
  'use strict';
  const TEST_COUNT_FILTERS=['all','3','4','5','5+'],letterIds=phonetics.items.map(d=>d.char),letterAllowed=new Set(letterIds);
  const defaults=()=>({heat:false,learnGroup:0,stroke:0,learnSkipEnabled:false,learnSkipCount:1,testCountFilter:'all',testAudioEnabled:false});
  function shuffle(previous){const out=letterIds.slice();for(let i=out.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[out[i],out[j]]=[out[j],out[i]];}if(previous&&out.every((v,i)=>v===previous[i]))[out[0],out[1]]=[out[1],out[0]];return out;}
  const firstRound=letters=>({id:1,startedAt:new Date().toISOString(),endedAt:null,known:[],...(letters?{order:shuffle()}: {})});
  function fresh(){return {schema:1,dataset:'ziya-2500-v1',rounds:[firstRound(false)],options:defaults(),letterTest:{rounds:[firstRound(true)],options:defaults()}};}
  function validateBranch(value,allowed,letters){
    if(!value||!Array.isArray(value.rounds)||!value.rounds.length||value.rounds.length>10000)throw new Error('备份中的测试轮次无效');
    const rounds=value.rounds.map((r,i)=>{
      if(!Number.isSafeInteger(r.id)||r.id<1||(i&&r.id<=value.rounds[i-1].id)||!Array.isArray(r.known)||!Number.isFinite(Date.parse(r.startedAt))||(i<value.rounds.length-1&&!Number.isFinite(Date.parse(r.endedAt)))||(i===value.rounds.length-1&&r.endedAt!==null))throw new Error('备份中的测试轮次无效');
      if(r.known.length>allowed.size||new Set(r.known).size!==r.known.length||r.known.some(c=>!allowed.has(c)))throw new Error('备份中包含无效或重复的测试条目');
      if(letters&&(!Array.isArray(r.order)||r.order.length!==letterIds.length||new Set(r.order).size!==letterIds.length||r.order.some(c=>!allowed.has(c))))throw new Error('备份中的字母测试顺序无效');
      return {id:r.id,startedAt:r.startedAt,endedAt:r.endedAt,known:r.known.slice(),...(letters?{order:r.order.slice()}: {})};
    });
    const o=value.options||{},options=defaults();
    options.heat=!!o.heat;options.learnGroup=Number.isInteger(o.learnGroup)&&o.learnGroup>=0?o.learnGroup:0;options.stroke=Number.isInteger(o.stroke)&&o.stroke>=0&&o.stroke<=64?o.stroke:0;options.learnSkipEnabled=!!o.learnSkipEnabled;options.learnSkipCount=Number.isInteger(o.learnSkipCount)&&o.learnSkipCount>=1&&o.learnSkipCount<=10000?o.learnSkipCount:1;options.testCountFilter=TEST_COUNT_FILTERS.includes(o.testCountFilter)?o.testCountFilter:'all';options.testAudioEnabled=o.testAudioEnabled===true;
    return {rounds,options};
  }
  function validate(value,allowed){
    if(!value||value.schema!==1||value.dataset!=='ziya-2500-v1')throw new Error('备份格式不正确，或不是字芽的备份文件');
    const main=validateBranch(value,allowed,false),letters=value.letterTest===undefined?{rounds:[firstRound(true)],options:defaults()}:validateBranch(value.letterTest,letterAllowed,true);
    return {schema:1,dataset:'ziya-2500-v1',...main,letterTest:letters};
  }
  function create(value,characters){
    const allowed=new Set(characters);let pending=Object.create(null),main,letters;
    function core(input,valid,prefix,isLetters){
      let rounds=input.rounds.map(r=>({...r,known:new Set(r.known),...(isLetters?{order:Object.freeze(r.order)}:{})})),options=Object.freeze(input.options),current=rounds[rounds.length-1],counts=Object.create(null),ever=0;
      rounds.forEach(r=>r.known.forEach(c=>{if(!counts[c])ever++;counts[c]=(counts[c]||0)+1;}));
      function mark(c,known){if(known){if(!counts[c])ever++;counts[c]=(counts[c]||0)+1;current.known.add(c);}else{if(--counts[c]===0)ever--;current.known.delete(c);}pending[`${prefix}/k/${current.id}/${c}`]=known;}
      const api={
        current:()=>Object.freeze({id:current.id,startedAt:current.startedAt,endedAt:current.endedAt}),
        order:()=>current.order,known:c=>current.known.has(c),count:c=>counts[c]||0,knownCount:()=>current.known.size,everCount:()=>ever,
        rounds:()=>rounds.map(r=>({id:r.id,startedAt:r.startedAt,endedAt:r.endedAt,count:r.known.size})),options:()=>options,
        setOption(key,value){if(!Object.prototype.hasOwnProperty.call(options,key))throw new Error('未知设置');if(key==='learnSkipCount'&&(!Number.isInteger(value)||value<1||value>10000))throw new Error('跳过次数必须是不少于1的整数');if(key==='testCountFilter'&&!TEST_COUNT_FILTERS.includes(value))throw new Error('请选择全部、3、4、5或5+');if(options[key]===value)return;options=Object.freeze({...options,[key]:value});pending[`${prefix}/o/${key}`]=value;},
        eligible(c){const selected=options.testCountFilter,n=counts[c]||0;return selected==='all'||(selected==='5+'?n<=5:n<Number(selected));},
        testList:data=>data.filter(d=>api.eligible(d.char)),
        learningList:data=>data.filter(d=>(!options.stroke||d.strokes===options.stroke)&&(!options.learnSkipEnabled||(counts[d.char]||0)<options.learnSkipCount)).slice().sort((a,b)=>a.strokes-b.strokes||a.order-b.order),
        toggle(c){if(!valid.has(c))throw new Error('条目不在测试表中');const known=!current.known.has(c);mark(c,known);return known;},
        resetCurrent(){const size=current.known.size;for(const c of current.known)mark(c,false);return size;},
        nextRound(){if(rounds.length>=10000)throw new Error('测试轮次已达到上限');const now=new Date().toISOString();current.endedAt=now;pending[`${prefix}/end/${current.id}`]=now;const next={id:current.id+1,startedAt:now,endedAt:null,known:[],...(isLetters?{order:shuffle(current.order)}:{})};pending[`${prefix}/r/${next.id}`]=Object.freeze({...next,...(isLetters?{order:Object.freeze(next.order)}:{})});current={...next,known:new Set()};rounds.push(current);},
        export:()=>({rounds:rounds.map(r=>({id:r.id,startedAt:r.startedAt,endedAt:r.endedAt,known:Array.from(r.known),...(isLetters?{order:r.order}: {})})),options})
      };return api;
    }
    function initialize(v){pending=Object.create(null);main=core(v,allowed,'c',false);letters=core(v.letterTest,letterAllowed,'l',true);}
    initialize(value?validate(value,allowed):fresh());
    const output={};for(const key of ['current','known','count','knownCount','everCount','rounds','options','setOption','eligible','testList','learningList','toggle','resetCurrent','nextRound'])output[key]=(...args)=>main[key](...args);
    output.letters=()=>letters;
    output.snapshot=()=>{const m=main.export(),l=letters.export();return {schema:1,dataset:'ziya-2500-v1',rounds:m.rounds,options:{...m.options},letterTest:{rounds:l.rounds.map(r=>({...r,order:r.order.slice()})),options:{...l.options}}};};
    output.serialize=()=>JSON.stringify({schema:1,dataset:'ziya-2500-v1',...main.export(),letterTest:letters.export()});
    output.changes=()=>({...pending});output.saved=()=>{pending=Object.create(null);};output.replace=v=>initialize(validate(v,allowed));
    return output;
  }
  return {fresh,validate,create};
});
