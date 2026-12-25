'use strict';
process.env.CONSEJO_PAUSA = process.env.CONSEJO_PAUSA || '0';
// Celular: si el reconocimiento de voz se detiene y no vuelve solo, el vigilante lo arranca de nuevo
process.env.GOOGLE_CLIENT_ID='c';process.env.GOOGLE_CLIENT_SECRET='x';process.env.CLAVE_CIFRADO='k';process.env.PUBLIC_DIR='/home/claude/nodejs/copiloto-servidor/public';
const pgfalso=require('./pgfalso');const db=require('../copiloto-servidor/src/db');db.usar(new pgfalso.Pool());
const S=require('../copiloto-servidor/src/server');
let ok=0,mal=0;const t=(n,c,x)=>{if(c)ok++;else{mal++;console.log('FALLA:',n,x===undefined?'':x);}};
(async()=>{await new Promise(r=>S.servidor.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+S.servidor.address().port;
const {chromium}=require('playwright');const nav=await chromium.launch({executablePath:'/usr/bin/google-chrome'});
const p=await nav.newPage({viewport:{width:390,height:844}});const err=[];p.on('pageerror',e=>err.push(e.message));
await p.addInitScript(()=>{localStorage.setItem('copiloto.guia.vista','1');
  // Reconocimiento falso: cuenta los arranques; el 2.º arranque falla (como en algunos celulares)
  window.__arranques=0;window.__instancias=[];
  function SR(){window.__instancias.push(this);this.lang='';}
  SR.prototype.start=function(){window.__arranques++;if(window.__arranques===2)throw new Error('InvalidStateError');var s=this;setTimeout(function(){s.onstart&&s.onstart();},50);};
  SR.prototype.stop=function(){var s=this;setTimeout(function(){s.onend&&s.onend();},20);};
  window.SpeechRecognition=SR;window.webkitSpeechRecognition=SR;});
await p.goto(base+'/');await p.waitForTimeout(600);
await p.evaluate(()=>document.getElementById('btnMic').click());await p.waitForTimeout(500);
t('arranca la voz',await p.evaluate(()=>window.__arranques)===1);
// el celular corta la voz: onend -> el reinicio automatico falla (2.º arranque)
await p.evaluate(()=>{const r=window.__instancias[window.__instancias.length-1];r.onend&&r.onend();});
await p.waitForTimeout(500);
t('el reinicio normal falló (se queda parada)',await p.evaluate(()=>window.__arranques)===2);
await p.waitForTimeout(7000);
t('el vigilante la vuelve a arrancar sola',await p.evaluate(()=>window.__arranques)>=3,await p.evaluate(()=>window.__arranques));
const n=await p.evaluate(()=>window.__arranques);await p.waitForTimeout(7000);
t('y no se queda reiniciando sin parar si está activa',await p.evaluate(()=>window.__arranques)===n,[n,await p.evaluate(()=>window.__arranques)]);
await p.evaluate(()=>document.getElementById('btnMic').click());const m=await p.evaluate(()=>window.__arranques);await p.waitForTimeout(7000);
t('al detener, no vuelve a arrancar',await p.evaluate(()=>window.__arranques)===m);
t('sin errores',!err.length,err);
await nav.close();console.log('prueba_voz_vigilante: '+ok+' bien, '+mal+' mal');process.exit(mal?1:0)})();
