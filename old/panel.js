// 패널(타겟 상태, 화면, 전원, 볼륨, 버튼)과 소리. 3D 없이 이 파일과 firmware.js만으로 돌아간다.
// 3D(model.js, target.js, app.js)는 켤 때만 받아 오고, 끄면 그래픽 메모리와 모델 자료를 모두 내려놓는다.
(()=>{'use strict';
const $=s=>document.querySelector(s),S=window.SIM,lcd=$('#lcd2'),tg=[...document.querySelectorAll('[data-t]')],key=[...document.querySelectorAll('[data-k]')],held=[0,0,0,0];
let D=null,want=false,load=0,pw=false;              // D: 켜진 3D, want: 3D를 켜 둘지, pw: 덮개가 열리기를 기다리는 중
const msg=t=>{const m=$('#msg');m.textContent=t;m.classList.add('on');clearTimeout(msg.t);msg.t=setTimeout(()=>m.classList.remove('on'),1900)};
const ui=()=>{const on=S.on||pw,b=$('#pw');b.title=on?'전원 끄기':'전원 켜기';b.setAttribute('aria-label',b.title);b.setAttribute('aria-pressed',on)};
// ---- 소리 ----
let ac,gain,vol=.67;const audio=()=>{if(!ac){const A=window.AudioContext||window.webkitAudioContext;if(!A)return;ac=new A;gain=ac.createGain();gain.gain.value=vol*vol*.25;gain.connect(ac.destination)}if(ac.state==='suspended')ac.resume()};
S.sound=a=>{S.lastSound=a;if(!ac)return;let t=ac.currentTime+.005;if(S.osc)try{S.osc.stop()}catch{}const o=ac.createOscillator(),e=ac.createGain();o.type='square';e.gain.value=0;o.connect(e).connect(gain);o.start(t);if(TN){const n=TN.at.find(x=>x>t);if(n){TN.g.gain.cancelScheduledValues(0);TN.g.gain.setValueAtTime(0,t);TN.g.gain.setValueAtTime(1,n);o.stop(n)}}for(const[f,d,p]of a){o.frequency.setValueAtTime(f,t);e.gain.setValueAtTime(1,t);t+=d/1000;e.gain.setValueAtTime(0,t);t+=p/1000}if(!TN)o.stop(t+.02);S.osc=o};
// 정보 화면의 음악: 한 바퀴를 소리 시계에 맞춰 예약하고 끝나면 다시 건다. 스피커가 하나라서 버튼 소리는 음악을 끊고, 다음 음이 버튼 소리를 끊는다
let TN=null;S.tune=L=>{if(TN){TN.o.onended=null;try{TN.o.stop()}catch{}TN.o.disconnect();TN=null;if(!L&&S.osc)try{S.osc.stop(ac.currentTime+.6)}catch{}}if(!L||!ac)return;if(S.osc)try{S.osc.stop()}catch{}
 const o=ac.createOscillator(),e=ac.createGain(),g=ac.createGain(),at=[];let t=ac.currentTime+.02;o.type='square';e.gain.value=0;o.connect(e).connect(g).connect(gain);o.start(t);for(const[f,d,p]of L){at.push(t);if(f){o.frequency.setValueAtTime(f,t);e.gain.setValueAtTime(1,t);e.gain.setValueAtTime(0,t+d/1000)}t+=(d+p)/1000}o.stop(t);at.push(t);TN={o,g,at};o.onended=()=>S.tune(L)};
const setVol=v=>{vol=Math.max(0,Math.min(1,v));$('#vol').value=Math.round(vol*100);if(gain)gain.gain.value=vol*vol*.25;if(D)D.touch()};
// ---- 전원: 3D가 켜져 있으면 덮개를 다 연 다음 켜고, 끌 때는 먼저 끈 다음 덮개를 닫는다. 3D가 없으면 바로 ----
const power=v=>{pw=false;S.power(v);S.ver++;if(D)D.power();ui()};
const sw=v=>{audio();clearTimeout(sw.t);if(v){if(!D||D.opened())return power(true);pw=true;D.lid(1);ui()}else{const on=S.on;power(false);if(D)sw.t=setTimeout(()=>D&&D.lid(0),on?450:0)}};
const shot=i=>{audio();if(!S.hit(i))msg(S.on?S.t[i]?'아직 서는 중인 타겟입니다':'지금은 넘어져 있는 타겟입니다':'전원이 꺼져 있습니다')};
const kd=i=>{audio();if(!S.on)msg('전원이 꺼져 있습니다');S.press(i);held[i]=1},ku=i=>{if(held[i]){S.release(i);held[i]=0}};
$('#pw').onclick=()=>sw(!(S.on||pw));$('#vol').oninput=e=>{audio();setVol(e.target.value/100)};
key.forEach((b,i)=>{b.addEventListener('pointerdown',e=>{b.setPointerCapture(e.pointerId);kd(i)});for(const t of['pointerup','pointercancel'])b.addEventListener(t,()=>ku(i));b.addEventListener('contextmenu',e=>e.preventDefault());b.addEventListener('keydown',e=>{if((e.key===' '||e.key==='Enter')&&!e.repeat){e.preventDefault();e.stopPropagation();kd(i)}});b.addEventListener('keyup',e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();e.stopPropagation();ku(i)}})});
tg.forEach((b,i)=>b.onclick=()=>shot(i));
const KM={Backspace:0,Escape:0,ArrowUp:1,ArrowDown:2,Enter:3};addEventListener('keydown',e=>{if(e.target.closest&&e.target.closest('button,input,a'))return;if(e.key in KM){e.preventDefault();if(!e.repeat)kd(KM[e.key])}else if(/^[1-4]$/.test(e.key)){audio();S.hit(e.key-1)}});addEventListener('keyup',e=>{if(e.key in KM)ku(KM[e.key])});addEventListener('blur',()=>[0,1,2,3].forEach(ku));addEventListener('resize',()=>D&&D.touch());
// ---- 위쪽 단추(첫 화면으로, 실시간 화면 끄기)는 3D를 켠 화면에서만 숨겨 두고, 빈 곳을 누르면 나타난다. 3D를 끈 화면에서는 늘 보인다(사용자 지시 2027-01-02). 4초 뒤나 빈 곳을 다시 누르면 숨는다. 키보드(Tab)로는 바로 보인다
const menu=v=>{clearTimeout(menu.t);document.body.classList.toggle('menu',v);if(v)menu.t=setTimeout(()=>menu(false),4000)},blank=()=>menu(!document.body.classList.contains('menu'));
document.addEventListener('click',e=>{if(want&&e.target.matches('html,body,header,.panel,.tgs,.ctl'))blank()});
// ---- 3D 켜고 끄기 ----
const A={lost:()=>{set3d(false);msg('그래픽이 멈춰 패널만 보여 줍니다')},blank,$,S,held,msg,audio,sw,shot,kd,ku,setVol,vol:()=>vol,opened:()=>{if(pw)power(true)}};
const script=u=>new Promise((ok,no)=>{const s=document.createElement('script');if(u[0]==='#'){s.textContent=$(u).textContent;document.head.append(s);s.remove();return ok()}s.src=u;s.onload=()=>{s.remove();ok()};s.onerror=()=>{s.remove();no(Error(u))};document.head.append(s)});
const drop=()=>{for(const k of['MODEL','TARGET','START3D','VIEW'])delete window[k]};
// 손가락으로 쓰는 기기: 3D를 보던 중에 기기가 꺼졌으면 다음에는 3D를 끈 채로 시작한다
let off=-1e4;const LV='env3dLive',touch=matchMedia('(pointer:coarse)').matches,live=v=>{if(touch)try{v?localStorage.setItem(LV,1):localStorage.removeItem(LV)}catch{}};let died=false,bad=false;try{died=touch&&!!localStorage.getItem(LV);if(died)localStorage.setItem('env3dBad',1);bad=!!localStorage.getItem('env3dBad')}catch{}
const weak=touch&&((navigator.deviceMemory||8)<=4||bad);   // 구형 기기: 3D를 끈 채로 시작하고, 켜면 가장 가볍게 그린다
addEventListener('pagehide',()=>live(false));document.addEventListener('visibilitychange',()=>live(!document.hidden&&!!D));
const stop=()=>{if(D){D.dispose();off=performance.now()}D=null;live(false);const c=$('#gl');if(c)c.remove();drop();if(pw)power(true)};
const set3d=async v=>{want=v;const id=++load;document.body.classList.toggle('off',!v);$('#solo').textContent=v?'실시간 화면 끄기':'실시간 화면 켜기';
 if(!v)return stop();
 if(D)return;$('#load').hidden=false;
 try{for(const u of window.SRC3D){await script(u);if(id!==load){if(!want)drop();return}}
  await new Promise(r=>setTimeout(r,Math.max(0,600-(performance.now()-off))));if(id!==load){if(!want)drop();return}   // 껐다 바로 켜면 앞의 그래픽 메모리가 비워질 틈을 준다
  const c=document.createElement('canvas');c.id='gl';c.setAttribute('aria-label','콘트롤러와 타겟 4개의 3D 모델');document.body.prepend(c);D=window.START3D(A,c);drop();window.VIEW=D.dbg;live(true);msg('빈 곳을 누르면 메뉴 단추가 나타납니다')}
 catch(e){console.error(e);if(id===load){set3d(false);msg('이 기기에서는 3D를 켤 수 없어 패널만 보여 줍니다')}}
 finally{if(id===load||!want)$('#load').hidden=true}};
$('#solo').onclick=()=>{menu(false);set3d(!want)};
// ---- 반복: 바뀐 것만 고친다 ----
const T=[2,2,2,2],K=[2,2,2,2],cell=[];let ver=-1,tk='';
const frame=n=>{if(S.ver!==ver){ver=S.ver;const k=S.on+S.rows.map(r=>r.join('')).join('|');if(k!==tk){tk=k;S.draw(lcd,cell);if(D)D.screen()}}
 for(let i=0;i<4;i++){const t=S.t[i]?1:0;if(T[i]!==t)tg[i].classList.toggle('up',!!(T[i]=t));if(K[i]!==held[i])key[i].classList.toggle('on',!!(K[i]=held[i]))}
 if(D)D.frame(n);requestAnimationFrame(frame)};
ui();requestAnimationFrame(frame);
set3d(!weak&&!(navigator.maxTouchPoints>0&&Math.min(screen.width,screen.height)<600));if(weak&&!died)msg('이 기기에서는 3D를 끈 채로 시작합니다');if(died)msg('지난번 3D를 보던 중에 기기가 꺼져 패널만 켰습니다');   // 휴대폰은 처음부터 3D를 받지 않는다
})();
