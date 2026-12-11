
"use strict";
const main = document.querySelector("#main");
const currency = new Intl.NumberFormat("ru-RU", {style:"currency",currency:"RUB",minimumFractionDigits:0});
const money = value => currency.format(value);
const query = new URLSearchParams(location.search);
const page = Math.max(1, Number.parseInt(query.get("page"), 10) || 1);
const path = location.pathname.replace(/\/+$/, "") || "/";
const searchText = query.get("q") || "";
const symbols = {
  arrow:'<path d="M4 12h15m-6-6 6 6-6 6"/>',back:'<path d="M20 12H5m6-6-6 6 6 6"/>',
  search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
  add:'<path d="M12 5v14M5 12h14"/>'
};
function icon(name){return `<svg class="ico" aria-hidden="true" viewBox="0 0 24 24">${symbols[name]}</svg>`;}
function esc(value){return String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function photo(url, alt, lazy=true){
  if(!url) return '<span class="photo-none">Фото появится позже</span>';
  const safe=new URL(url,location.origin);
  if(safe.origin!==location.origin || !["http:","https:"].includes(safe.protocol)) return '<span class="photo-none">Фото недоступно</span>';
  return `<img src="${esc(safe.href)}" alt="${esc(alt)}" decoding="async" ${lazy?'loading="lazy"':''}>`;
}
function params(q=searchText,p=page){return new URLSearchParams({page:String(p),...(q?{q}:{})}).toString();}
function title(text){document.title=`${text} · Yupin`;}
function back(href,label){return `<a class="back" href="${href}">${icon("back")}${esc(label)}</a>`;}
function empty(heading,desc,href,label){return `<section class="empty"><h2>${esc(heading)}</h2><p class="subtle">${esc(desc)}</p>${href?`<a class="btn secondary" href="${href}">${esc(label)}</a>`:""}</section>`;}
function pager(data, target, hash=""){
  if(data.pages<=1) return "";
  const url=p=>`${target}?${params(searchText,p)}${hash}`;
  return `<nav class="pager" aria-label="Страницы списка">${data.page>1?`<a class="page-link" href="${esc(url(data.page-1))}">Назад</a>`:""}<span class="small">Страница ${data.page} из ${data.pages}</span>${data.page<data.pages?`<a class="page-link" href="${esc(url(data.page+1))}">Далее</a>`:""}</nav>`;
}
function search(target,hash=""){return `<form action="${target}${hash}" role="search" class="search"><input type="search" name="q" value="${esc(searchText)}" placeholder="Поиск по товарам" aria-label="Поиск по товарам"><button aria-label="Найти товары">${icon("search")}</button></form>`;}
async function api(url,data,signal){
  const options={credentials:"same-origin",signal,headers:{Accept:"application/json"}};
  if(data!==undefined){
    const cookie=document.cookie.split("; ").find(item=>item.startsWith("csrftoken="));
    options.method="POST";
    options.headers["X-CSRFToken"]=cookie?decodeURIComponent(cookie.slice(10)):"";
    if(data instanceof FormData){options.body=data;}else{options.headers["Content-Type"]="application/json";options.body=JSON.stringify(data);}
  }
  let response;
  try {response=await fetch(url,options);} catch(err){if(err.name==="AbortError")throw err;throw new Error("Нет связи с магазином. Проверьте подключение и повторите попытку.");}
  const result=await response.json().catch(()=>({error:"Сервер не смог обработать запрос. Попробуйте ещё раз."}));
  if(!response.ok){
    if(response.status===401 && path.startsWith("/buyer") && path!=="/buyer/login") location.assign("/buyer/login/");
    const error=new Error(result.error||"Не удалось выполнить действие.");
    error.details=result;error.status=response.status;throw error;
  }
  return result;
}
function setError(text, id="form-error"){
  const el=document.getElementById(id);
  if(el){el.textContent=text;el.hidden=!text;if(text)el.focus({preventScroll:true});}
}
function errorBox(){return '<div class="error" id="form-error" tabindex="-1" role="alert" hidden></div>';}
function toast(message){
  const el=document.getElementById("toast");el.textContent=message;
  clearTimeout(toast.timer);toast.timer=setTimeout(()=>{el.textContent="";},2700);
}
function getCart(){
  try{
    const rows=JSON.parse(localStorage.getItem("yupin.cart")||"[]");
    return Array.isArray(rows)?rows.filter(row=>Number.isSafeInteger(row?.id)&&Number.isSafeInteger(row.quantity)&&row.quantity>0&&Number.isFinite(row.price)&&row.price>=0):[];
  }catch{return [];}
}
function updateCount(){document.getElementById("cart-count").textContent=String(getCart().reduce((n,row)=>n+row.quantity,0));}
function saveCart(rows){localStorage.setItem("yupin.cart",JSON.stringify(rows));updateCount();}
function addItem(product, quantity=1){
  const rows=getCart(),existing=rows.find(row=>row.id===product.id);
  if(existing){existing.quantity=Math.min(999,existing.quantity+quantity);}
  else rows.push({id:product.id,name:product.name,price:product.price,thumbnail:product.thumbnail,quantity});
  try {saveCart(rows);toast("Добавлено в корзину");} catch {toast("Корзина недоступна. Разрешите локальное хранение в браузере.");}
}
function matchesCard(item){
  return `<article class="product-card"><a class="card-image" href="/product/${item.id}/" aria-label="${esc(item.name)}">${photo(item.thumbnail,item.name)}</a><div class="card-info"><div><a class="card-name" href="/product/${item.id}/">${esc(item.name)}</a><p class="card-summary">${esc(item.description)}</p><p class="card-price">${money(item.price)}</p></div><button class="icon-btn" type="button" data-add="${item.id}" aria-label="В корзину: ${esc(item.name)}">${icon("add")}</button></div></article>`;
}
async function home(){
  title("Магазин вещей для дома");
  const data=await api(`/api/products/?${params()}`);
  const showHero=!searchText&&data.page===1;
  main.innerHTML=`${showHero?`<section class="hero"><div class="hero-copy"><h1>Вещи для дома<br> и жизни</h1><p>Посуда, декор и вещи для повседневных дел из Китая.</p><a class="btn" href="#catalog">Смотреть каталог ${icon("arrow")}</a></div><div class="hero-image"><img src="/static/catalog/hero.webp" alt="Предметы из коллекции для дома" fetchpriority="high"></div></section>`:""}<section id="catalog" class="catalog"><div class="${showHero?"section-head":"page-head section-head"}"><div><h2 class="section-title">Каталог</h2><span class="small" aria-label="Найдено товаров">${data.total}</span></div>${search("/","#catalog")}</div>${data.items.length?`<div class="product-grid">${data.items.map(matchesCard).join("")}</div>`:empty(searchText?"Товары не найдены":"Витрина пока пуста",searchText?"Попробуйте другое название или посмотрите весь каталог.":"Опубликованные товары появятся здесь.",searchText?"/#catalog":"","Весь каталог")}${pager(data,"/","#catalog")}</section>`;
  for(const btn of main.querySelectorAll("[data-add]"))btn.onclick=()=>addItem(data.items.find(row=>row.id===Number(btn.dataset.add)));
  if(location.hash==="#catalog")requestAnimationFrame(()=>document.getElementById("catalog").scrollIntoView());
}
function stepper(quantity,context){return `<div class="stepper" aria-label="Количество: ${esc(context)}"><button type="button" data-step="-1" aria-label="Уменьшить количество">−</button><output>${quantity}</output><button type="button" data-step="1" aria-label="Увеличить количество">+</button></div>`;}
async function product(id){
  const item=await api(`/api/products/${id}/`);title(item.name);
  const photos=item.photos||[],cover=photos[0]?.url||item.thumbnail;
  main.innerHTML=`${back("/#catalog","В каталог")}<article class="detail-layout"><div><div class="media-stage" id="stage">${photo(cover,item.name,false)}</div>${photos.length>1?`<div class="gallery">${photos.map((p,i)=>`<button data-index="${i}" aria-label="Показать фото ${i+1}" aria-pressed="${i===0}">${photo(p.thumbnail||p.url,"")}</button>`).join("")}</div>`:""}</div><div class="detail-info"><p class="sku">Артикул ${esc(item.sku)}</p><h1 class="display">${esc(item.name)}</h1><p class="price-large">${money(item.price)}</p><p class="description">${esc(item.description)}</p><div class="actions">${stepper(1,item.name)}<button class="btn" id="buy">В корзину ${icon("add")}</button></div><a class="text-btn" style="justify-self:start" href="/cart/">Перейти в корзину</a></div></article>`;
  for(const btn of main.querySelectorAll("[data-index]"))btn.onclick=()=>{
    document.getElementById("stage").innerHTML=photo(photos[Number(btn.dataset.index)].url,item.name,false);
    main.querySelectorAll("[data-index]").forEach(b=>b.setAttribute("aria-pressed",String(b===btn)));
  };
  let quantity=1;
  main.querySelectorAll("[data-step]").forEach(btn=>btn.onclick=()=>{
    quantity=Math.max(1,Math.min(999,quantity+Number(btn.dataset.step)));main.querySelector("output").value=String(quantity);
  });
  document.getElementById("buy").onclick=()=>addItem(item,quantity);
}
const contactTypes={phone:"Телефон",telegram:"Telegram",email:"Email"};
const contactExamples={phone:"+7 999 123-45-67",telegram:"@username",email:"name@example.com"};
function savedDraft(){try{return JSON.parse(sessionStorage.getItem("yupin.checkout"))||{};}catch{return {};}}
function cart(){
  title("Корзина");
  const rows=getCart(),draft=savedDraft();
  main.innerHTML=`${back("/#catalog","Продолжить покупки")}<div class="page-head"><h1 class="page-title">Корзина</h1></div>`+
    (rows.length?`<div class="checkout-layout"><div class="stack"><div id="cart-list" class="list"></div></div><form id="checkout" class="panel stack"><h2>Оформление заказа</h2><label class="field">Имя<input name="name" required maxlength="100" autocomplete="given-name" value="${esc(draft.name)}"></label><label class="field">Способ связи<select name="contact_type">${Object.entries(contactTypes).map(([v,n])=>`<option value="${v}" ${draft.contact_type===v?"selected":""}>${n}</option>`).join("")}</select></label><label class="field"><span id="contact-label"></span><input name="contact" required maxlength="200" value="${esc(draft.contact)}"></label><div class="total-row">Итого <output id="cart-total"></output></div>${errorBox()}<button class="btn" type="submit">Оформить заказ ${icon("arrow")}</button></form></div>`:empty("Ваша корзина пока пуста","Добавьте товары из каталога, чтобы оформить заказ.","/#catalog","Перейти в каталог"));
  if(!rows.length)return;
  const form=document.getElementById("checkout");
  function saveDraft(){sessionStorage.setItem("yupin.checkout",JSON.stringify(Object.fromEntries(new FormData(form))));}
  function contactField(){
    const type=form.elements.contact_type.value;
    document.getElementById("contact-label").textContent=contactTypes[type];
    const input=form.elements.contact;input.placeholder=contactExamples[type];input.type=type==="email"?"email":type==="phone"?"tel":"text";input.autocomplete=type==="email"?"email":type==="phone"?"tel":"off";
  }
  contactField();form.oninput=saveDraft;form.elements.contact_type.onchange=()=>{contactField();saveDraft();};
  function renderRows(){
    const current=getCart();
    document.getElementById("cart-list").innerHTML=current.map(row=>`<div class="list-row cart-row" data-id="${row.id}"><div class="thumb-frame">${photo(row.thumbnail,row.name)}</div><div class="grow"><a class="list-title" href="/product/${row.id}/">${esc(row.name)}</a><p class="small">${money(row.price)} за шт.</p><button class="text-btn" data-remove>Удалить</button></div>${stepper(row.quantity,row.name)}<strong>${money(row.price*row.quantity)}</strong></div>`).join("");
    document.getElementById("cart-total").value=money(current.reduce((sum,r)=>sum+r.price*r.quantity,0));
    for(const el of main.querySelectorAll("[data-id]")){
      const id=Number(el.dataset.id);
      function change(delta){
        const latest=getCart(),index=latest.findIndex(r=>r.id===id);if(index<0)return;
        if(delta===null)latest.splice(index,1);
        else latest[index].quantity=Math.max(1,Math.min(999,latest[index].quantity+delta));
        saveCart(latest);if(!latest.length){cart();return;}renderRows();
      }
      el.querySelector("[data-remove]").onclick=()=>change(null);
      el.querySelectorAll("[data-step]").forEach(btn=>btn.onclick=()=>change(Number(btn.dataset.step)));
    }
  }
  renderRows();
  form.onsubmit=async ev=>{
    ev.preventDefault();const button=form.querySelector("[type=submit]");
    const payload={...Object.fromEntries(new FormData(form)),items:getCart().map(({id,quantity,price})=>({id,quantity,price}))};
    const fingerprint=JSON.stringify(payload),prev=JSON.parse(sessionStorage.getItem("yupin.submit")||"null");
    const requestId=prev?.fingerprint===fingerprint?prev.id:crypto.randomUUID();
    sessionStorage.setItem("yupin.submit",JSON.stringify({fingerprint,id:requestId}));
    setError("");button.disabled=true;
    try{
      const order=await api("/api/orders/",{...payload,request_id:requestId});
      saveCart([]);sessionStorage.removeItem("yupin.submit");sessionStorage.removeItem("yupin.checkout");
      sessionStorage.setItem("yupin.justOrdered",order.tracking_url);location.assign(order.tracking_url);
    }catch(err){
      const response=err.details;
      if(response?.code==="price_changed"){
        const latest=getCart();
        for(const row of latest){const updated=response.items?.find(i=>i.id===row.id);if(updated)row.price=updated.price;}
        saveCart(latest);renderRows();button.textContent=`Подтвердить ${money(response.total)}`;
        setError(`Цена изменилась. Новый итог — ${money(response.total)}. Проверьте сумму и подтвердите заказ.`);
      }else if(response?.code==="unavailable"){
        const names=getCart().filter(r=>response.ids?.includes(r.id)).map(r=>r.name);
        setError(`Товары сняты с витрины: ${names.join(", ")}. Удалите их из корзины.`);
      }else setError(err.message);
    }finally{button.disabled=false;}
  };
}
function status(text){return `<span class="status ${text==="Новый"?"new":""}">${esc(text)}</span>`;}
function orderLines(order){
  return `<div class="list">${order.items.map(row=>`<div class="list-row"><div class="grow"><span class="list-title">${esc(row.name)}</span><p class="small">${row.quantity} × ${money(row.price)}</p></div><strong>${money(row.price*row.quantity)}</strong></div>`).join("")}</div><div class="total-row">Итого <strong>${money(order.total)}</strong></div>`;
}
function date(value){return value?new Intl.DateTimeFormat("ru-RU",{dateStyle:"medium",timeStyle:"short"}).format(new Date(value)):"";}
async function track(token){
  const order=await api(`/api/track/${encodeURIComponent(token)}/`);
  const fresh=sessionStorage.getItem("yupin.justOrdered")===location.pathname;
  sessionStorage.removeItem("yupin.justOrdered");title(`Заказ ${order.number}`);
  main.innerHTML=`${back("/#catalog","В каталог")}<div class="page-head"><h1 class="page-title">${fresh?"Заказ оформлен":"Отслеживание заказа"}</h1></div><div class="checkout-layout"><section class="panel stack"><div class="spread"><h2>Заказ № ${esc(order.number)}</h2>${status(order.status)}</div><p class="small">${esc(date(order.created_at))}</p>${orderLines(order)}</section><section class="panel stack"><h2>Ссылка на заказ</h2><p>Сохраните ссылку, чтобы вернуться и проверить статус. По ней видны товары и сумма заказа.</p><div class="copy-field"><input readonly aria-label="Личная ссылка на заказ" value="${esc(location.origin+location.pathname)}"><button class="btn secondary" id="copy">Скопировать</button></div></section></div>`;
  document.getElementById("copy").onclick=async()=>{try{await navigator.clipboard.writeText(location.origin+location.pathname);toast("Ссылка скопирована");}catch{const input=main.querySelector("input");input.focus();input.select();toast("Ссылка выделена для копирования");}};
}


function buyerNav(active){
  const sections=[["orders","Заказы"],["products","Товары"],["import","Импорт Excel"]];
  return `<nav class="buyer-nav" aria-label="Кабинет байера">${sections.map(([key,label])=>`<a href="/buyer/${key}/" ${active===key?'aria-current="page"':""}>${label}</a>`).join("")}<button type="button" id="logout">Выйти</button></nav>`;
}
function buyerPage(active,content){
  main.innerHTML=buyerNav(active)+content;
  document.getElementById("logout").onclick=async ev=>{
    ev.target.disabled=true;
    try{await api("/api/logout/",{});location.assign("/buyer/login/");}
    catch(err){toast(err.message);ev.target.disabled=false;}
  };
}
async function login(){
  title("Вход в кабинет");
  if((await api("/api/session/")).authenticated){location.replace("/buyer/");return;}
  main.innerHTML=`${back("/","В магазин")}<div class="page-head"><h1 class="page-title">Кабинет байера</h1></div><form class="panel stack narrow" id="login"><h2>Вход в кабинет</h2><label class="field">Логин<input name="username" autocomplete="username" required></label><label class="field">Пароль<input name="password" type="password" autocomplete="current-password" required></label>${errorBox()}<div><button class="btn" type="submit">Войти ${icon("arrow")}</button></div></form>`;
  const form=document.getElementById("login");
  form.onsubmit=async ev=>{
    ev.preventDefault();const button=form.querySelector("button");button.disabled=true;setError("");
    try{await api("/api/login/",Object.fromEntries(new FormData(form)));location.replace("/buyer/");}
    catch(err){setError(err.message);}
    finally{button.disabled=false;}
  };
}
async function buyerProducts(){
  title("Товары байера");const data=await api(`/api/buyer/products/?${params()}`);
  buyerPage("products",`<div class="page-head"><div class="heading-count"><h1 class="page-title">Товары</h1><span class="small">${data.total}</span></div><a class="btn" href="/buyer/products/new/">${icon("add")} Добавить товар</a></div><div class="panel stack">${search("/buyer/products/")}${data.items.length?`<div class="list">${data.items.map(item=>`<div class="list-row"><a href="/buyer/products/${item.id}/" class="thumb-frame" aria-label="${esc(item.name)}">${photo(item.thumbnail,item.name)}</a><div class="grow"><a class="list-title" href="/buyer/products/${item.id}/">${esc(item.name)}</a><p class="sku">${esc(item.sku)} · ${money(item.price)}</p></div><span class="status ${item.published?"":"muted"}">${item.published?"На витрине":"Скрыт"}</span><a class="text-btn" href="/buyer/products/${item.id}/">Изменить</a></div>`).join("")}</div>`:empty("Товаров не найдено","Добавьте товар или измените поисковый запрос.")}${pager(data,"/buyer/products/")}</div>`);
}
async function editor(id){
  const item=id?await api(`/api/buyer/products/${id}/`):{sku:"",name:"",description:"",price:"",published:false,photos:[]};
  const pageTitle=id?"Изменить товар":"Новый товар";
  title(pageTitle);
  buyerPage("products",`${back("/buyer/products/","К товарам")}<div class="page-head"><h1 class="page-title">${pageTitle}</h1></div><form id="product-form" class="checkout-layout"><div class="panel stack"><h2>Карточка товара</h2><label class="field">Название<input name="name" required maxlength="160" value="${esc(item.name)}"></label><div class="form-grid"><label class="field">Артикул<input name="sku" required maxlength="64" value="${esc(item.sku)}"></label><label class="field">Цена, ₽<input name="price" type="number" step="1" min="1" required value="${esc(item.price)}"></label></div><label class="field">Описание<textarea name="description" rows="5" required>${esc(item.description)}</textarea></label><label class="inline-check"><input name="published" type="checkbox" ${item.published?"checked":""}> Опубликовать на витрине</label>${errorBox()}<div class="actions"><button type="submit" class="btn">Сохранить товар</button><a class="btn secondary" href="/buyer/products/">Отмена</a></div></div><section class="panel stack"><h2>Фотографии</h2><label class="field">Добавить фото<input type="file" id="file-picker" accept="image/jpeg,image/png,image/webp" multiple></label><p class="label-note">До 12 фото, JPG, PNG или WebP, до 3 МБ каждое. Обложка будет видна в каталоге.</p><div id="upload-list" class="upload-list" aria-live="polite"></div></section></form>`);
  const form=document.getElementById("product-form"),picker=document.getElementById("file-picker");
  const photos=(item.photos||[]).map((p,i)=>({...p,state:"ready",label:`Фото ${i+1}`}));
  function renderUploads(){
    const firstReady=photos.find(row=>row.state==="ready");
    document.getElementById("upload-list").innerHTML=photos.map((p,i)=>`<div class="upload-row"><div class="thumb-frame">${p.thumbnail?photo(p.thumbnail,""):""}</div><div><strong class="small">${esc(p.label)}</strong><p class="${p.state==="error"?"small error-text":"small"}">${p.state==="loading"?"Загружается…":p.state==="error"?esc(p.error):p===firstReady?"Обложка":"Загружено"}</p></div>${p.state==="ready"&&p!==firstReady?`<button type="button" class="text-btn" data-cover="${i}">На обложку</button>`:""}${p.state==="error"?`<button type="button" class="text-btn" data-retry="${i}">Повторить</button>`:""}<button type="button" class="text-btn" data-delete="${i}">Убрать</button></div>`).join("");
    const loading=photos.some(p=>p.state==="loading");
    form.querySelector("[type=submit]").disabled=loading;
    main.querySelectorAll("[data-cover]").forEach(btn=>btn.onclick=()=>{photos.unshift(photos.splice(Number(btn.dataset.cover),1)[0]);renderUploads();});
    main.querySelectorAll("[data-delete]").forEach(btn=>btn.onclick=()=>{const [p]=photos.splice(Number(btn.dataset.delete),1);p.abort?.abort();renderUploads();});
    main.querySelectorAll("[data-retry]").forEach(btn=>btn.onclick=()=>upload(photos[Number(btn.dataset.retry)]));
  }
  async function upload(row){
    row.state="loading";row.abort=new AbortController();renderUploads();
    const data=new FormData();data.append("file",row.file);
    try{const p=await api("/api/buyer/photos/",data,row.abort.signal);Object.assign(row,p,{state:"ready"});}
    catch(err){if(err.name!=="AbortError"){row.error=err.message;row.state="error";}}
    renderUploads();
  }
  picker.onchange=()=>{
    for(const file of picker.files){const row={file,label:file.name,state:"loading"};photos.push(row);upload(row);}
    picker.value="";
  };
  renderUploads();
  form.onsubmit=async ev=>{
    ev.preventDefault();const button=form.querySelector("[type=submit]");
    if(photos.some(p=>p.state!=="ready")){setError("Проверьте фотографии: повторите загрузку или уберите файлы с ошибкой.");return;}
    setError("");button.disabled=true;
    const values=Object.fromEntries(new FormData(form));
    try{
      await api(id?`/api/buyer/products/${id}/`:"/api/buyer/products/",{sku:values.sku,name:values.name,price:Number(values.price),description:values.description,published:form.elements.published.checked,photo_ids:photos.map(p=>p.id)});
      location.assign("/buyer/products/");
    }catch(err){setError(err.message);button.disabled=false;}
  };
}
async function buyerOrders(){
  title("Заказы байера");const data=await api(`/api/buyer/orders/?page=${page}`);
  buyerPage("orders",`<div class="page-head"><div class="heading-count"><h1 class="page-title">Заказы</h1><span class="status new">Новых: ${data.new_count}</span></div><button class="btn secondary" type="button" id="refresh">Обновить список</button></div>${data.items.length?`<section class="panel"><div class="table-scroll"><table><thead><tr><th>Заказ</th><th>Покупатель</th><th>Сумма</th><th>Статус</th></tr></thead><tbody>${data.items.map(order=>`<tr><td><a class="order-link" href="/buyer/orders/${order.id}/">№ ${esc(order.number)}</a><div class="small">${esc(date(order.created_at))}</div></td><td>${esc(order.name)}<div class="small">${esc(order.contact)}</div></td><td>${money(order.total)}</td><td>${status(order.status)}</td></tr>`).join("")}</tbody></table></div>${pager(data,"/buyer/orders/")}</section>`:empty("Пока нет заказов","После оформления на витрине новый заказ появится здесь.","/#catalog","Открыть витрину")}`);
  document.getElementById("refresh").onclick=()=>location.reload();
}
async function buyerOrder(id){
  const order=await api(`/api/buyer/orders/${id}/`),next=({"Новый":"В работе","В работе":"Выполнен"})[order.status];
  title(`Заказ ${order.number}`);
  buyerPage("orders",`${back("/buyer/orders/","К заказам")}<div class="page-head"><h1 class="page-title">Заказ № ${esc(order.number)}</h1>${status(order.status)}</div><div class="checkout-layout"><section class="panel stack"><h2>Состав заказа</h2>${orderLines(order)}</section><section class="panel stack"><h2>Покупатель</h2><div class="break"><strong>${esc(order.name)}</strong><p>${esc(contactTypes[order.contact_type]||"Контакт")}: ${esc(order.contact)}</p></div><p class="small">${esc(date(order.created_at))}</p>${errorBox()}${next?`<button class="btn" id="next-status">Перевести в «${next}»</button>`:""}</section></div>`);
  const button=document.getElementById("next-status");
  if(button)button.onclick=async()=>{
    button.disabled=true;setError("");
    try{await api(`/api/buyer/orders/${id}/`,{status:next});await buyerOrder(id);toast("Статус сохранён");}
    catch(err){setError(err.message);button.disabled=false;}
  };
}
function buyerImport(){
  title("Импорт из Excel");
  buyerPage("import",`<div class="page-head"><h1 class="page-title">Импорт из Excel</h1><a class="btn secondary" href="/api/buyer/import/template/" download>Скачать шаблон XLSX</a></div><form class="panel stack" id="preview-form"><h2>Подготовить товары</h2><p>Новые артикулы будут сохранены как скрытые. При обновлении существующего товара его видимость сохранится.</p><label class="field narrow">Файл Excel<input type="file" name="file" accept=".xlsx" required></label>${errorBox()}<div><button class="btn" type="submit">Предпросмотр</button></div></form><section id="preview" class="stack" aria-live="polite"></section>`);
  const form=document.getElementById("preview-form"),preview=document.getElementById("preview");
  const names={create:"Создать",update:"Обновить",error:"Ошибка"};
  let generation=0;
  form.elements.file.onchange=()=>{generation++;preview.replaceChildren();setError("");};
  form.onsubmit=async ev=>{
    ev.preventDefault();const version=++generation,button=form.querySelector("button");
    button.disabled=true;preview.replaceChildren();setError("");
    try{
      const data=await api("/api/buyer/import/preview/",new FormData(form));
      if(generation!==version)return;
      const valid=data.rows.filter(row=>row.action!=="error").length;
      preview.innerHTML=`<div class="page-head"><h2 class="section-title">Предпросмотр</h2></div><div class="panel stack"><div class="table-scroll"><table><thead><tr><th>Строка</th><th>Артикул</th><th>Товар</th><th>Цена</th><th>Действие</th><th>Причина ошибки</th></tr></thead><tbody>${data.rows.map(r=>`<tr><td>${esc(r.row)}</td><td>${esc(r.sku)}</td><td>${esc(r.name)}</td><td>${r.price!=null&&r.price!==""?esc(r.price):""}</td><td><span class="status ${r.action==="error"?"error-badge":""}">${esc(names[r.action])}</span></td><td>${esc(r.error)}</td></tr>`).join("")}</tbody></table></div><div class="actions"><button type="button" class="btn" id="confirm-import" ${valid?"":"disabled"}>Импортировать строки (${valid})</button></div></div>`;
      document.getElementById("confirm-import").onclick=async event=>{
        const confirm=event.currentTarget;confirm.disabled=true;setError("");
        try{
          const result=await api("/api/buyer/import/confirm/",{token:data.token});
          if(generation!==version)return;
          preview.innerHTML=`<div class="panel stack"><h2>Импорт завершён</h2><p>Создано товаров: ${esc(result.created)}. Обновлено: ${esc(result.updated)}. Строк с ошибками: ${esc(Array.isArray(result.errors)?result.errors.length:result.errors||0)}.</p>${Array.isArray(result.errors)&&result.errors.length?`<p class="error">${esc(result.errors.map(e=>typeof e==="string"?e:(e.error||e.message)).join("; "))}</p>`:""}<a class="text-btn" href="/buyer/products/">К списку товаров</a></div>`;
        }catch(err){setError(err.message);confirm.disabled=false;}
      };
    }catch(err){if(generation===version)setError(err.message);}
    finally{button.disabled=false;}
  };
}
async function run(){
  updateCount();
  if(path==="/")return home();
  if(path==="/cart")return cart();
  if(path==="/buyer/login")return login();
  if(path==="/buyer"||path==="/buyer/orders")return buyerOrders();
  if(path==="/buyer/products")return buyerProducts();
  if(path==="/buyer/products/new")return editor();
  if(path==="/buyer/import")return buyerImport();
  const routes=[[/^\/product\/(\d+)$/,product],[/^\/track\/([^/]+)$/,track],[/^\/buyer\/products\/(\d+)$/,editor],[/^\/buyer\/orders\/(\d+)$/,buyerOrder]];
  for(const [route,view] of routes){const match=path.match(route);if(match)return view(match[1]);}
  main.innerHTML=empty("Страница не найдена","Вернитесь в каталог, чтобы продолжить покупки.","/","На главную");
}
window.addEventListener("storage",ev=>{if(ev.key==="yupin.cart"){updateCount();if(path==="/cart")cart();}});
window.addEventListener("pageshow",ev=>{updateCount();if(ev.persisted&&(path.startsWith("/buyer")||path.startsWith("/track")||path==="/cart"))location.reload();});
run().catch(err=>{
  main.innerHTML=`${back("/","В магазин")}<div class="panel stack"><h1 class="section-title">${err.status===404?"Страница недоступна":"Не удалось открыть страницу"}</h1><p role="alert">${esc(err.message)}</p><div><button type="button" class="btn secondary" id="again">Попробовать ещё раз</button></div></div>`;
  document.getElementById("again").onclick=()=>location.reload();
});

