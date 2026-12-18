const fs=require('fs'),vm=require('vm'),assert=require('assert'),path=require('path'),os=require('os');
const source=process.argv[2]||path.join(__dirname,'LYS_PET_分光盒裁切生成器_V0.3.html');
const out=process.argv[3]||fs.mkdtempSync(path.join(os.tmpdir(),'lys-pet-test-'));fs.mkdirSync(out,{recursive:true});
const html=fs.readFileSync(source,'utf8');
const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];fs.writeFileSync(out+'/v03_script.js',script);
const E={};function el(id){return E[id]??=({value:({mode:'screen',w:'40.6',d:'30.5',t:'0.5',m:'0.5'})[id]??'',checked:true,innerHTML:'',textContent:'',attrs:{},handlers:{},classList:{toggle(){}},setAttribute(k,v){this.attrs[k]=v},addEventListener(k,f){this.handlers[k]=f},setPointerCapture(){}})}
function btn(id,dataset){return Object.assign(el(id),{dataset})}
const selectors={'.preset':['mini','pocket','box'].map(n=>btn('preset-'+n,{preset:n})),'.tab':['list','a4','net'].map(n=>btn('tab-'+n,{tab:n})),'.orient-btn':['landscape','portrait'].map(n=>btn('orient-'+n,{orientation:n})),'.preview-mode':['product','fold'].map(n=>btn('preview-'+n,{preview:n})),'.fold-step':Array.from({length:7},(_,n)=>btn('fold-step-'+n,{step:String(n)})),'.view-btn':['iso','front','side','top'].map(n=>btn('view-'+n,{view:n}))};
const ctx=vm.createContext({document:{getElementById:el,querySelectorAll:s=>selectors[s]||[]},window:{},console,setTimeout,requestAnimationFrame:f=>{ctx.pending=f;return 1},cancelAnimationFrame:()=>{ctx.pending=null}});
vm.runInContext(script,ctx);
const api=ctx.window.LYSPET;
const fire=(id,k='click',e={})=>el(id).handlers[k](e);
assert(el('overall').textContent.includes('42.6 × 32.5 × 32.5'));
let cases=[];
for(const name of ['mini','pocket','box']){fire('preset-'+name);
 for(const dir of ['landscape','portrait']){fire('orient-'+dir);
  const s=vm.runInContext('state',ctx);
  const dims=api.orientedDims(api.PRESETS[name].w,api.PRESETS[name].d,dir);
  assert.equal(s.w,dims.w);assert.equal(s.d,dims.d);
  const p=api.packFlat(s),net=api.getNet(s);
  assert(api.validateFlat(p.pages)&&p.pages.flat().length===7&&p.pages.length===1&&net.fit&&net.slots.length===6);
  for(const tab of ['list','a4','net']){fire('tab-'+tab);assert(el('content').innerHTML.length>100);if(tab!=='list'){const pages=vm.runInContext('currentPages',ctx);assert.equal(pages.length,1);assert(pages[0].includes(dir==='portrait'?'竖屏':'横屏'));assert(pages[0].includes('width="210mm"'));fs.writeFileSync(out+'/'+name+'_'+dir+'_'+tab+'.svg',pages[0]);}}
  for(const view of ['iso','front','side','top']){fire('view-'+view);let m=el('preview3d').innerHTML;assert(m.includes('polygon')&&!m.includes('NaN')&&!m.includes('Infinity'));if(name==='box')fs.writeFileSync(out+'/box_'+dir+'_'+view+'.svg','<svg xmlns="http://www.w3.org/2000/svg" width="640" height="355" viewBox="0 0 640 355">'+m+'</svg>')}
  cases.push({name,dir,W:s.W,D:s.D,netFit:net.fit,slots:net.slots.length});
 }}
fire('preset-box');fire('orient-portrait');assert(el('overall').textContent.includes('38.6 × 50.8 × 50.8'));
fire('view-iso');const orig=el('preview3d').innerHTML;fire('preview3d','pointerdown',{button:0,clientX:10,clientY:10,pointerId:1});fire('preview3d','pointermove',{clientX:55,clientY:32,pointerId:1});fire('preview3d','pointerup',{pointerId:1});assert(el('preview3d').innerHTML!==orig);
el('rays').checked=false;fire('rays','change');assert(!el('preview3d').innerHTML.includes("marker-end='url(#rayArrow)'"));el('rays').checked=true;fire('rays','change');assert(el('preview3d').innerHTML.includes("marker-end='url(#rayArrow)'"));
let sweep=0;for(let w=10;w<=300;w+=7.5)for(let d=10;d<=300;d+=7.5)for(const dir of ['landscape','portrait']){const s=api.calculate({...api.orientedDims(w,d,dir),mode:'screen',t:.5,m:.5,orientation:dir}),a=api.packFlat(s);assert(api.validateFlat(a.pages)&&a.pages.flat().length+a.oversize.length===7);sweep++}
fire('tab-net');el('w').value='300';fire('w','input');assert(el('content').innerHTML.includes('超过 A4')&&vm.runInContext('currentPages.length',ctx)===0);
fire('preset-mini');el('t').value='.7';fire('t','input');assert(el('content').innerHTML.includes('其他板厚仅展示'));
console.log(JSON.stringify(cases,null,2));console.log('PASS: 6 preset orientations, 18 tabs, 24 view changes, pointer-drag, ray toggle, '+sweep+' layout cases, oversize & thickness guards')

const norm=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
const near=(a,b,msg)=>assert(norm(a,b)<1e-7,msg+' '+JSON.stringify([a,b]));
const center=p=>p.points.reduce((a,q)=>a.map((v,i)=>v+q[i]/p.points.length),[0,0,0]);
const shoelace=ps=>Math.abs(ps.reduce((a,p,i)=>a+p[0]*ps[(i+1)%ps.length][1]-p[1]*ps[(i+1)%ps.length][0],0)/2);
let frames=0;
for(const name of ['mini','pocket','box']) for(const dir of ['landscape','portrait']){
 fire('preset-'+name);fire('orient-'+dir);fire('preview-fold');
 const s=vm.runInContext('state',ctx),net=api.getNet(s),f0=api.foldGeometry(net,0),f6=api.foldGeometry(net,6),get=(g,id)=>g.panels.find(p=>p.id===id);
 assert(Math.abs(f0.panels.filter(p=>p.flat).reduce((a,p)=>a+shoelace(p.flat),0)-shoelace(net.outline))<1e-6,'cut area equality');
 for(const p of f0.panels.filter(p=>p.flat))p.flat.forEach(([u,v],i)=>near(p.points[i],[u,net.D,net.H-v],p.id+' flat matching'));
 const m=get(f6,'mirror');
 near(m.points[0],[net.dm,net.D,0],'mirror root');
 const edge=(e,s)=>{const a=center(get(f6,e)),b=center(get(f6,s));near([a[1],a[2]],[b[1],b[2]],e+' slot yz');};
 edge('earR','slot4');edge('earL','slot5');
 // Exact slot/tongue centerline alignment on rear panel, independent of tab projection.
 for (const [id,slot] of [['seamTab0','slot0'],['seamTab1','slot1'],['topTab','slot2'],['bottomTab','slot3']]){
  const a=center(get(f6,id)),b=center(get(f6,slot));near([a[0],a[2]],[b[0],b[2]],id+' slot xz');assert(a[1]>net.D);
 }
 for(let j=0;j<=60;j++) {const t=j/10;const g=api.foldGeometry(net,t);
  for(const p of g.panels)assert(p.points.flat().every(Number.isFinite));
  for(const view of ['iso','side','top','front']){const svg=api.makeFold3D(s,api.CAMERA[view],t);assert(svg.includes('path')&&!svg.includes('NaN')&&!svg.includes('Infinity'));frames++}
 }
 for(let step=0;step<=6;step++){
  fire('fold-step-'+step);assert.equal(vm.runInContext('foldProgress',ctx),step);
  if(name==='box')fs.writeFileSync(out+'/fold_'+dir+'_'+step+'.svg','<svg xmlns="http://www.w3.org/2000/svg" width="640" height="355" viewBox="0 0 640 355">'+el('preview3d').innerHTML+'</svg>');
 }
 fire('foldReset');assert.equal(vm.runInContext('foldProgress',ctx),0);
 fire('foldPlay');assert(vm.runInContext('foldRunning',ctx));
 ctx.pending(100);ctx.pending(200);assert(vm.runInContext('foldProgress',ctx)>0);
 fire('foldPlay');assert(!vm.runInContext('foldRunning',ctx));
 el('foldRange').value='3.5';fire('foldRange','input');assert.equal(vm.runInContext('foldProgress',ctx),3.5);
 fire('foldNext');assert.equal(vm.runInContext('foldProgress',ctx),4);fire('foldPrev');assert.equal(vm.runInContext('foldProgress',ctx),3);
 fire('preview-product');assert(el('foldControls').hidden);
}
console.log('PASS: '+frames+' animated views, exact flat outline area, hinge and six slot/tab alignment, playback/seek step controls');
fire('preset-box');fire('orient-landscape');fire('preview-fold');fire('foldFocus');
assert.equal(vm.runInContext('foldProgress',ctx),3);assert(vm.runInContext('foldFocus',ctx));assert(el('preview3d').innerHTML.includes('左耳 ↔ 左斜槽'));
fs.writeFileSync(out+'/fold_focus.svg','<svg xmlns="http://www.w3.org/2000/svg" width="640" height="355" viewBox="0 0 640 355">'+el('preview3d').innerHTML+'</svg>');
fire('foldFocus');assert(!vm.runInContext('foldFocus',ctx));fire('foldFocus');fire('foldReset');assert(!vm.runInContext('foldFocus',ctx));console.log('PASS focus toggle and reset');

console.log('Test artifacts: '+out)
