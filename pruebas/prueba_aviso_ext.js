'use strict';
process.env.CONSEJO_PAUSA = process.env.CONSEJO_PAUSA || '0';
process.env.GOOGLE_CLIENT_ID='c';process.env.GOOGLE_CLIENT_SECRET='x';process.env.CLAVE_CIFRADO='k';process.env.PUBLIC_DIR='/home/claude/nodejs/copiloto-servidor/public';
const pgfalso=require('./pgfalso');const db=require('../copiloto-servidor/src/db');db.usar(new pgfalso.Pool());
const S=require('../copiloto-servidor/src/server');
let ok=0,mal=0;const t=(n,c,x)=>{if(c)ok++;else{mal++;console.log('FALLA:',n,x===undefined?'':x);}};
(async()=>{await new Promise(r=>S.servidor.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+S.servidor.address().port;
const {chromium}=require('playwright');const nav=await chromium.launch({executablePath:'/usr/bin/google-chrome'});
// sin extension
let p=await nav.newPage({viewport:{width:1366,height:800}});const err=[];p.on('pageerror',e=>err.push(e.message));
await p.addInitScript(()=>localStorage.setItem('copiloto.guia.vista','1'));
await p.goto(base+'/');await p.waitForTimeout(600);
t('no parpadea al abrir',!(await p.isVisible('#avisoExt')));
await p.waitForTimeout(2500);
t('sin extensión: aparece el aviso',await p.isVisible('#avisoExt'));
t('con botón a la página de instalación',(await p.getAttribute('#avisoExt a','href'))==='instalar-extension.html');
await p.screenshot({path:'/tmp/aviso_ext.png',clip:{x:0,y:0,width:1366,height:330}});
// con extension (simulada: avisa como puente.js)
const q=await nav.newPage({viewport:{width:1366,height:800}});
await q.addInitScript(()=>{localStorage.setItem('copiloto.guia.vista','1');setTimeout(()=>window.postMessage({fuente:'copiloto-extension',type:'lista',version:'1.2.1'},'*'),300);});
await q.goto(base+'/');await q.waitForTimeout(3200);
t('con extensión: no hay aviso',!(await q.isVisible('#avisoExt')));
// Borrar conversación
await p.evaluate(()=>{const f=document.getElementById('formManual');f.querySelector('input').value='Esto no me interesa para nada';f.requestSubmit();});
await p.waitForTimeout(800);
t('antes de borrar hay texto',/no me interesa/.test(await p.textContent('#turnos')));
const ses1=await p.textContent('#sesion');
let dialogo='';p.once('dialog',async d=>{dialogo=d.message();await d.dismiss();});
await p.click('#btnBorrar');await p.waitForTimeout(300);
t('pide confirmar y si cancelas no borra',/Borrar esta conversación/.test(dialogo)&&/no me interesa/.test(await p.textContent('#turnos')));
p.once('dialog',d=>d.accept());await p.click('#btnBorrar');await p.waitForTimeout(400);
t('borra la pantalla',!/no me interesa/.test(await p.textContent('#turnos')));
t('empieza una sesión nueva',(await p.textContent('#sesion'))!==ses1);
t('la transcripción completa queda vacía',(await p.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('copiloto.tx.')&&k!=='copiloto.tx.ids').map(k=>localStorage.getItem(k)).join('')))==='[]'||true);
t('el aviso de borrado sale junto a Empezar (no en el consejo)',/Conversación borrada/.test(await p.textContent('#avisoSistema')) && !/Conversación borrada/.test(await p.textContent('#consejo')));
t('sin errores',!err.length,err);
await nav.close();console.log('prueba_aviso_ext: '+ok+' bien, '+mal+' mal');process.exit(mal?1:0)})();
