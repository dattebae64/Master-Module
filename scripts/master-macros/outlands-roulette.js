import {localize} from "../requests/constants.js";
const buttonLabel = key => localize("masterMacros."+key);
let opening = false;

export async function openOutlandsRoulette() {
    if (!game.user.isGM || opening) return;
    opening = true;
    try {
        // Await the original script so a second click cannot race the initial render.
        await
// BEGIN Outlands-Roulette-v2.txt
// Внешние Земли — планарная рулетка | Foundry VTT v14
// Тип макроса: Script (Скрипт). Внешние модули не нужны.
// SVG-глифы вручную перерисованы по plane_symbols.zip; все контуры встроены в код.
(async () => {
  const SETTINGS = {
    duration: 4800, // длительность анимации, мс
    steps: 42,      // количество прыжков подсветки
    defaultMode: 'cells', // cells — равные ячейки; zones — равные зоны
    ringOneAtSpire: true,
    // По часовой стрелке от Элизиума: город, план, цвет.
    towns: [
      ['Экстазия', 'Элизиум', 51],
      ['Фаунель', 'Звериные Земли', 88],
      ['Сильвания', 'Арборея', 131],
      ['Глориум', 'Исгард', 167],
      ['Каос', 'Лимбо', 192],
      ['Бедлам', 'Пандемоний', 247],
      ['Зачумлённый', 'Бездна', 283],
      ['Клятый', 'Карцери', 327],
      ['Безнадёжность', 'Гадес', 220],
      ['Факел', 'Геенна', 18],
      ['Рёбра', 'Баатор', 355],
      ['Ригус', 'Ахерон', 33],
      ['Автомата', 'Механус', 205],
      ['Стойкость', 'Аркадия', 153],
      ['Превосходный', 'Целестия', 43],
      ['Торговые врата', 'Битопия', 71]
    ]
  };
  // 17 геометрических SVG-символов. Единая система координат 0–100.
  const GLYPHS = {
  "Abyss": "<path d=\"M50 12V33 M50 47C31 23 15 31 15 44S32 62 50 47C68 31 85 30 85 44S68 62 50 47 M50 62V88 M39 76L50 88 61 76\"/>",
  "Acheron": "<path d=\"M50 8V34 M42 15H58 M35 34H65V66H35Z M50 66V92 M42 85H58\"/>",
  "Arborea": "<path d=\"M8 80L25 42 36 55 52 15 66 49 77 35 92 80Z\"/>",
  "Arcadia": "<path d=\"M50 35L64 50 50 65 36 50Z M50 8V20 M50 80V92 M8 50H20 M80 50H92 M20 20L28 28 M72 72L80 80 M20 80L28 72 M72 28L80 20\"/>",
  "Beastlands": "<path d=\"M22 12L34 34 M15 75L34 34 82 50 M34 34L38 78 M58 43L46 75 M65 45L77 79 M75 49Q89 56 93 74L75 64\"/>",
  "Bytopia": "<path d=\"M24 10H76L24 90H76Z\"/>",
  "Carceri": "<path d=\"M50 8V34 M38 20L50 8 62 20 M33 44Q50 25 67 44 M33 62Q50 80 67 62 M50 73V92\"/><circle cx=\"50\" cy=\"53\" r=\"4\" fill=\"currentColor\" stroke=\"none\"/>",
  "Elysium": "<path d=\"M5 72A45 45 0 0 1 95 72 M18 72A32 32 0 0 1 82 72 M31 72A19 19 0 0 1 69 72\"/><circle cx=\"50\" cy=\"72\" r=\"6\" fill=\"currentColor\" stroke=\"none\"/>",
  "Gehenna": "<path d=\"M50 10L92 85H8Z M26 74L50 33 74 74 M39 74L50 55 61 74\"/>",
  "Hades": "<path d=\"M50 15V66 M13 85V50H87V85\"/>",
  "Limbo": "<path d=\"M11 34Q14 85 49 77Q73 68 63 9 M10 89Q45 58 61 13 M28 13Q69 41 82 79 M15 84Q55 63 92 61 M80 53L92 61 80 69\"/>",
  "Mechanus": "<circle cx=\"50\" cy=\"50\" r=\"22\"/><circle cx=\"50\" cy=\"50\" r=\"5\" fill=\"currentColor\" stroke=\"none\"/><path d=\"M50 8V28 M50 72V92 M8 50H28 M72 50H92 M20 20L34 34 M66 66L80 80 M20 80L34 66 M66 34L80 20\"/>",
  "MountCelestia": "<path d=\"M50 15L89 84H11Z M10 49H90\"/>",
  "NineHells": "<path d=\"M17 15L39 39 M12 25L25 12 M61 39L83 15 M75 12L88 25 M34 44Q50 29 66 44 M34 55Q50 70 66 55 M50 65V92 M39 84H61\"/><circle cx=\"50\" cy=\"49\" r=\"4\" fill=\"currentColor\" stroke=\"none\"/>",
  "Outlands": "<circle cx=\"50\" cy=\"50\" r=\"43\"/><path d=\"M33 13C20 29 24 48 39 51Q48 53 58 48 M67 87C80 71 76 52 61 49Q52 47 42 52 M55 31L39 45 54 63 M45 69L61 55 46 37\"/>",
  "PandemoniumLogo": "<rect x=\"10\" y=\"10\" width=\"80\" height=\"80\"/><path d=\"M27 60C17 42 34 25 50 25C69 25 78 45 68 61C60 75 38 70 37 55C36 45 47 40 54 46C60 52 54 58 49 55\"/>",
  "Ysgard": "<path d=\"M50 91V34 M30 91H70 M50 56L64 29 M50 45L35 20 M50 34L66 8 M50 36V14\"/>"
};
  const PLAN_SYMBOLS = ["Elysium","Beastlands","Arborea","Ysgard","Limbo","PandemoniumLogo","Abyss","Carceri","Hades","Gehenna","NineHells","Acheron","Mechanus","Arcadia","MountCelestia","Bytopia"];
  const glyph = (name, size, x=0, y=0) => `<g class="or-glyph" fill="none" stroke="currentColor" stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round" transform="translate(${x-size/2} ${y-size/2}) scale(${size/100})">${GLYPHS[name]}</g>`;
  const old = globalThis.__outlandsRoulette;
  if (old?.rendered) { old.bringToFront(); return; }
  const esc = x => String(x).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const roman = ['','I','II','III','IV','V','VI','VII','VIII','IX'];
  const towns = SETTINGS.towns;
  const n = towns.length;
  const angle = 360/n;
  const cells = [{id:'spire', type:'spire', title:'Шпиль', detail:'Подножие Шпиля'}];
  const rings = Array.from({length:9}, () => []);
  const gates = [];
  for (let i=0; i<9; i++) {
    const ring = SETTINGS.ringOneAtSpire ? i+1 : 9-i;
    towns.forEach(([city,plan,hue], j) => {
      const c = {id:`r${ring}s${j}`, type:'ring', ring, radial:i, sector:j, city, plan, hue,
        title:`${roman[ring]} кольцо — сектор «${city}»`, detail:`Направление: ${plan} • сектор ${j+1}/${n}`};
      rings[ring-1].push(c); cells.push(c);
    });
  }
  towns.forEach(([city,plan,hue], j) => {
    const c = {id:`gate${j}`, type:'gate', sector:j, city, plan, hue, title:`Город Врат: ${city}`, detail:`Врата в план: ${plan}`};
    gates.push(c); cells.push(c);
  });
  const zones = [[cells[0]], ...rings, gates];
  const random = () => CONFIG.Dice.randomUniform();
  const pick = list => list[Math.min(list.length-1, Math.floor(random()*list.length))];
  const choose = mode => mode==='zones' ? pick(pick(zones)) : pick(cells);
  const point = (r,a) => { const t=a*Math.PI/180; return `${(r*Math.sin(t)).toFixed(3)} ${(-r*Math.cos(t)).toFixed(3)}`; };
  const wedge = (r1,r2,a) => {
    const left=a-angle/2, right=a+angle/2;
    return `M ${point(r2,left)} A ${r2} ${r2} 0 0 1 ${point(r2,right)} L ${point(r1,right)} A ${r1} ${r1} 0 0 0 ${point(r1,left)} Z`;
  };
  const core=35, band=28, edge=core+9*band, outer=edge+88;
  const color = (h,s,l) => {
    s/=100; l/=100;
    const a=s*Math.min(l,1-l), f=n=>{const k=(n+h/30)%12;return Math.round(255*(l-a*Math.max(-1,Math.min(k-3,9-k,1))));};
    return `rgb(${f(0)},${f(8)},${f(4)})`;
  };
  const paths = cells.map(c => {
    const attrs = `class="or-cell" data-cell="${c.id}"`;
    const title = `<title>${esc(c.title)} — ${esc(c.detail)}</title>`;
    if (c.type==='spire') return `<circle ${attrs} cx="0" cy="0" r="${core}" fill="#39434b">${title}</circle>`;
    const r1=c.type==='gate'?edge:core+c.radial*band;
    const r2=c.type==='gate'?outer:r1+band;
    const light=c.type==='gate'?29:15+c.radial*1.3;
    const sat=c.type==='gate'?42:22+c.radial*1.6;
    return `<path ${attrs} d="${wedge(r1,r2,c.sector*angle)}" fill="${color(c.hue,sat,light)}">${title}</path>`;
  }).join('');
  const labels = gates.map(c => {
    const a=c.sector*angle, [x,y]=point(edge+44,a).split(' ');
    const rotation=a>90&&a<270?a+180:a;
    const lines=c.city.split(' ');
    return `<g class="or-gate-label" transform="translate(${x} ${y}) rotate(${rotation})" pointer-events="none">${glyph(PLAN_SYMBOLS[c.sector],43,0,-13)}<text class="or-town">${lines.map((s,i)=>`<tspan x="0" y="${17+i*12}">${esc(s)}</tspan>`).join('')}</text></g>`;
  }).join('');
  const ringLabels = Array.from({length:9},(_,i)=>{
    const r=core+(i+.5)*band, label=roman[SETTINGS.ringOneAtSpire?i+1:9-i];
    return [0,90,180,270].map(a=>{const [x,y]=point(r,a).split(' ');return `<text x="${x}" y="${y}" class="or-ring" dy=".34em">${label}</text>`;}).join('');
  }).join('');
  const size=outer+8;
  const content=document.createElement('div');
  content.innerHTML=`
  <style>
  .or-root{color:#e8e1d1;background:radial-gradient(ellipse at 50% 30%,#28313b,#151a20 70%);border:1px solid #70624a;border-radius:9px;padding:12px;display:flex;flex-direction:column;gap:9px;font:14px/1.35 system-ui,sans-serif;min-width:0;color-scheme:dark}
  .or-root *{box-sizing:border-box}.or-heading{text-align:center;color:#e7c98a;text-transform:uppercase;letter-spacing:.18em;font-size:12px;font-weight:700}.or-sub{text-align:center;color:#b5b9bb;font-size:11px;margin-top:-5px}
  .or-wheel{width:100%;height:auto;max-height: min(65vh, 660px);display:block;overflow:visible;flex-shrink:0}.or-cell{stroke:#111821;stroke-width:1.15;cursor:help;transition:filter 70ms,fill 70ms;vector-effect:non-scaling-stroke}.or-cell:hover{stroke:#d4c39c;stroke-width:1.8}.or-cell.or-active{fill:#f4c86d!important;stroke:#fff1c4;stroke-width:2.1;filter:drop-shadow(0 0 4px #edb550)}.or-cell.or-final{fill:#ffdf8d!important;stroke:#fff9df;stroke-width:2.8;filter:drop-shadow(0 0 6px #efb74b)}
  .or-town,.or-ring,.or-spire{pointer-events:none;text-anchor:middle;fill:#f8eddb;paint-order:stroke;stroke:#10151b;stroke-width:2.5px;stroke-linejoin:round;font-weight:600}.or-glyph{pointer-events:none}.or-gate-label,.or-spire-label{color:#f2d9a2;pointer-events:none}.or-gate-label.or-lit,.or-spire-label.or-lit{color:#3b2a14}.or-lit .or-town,.or-lit .or-spire{fill:#302212;stroke:#ffe3a1;stroke-width:1.6px}.or-town{font-size:11.2px}.or-ring{font-size:11px;fill:#c6cbd0;stroke-width:2px}.or-spire{font-size:12px;letter-spacing:.03em}
  .or-result{min-height:66px;background:#0f141acc;border:1px solid #65583e;border-radius:6px;padding:9px 10px;text-align:center;display:flex;flex-direction:column;justify-content:center;gap:3px}.or-result strong{font-size:17px;color:#f5d796;line-height:1.2}.or-result span{font-size:12px;color:#bfc3c9}.or-controls{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:7px;align-items:center}.or-root select,.or-root button{font:inherit;min-height:34px;border:1px solid #74664d;border-radius:5px;background:#242c34;color:#f1e9d8;padding:5px 9px;box-shadow:none}.or-root button{cursor:pointer}.or-root button:disabled,.or-root select:disabled{opacity:.45;cursor:default}.or-root button.or-roll{background:#b88a43;color:#19140c;font-weight:750;letter-spacing:.04em}.or-root button:not(:disabled):hover{border-color:#ffe2a0;box-shadow:0 0 6px #b88a4366}.or-actions{display:grid;grid-template-columns:1fr 1fr;gap:7px}.or-hint{color:#a7afb7;font-size:11px;text-align:center;min-height:15px}
  </style>
  <div class="or-root">
    <div class="or-heading">Внешние Земли · Планарная рулетка</div>
    <div class="or-sub">Шпиль · девять колец · шестнадцать Городов Врат</div>
    <svg class="or-wheel" xmlns="http://www.w3.org/2000/svg" viewBox="${-size} ${-size} ${size*2} ${size*2}" role="img" aria-label="Схема Внешних Земель">
      <circle r="${outer+4}" fill="#10151b" stroke="#94774a" stroke-width="1.5"/>
      ${paths}
      <circle r="${edge}" fill="none" stroke="#c4a16a" stroke-width="1.6" pointer-events="none"/>
      <circle r="${core}" fill="none" stroke="#c4a16a" stroke-width="1.2" pointer-events="none"/>
      ${labels}${ringLabels}
      <g class="or-spire-label" pointer-events="none">${glyph("Outlands",43,0,-7)}<text y="22" class="or-spire">Шпиль</text></g>
    </svg>
    <div class="or-result" aria-live="polite"><strong data-or-title>Куда укажет Великое Колесо?</strong><span data-or-detail>Выберите режим и совершите бросок.</span></div>
    <div class="or-controls"><select data-or-mode aria-label="Режим вероятности"><option value="cells">Равные ячейки (1 из ${cells.length})</option><option value="zones">Равные зоны (1 из ${zones.length})</option></select><button type="button" class="or-roll" data-or-roll>${buttonLabel("roll")}</button></div>
    <div class="or-actions"><button type="button" data-or-chat disabled>${buttonLabel("chat")}</button><button type="button" data-or-reset>${buttonLabel("reset")}</button></div>
    <div class="or-hint" data-or-hint></div>
  </div>`;
  let skip, active=null, result=null, running=false, generation=0, timeout=null;
  let root, rollBtn, chatBtn, resetBtn, mode, title, detail, hint, nodes;
  const cancel = () => { generation++; if(timeout!==null) clearTimeout(timeout); timeout=null; running=false; };
  const emblem = c => c?.type==='spire' ? root.querySelector('.or-spire-label') : c?.type==='gate' ? root.querySelectorAll('.or-gate-label')[c.sector] : null;
  const mark = (c, final=false) => {
    emblem(active)?.classList.remove('or-lit');
    if(active) nodes.get(active.id)?.classList.remove('or-active','or-final');
    active=c;
    if(c) nodes.get(c.id)?.classList.add(final?'or-final':'or-active');
    emblem(c)?.classList.add('or-lit');
  };
  const refresh = () => {
    rollBtn.disabled=false; mode.disabled=running; chatBtn.disabled=running||!result;
    rollBtn.textContent=buttonLabel(running?"skip":"roll");
  };
  const updateHint = () => {
    hint.textContent=mode.value==='zones'?'Шпиль, каждое кольцо и все Города Врат как группа — по 1/11.':'Каждая ячейка, включая Шпиль и каждый Город Врат, равновероятна.';
  };
  const reset = () => {
    cancel(); mark(null); result=null;
    title.textContent='Куда укажет Великое Колесо?'; detail.textContent='Выберите режим и совершите бросок.';
    refresh(); updateHint();
  };
  const roll = () => {
    if(running) return skip();
    cancel(); const token=generation;
    const final=choose(mode.value); // Результат определён независимо от анимации.
    result=null; running=true; refresh();
    title.textContent='Колесо судьбы вращается…'; detail.textContent='Мимир вычисляет точку назначения.';
    const count=Math.max(2,Math.floor(SETTINGS.steps));
    const weights=Array.from({length:count-1},(_,i)=>.14+Math.pow(i/Math.max(1,count-2),3)*2.8);
    const total=weights.reduce((a,b)=>a+b,0);
    let step=0;
    const tick=()=>{
      if(token!==generation||!root.isConnected) { if(token===generation) cancel(); return; }
      if(step===count-1){
        timeout=null; result=final; mark(final,true); running=false;
        title.textContent=final.title; detail.textContent=final.detail;
        refresh(); return;
      }
      const c=pick(cells.filter(c=>c.id!==active?.id&&c.id!==final.id));
      mark(c); detail.textContent=c.title;
      const delay=SETTINGS.duration*weights[step]/total;
      step++; timeout=setTimeout(tick,delay);
    };
    skip=()=>{clearTimeout(timeout);step=count-1;tick();};
    // Первый прыжок сразу, последующие интервалы постепенно увеличиваются.
    tick();
  };
  const dialog=new foundry.applications.api.DialogV2({
    window:{title:'Мимир • Внешние Земли',resizable:true},
    position:{width:Math.min(760, Math.max(320, window.innerWidth-40)),height:'auto'},
    content,
    buttons:[{action:'close',label:buttonLabel("close"),icon:'fa-solid fa-xmark',default:true}],
    close:()=>{cancel();if(globalThis.__outlandsRoulette===dialog) delete globalThis.__outlandsRoulette;}
  });
  globalThis.__outlandsRoulette=dialog;
  await dialog.render({force:true});
  root=dialog.element.querySelector('.or-root');
  if(!root) throw new Error('Не удалось создать интерфейс рулетки.');
  rollBtn=root.querySelector('[data-or-roll]'); chatBtn=root.querySelector('[data-or-chat]');
  resetBtn=root.querySelector('[data-or-reset]'); mode=root.querySelector('[data-or-mode]');
  title=root.querySelector('[data-or-title]'); detail=root.querySelector('[data-or-detail]'); hint=root.querySelector('[data-or-hint]');
  nodes=new Map([...root.querySelectorAll('[data-cell]')].map(el=>[el.dataset.cell,el]));
  mode.value=SETTINGS.defaultMode; updateHint();
  rollBtn.addEventListener('click',roll); resetBtn.addEventListener('click',reset);
  mode.addEventListener('change',updateHint);
  chatBtn.addEventListener('click',async()=>{
    if(!result||running) return;
    const c=result;
    chatBtn.disabled=true;
    try {
      await ChatMessage.create({speaker:ChatMessage.getSpeaker({alias:'Мимир'}),content:`<div style="padding:8px;border:1px solid #a68b56;border-radius:5px"><strong>Внешние Земли — случайное место</strong><hr><b>${esc(c.title)}</b><br>${esc(c.detail)}</div>`});
    } catch(e){console.error(e);ui.notifications.error('Не удалось отправить результат в чат.');}
    finally{if(root.isConnected)refresh();}
  });
})().catch(e=>{console.error('Outlands Roulette',e);ui.notifications.error('Рулетка Внешних Земель: '+e.message);});
// END Outlands-Roulette-v2.txt
    } finally {
        opening = false;
    }
}
