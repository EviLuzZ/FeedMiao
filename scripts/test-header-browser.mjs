/** Real Chromium geometry check of the actual shared React header + production CSS.
 * No external fonts, websites, or user data; synthetic labels and controls only.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const executable = [process.env.CHROME_BIN, 'google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser']
  .filter(Boolean).find(cmd => spawnSync(cmd, ['--version'], {encoding:'utf8',timeout:5000}).status===0);
if (!executable) {
  console.log('SKIP: no working Chromium executable; actual browser geometry not checked.');
  process.exit(0);
}
const temp = mkdtempSync(join(tmpdir(),'feedmiao-chrome-'));
const server = await createServer({server:{middlewareMode:true,hmr:false},appType:'custom'});
try {
  const {MainSectionHeader}=await server.ssrLoadModule('/src/components/MainSectionHeader.tsx');
  const {SourcesHubView}=await server.ssrLoadModule('/src/components/SourcesHubView.tsx');
  const hub=renderToStaticMarkup(React.createElement(SourcesHubView,{activeTab:'rss',feeds:[{id:'one',enabled:true}],feedStatuses:{},telegramCount:2,youtubeCount:3,amazonCount:4,unreadDropsCount:0,onChangeTab(){},onRetryFeeds(){},renderRss:()=>null,renderTelegram:()=>null,renderYouTube:()=>null,renderAmazon:()=>null}));
  const cssFiles=readdirSync('dist/assets').filter(name=>name.endsWith('.css'));
  assert.ok(cssFiles.length,'Production CSS missing: run npm run build first');
  const css=cssFiles.map(name=>readFileSync(join('dist/assets',name),'utf8')).join('\n');
  const titles=['Oggi','Feed','Seguiti','Salvati','Avvisi','Opzioni'];
  const header=titles.map((title,i)=>renderToStaticMarkup(React.createElement(MainSectionHeader,{
    title,actions:React.createElement(React.Fragment,null,...Array.from({length:i===0?3:2},(_,j)=>
      React.createElement('button',{key:j,type:'button','aria-label':'Azione '+j,className:'min-w-[44px] min-h-[44px]'},'•')))
  }))).join('');
  const interactionBundle=await build({stdin:{contents:`
    import React, {useState} from 'react';
    import {createRoot} from 'react-dom/client';
    import {flushSync} from 'react-dom';
    import {FollowedSearch} from './src/components/FollowedSearch';
    function Toolbar(){
      const [query,setQuery]=useState('');
      return <><div id="followed-toolbar" className="flex flex-wrap items-center gap-2 min-w-0">
        <FollowedSearch value={query} onChange={setQuery} label="Cerca prodotti" placeholder="Cerca…"/>
        <button className="min-h-[44px] min-w-[44px]" aria-label="Aggiorna">↻</button>
        <button className="min-h-[44px] px-3" aria-label="Aggiungi">Aggiungi prodotto</button>
      </div><output id="query-value">{query}</output></>;
    }
    const root=createRoot(document.getElementById('search-fixture'));
    flushSync(()=>root.render(<Toolbar/>));
    window.checkFollowedSearch=()=>{
      const bar=document.getElementById('followed-toolbar');
      const toggle=bar.querySelector('[aria-expanded]');
      const check=(condition,message)=>{if(!condition)throw Error(message);};
      const current=()=>bar.querySelector('input');
      const click=()=>flushSync(()=>toggle.click());
      check(!current()&&toggle.getAttribute('aria-expanded')==='false','Search not collapsed initially');
      click();
      check(current()&&document.activeElement===current(),'Search did not open/focus');
      const input=current();
      const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;
      flushSync(()=>{setter.call(input,'prova');input.dispatchEvent(new Event('input',{bubbles:true}));});
      check(document.getElementById('query-value').textContent==='prova','Search not filtering');
      for(const width of [240,280,320,384,480,720]){
        bar.style.width=width+'px';
        const rect=bar.getBoundingClientRect();
        for(const control of bar.querySelectorAll('button,input')){
          const r=control.getBoundingClientRect();
          check(r.left>=rect.left-1&&r.right<=rect.right+1&&r.height>=44,'Search toolbar overflow at '+width);
        }
      }
      flushSync(()=>input.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})));
      check(!current()&&document.getElementById('query-value').textContent===''&&document.activeElement===toggle,'Escape did not clear/restore focus');
      click();click();check(!current(),'Search toggle did not close');
    };
  `,loader:'tsx',resolveDir:process.cwd()},bundle:true,write:false,platform:'browser',format:'iife',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'}});
  writeFileSync(join(temp,'search.js'),interactionBundle.outputFiles[0].text);
  const fixture=join(temp,'headers.html');
  writeFileSync(fixture,`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}</style>
    <main id="fixture">${header}</main><div id="hub">${hub}</div><div id="palette-test" class="bg-white dark:bg-pal-dark-card text-pal-deep dark:text-pal-mist"><button id="palette-button" class="bg-pal-royal text-pal-mist">Test</button><span id="palette-muted" class="dark:text-pal-lilac">Metadati</span></div><div id="search-fixture"></div><pre id="result">PENDING</pre><script src="search.js"></script>
    <script>
    try {
      let checks=0; const root=document.documentElement, fixture=document.getElementById('fixture');
      const headers=Array.from(fixture.querySelectorAll('[data-main-section-header]'));
      if(headers.length!==6)throw Error('Incorrect header count');
      for(const width of [240,280,320,384,480,720]){
        fixture.style.width=width+'px';
        for(const font of ['space','playfair','sora','instrument','outfit','jakarta','manrope','lora']){
          root.dataset.font=font;
          for(const size of ['sm','md','lg','xl']){
            root.dataset.textSize=size;
            for(const dark of [false,true]){
              root.classList.toggle('dark',dark);
              for(const h of headers){
                const t=h.querySelector('h1'),a=h.children[1],s=getComputedStyle(t);
                const r=t.getBoundingClientRect(),hr=h.getBoundingClientRect(),ar=a.getBoundingClientRect();
                const eps=1;
                if(s.overflow!=='visible'||parseFloat(s.lineHeight)<parseFloat(s.fontSize)*1.29||
                  parseFloat(s.paddingTop)<2||parseFloat(s.paddingBottom)<2||
                  r.left<hr.left-eps||r.right>hr.right+eps||r.top<hr.top-eps||r.bottom>hr.bottom+eps||
                  t.scrollWidth>t.clientWidth+eps||ar.right>hr.right+eps||
                  (r.right>ar.left+eps&&r.left<ar.right-eps&&r.bottom>ar.top+eps&&r.top<ar.bottom-eps)){
                    throw Error([width,font,size,dark,t.textContent,JSON.stringify({rect:r.toJSON(),header:hr.toJSON(),actions:ar.toJSON(),overflow:s.overflow})].join(' '));
                }
                checks++;
              }
            }
          }
        }
      }
      const hub=document.getElementById('hub');const tabs=hub.querySelector('.fm-source-tabs');
      if(tabs.querySelectorAll('button').length!==4)throw Error('Missing source tab');
      for(const width of [240,280,320,384,480,720]){
        hub.style.width=width+'px';
        for(const btn of tabs.querySelectorAll('button')){
          const b=btn.getBoundingClientRect(),h=hub.getBoundingClientRect();
          if(b.left<h.left-1||b.right>h.right+1||b.height<44||btn.scrollWidth>btn.clientWidth+1)throw Error('Hub tab overflow '+width+' '+btn.textContent);
        }
      }
      root.dataset.palette='violet';root.dataset.design='minimal';root.dataset.personalPalette='true';
      for(const [key,value] of Object.entries({'--fm-bg':'#F1F1F1','--fm-surface':'#E3E4E5','--fm-text':'#112233','--fm-primary':'#113355','--fm-primary-ink':'#FFFFFF','--fm-accent':'#113355','--fm-accent-ink':'#FFFFFF','--fm-muted':'#445566','--fm-soft':'#DDEEFF'}))root.style.setProperty(key,value);
      root.classList.remove('dark');
      const surface=document.getElementById('palette-test'),button=document.getElementById('palette-button');
      if(getComputedStyle(surface).backgroundColor!=='rgb(227, 228, 229)'||getComputedStyle(button).color!=='rgb(255, 255, 255)')throw Error('Custom light palette style not applied');
      root.classList.add('dark');
      if(getComputedStyle(surface).backgroundColor!=='rgb(227, 228, 229)')throw Error('Custom dark palette style not applied');
      if(getComputedStyle(document.getElementById('palette-muted')).color!=='rgb(68, 85, 102)')throw Error('Custom dark secondary text is not muted');
      window.checkFollowedSearch();
      document.getElementById('result').textContent='PASS '+checks;
    } catch(e) { document.getElementById('result').textContent='FAIL '+e.message; }
    </script>`);
  assert.ok(existsSync(fixture));
  const result=spawnSync(executable,['--headless','--no-sandbox','--disable-dev-shm-usage','--disable-background-networking','--disable-gpu','--window-size=800,1000','--user-data-dir='+join(temp,'profile'),'--dump-dom',pathToFileURL(fixture).href],{encoding:'utf8',timeout:60000,maxBuffer:8*1024*1024});
  assert.equal(result.status,0,result.error?.message||result.stderr?.slice(-2000));
  const report=result.stdout.match(/<pre id="result">([^<]+)<\/pre>/)?.[1];
  assert.equal(report,'PASS 2304',report||'Chromium did not complete the layout checks');
  console.log('Chromium header geometry:',report,'(6 headers × 6 widths × 8 font preferences × 4 text sizes × 2 themes; local fonts/fallbacks); hub tabs at six widths, custom palette CSS, and interactive search open/filter/close/focus and geometry checked');
} finally {
  await server.close();
  rmSync(temp,{recursive:true,force:true});
}
