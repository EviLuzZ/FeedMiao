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
  const {MiaoAlbum}=await server.ssrLoadModule('/src/components/MiaoChest.tsx');
  const album=renderToStaticMarkup(React.createElement(MiaoAlbum,{state:{opened:{},crafts:[],coins:0,counts:{1:3,2:3,3:1,4:1,5:1,6:2,7:1,8:2,9:1,11:2,20:1,21:1,30:1}},onRecycle(){}}));

  const hub=renderToStaticMarkup(React.createElement(SourcesHubView,{activeTab:'rss',feeds:[{id:'one',enabled:true}],feedStatuses:{},telegramCount:2,youtubeCount:3,onChangeTab(){},onRetryFeeds(){},renderRss:()=>null,renderTelegram:()=>null,renderYouTube:()=>null}));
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
    import {MiaoQuestView} from './src/components/MiaoQuestView';
    import {blankQuest,setQuestProfile} from './src/lib/miaoQuest';
    import {blankChest,chestStorageKey} from './src/lib/miaoChest';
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
      return <><SourcesHubView activeTab={tab} onChangeTab={setTab} feeds={[]} telegramCount={5} youtubeCount={5}
        renderRss={()=>render('rss')} renderTelegram={()=>render('telegram')} renderYouTube={()=>render('youtube')}/>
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
      check(tabs.length===3&&Array.from(tabs).every(t=>t.querySelector('svg')),'Hub icons missing');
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
    window.checkQuestSandbox=()=>{
      const host=document.getElementById('quest-live-fixture');
      const root=createRoot(host), scope='browser-test-real';
      const original=JSON.stringify({opened:{},crafts:[],fragments:7,counts:{}});
      localStorage.setItem(chestStorageKey(scope),original);
      const real=setQuestProfile(blankQuest(),'Miao Reale');
      const before=JSON.stringify(real);let realWrites=0,localWrites=0;
      const realQuest={scope,state:real,ready:true,storageError:false,guestAvailable:false,importGuest(){realWrites++;},profile(){realWrites++;},claim(){realWrites++;}};
      const check=(c,m)=>{if(!c)throw Error(m);};
      const button=(label)=>host.querySelector('button[aria-label="'+label+'"]');
      const textButton=(name)=>Array.from(host.querySelectorAll('button')).find(b=>b.textContent.trim()===name);
      const click=(b)=>{check(b&&!b.disabled,'Quest unavailable control');flushSync(()=>b.click());};
      const storageSet=Storage.prototype.setItem;
      try{
       flushSync(()=>root.render(<MiaoQuestView quest={realQuest}/>));
       check(host.textContent.includes('Miao Reale'),'Missing real profile');
       Storage.prototype.setItem=function(...args){localWrites++;return storageSet.apply(this,args);};
       click(button('Attiva modalità test'));
       check(host.querySelector('[data-quest-sandbox]')&&host.textContent.includes('Miao Test'),'Test not isolated');
       const level=host.querySelector('[aria-label="Livello di partenza"]');
       flushSync(()=>{level.value='100';level.dispatchEvent(new Event('change',{bubbles:true}));});
       click(textButton('Avatar'));check(host.textContent.includes('100/100'),'Sandbox level 100 not reached');
       click(button('Livello 100'));check(button('Livello 100').getAttribute('aria-pressed')==='true','High avatar not selectable');
       click(textButton('Carte'));
       const shop=host.querySelector('[data-miao-chest-shop]');
       check(shop&&shop.querySelectorAll('img[src^="/miaochests/"]').length===4&&host.querySelector('[aria-label="1000 MiaoCoins"]'),'Shop not initialized');
       for(const width of [280,320,384,480]){
        host.style.width=width+'px';
        const imgs=Array.from(shop.querySelectorAll('img[src^="/miaochests/"]')).map(i=>i.getBoundingClientRect());
        const bounds=shop.getBoundingClientRect();
        check(imgs.every(i=>i.left>=bounds.left-1&&i.right<=bounds.right+1&&Math.abs(i.width-i.height)<1),'Chest art overflow '+width);
        check(Math.abs(imgs[0].top-imgs[1].top)<1&&Math.abs(imgs[2].top-imgs[3].top)<1,'Chest grid not aligned '+width);
       }
       click(button('Acquista forziere Raro · 50 MiaoCoins'));
       check(host.querySelector('[aria-label="1000 MiaoCoins"]'),'Fragments spent before confirmation');
       click(button('Conferma acquisto Raro'));
       check(host.querySelector('[aria-label="950 MiaoCoins"]')&&host.textContent.includes('Hai trovato:'),'Chest purchase not credited');
       for(const group of host.querySelectorAll('[data-miao-category]'))group.open=true;
       const owned=host.querySelector('button[data-miao-card-art]:not(:disabled)');
       check(owned,'No owned card to preview');click(owned);
       const preview=host.querySelector('dialog[open] [data-miao-card-preview]');
       check(preview&&preview.getBoundingClientRect().width>owned.getBoundingClientRect().width,'Card preview not enlarged');
       click(button('Chiudi anteprima'));check(!host.querySelector('dialog[open]'),'Card preview did not close');
       click(textButton('+1.000 MiaoCoins'));check(host.querySelector('[aria-label="1950 MiaoCoins"]'),'Sandbox top-up failed');
       click(textButton('Esci dal test'));
       check(!host.querySelector('[data-quest-sandbox]')&&host.textContent.includes('Miao Reale'),'Real profile not restored');
       click(textButton('Carte'));
       check(host.querySelector('[aria-label="7 MiaoCoins"]'),'Real album was changed');
       check(localWrites===0&&realWrites===0&&JSON.stringify(real)===before&&localStorage.getItem(chestStorageKey(scope))===original,'Sandbox leaked changes');
       click(button('Attiva modalità test'));click(textButton('Carte'));
       check(host.querySelector('[aria-label="1000 MiaoCoins"]'),'Re-entering test did not reset the sandbox');
      }finally{Storage.prototype.setItem=storageSet;flushSync(()=>root.unmount());localStorage.removeItem(chestStorageKey(scope));}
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
    <main id="fixture">${header}</main><div id="hub">${hub}</div><div id="album">${album}</div><div id="palette-test" class="bg-white dark:bg-pal-dark-card text-pal-deep dark:text-pal-mist"><button id="palette-button" class="bg-pal-royal text-pal-mist">Test</button><span id="palette-muted" class="dark:text-pal-lilac">Metadati</span></div><div id="search-fixture"></div><div id="hub-live-fixture"></div><div id="quest-live-fixture"></div><pre id="result">PENDING</pre><script src="search.js"></script>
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
      if(tabs.querySelectorAll('button').length!==3)throw Error('Missing source tab');
      for(const width of [240,280,320,384,480,720]){
        hub.style.width=width+'px';
        for(const btn of tabs.querySelectorAll('button')){
          const b=btn.getBoundingClientRect(),h=hub.getBoundingClientRect();
          if(b.left<h.left-1||b.right>h.right+1||b.height<44||btn.scrollWidth>btn.clientWidth+1)throw Error('Hub tab overflow '+width+' '+btn.textContent);
        }
      }
      const album=document.getElementById('album');
      const cards=Array.from(album.querySelectorAll('[data-miao-card]'));
      const categories=Array.from(album.querySelectorAll('[data-miao-category]'));
      if(cards.length!==36||categories.length!==3||categories.map(d=>d.dataset.miaoCategory).join(',')!=='cyberpunk,aldila,magia')throw Error('Missing MiaoCards categories');
      if(categories.map(d=>d.querySelector('[data-miao-category-count]').textContent).join(',')!=='9/12,2/12,2/12')throw Error('Wrong category progress counts');
      if(!categories[0].open||categories[1].open||categories[2].open)throw Error('Wrong initial album sections');
      categories[1].querySelector('summary').click();
      if(!categories[1].open)throw Error('Cannot open category');
      categories[1].querySelector('summary').click();
      if(categories[1].open)throw Error('Cannot close category');
      for(const category of categories)category.open=true;
      for(const width of [240,280,320,384,480,720]){
        album.style.width=width+'px';
        for(const dark of [false,true]){
          root.classList.toggle('dark',dark);
          const artworks=cards.map(c=>c.querySelector('[data-miao-card-art]').getBoundingClientRect());
          const buttons=cards.map(c=>c.querySelector('button[aria-label^="Ricicla doppione"]').getBoundingClientRect());
          for(let i=0;i<cards.length;i++){
            const item=cards[i],r=artworks[i],b=buttons[i],label=item.querySelector('[data-miao-card-label]');
            if(Math.abs(r.width/artworks[0].width-1)>.015||Math.abs(r.height/artworks[0].height-1)>.015||
              Math.abs(r.width/r.height-.5)>.01||Math.abs(b.left-r.left)>1||Math.abs(b.right-r.right)>1||
              getComputedStyle(label).textAlign!=='center'||r.left<album.getBoundingClientRect().left||r.right>album.getBoundingClientRect().right)
              throw Error('MiaoCard geometry '+width+' '+i);
            if((i%12)%3&&Math.abs(r.top-artworks[i-1].top)>1)throw Error('MiaoCard row not aligned');
            if((i%12)%3&&Math.abs(b.top-buttons[i-1].top)>1)throw Error('MiaoCard controls not aligned');
          }
        }
      }
      const headerMark=headers[0].querySelector('img[src="/brand/logo-light.webp"]');
      const darkMark=headers[0].querySelector('img[src="/brand/logo-dark.webp"]');
      root.classList.remove('dark');
      const lightWidth=headerMark.getBoundingClientRect().width;
      root.classList.add('dark');
      if(Math.abs(darkMark.getBoundingClientRect().width/lightWidth-1.055)>.01)throw Error('Dark logo optical size imbalance');
      root.dataset.palette='violet';root.dataset.design='minimal';root.dataset.personalPalette='true';
      for(const [key,value] of Object.entries({'--fm-bg':'#F1F1F1','--fm-surface':'#E3E4E5','--fm-text':'#112233','--fm-primary':'#113355','--fm-primary-ink':'#FFFFFF','--fm-accent':'#113355','--fm-accent-ink':'#FFFFFF','--fm-muted':'#445566','--fm-soft':'#DDEEFF'}))root.style.setProperty(key,value);
      root.classList.remove('dark');
      const surface=document.getElementById('palette-test'),button=document.getElementById('palette-button');
      if(getComputedStyle(surface).backgroundColor!=='rgb(227, 228, 229)'||getComputedStyle(button).color!=='rgb(255, 255, 255)')throw Error('Custom light palette style not applied');
      root.classList.add('dark');
      if(getComputedStyle(surface).backgroundColor!=='rgb(227, 228, 229)')throw Error('Custom dark palette style not applied');
      if(getComputedStyle(document.getElementById('palette-muted')).color!=='rgb(68, 85, 102)')throw Error('Custom dark secondary text is not muted');
      window.checkForegroundNativeTimers();
      window.checkFollowedSearch();
      window.checkHub270();
      window.checkQuestSandbox();
      document.getElementById('result').textContent='PASS '+checks;
    } catch(e) { document.getElementById('result').textContent='FAIL '+e.message; }
    </script>`);
  assert.ok(existsSync(fixture));
  const result=spawnSync(executable,['--headless','--no-sandbox','--disable-dev-shm-usage','--disable-background-networking','--disable-gpu','--window-size=800,1000','--user-data-dir='+join(temp,'profile'),'--dump-dom',pathToFileURL(fixture).href],{encoding:'utf8',timeout:60000,maxBuffer:8*1024*1024});
  assert.equal(result.status,0,result.error?.message||result.stderr?.slice(-2000));
  const report=result.stdout.match(/<pre id="result">([^<]+)<\/pre>/)?.[1];
  assert.equal(report,'PASS 2304',report||'Chromium did not complete the layout checks');
  console.log('Chromium header geometry:',report,'(6 headers × 6 widths × 8 font preferences × 4 text sizes × 2 themes; local fonts/fallbacks); hub tabs at six widths, custom palette CSS, native foreground timer cleanup, interactive search, toolbar geometry, menu actions, focus, outside dismissal and Android back, MiaoAlbum grid alignment in both themes, and MiaoQuest sandbox and chest shop isolation checked');
} finally {
  await server.close();
  rmSync(temp,{recursive:true,force:true});
}
