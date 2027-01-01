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
  const {MiaoWeatherPage,WeatherModule}=await server.ssrLoadModule('/src/components/MiaoWeatherPage.tsx');
  const weather={place:{name:'Olbia, Sardegna, Italia',latitude:40.9,longitude:9.5},snapshot:{at:Date.now(),temperature:14,code:2,day:true,wind:12,feels:9,humidity:53,days:[{date:'2027-01-01',min:11,max:15,code:2,wind:12,uv:2,sunrise:'2027-01-01T07:45',sunset:'2027-01-01T17:05'}],hours:Array.from({length:24},(_,i)=>({time:'2027-01-01T'+String(i).padStart(2,'0')+':00',temperature:14,code:2,day:true,wind:12,rain:0}))},choose(){},error:false};
  const weatherPage=renderToStaticMarkup(React.createElement(MiaoWeatherPage,{weather,onBack(){}}));
  const weatherModule=renderToStaticMarkup(React.createElement(WeatherModule,{weather,onOpen(){}}));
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
    import {FollowedToolbar} from './src/components/FollowedToolbar';
    import {SourcesHubView} from './src/components/SourcesHubView';
    import {FollowedFilter} from './src/components/FollowedFilter';
    import {dispatchAppBack} from './src/lib/backNavigation';
    import {createForegroundRefreshScheduler} from './src/lib/networkAvailability';
    window.checkForegroundNativeTimers=()=>{
      let online=true,visible=true;
      const scheduler=()=>createForegroundRefreshScheduler({
        intervalMs:300000,now:Date.now,lastAttempt:Date.now,online:()=>online,visible:()=>visible,
        refresh(){},checkAmazon(){},setTimer:window.setTimeout,clearTimer:window.clearTimeout,
      });
      // Re-create the live timer on source add/change, and exercise network/visibility cleanup.
      let active=scheduler();active.start();active.stop();
      active=scheduler();active.start();active.stop();
      active=scheduler();active.start();
      visible=false;active.visibility();visible=true;active.visibility();
      online=false;active.offline();online=true;active.online();
      active.stop();
    };
    import {Globe,FolderPlus,ChevronsDownUp} from 'lucide-react';
    function Toolbar(){
      const [query,setQuery]=useState('');
      const [action,setAction]=useState('');
      return <><div id="followed-toolbar">
        <FollowedToolbar
          search={<FollowedSearch value={query} onChange={setQuery} label="Cerca prodotti" placeholder="Cerca…"/>}
          refresh={{label:'Aggiorna',onClick:()=>setAction('refresh')}}
          add={{label:'Aggiungi prodotto',onClick:()=>setAction('add')}}
          actions={[
            {label:'Nuova categoria',icon:FolderPlus,onClick:()=>setAction('category')},
            {label:'Scopri siti',icon:Globe,onClick:()=>setAction('discover')},
            {label:'Comprimi tutte',icon:ChevronsDownUp,onClick:()=>setAction('collapse')},
          ]}/>
      </div><output id="query-value">{query}</output><output id="action-value">{action}</output></>;
    }
    function HubContent({id,onAction}){
      const [query,setQuery]=useState('');
      const [filter,setFilter]=useState('all');
      return <><FollowedToolbar search={<FollowedSearch value={query} onChange={setQuery} label={'Cerca '+id} placeholder="Cerca…"/>}
        refresh={{label:'Aggiorna '+id,onClick:()=>onAction('refresh '+id)}}
        add={{label:'Aggiungi '+id,onClick:()=>onAction('add '+id)}}/>
        <FollowedFilter label="Filtra fonti" value={filter} onChange={setFilter} options={[{id:'all',label:'Tutte'},{id:'active',label:'Attive'}]} summary="3 fonti"/>
        <output data-hub-query>{query}</output><output data-hub-filter>{filter}</output></>;
    }
    function HubFixture(){
      const [tab,setTab]=useState('rss');
      const [action,setAction]=useState('');
      const render=id=><HubContent key={id} id={id} onAction={setAction}/>;
      return <><SourcesHubView activeTab={tab} onChangeTab={setTab} feeds={[]} telegramCount={5} youtubeCount={5} amazonCount={3} unreadDropsCount={1}
        renderRss={()=>render('rss')} renderTelegram={()=>render('telegram')} renderYouTube={()=>render('youtube')} renderAmazon={()=>render('amazon')}/>
        <output data-hub-action>{action}</output></>;
    }
    const hubRoot=createRoot(document.getElementById('hub-live-fixture'));
    flushSync(()=>hubRoot.render(<HubFixture/>));
    window.checkHub270=()=>{
      const host=document.getElementById('hub-live-fixture');
      const header=host.querySelector('[data-main-section-header]');
      const tabs=host.querySelectorAll('.fm-source-tabs button');
      const check=(condition,message)=>{if(!condition)throw Error(message);};
      const search=()=>host.querySelector('[data-followed-search-slot] input');
      const click=button=>flushSync(()=>button.click());
      check(host.querySelectorAll('[data-followed-toolbar]').length===1&&header.querySelector('[data-followed-toolbar]'),'Hub actions not in shared header');
      check(tabs.length===4&&Array.from(tabs).every(t=>t.querySelector('svg')),'Hub icons missing');
      click(header.querySelector('[aria-label="Cerca rss"]'));
      check(search()&&document.activeElement===search(),'Hub search did not open or focus');
      const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;
      flushSync(()=>{setter.call(search(),'prova');search().dispatchEvent(new Event('input',{bubbles:true}));});
      check(host.querySelector('[data-hub-query]').textContent==='prova','Hub search did not filter');
      click(tabs[1]);
      check(!search()&&header.querySelector('[aria-label="Cerca telegram"]')&&host.querySelectorAll('[data-followed-toolbar]').length===1,'Hub platform switch left old search or actions');
      const menu=header.querySelector('[aria-label="Altre azioni"]');
      for(const width of [240,280,320,384,480,720]){
        host.style.width=width+'px';
        const bounds=header.getBoundingClientRect();
        for(const button of header.querySelectorAll('button')){
          if(!button.getClientRects().length)continue;
          const b=button.getBoundingClientRect();
          check(b.left>=bounds.left-1&&b.right<=bounds.right+1&&b.height>=44,'Hub header overflow '+width);
        }
        click(menu);
        const popup=document.getElementById(menu.getAttribute('aria-controls'));
        const box=popup.getBoundingClientRect();
        check(!popup.hidden&&box.left>=bounds.left-1&&box.right<=bounds.right+1,'Hub menu overflow '+width);
        click(menu);
      }
      click(menu);
      click(header.querySelector('[aria-label="Aggiorna telegram"]'));
      check(host.querySelector('[data-hub-action]').textContent==='refresh telegram','Hub refresh targeted wrong platform');
      click(header.querySelector('[aria-label="Aggiungi telegram"]'));
      check(host.querySelector('[data-hub-action]').textContent==='add telegram','Hub add targeted wrong platform');
      const filter=host.querySelector('button[aria-label="Filtra fonti: Tutti"]');
      check(filter,'Hub filter trigger missing');
      click(filter);
      const dialog=host.querySelector('[role="dialog"][aria-label="Filtra fonti"]');
      check(dialog,'Hub filter dialog did not open');
      const active=Array.from(dialog.querySelectorAll('button')).find(b=>b.textContent.trim()==='Attive');
      check(active,'Hub active filter option missing');
      click(active);
      check(!host.querySelector('[role="dialog"]')&&host.querySelector('[data-hub-filter]').textContent==='active','Hub filter not applied or dialog did not close');
    };
    const root=createRoot(document.getElementById('search-fixture'));
    flushSync(()=>root.render(<Toolbar/>));
    window.checkFollowedSearch=()=>{
      const bar=document.getElementById('followed-toolbar');
      const toggle=bar.querySelector('[aria-expanded]');
      const menu=bar.querySelector('button[aria-label="Altre azioni"]');
      const popup=()=>document.getElementById(menu.getAttribute('aria-controls'));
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
          if(!control.getClientRects().length)continue;
          const r=control.getBoundingClientRect();
          check(r.left>=rect.left-1&&r.right<=rect.right+1&&r.height>=44,'Search toolbar overflow at '+width);
        }
      }
      flushSync(()=>input.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})));
      check(!current()&&document.getElementById('query-value').textContent===''&&document.activeElement===toggle,'Escape did not clear/restore focus');
      click();click();check(!current(),'Search toggle did not close');
      click();flushSync(()=>{check(dispatchAppBack(),'Search did not consume Android back');});check(!current(),'Android back did not close search');
      for(const width of [240,280,320,384,480,720]){
        bar.style.width=width+'px';
        for(const font of ['space','playfair','sora','instrument','outfit','jakarta','manrope','lora']){
          document.documentElement.dataset.font=font;
          for(const size of ['sm','md','lg','xl']){
            document.documentElement.dataset.textSize=size;
            const controls=[toggle,bar.querySelector('[aria-label="Aggiorna"]'),bar.querySelector('[aria-label="Aggiungi prodotto"]'),menu];
            const boxes=controls.map(c=>c.getBoundingClientRect());
            const rect=bar.getBoundingClientRect();
            check(boxes.every(b=>b.left>=rect.left-1&&b.right<=rect.right+1&&b.height>=44&&Math.abs(b.top-boxes[0].top)<1),'Toolbar wrapping/overflow '+width+' '+font+' '+size);
            check(Math.max(...boxes.map(b=>b.height))-Math.min(...boxes.map(b=>b.height))<1,'Toolbar height mismatch');
          }
        }
        flushSync(()=>menu.click());
        check(menu.getAttribute('aria-expanded')==='true'&&!popup().hidden,'Menu failed to open');
        const p=popup().getBoundingClientRect(),r=bar.getBoundingClientRect();
        check(p.left>=r.left-1&&p.right<=r.right+1,'Menu overflow '+width);
        flushSync(()=>menu.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})));
        check(popup().hidden&&document.activeElement===menu,'Menu Escape failed');
      }
      flushSync(()=>menu.click());
      flushSync(()=>Array.from(popup().querySelectorAll('button')).find(b=>b.textContent.includes('Scopri siti')).click());
      check(popup().hidden&&document.getElementById('action-value').textContent==='discover','Menu item callback/close failed');
      flushSync(()=>menu.click());
      flushSync(()=>document.body.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true})));
      check(popup().hidden,'Outside pointer did not dismiss menu');
      flushSync(()=>menu.click());
      flushSync(()=>{check(dispatchAppBack(),'Menu did not consume Android back');});
      check(popup().hidden,'Android back did not close menu');
      flushSync(()=>bar.querySelector('[aria-label="Aggiorna"]').click());
      check(document.getElementById('action-value').textContent==='refresh','Refresh callback failed');
      flushSync(()=>bar.querySelector('[aria-label="Aggiungi prodotto"]').click());
      check(document.getElementById('action-value').textContent==='add','Add callback failed');
    };
  `,loader:'tsx',resolveDir:process.cwd()},bundle:true,write:false,platform:'browser',format:'iife',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'}});
  writeFileSync(join(temp,'search.js'),interactionBundle.outputFiles[0].text);
  const fixture=join(temp,'headers.html');
  writeFileSync(fixture,`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}</style>
    <main id="fixture">${header}</main><div id="hub">${hub}</div><div id="palette-test" class="bg-white dark:bg-pal-dark-card text-pal-deep dark:text-pal-mist"><button id="palette-button" class="bg-pal-royal text-pal-mist">Test</button><span id="palette-muted" class="dark:text-pal-lilac">Metadati</span></div><div id="weather-fixture">${weatherModule}${weatherPage}</div><div id="search-fixture"></div><div id="hub-live-fixture"></div><pre id="result">PENDING</pre><script src="search.js"></script>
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
      const wf=document.getElementById('weather-fixture'),hero=wf.querySelector('[data-weather-hero]'),mascot=hero.querySelector('[data-weather-hero-icon]'),weatherCard=wf.querySelector('.fm-weather-card');
      for(const dark of [false,true]){
        root.classList.toggle('dark',dark);
        if(getComputedStyle(weatherCard).backgroundColor!=='rgb(227, 228, 229)'||getComputedStyle(hero).color!=='rgb(17, 34, 51)')throw Error('Weather does not use personal palette surface/ink');
        for(const width of [280,320,384,480,720]){
          wf.style.width=width+'px';
          for(const size of ['sm','md','lg','xl']){
            root.dataset.textSize=size;
            const r=mascot.getBoundingClientRect();
            if(r.width>64.1||r.height>64.1||wf.scrollWidth>wf.clientWidth+1)throw Error('Weather overflow or mascot too large '+width+' '+size+' '+dark);
          }
        }
      }
      delete root.dataset.personalPalette;
      root.classList.remove('dark');
      root.dataset.palette='violet';
      const violet=getComputedStyle(hero).backgroundImage;
      root.dataset.palette='sage';
      if(violet===getComputedStyle(hero).backgroundImage)throw Error('Weather hero does not react to built-in palette');
      root.classList.add('dark');
      const sageDark=getComputedStyle(hero).backgroundImage;
      root.dataset.amoled='true';
      if(sageDark===getComputedStyle(hero).backgroundImage)throw Error('Weather hero does not react to AMOLED');
      delete root.dataset.amoled;
      window.checkForegroundNativeTimers();
      window.checkFollowedSearch();
      window.checkHub270();
      document.getElementById('result').textContent='PASS '+checks;
    } catch(e) { document.getElementById('result').textContent='FAIL '+e.message; }
    </script>`);
  assert.ok(existsSync(fixture));
  const result=spawnSync(executable,['--headless','--no-sandbox','--disable-dev-shm-usage','--disable-background-networking','--disable-gpu','--window-size=800,1000','--user-data-dir='+join(temp,'profile'),'--dump-dom',pathToFileURL(fixture).href],{encoding:'utf8',timeout:60000,maxBuffer:8*1024*1024});
  assert.equal(result.status,0,result.error?.message||result.stderr?.slice(-2000));
  const report=result.stdout.match(/<pre id="result">([^<]+)<\/pre>/)?.[1];
  assert.equal(report,'PASS 2304',report||'Chromium did not complete the layout checks');
  console.log('Chromium header geometry:',report,'(6 headers × 6 widths × 8 font preferences × 4 text sizes × 2 themes; local fonts/fallbacks); hub tabs at six widths, custom palette CSS, native foreground timer cleanup, interactive search, toolbar geometry, menu actions, focus, outside dismissal and Android back, compact weather mascot and palette checked');
} finally {
  await server.close();
  rmSync(temp,{recursive:true,force:true});
}
