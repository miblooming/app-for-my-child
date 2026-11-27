(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.ZiyaStore=factory();})(typeof window!=='undefined'?window:globalThis,function(){
  'use strict';const BASE='ziya-state-v1',PREFIX=BASE+':patch:';
  function materialize(base,patches){
    if(!base)return null;const state=JSON.parse(base),maps={};
    for(const domain of ['c','l']){const branch=domain==='c'?state:state.letterTest;if(branch)maps[domain]=new Map(branch.rounds.map(r=>[r.id,{...r,known:new Set(r.known)}]));}
    const entries=Object.entries(patches);
    for(const [key,value] of entries){const [domain,type,id]=key.split('/');if(!maps[domain])throw new Error('测试增量记录不完整');if(type==='r')maps[domain].set(Number(id),{...value,known:new Set(value.known)});}
    for(const [key,value] of entries){const [domain,type,id,item]=key.split('/'),branch=domain==='c'?state:state.letterTest;
      if(!['c','l'].includes(domain))throw new Error('测试增量类型无效');
      if(type==='o'){branch.options[id]=value;continue;}if(type==='r')continue;
      const round=maps[domain].get(Number(id));if(!round)throw new Error('测试增量轮次无效');
      if(type==='end')round.endedAt=value;else if(type==='k'&&typeof value==='boolean'){if(value)round.known.add(item);else round.known.delete(item);}else throw new Error('测试增量字段无效');
    }
    for(const domain of ['c','l'])if(maps[domain]){const branch=domain==='c'?state:state.letterTest;branch.rounds=Array.from(maps[domain].values()).sort((a,b)=>a.id-b.id).map(r=>({...r,known:Array.from(r.known)}));}
    return state;
  }
  function create({bridge,storage}){
    function patches(){if(bridge)return JSON.parse(bridge.loadChanges()||'{}');const out={};for(let i=0;i<storage.length;i++){const key=storage.key(i);if(key.startsWith(PREFIX))out[key.slice(PREFIX.length)]=JSON.parse(storage.getItem(key));}return out;}
    function transaction(entries){const previous=entries.map(([key])=>[key,storage.getItem(key)]);try{for(const [key,value] of entries){if(value===null)storage.removeItem(key);else storage.setItem(key,value);}}catch(e){for(const [key,value] of previous){if(value===null)storage.removeItem(key);else storage.setItem(key,value);}throw e;}}
    return {
      raw:()=>bridge?bridge.loadState():storage.getItem(BASE),
      load(){return materialize(bridge?bridge.loadState():storage.getItem(BASE),patches());},
      changes:patches,
      save(changes){if(!Object.keys(changes).length)return true;if(bridge)return bridge.saveChanges(JSON.stringify(changes));transaction(Object.entries(changes).map(([key,value])=>[PREFIX+key,JSON.stringify(value)]));return true;},
      replace(text){if(bridge)return bridge.saveState(text);const entries=[[BASE,text]];for(let i=0;i<storage.length;i++){const key=storage.key(i);if(key.startsWith(PREFIX))entries.push([key,null]);}transaction(entries);return true;}
    };
  }
  return {create,materialize};
});
