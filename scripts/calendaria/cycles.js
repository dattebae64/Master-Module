export async function chooseCycle(api, cal) {
  const months = cal.monthsArray;
  const presets = {
    march: {name:"Автомата · Великий марш модронов", years:289, icon:"fa-gears",
      content:"Плановый выход модронов из врат Автоматы. Цикл в 289 лет указан в «Сигиле и Внешних землях»; дата запуска выбрана Мастером."},
    mechanus: {name:"Механус · Великий цикл", years:17, icon:"fa-gear",
      content:"Отметка оборота крупнейшей шестерни Механуса. Время оборота — 17 лет; день и год привязки выбирает Мастер."},
    early: {name:"Автомата · Досрочный марш модронов", icon:"fa-gears",
      content:"Внеплановый выход модронов. Это отдельное событие, оно не меняет фазу планового цикла."},
    elections: {name:"Стойкость · Выборы Безупречной семёрки", icon:"fa-check-to-slot",
      content:"Выборы при прохождении Великого марша модронов через Стойкость. Отмечается местное прибытие шествия, а не день старта в Автомате."},
    spireball: {name:"Внешние земли · Спаербол", years:300, icon:"fa-baseball",
      content:"Небожители и Исчадия играют за судьбу невинной души. Цикл в 300 лет указан в «Повороте колеса фортуны»; дата выбрана Мастером."},
    slaads: {name:"Каос · Столетний ритуал слаадов", years:100, icon:"fa-frog", hidden:true,
      content:"Зацепка приключения в Каосе: слаады сходятся в своё гнездо. Периодичность указана в книге; дата выбрана Мастером."},
    surprise: {name:"Сигил · Сюрприз Подручных хаоса",hidden:true,icon:"fa-masks-theater",content:"Подручные хаоса внезапно меняют привычный порядок улицы. Например, на рассвете все вывески указывают на соседнюю лавку, а прохожие ведут себя так, будто иначе никогда и не было. Выберите день Каприза и раскройте событие после начала акции."},
    league: {name:"Сигил · Лигхейм и Сход Свободной лиги", icon:"fa-people-group"}
  };
  const {year:yr, month:mo, day:dy} = api.getCurrentDateTime();
  const result = await foundry.applications.api.DialogV2.wait({
    window: {title:"Planescape · редкое или подвижное событие"},
    content: `<p>Для цикла укажи дату первого появления. Лигхейм создаёт две записи с диапазонами.</p>
      <div class="form-group"><label>Событие</label><div class="form-fields"><select name="preset">
        ${Object.entries(presets).map(([id,e])=>`<option value="${id}">${e.name}</option>`).join("")}</select></div></div>
      <div class="form-group"><label>Год</label><div class="form-fields"><input name="year" type="number" min="1" max="999999" step="1" value="${yr}"></div></div>
      <div class="form-group"><label>Месяц</label><div class="form-fields"><select name="month">
        ${months.map((m,i)=>`<option value="${i+1}" ${i+1===mo?"selected":""}>${m.name.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;")}</option>`).join("")}</select></div></div>
      <div class="form-group"><label>Число</label><div class="form-fields"><input name="day" type="number" min="1" max="28" step="1" value="${dy}"></div></div>
      <div class="form-group"><label>Скрыть от игроков</label><div class="form-fields"><input name="hidden" type="checkbox"></div></div>`,
    buttons: [
      {action:"create", icon:"fa-solid fa-plus", label:"Создать", default:true, callback:(_,button)=>{
        const form=button.form.elements;
        return {key:form.preset.value,year:form.year.valueAsNumber,month:Number(form.month.value),day:form.day.valueAsNumber,hidden:form.namedItem("hidden").checked};
      }},
      {action:"cancel",label:"Отмена",callback:()=>null}
    ],
    rejectClose:false
  });
  if (!result) return;
  const {key,year,month,day,hidden} = result;
  const preset = Object.hasOwn(presets,key) ? presets[key] : null;
  if (!preset || ![year,month,day].every(Number.isSafeInteger) || year<1 || year>999999 || month<1 || month>13 || day<1 || day>28)
    return ui.notifications.warn("Укажи год от 1, месяц от 1 до 13 и число от 1 до 28.");
  if (api.getActiveCalendar()?.metadata?.id !== cal.metadata.id)
    return ui.notifications.warn("Активный календарь изменился. Открой окно ещё раз.");
  const anchor = {year,month,day};
  const shifted = (days) => {
    const n=(month-1)*28+day-1+days;
    return {year:year+Math.floor(n/364),month:Math.floor(n%364/28)+1,day:n%28+1};
  };
  const conditionTree = preset.years ? {type:"group",mode:"and",children:[
    {type:"condition",field:"month",op:"==",value:month},
    {type:"condition",field:"day",op:"==",value:day},
    {type:"condition",field:"year",op:"%",value:preset.years,offset:0}
  ]} : undefined;
  const batch = key === "league" ? [
    {name:"Сигил · Лигхейм",startDate:anchor,endDate:shifted(20),content:"Подвижный 21-дневный период из фанатского календаря Кена Липки. Обычный счёт месяцев продолжается."},
    {name:"Великий базар · Сход Свободной лиги",startDate:shifted(2),endDate:shifted(9),content:"На Великом базаре независимые подыскивают спутников, сверяют ключи к порталам и передают вести с других планов. Сход действует с 3-го по 10-й день Лигхейма включительно. Торговцы, странники и независимые обмениваются сведениями."}
  ] : [{name:preset.name,startDate:anchor,conditionTree,content:preset.content}];
  // Calendaria 1.5 evaluates single notes only on the start day. Cover the full interval.
  const dateValue = ({year,month,day})=>({year,month:month-1,dayOfMonth:day-1});
  for (const event of batch) {
    if (event.endDate) event.conditionTree = {type:"group",mode:"and",children:[
      {type:"condition",field:"date",op:">=",value:dateValue(event.startDate)},
      {type:"condition",field:"date",op:"<=",value:dateValue(event.endDate)}
    ]};
  }
  return batch.map(event=>({
    ...event, content:"<p>"+event.content+"</p>", allDay:true,
    icon:"fas "+preset.icon, color:"#38797d", displayStyle:"icon",
    visibility:hidden||preset.hidden?"hidden":"visible", reminderType:"none"
  }));
}
