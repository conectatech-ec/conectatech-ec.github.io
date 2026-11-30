'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {promisify}=require('node:util'),execFile=promisify(require('node:child_process').execFile),{chromium}=require(process.env.PLAYWRIGHT_PATH||'/opt/codex/cua_node/lib/node_modules/playwright');
const root=process.env.NAVIDAD_REPO||path.resolve(__dirname,'../../..'),base='4e7a085a72380323afc141ead6b505fcc7f5b8ff',origin='https://conectatech-ec.github.io',out=process.env.NAVIDAD_QA_OUT||'/tmp/conectatech-navidad-qa';
fs.mkdirSync(path.join(out,'descargas'),{recursive:true});const cache=new Map(),checks=[],errors=[];
const sha=b=>crypto.createHash('sha256').update(b).digest('hex'),check=(label,a,b)=>{assert.deepEqual(a,b,label);checks.push({prueba:label,correcto:true})};
const changed=new Set(['/index.html','/assets/presentacion-web/config.js','/assets/presentacion-web/portada.js','/assets/presentacion-web/estilos.css']);
async function publicFile(url){if(!cache.has(url))cache.set(url,(async()=>{const file=path.join(out,'descargas',sha(Buffer.from(url)));await execFile('curl',['--fail','--silent','--show-error','--retry','2','--retry-delay','1','--retry-all-errors','--max-time','35','--output',file,url],{maxBuffer:1024*1024});return fs.readFileSync(file)})());return cache.get(url)}
async function bytes(u,before,publicMode){
 if(publicMode)return publicFile(u.href);
 const name=decodeURIComponent(u.pathname)+(u.pathname.endsWith('/')?'index.html':'');
 if(before&&changed.has(name)){const key='base:'+name;if(!cache.has(key))cache.set(key,execFile('git',['show',base+':'+name.slice(1)],{cwd:root,encoding:'buffer',maxBuffer:10*1024*1024}).then(r=>r.stdout));return cache.get(key)}
 const file=path.resolve(root,'.'+name);if(!file.startsWith(root+path.sep))throw Error('Ruta no permitida');
 if(fs.existsSync(file)&&fs.statSync(file).isFile())return fs.readFileSync(file);
 return publicFile(origin+u.pathname+u.search);
}
async function session(browser,width,before=false,publicMode=false,motion='no-preference'){
 const ctx=await browser.newContext({viewport:{width,height:1600},locale:'es-EC',isMobile:width<=600,hasTouch:width<=600,reducedMotion:motion}),p=await ctx.newPage();
 p.on('pageerror',e=>errors.push(String(e)));
 await ctx.route('**/*',async r=>{const u=new URL(r.request().url());if(u.hostname!=='conectatech-ec.github.io')return r.abort();try{const body=await bytes(u,before,publicMode);await r.fulfill({body,contentType:({'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.ttf':'font/ttf'})[path.extname(u.pathname)]||(u.pathname.endsWith('/')?'text/html; charset=utf-8':'application/octet-stream')})}catch(e){errors.push(u.pathname+': '+String(e).slice(0,150));await r.abort()}});
 await p.clock.install({time:new Date('2026-11-29T18:00:00Z')});await p.clock.pauseAt(new Date('2026-11-29T18:00:00Z'));
 await p.goto(origin+'/?revision=navidad-20261129',{waitUntil:'domcontentloaded',timeout:90000});await p.locator('.pw-slide.is-active').waitFor({timeout:90000});
 await p.evaluate(async()=>{await document.fonts.ready;await Promise.all([...document.querySelectorAll('.pw-slide img,#featured img,#grid img,.pw-campaign img,header img,footer img')].map(im=>{im.loading='eager';return im.decode().catch(()=>{})}))});
 if(!before)await p.evaluate(async()=>{const im=new Image();im.src='/assets/presentacion-web/navidad-escenario.svg';await im.decode()});await p.clock.runFor(150);return {ctx,p};
}
async function snapshot(p){const r=await p.evaluate(()=>{
 const box=e=>{const b=e.getBoundingClientRect();return {width:b.width,height:b.height,x:b.x,y:b.y}};
 const header=document.querySelector('header'),gift=document.querySelector('.pw-campaign'),logo=header.querySelector('.brandlogo'),word=header.querySelector('.pw-brand-art');
 return {theme:document.body.dataset.ctTemporada,heading:document.querySelector('.ct-hero-copy h1').textContent,headerBackground:getComputedStyle(header).backgroundImage,headerSize:box(header),logo:box(logo),wordmark:box(word),logoHTML:logo.outerHTML,wordmarkHTML:word.outerHTML,
  badge:header.querySelector('.pw-brand-campaign')?.getAttribute('aria-label'),badgeImage:header.querySelector('.pw-brand-campaign img')?.getAttribute('src'),badgeLoaded:!!header.querySelector('.pw-brand-campaign img')?.naturalWidth,
  products:JSON.stringify(products),metadata:JSON.stringify(catalogMeta),catalog:document.querySelector('#grid').outerHTML,featured:document.querySelector('#featured').outerHTML,slides:[...document.querySelectorAll('.pw-slide')].map(e=>e.innerHTML),gift:gift.outerHTML,giftHeight:gift.getBoundingClientRect().height,footer:document.querySelector('footer').outerHTML,columns:getComputedStyle(document.querySelector('#grid')).gridTemplateColumns.split(/\s+/).length,
  photos:[...document.querySelectorAll('.pw-slide img,#featured img,#grid img')].map(im=>({src:im.getAttribute('src'),loaded:im.complete&&im.naturalWidth>0})),links:[...document.querySelectorAll('.pw-slide a,#featured a,#grid a')].map(a=>a.getAttribute('href')),
  heroBackground:getComputedStyle(document.querySelector('.pw-hero')).backgroundImage,overflow:document.documentElement.scrollWidth>innerWidth,legacyVisible:[...document.querySelectorAll('.pw-logo-season,.pw-bats,.pw-web,.pw-luna-iluminada')].some(e=>!!e.getClientRects().length&&getComputedStyle(e).display!=='none')};
 });for(const k of ['products','metadata','catalog','featured','slides','gift','footer','photos','links']){r[k+'SHA']=sha(Buffer.from(typeof r[k]==='string'?r[k]:JSON.stringify(r[k])))}return r}
async function interactions(ctx,p,width){
 const active=()=>p.locator('.pw-slide.is-active').getAttribute('data-sku');let first=await active();
 await p.mouse.move(0,0);await p.clock.runFor(3300);await p.waitForTimeout(50);check(width+' avance automático sin pulsar play',await active()!==first,true);
 first=await active();await p.locator('[data-pw-next]').click();await p.clock.runFor(50);check(width+' avance manual conservado',await active()!==first,true);
 await p.locator('.pw-campaign summary').click();check(width+' condiciones abren',await p.locator('.pw-campaign details').evaluate(e=>e.open),true);await p.locator('.pw-campaign summary').click();
 await p.locator('.pw-banner-open').click();check(width+' banner original ampliable',await p.locator('.pw-banner-dialog').evaluate(e=>e.open),true);await p.locator('.pw-banner-dialog form button').click();
 const link=p.locator('.pw-slide.is-active .pw-slide-buy'),target=await link.getAttribute('href');let destination;
 await ctx.route(url=>url.hostname==='wa.me',r=>{destination=r.request().url();return r.fulfill({contentType:'text/html',body:'<!doctype html><title>Destino verificado</title>'})});
 const [tab]=await Promise.all([p.waitForEvent('popup'),link.click()]);await tab.waitForLoadState('domcontentloaded');check(width+' compra WhatsApp conserva destino',destination,target);await tab.close();
 const sku=await p.locator('#grid [data-sku]').first().getAttribute('data-sku');await p.locator('#q').fill(sku);check(width+' búsqueda por SKU',await p.locator('#grid [data-sku="'+sku+'"]').count(),1);await p.locator('#q').fill('');
 await p.clock.setSystemTime(new Date('2027-01-01T18:00:00Z'));await p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
 check(width+' identidad automática en enero',await p.locator('body').getAttribute('data-ct-temporada'),'identidad');check(width+' detalle navideño se retira',await p.locator('.pw-brand-campaign img').count(),0);check(width+' titular habitual vuelve',await p.locator('.ct-hero-copy h1').textContent(),'Tu mundo más conectado');
}
(async()=>{
 const publicMode=process.env.NAVIDAD_PUBLICA==='1';const approved=publicMode?JSON.parse(fs.readFileSync(path.join(out,'resultado-local.json'))):null;const sources=[];
 if(publicMode)for(const [url,file] of [[origin+'/?navidad-verificacion='+Date.now(),'index.html'],[origin+'/assets/presentacion-web/estilos.css?v=33','assets/presentacion-web/estilos.css'],[origin+'/assets/presentacion-web/config.js?v=14','assets/presentacion-web/config.js'],[origin+'/assets/presentacion-web/portada.js?v=24','assets/presentacion-web/portada.js'],[origin+'/assets/presentacion-web/navidad-marca-detalle.svg','assets/presentacion-web/navidad-marca-detalle.svg'],[origin+'/assets/presentacion-web/navidad-escenario.svg','assets/presentacion-web/navidad-escenario.svg'],[origin+'/assets/presentacion-web/banner-regalos-original.png','assets/presentacion-web/banner-regalos-original.png'],[origin+'/assets/presentacion-web/marca-trazos-originales.svg','assets/presentacion-web/marca-trazos-originales.svg'],[origin+'/logo-conectatech.png','logo-conectatech.png']]){const digest=sha(await publicFile(url));check('SHA público '+file,digest,sha(fs.readFileSync(root+'/'+file)));sources.push({archivo:file,url,sha256:digest});}
 const browser=await chromium.launch({headless:true,executablePath:'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']}),results=[];
 try{
 for(const width of [1440,1100,900,768,600,390,360,320]){const row={width};for(const before of [true,false]){
  if(publicMode&&before)continue;const mode=before?'antes':(publicMode?'publica':'navidad');const {ctx,p}=await session(browser,width,before,publicMode&&!before);
  try{row[mode]=await snapshot(p);if([1440,390].includes(width)){for(const [name,sel] of [['encabezado','header'],['vitrina','.pw-hero'],['destacados','#destacados'],['regalos','.pw-campaign']])await p.locator(sel).screenshot({path:path.join(out,mode+'-'+width+'-'+name+'.jpg'),type:'jpeg',quality:91,animations:'disabled'})}
   if(!before){const r=row[mode];check(width+' Navidad activa',r.theme,'navidad');check(width+' mensaje navideño visible',r.heading,'Esta Navidad,regala conexión.');check(width+' fondo navideño propio',r.heroBackground.includes('navidad-escenario.svg'),true);check(width+' detalle de marca navideño',r.badgeImage,'/assets/presentacion-web/navidad-marca-detalle.svg');check(width+' detalle cargado',r.badgeLoaded,true);check(width+' sin Halloween visible',r.legacyVisible,false);check(width+' sin desbordamiento',r.overflow,false);check(width+' fotos comerciales cargadas',r.photos.every(im=>im.loaded),true);if([1440,390].includes(width))await interactions(ctx,p,width)}
  }finally{await ctx.close()}
 }
 if(!publicMode)for(const key of ['headerBackground','headerSize','logo','wordmark','logoHTML','wordmarkHTML','productsSHA','metadataSHA','catalogSHA','featuredSHA','slidesSHA','giftSHA','giftHeight','footerSHA','columns','photosSHA','linksSHA'])check(width+' conserva '+key,row.navidad[key],row.antes[key]);
 if(publicMode){const ref=approved.resultados.find(r=>r.width===width).navidad;for(const key of ['theme','heading','headerBackground','headerSize','logo','wordmark','logoHTML','wordmarkHTML','badge','badgeImage','badgeLoaded','productsSHA','metadataSHA','catalogSHA','featuredSHA','slidesSHA','giftSHA','giftHeight','footerSHA','columns','photosSHA','linksSHA','heroBackground','overflow','legacyVisible'])check(width+' público coincide con validado '+key,row.publica[key],ref[key]);}
 const compact={width};for(const mode of ['antes','navidad','publica'])if(row[mode]){compact[mode]={...row[mode]};for(const k of ['products','metadata','catalog','featured','slides','gift','footer','photos','links'])delete compact[mode][k]}
 results.push(compact);console.log(JSON.stringify({width,modo:publicMode?'publica':'local',correcto:true}));
 }
 const {ctx,p}=await session(browser,390,false,publicMode,'reduce');try{const first=await p.locator('.pw-slide.is-active').getAttribute('data-sku');await p.clock.runFor(10000);check('Movimiento reducido sin avance automático',await p.locator('.pw-slide.is-active').getAttribute('data-sku'),first);await p.locator('[data-pw-next]').click();await p.clock.runFor(50);check('Movimiento reducido permite navegación manual',await p.locator('.pw-slide.is-active').getAttribute('data-sku')!==first,true)}finally{await ctx.close()}
 check('Sin errores de JavaScript o recursos',errors,[]);
 const report={estado:'CORRECTO',publicacionVerificada:publicMode,base,motor:await browser.version(),fecha:new Date().toISOString(),commitPublicacion:process.env.NAVIDAD_DEPLOY_SHA,runPages:process.env.NAVIDAD_PAGES_RUN,fuentes:sources,comprobaciones:checks,resultados:results};fs.writeFileSync(path.join(out,publicMode?'resultado-publico.json':'resultado-local.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({estado:'CORRECTO',pruebas:checks.length}));
 }finally{await browser.close()}
})().catch(e=>{console.error(String(e).slice(0,3500));process.exit(1)});
