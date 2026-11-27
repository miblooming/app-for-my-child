"""Compare ordinary marking against the prior delivered APK on 2500 items / 100 rounds."""
from pathlib import Path
from urllib.parse import urlparse
import json,zipfile,mimetypes,sys
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
def run():
    old=Path(sys.argv[1]) if len(sys.argv)>1 else ROOT/'build/ZiyaKids-v1.4.2.apk';results=[]
    if not old.is_file():raise SystemExit('Pass the previous v1.4.2 APK path as the first argument.')
    with zipfile.ZipFile(old) as archive,sync_playwright() as p:
        browser=p.chromium.launch(headless=True,**({} if Path(p.chromium.executable_path).is_file() else {'channel':'msedge'}))
        for name in ['v1.4.2','v1.5.0']:
            context=browser.new_context(viewport={'width':390,'height':844});page=context.new_page()
            def resource(route):
                path=urlparse(route.request.url).path.lstrip('/') or 'index.html'
                data=archive.read('assets/www/'+path) if name=='v1.4.2' else (ROOT/'app/src/main/assets/www'/path).read_bytes()
                route.fulfill(status=200,body=data,content_type=mimetypes.guess_type(path)[0] or 'application/octet-stream')
            context.route('http://ziya.test/**',resource);page.goto('http://ziya.test/');page.locator('.character-cell').first.wait_for()
            page.evaluate("""()=>{const s=ZiyaModel.create(null,CHARACTERS.map(d=>d.char)).snapshot();const now=new Date().toISOString();s.rounds=Array.from({length:100},(_,i)=>({id:i+1,startedAt:now,endedAt:i===99?null:now,known:i===99?[]:CHARACTERS.map(d=>d.char)}));if(window.ZiyaStore)ZiyaStore.create({storage:localStorage}).replace(JSON.stringify(s));else localStorage.setItem('ziya-state-v1',JSON.stringify(s));}""");page.reload();page.locator('.character-cell').first.wait_for()
            page.evaluate("""()=>{for(let i=0;i<20&&document.querySelectorAll('.character-cell').length<2500;i++)document.getElementById('load-page')?.click();}""")
            assert page.locator('.character-cell').count()==2500
            result=page.evaluate("""()=>{const target=document.querySelector('[data-character="爸"]'),unrelated=document.querySelector('[data-character="筝"]'),times=[],writes=[];const save=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){writes.push(new Blob([v]).size);return save.call(this,k,v);};const observer=new MutationObserver(()=>{});observer.observe(document.querySelector('#character-grid'),{childList:true,subtree:true});for(let i=0;i<10;i++){const start=performance.now();document.querySelector('[data-character="爸"]').click();times.push(performance.now()-start);}const mutations=observer.takeRecords();observer.disconnect();return {loadedItems:2500,historicalRounds:99,marks:10,handlerMs:times,storageWriteBytes:writes,totalSerializedBytes:writes.reduce((a,b)=>a+b,0),gridAddedNodes:mutations.reduce((n,r)=>n+r.addedNodes.length,0),markedCardPreserved:target===document.querySelector('[data-character="爸"]'),unrelatedCardPreserved:unrelated===document.querySelector('[data-character="筝"]')};}""");result['version']=name;results.append(result);context.close()
        browser.close()
    assert results[1]['totalSerializedBytes']<100 and results[1]['markedCardPreserved'] and results[1]['unrelatedCardPreserved']
    out=ROOT/'build/Codex开发资料/增量更新对照.json';out.write_text(json.dumps(results,ensure_ascii=False,indent=2),encoding='utf-8');print(json.dumps(results,ensure_ascii=False,indent=2))
if __name__=='__main__':run()
