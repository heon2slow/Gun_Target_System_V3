// 펌웨어 1.3.0의 화면과 동작을 브라우저용으로 다시 쓴 것 (실제 기기의 20x4 문자 LCD와 같은 글자 배치)
(()=>{
const F5='0000000000|00005F0000|0007000700|147F147F14|242A7F2A12|2313086462|3649552250|0005030000|001C224100|0041221C00|14083E0814|08083E0808|0050300000|0808080808|0060600000|2010080402|3E5149453E|00427F4000|4261514946|2141454B31|1814127F10|2745454539|3C4A494930|0171090503|3649494936|064949291E|0036360000|0056360000|0814224100|1414141414|0041221408|0201510906|324979413E|7E1111117E|7F49494936|3E41414122|7F4141221C|7F49494941|7F09090901|3E4149497A|7F0808087F|00417F4100|2040413F01|7F08142241|7F40404040|7F020C027F|7F0408107F|3E4141413E|7F09090906|3E4151215E|7F09192946|4649494931|01017F0101|3F4040403F|1F2040201F|3F4038403F|6314081463|0708700807|6151494543|007F414100|0204081020|0041417F00|0402010204|4040404040|0001020400|2054545478|7F48444438|3844444420|384444487F|3854545418|087E090102|0C5252523E|7F08040478|00447D4000|2040443D00|7F10284400|00417F4000|7C04180478|7C08040478|3844444438|7C14141408|081414187C|7C08040408|4854545420|043F444020|3C4040207C|1C2040201C|3C4030403C|4428102844|0C5050503C|4464544C44|0008364100|00007F0000|0041360800|0808080808'.split('|');
const rows=s=>s.split(',').map(x=>parseInt(x,2));
const CU={'\u0001':rows('00100,00100,01110,11111,01110,00100,00100,0'),'\u0002':rows('10010,10101,10101,10101,10101,10101,10010,0'),'\u0003':rows('0,0,00100,01110,00100,0,0,0'),
'\u0004':rows('0,00001,11101,00101,00101,00001,0,0'),'\u0005':rows('0,01000,11101,10111,01001,10000,11111,0'),'\u0006':rows('0,01110,00100,01010,11111,00100,01000,01110'),'\u0007':rows('0,00100,01010,00100,11111,00100,00100,0'),
'·':rows('0,0,0,00100,0,0,0,0'),'→':rows('0,00100,00010,11111,00010,00100,0,0')};
function glyph(ch){ if(CU[ch])return CU[ch]; const c=F5[ch.charCodeAt(0)-32]||F5[0],r=[0,0,0,0,0,0,0,0];
  for(let x=0;x<5;x++){const v=parseInt(c.substr(x*2,2),16); for(let y=0;y<8;y++) if(v>>y&1) r[y]|=16>>x;} return r; }
class Off extends Error{}
const S=window.SIM={on:false,rows:[],ver:0,t:[0,0,0,0],k:[0,0,0,0],alive:[1,1,1,1],btn:[0,0,0,0],speed:1,mode:'',sound:()=>{},volts:3.46,auto:false};
const now=()=>performance.now()*S.speed; let run=0,queue=[],hits=[];
const clear=()=>{S.rows=Array.from({length:4},()=>Array(20).fill(' '));S.ver++};
const P=(c,r,s)=>{[...String(s)].forEach((ch,i)=>{if(c+i<20)S.rows[r][c+i]=ch});S.ver++}; clear();
S.press=i=>{if(!S.btn[i]){S.btn[i]=now()||1;if(S.on)queue.push({k:i,down:1})}};
S.release=i=>{if(S.btn[i]){const h=now()-S.btn[i];S.btn[i]=0;if(S.on)queue.push({k:i,up:1,held:h})}};
S.hit=i=>{if(S.on&&S.t[i]&&S.alive[i]&&S.k[i]>=.8){ // 다 서기 전에는 맞지 않는다
 S.t[i]=0;hits.push(i);snd.hit();return true}return false};
const T=(...a)=>S.sound(a);                         // [주파수, 길이ms, 쉬는ms]...
const snd={btn:()=>T([200,65,0]),back:()=>T([100,150,0]),hit:()=>T([329,40,50],[523,40,0]),start:()=>T([1245,1000,0]),fail:()=>T([92,100,20],[92,500,0]),
 clear:()=>T([523,125,50],[392,125,50],[329,125,50],[261,125,0]),ready:()=>T([261,100,5],[329,100,5],[392,500,0])};
// 시스템 정보 화면의 음악(펌웨어 aboutHz, aboutBeat ...과 같은 값): 메인 → 보스 → 스테이지 클리어 → 3초 쉼 → 반복. 나눗셈은 기기처럼 정수로 버린다
const TUNE=(()=>{const hz=[659,659,0,659,0,523,659,0,784,0,392,0,523,0,392,0,330,0,440,0,494,0,466,440,392,0,659,0,784,880,0,698,784,0,659,0,523,587,494,0,0,784,740,698,622,0,659,0,415,440,523,0,440,523,587,0,784,740,698,622,0,659,0,1047,0,1047,1047,0,0,0,0,622,0,587,0,523,0,0,0,523,523,0,523,0,523,587,659,523,0,440,392,0,523,523,0,523,0,523,587,659,0,0,0,0,659,659,0,659,0,523,659,784,0,0,0,0,262,523,220,440,233,466,0,0,175,349,147,294,156,311,0,0,175,349,147,294,156,311,0,0,311,277,294,277,311,311,208,196,277,262,370,349,165,466,440,415,311,247,233,220,208,0,0,0,196,262,330,392,523,659,784,659,165,262,311,415,523,622,831,622,233,294,349,466,587,698,932,0,932,0,932,0,932,1047],
 bt=[8,8,8,8,8,8,8,8,4,4,4,4,4,8,8,4,4,8,8,8,8,8,8,4,8,16,16,8,8,8,8,8,8,8,8,8,8,8,4,8,4,8,8,8,8,8,8,8,8,8,8,8,8,8,8,4,8,8,8,8,8,8,8,8,8,8,8,8,8,8,4,4,8,8,4,4,4,4,4,8,8,8,8,8,8,4,8,8,8,8,4,4,8,8,8,8,8,8,8,8,4,4,4,4,8,8,8,8,8,8,8,8,4,4,4,4,12,12,12,12,12,12,6,3,12,12,12,12,12,12,6,3,12,12,12,12,12,12,6,6,18,18,18,6,6,6,6,6,6,18,18,18,18,18,18,10,10,10,10,10,10,6,6,6,12,12,12,12,12,12,4,4,12,12,12,12,12,12,4,4,12,12,12,12,12,12,4,40,12,40,12,40,12,1],
 from=[0,12,24,40,55,70,79,92,104,116,124,132,164],len=[12,12,16,15,15,9,13,12,12,8,8,32,30],song=[0,0,0,0,0,0,0,0,0,1,1,1,2],base=[1000,1600,1800],hold=[9,10,10],gap=[10,13,10],play=[0,1,2,1,2,3,4,3,5,6,7,6,8,9,9,10,11,12],L=[];
 for(const p of play)for(let k=0;k<len[p];k++){const i=from[p]+k,s=song[p],u=Math.floor(base[s]/bt[i]),g=Math.floor(u*gap[s]/10),h=!hz[i]?0:s===2?g:Math.floor(u*hold[s]/10);L.push([hz[i],h,g-h])}L[L.length-1][2]+=3000;return L})();
S.tuneList=TUNE;S.tune=()=>{};
const tl=()=>S.t.map((v,i)=>!S.alive[i]?'X':v?'O':'-'), line=()=>`TARGETS: [ ${tl().join(' ')} ]`;
const up=(n,a=0)=>{for(let i=a;i<a+n;i++)if(S.alive[i])S.t[i]=1}, down=()=>S.t.fill(0), left=(n,a=0)=>S.t.slice(a,a+n).filter((v,i)=>v&&S.alive[a+i]).length;
// 게임에서 세우기: a번부터 w개 가운데 설정한 수 n개를 정확히 세운다. 다 세우는 것이 아니면 자리만 세트마다 무작위(펌웨어 1.3.0의 selectRandomTargets, raiseTargets, raiseTargetsForVS)
const pickUp=(n,a=0,w=4)=>{const c=[0,1,2,3].filter(i=>i>=a&&i<a+w&&S.alive[i]);while(c.length>n)c.splice(Math.floor(Math.random()*c.length),1);c.forEach(i=>S.t[i]=1)};
const f2=s=>s.toFixed(2).padStart(5,'0'), c20=s=>' '.repeat((20-[...s].length)>>1)+s;
// 자동 세우기(AUTO RESET): 전원을 켠 직후, 메뉴, 제목, 게임이 끝난 뒤에는 늘 켜져 있고 READY부터 게임 중에만 꺼진다. 넘어진 타겟은 저마다 3초 뒤에 선다
const RST=3000,fell=[0,0,0,0],autoUp=()=>{for(let i=0;i<4;i++){if(!S.auto||!S.alive[i]||S.t[i])fell[i]=0;else if(!fell[i])fell[i]=now();else if(now()-fell[i]>=RST){S.t[i]=1;fell[i]=0}}}, over=()=>{down();S.auto=true};
// 타겟이 실제로 움직이는 시간: k는 0 누움..1 섬. 다음 세트는 그 편 타겟이 모두 다 눕고 REST만큼 지난 뒤에 세운다. 바로 세우면 마지막 타겟이 넘어지는 동작이 사라진다
const UPMS=400,DNMS=250,REST=300,gone=[0,0];let kt=0;const move=()=>{const t=now(),d=Math.min(200,t-kt);kt=t;S.k=S.k.map((v,i)=>S.t[i]?Math.min(1,v+d/UPMS):Math.max(0,v-d/DNMS))};
const again=(g,n,a,go)=>{if([0,1,2,3].some(i=>i>=a&&i<a+n&&S.alive[i]&&S.k[i]>0))return gone[g]=0;if(!gone[g])gone[g]=now();else if(now()-gone[g]>=REST){gone[g]=0;go()}};
const start=async me=>{
 const wait=ms=>new Promise((ok,no)=>setTimeout(()=>run===me?ok():no(new Off),ms/S.speed));
 const tick=async()=>{await wait(15*S.speed);move();autoUp()}; const long=ms=>S.btn[0]&&!S.eaten&&now()-S.btn[0]>=ms;
 const ev=()=>{let e;while((e=queue.shift())){if(e.up&&e.k===0&&S.eaten){S.eaten=0;continue}return e}return null};
 const eat=()=>{S.eaten=1;queue=[]};
 const quit=()=>{if(long(1000)){eat();snd.back();return true}return false};
 const sleep=async ms=>{const e=now()+ms;while(now()<e){if(quit())return true;await tick()}return false};
 async function anyKey(draw){queue=[];let t0=now();for(;;){draw((now()-t0)%900<600);if(long(1000)){eat();snd.back();return}const e=ev();if(e&&e.down&&e.k){snd.btn();return}if(e&&e.up&&!e.k){snd.btn();return}await tick()}}
 const PRESS=s=>s?'Press any button':'                ';
 async function diag(){S.mode='Diagnostics';clear();S.auto=true;P(3,0,'<Diagnostics>');P(0,1,'QUIT: HOLD BACK KEY');
  for(;;){P(0,2,`AUTO RESET: ${S.auto?'ON ':'OFF'}`);P(0,3,line());if(quit())return;const e=ev();
   if(e&&e.down&&e.k){snd.btn();if(e.k===1)up(4);if(e.k===2)down();if(e.k===3)S.auto=!S.auto}
   await tick()}}
 async function menu(){S.mode='메뉴';S.auto=true;const it=['[1] Time Attack','[2] 1vs1 Match','[3] High Score','[4] Diagnostics','[5] Score Calc','[6] System Info'];
  for(;;){clear();P(0,0,'\u0001\u0001Pro Shooting Box\u0001\u0001');for(let i=0;i<3;i++)P(0,i+1,(i===S.cur?'→':' ')+it[S.top-1+i]);
   let e;while(!((e=ev())&&e.down&&e.k))await tick();snd.btn();
   if(e.k===1){if(S.cur)S.cur--;else if(S.top>1)S.top--}else if(e.k===2){if(S.cur<2)S.cur++;else if(S.top<4)S.top++}else return S.top-1+S.cur}}
 // 제목 화면: BACK 짧게=커서 이동, UP/DOWN=값 변경, ENTER=시작, BACK 길게=메뉴
 async function title(head,x,opts,extra){let c=0;const t0=now();S.auto=true;clear();P(x,0,head);queue=[];
  for(;;){P(0,1,((now()-t0)/1500|0)%2?' U/D key to opt +/- ':'  ENT key to start  ');opts.forEach((o,i)=>P(0,2+i,`${i===c?'*':' '}${o.n}=${o.v}`.padEnd(10)));if(extra)extra();
   if(quit())return false;const e=ev();if(e){if(e.up&&!e.k&&e.held<300){c=(c+1)%opts.length;snd.btn()}
    if(e.down&&e.k===3){snd.btn();return true}
    if(e.down&&(e.k===1||e.k===2)){const o=opts[c],n=Math.min(o.hi,Math.max(o.lo,o.v+(e.k===1?1:-1)));o.v=n;snd.btn()}}
   await tick()}}
 async function ready(fmt){S.auto=false;clear();P(6,1,'<READY>');down();P(0,3,fmt());snd.ready();return sleep(2000+Math.random()*5000)}
 async function timeAttack(){S.mode='Time Attack';const o=[{n:'TARGET',v:4,lo:1,hi:4},{n:'SET',v:1,lo:1,hi:4}];
  while(await title('< TIME ATTACK >',2,o)){const n=o[0].v,m=o[1].v;if(await ready(line))continue;clear();let set=0,t0=now(),t=0,q=false,out=false,w=false;gone.fill(0);pickUp(n);snd.start();
   for(;;){t=(now()-t0)/1000;if(!left(4)){if(!w){w=true;if(++set>=m)break}again(0,4,0,()=>{pickUp(n);w=false})}if(t>=n*m*7){out=true;t=n*m*7;break}P(6,0,`SET:${set}/${m}`);P(5,1,'TIME:'+f2(t));P(0,3,line());if(quit()){q=true;break}await tick()}
   if(q)continue;over();P(0,0,' '.repeat(20));P(5,0,'<GAMEOVER>');P(5,1,'TIME:'+f2(t));P(0,3,line());out?snd.fail():snd.clear();if(await sleep(1200))continue;
   P(0,0,' '.repeat(20));P(6,0,`SET:${set}/${m}`);if(out)P(0,1,'      TIME OUT      ');await anyKey(s=>{P(2,2,PRESS(s));P(0,3,line())})}}
 async function versus(){S.mode='1vs1 Match';const o=[{n:'TARGET',v:2,lo:1,hi:2},{n:'SET',v:1,lo:1,hi:4}];let w=0,wn=0,rep=0;
  const l2=()=>{const t=tl();return ` [ ${t[0]} ${t[1]} ] VS [ ${t[2]} ${t[3]} ]`};
  const ex=()=>{P(10,3,wn?`${w}P WINS:${wn} `:'   WINS:0 ');for(const k of[1,2])if(S.btn[k]&&now()-S.btn[k]>2000&&now()-rep>400&&wn){rep=now();wn=Math.max(0,Math.min(99,wn+(k===1?1:-1)));snd.btn()}};
  while(await title('< 1vs1 Match >',3,o,ex)){const n=o[0].v,m=o[1].v;if(await ready(l2))continue;clear();const s=[0,0],wt=[0,0];let t0=now(),t=0,q=false,win=0;gone.fill(0);pickUp(n,0,2);pickUp(n,2,2);snd.start();
   for(;;){t=(now()-t0)/1000;for(const p of[0,1])if(!win&&!left(2,p*2)){if(!wt[p]){wt[p]=1;if(++s[p]>=m)win=p+1}if(!win)again(p,2,p*2,()=>{pickUp(n,p*2,2);wt[p]=0})}
    P(0,0,`${s[0]}/${m}`);P(6,0,'<FIGHT!>');P(17,0,`${s[1]}/${m}`);P(5,1,'TIME:'+f2(t));P(0,3,l2());if(win||t>=n*m*7)break;if(quit()){q=true;break}await tick()}
   if(q)continue;over();if(win){wn=w===win?wn+1:1;w=win;P(5,0,`<${win}P WINS!>`);snd.clear()}else{P(3,0,' <NO RESULT!> ');P(0,1,'      TIME OUT      ');snd.fail()}await anyKey(x=>{P(2,2,PRESS(x));P(0,3,l2())})}}
 async function high(){S.mode='High Score';const o=[{n:'TARGET',v:4,lo:1,hi:4},{n:'TIME',v:15,lo:5,hi:30}];
  while(await title('< HIGH SCORE >',3,o)){const n=o[0].v,m=o[1].v;if(await ready(line))continue;clear();let sc=0,t0=now(),q=false;hits=[];gone.fill(0);
   const rnd=()=>pickUp(n);rnd();snd.start();
   for(;;){const t=m-(now()-t0)/1000;sc+=hits.length;hits=[];if(!left(4))again(0,4,0,rnd);P(5,0,'TIME:'+f2(Math.max(0,t)));P(6,1,`SCORE: ${sc}`);P(0,3,line());if(t<=0)break;if(quit()){q=true;break}await tick()}
   if(q)continue;over();P(0,1,'    TIME EXPIRED    ');snd.clear();if(await sleep(1200))continue;clear();P(5,0,'<GAMEOVER>');P(6,1,`SCORE: ${sc}`);await anyKey(x=>{P(2,2,PRESS(x));P(0,3,line())})}}
 async function calc(){S.mode='Score Calc';let v=10,a=[],done=0;const g=x=>x===10?'\u0002':String(x);
  for(;;){clear();P(0,0,`Input:${v}`);P(10,0,`(Shots:${a.length})`);P(1,1,a.map(g).join('\u0003'));const s=a.reduce((x,y)=>x+y,0);P(0,3,`Total:${s} / AVG:${(a.length?s/a.length:0).toFixed(1).padStart(4,'0')}`);
   for(;;){if(long(1500)){eat();snd.back();return}if(long(500)&&!done){done=1;if(a.length){a=[];snd.back();break}}if(!S.btn[0])done=0;
    const e=ev();if(e){if(e.up&&!e.k&&e.held<500&&a.length){a.pop();snd.btn();break}if(e.down&&e.k){snd.btn();if(e.k===1)v=Math.min(10,v+1);if(e.k===2)v=Math.max(0,v-1);if(e.k===3&&a.length<10)a.push(v);break}}await tick()}}}
 async function info(){S.mode='System Info';let p=0;S.tune(TUNE);try{for(;;){clear();if(!p){P(0,0,'\u0001\u0001Pro Shooting Box\u0001\u0001');P(8,1,'v1.3');P(0,2,'-'.repeat(20));P(3,3,'Made by \u0004\u0005·\u0006\u0007')}
   else['[MCU] ATmega328P','[Display] 20x4 I2C','[R/F] nRF24L01','[Motor] MG90S'].forEach((s,i)=>P(0,i,s));
   for(;;){if(quit())return;const e=ev();if(e&&e.down&&(e.k===1||e.k===2)){snd.btn();p=1-p;break}await tick()}}}finally{S.tune(null)}}
 try{await wait(250);S.cur=0;S.top=1;up(4);await diag();const M=[timeAttack,versus,high,diag,calc,info];for(;;){queue=[];await M[await menu()]()}}catch(e){if(!(e instanceof Off))throw e}
};
S.power=v=>{if(v===S.on)return;S.on=v;run++;queue=[];hits=[];S.eaten=0;S.btn.fill(0);S.mode='';S.auto=false;S.tune(null);down();S.k.fill(0);kt=now();clear();if(v)start(run)};
// prev를 주면 지난번과 달라진 글자만 다시 그린다
S.draw=(cv,prev)=>{const g=cv.getContext('2d'),W=cv.width,H=cv.height,l=g.createLinearGradient(0,0,0,H),all=!prev||prev.on!==S.on;
 if(S.on){l.addColorStop(0,'#1b2fe0');l.addColorStop(.5,'#2440f2');l.addColorStop(1,'#1a2cd2')}else{l.addColorStop(0,'#0c1046');l.addColorStop(1,'#090b32')}g.fillStyle=l;if(all)g.fillRect(0,0,W,H);
 const mx=W*.035,my=H*.09,cw=(W-2*mx)/20,rh=(H-2*my)/4,d=Math.min(cw/5.9,rh/9);
 for(let r=0;r<4;r++)for(let c=0;c<20;c++){const ch=S.rows[r][c];if(!all&&prev[r*20+c]===ch)continue;if(prev)prev[r*20+c]=ch;const x0=mx+c*cw+(cw-5*d)/2,y0=my+r*rh+(rh-8*d)/2,gl=glyph(ch);
  if(!all){g.fillStyle=l;g.fillRect(Math.floor(x0)-1,Math.floor(y0)-1,Math.ceil(5*d)+2,Math.ceil(8*d)+2)}
  for(let y=0;y<8;y++)for(let x=0;x<5;x++){const o=S.on&&gl[y]>>(4-x)&1;g.fillStyle=o?'#f4f8ff':S.on?'rgba(10,22,150,.20)':'rgba(0,0,0,.10)';g.fillRect(x0+x*d,y0+y*d,d*.9,d*.9)}}if(prev)prev.on=S.on};
})();
