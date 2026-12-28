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
  const cssFiles=readdirSync('dist/assets').filter(name=>name.endsWith('.css'));
  assert.ok(cssFiles.length,'Production CSS missing: run npm run build first');
  const css=cssFiles.map(name=>readFileSync(join('dist/assets',name),'utf8')).join('\n');
  const titles=['Oggi','Feed','Seguiti','Salvati','Avvisi','Opzioni'];
  const header=titles.map((title,i)=>renderToStaticMarkup(React.createElement(MainSectionHeader,{
    title,actions:React.createElement(React.Fragment,null,...Array.from({length:i===0?3:2},(_,j)=>
      React.createElement('button',{key:j,type:'button','aria-label':'Azione '+j,className:'min-w-[44px] min-h-[44px]'},'•')))
  }))).join('');
  const fixture=join(temp,'headers.html');
  writeFileSync(fixture,`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}</style>
    <main id="fixture">${header}</main><pre id="result">PENDING</pre>
    <script>
    try {
      let checks=0; const root=document.documentElement, fixture=document.getElementById('fixture');
      const headers=Array.from(document.querySelectorAll('[data-main-section-header]'));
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
      document.getElementById('result').textContent='PASS '+checks;
    } catch(e) { document.getElementById('result').textContent='FAIL '+e.message; }
    </script>`);
  assert.ok(existsSync(fixture));
  const result=spawnSync(executable,['--headless','--no-sandbox','--disable-dev-shm-usage','--disable-background-networking','--disable-gpu','--window-size=800,1000','--user-data-dir='+join(temp,'profile'),'--dump-dom',pathToFileURL(fixture).href],{encoding:'utf8',timeout:60000,maxBuffer:8*1024*1024});
  assert.equal(result.status,0,result.error?.message||result.stderr?.slice(-2000));
  const report=result.stdout.match(/<pre id="result">([^<]+)<\/pre>/)?.[1];
  assert.equal(report,'PASS 2304',report||'Chromium did not complete the layout checks');
  console.log('Chromium header geometry:',report,'(6 headers × 6 widths × 8 font preferences × 4 text sizes × 2 themes; local fonts/fallbacks)');
} finally {
  await server.close();
  rmSync(temp,{recursive:true,force:true});
}
