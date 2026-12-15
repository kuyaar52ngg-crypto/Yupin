"use client";

import {ArrowLeft, Search} from "lucide-react";
import {useState,type FormEvent,type ReactNode} from "react";
import {api,ErrorBox,errorText,money,Pager,useLoad} from "./ui";

import "./management.css";

const productsPath="/buyer/products/";
const productsAPI="/api/buyer/products";
type ProductPhoto={id:string;url:string;thumbnail:string};
type Product={id:number;sku:string;name:string;description:string;category:string;price:number;published:boolean;thumbnail:string;photos:ProductPhoto[]};
type ProductPage={items:Product[];page:number;pages:number;total:number};
type ImportRow={row:number;sku:string;name:string;price:number|string;action:"create"|"update"|"error";error:string};
type ImportPreview={token:string;rows:ImportRow[]};
type ImportResult={created:number;updated:number;errors:number};
type UploadRow={key:string;label:string;state:"loading"|"ready"|"error";photo?:ProductPhoto;file?:File;error?:string};

function ProductImage({url,name}:{url:string;name:string}){
  return url?<img src={url} alt={name} decoding="async" loading="lazy"/>:<span className="photo-none">Без фото</span>;
}

function Load<T>({path,children}:{path:string;children:(data:T)=>ReactNode}){
  const {data,error}=useLoad<T>(path);
  if(error) return <ErrorBox error={error}/>;
  if(data===null) return <p className="loading" role="status">Загружаем…</p>;
  return children(data);
}

function ProductList(){
  const [query]=useState(()=>typeof window==="undefined"?"":window.location.search);
  const params=new URLSearchParams(query);
  const search=params.get("q")??"";
  return <Load<ProductPage> path={productsAPI+"/"+query}>{data=><>
    <div className="page-head">
      <div className="heading-count"><h1 className="page-title">Товары</h1><span className="small">{data.total}</span></div>
      <a className="btn" href={productsPath+"new/"}>Добавить товар</a>
    </div>
    <div className="product-desk stack">
      <form action={productsPath} role="search" className="search">
        <input name="q" type="search" aria-label="Поиск по товарам" placeholder="Поиск по товарам" defaultValue={search}/>
        <button aria-label="Найти товары"><Search className="ico" aria-hidden="true"/></button>
      </form>
      {data.items.length?
        <ul className="list inventory">{data.items.map(item=>{
          const url=productsPath+item.id+"/";
          return <li className="list-row" key={item.id}>
            <a className="inventory-link" href={url}>
              <span className="thumb-frame"><ProductImage url={item.thumbnail} name=""/></span>
              <span className="inventory-title">
                <span className="list-title">{item.name}</span>
                <span className="sku">{item.sku}</span>
              </span>
            </a>
            <strong className="inventory-price">{money(item.price)}</strong>
            <span className={"status"+(item.published?"":" muted")}>{item.published?"На витрине":"Скрыт"}</span>
            <a className="text-btn" href={url} aria-label={`Изменить: ${item.name}`}>Изменить</a>
          </li>;
        })}</ul>:<div className="empty"><h2>Товаров не найдено</h2><p>Добавьте товар или измените поисковый запрос.</p></div>}
      <Pager data={data} target={productsPath+query}/>
    </div>
  </>}</Load>;
}

function ProductEditor({product}:{product?:Product}){
  const {data:categories,error:categoriesError}=useLoad<string[]>("/api/categories");
  const [createdCategories,setCreatedCategories]=useState<string[]>([]);
  const [category,setCategory]=useState(product?.category??"");
  const [categoryError,setCategoryError]=useState("");
  const [creatingCategory,setCreatingCategory]=useState(false);
  const options = [...new Set([product?.category, ...(categories??[]), ...createdCategories].filter(Boolean))];

  async function addCategory(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(creatingCategory) return;
    const form=event.currentTarget;
    const name=new FormData(form).get("name");
    setCategoryError("");
    setCreatingCategory(true);
    try{
      const created=await api<{name:string}>("/api/buyer/categories/",{name});
      setCreatedCategories(current=>[...current,created.name]);
      setCategory(created.name);
      form.reset();
    }catch(err){setCategoryError(errorText(err));}
    finally{setCreatingCategory(false);}
  }

  const [photos,setPhotos]=useState<UploadRow[]>(()=>product?.photos.map((photo,i)=>({key:photo.id,photo,label:"Фото "+(i+1),state:"ready"}))??[]);
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState("");
  const [limitError,setLimitError]=useState("");
  const first=photos.find(row=>row.state==="ready")?.key;

  async function upload(row:UploadRow){
    if(!row.file)return;
    const body=new FormData();
    body.append("file",row.file);
    setPhotos(current=>current.map(item=>item.key===row.key?{...item,state:"loading",error:undefined}:item));
    try{
      const photo=await api<ProductPhoto>("/api/buyer/photos/",body);
      setPhotos(current=>current.map(item=>item.key===row.key?{...item,photo,state:"ready"}:item));
    }catch(err){
      setPhotos(current=>current.map(item=>item.key===row.key?{...item,error:errorText(err),state:"error"}:item));
    }
  }

  function pick(files:FileList|null){
    if(!files?.length)return;
    const available=12-photos.length;
    const chosen=Array.from(files).slice(0,available).map<UploadRow>(file=>({key:crypto.randomUUID(),label:file.name,file,state:"loading"}));
    setLimitError(chosen.length===files.length?"":"Можно добавить до 12 фотографий.");
    setPhotos(current=>[...current,...chosen]);
    for(const row of chosen) void upload(row);
  }

  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(saving)return;
    if(photos.some(row=>row.state!=="ready")){
      setError("Проверьте фотографии: повторите загрузку или уберите файлы с ошибкой.");
      return;
    }
    const values=new FormData(event.currentTarget);
    const published=values.get("published")==="on";
    if(published&&!photos.length){setError("Для публикации добавьте фотографию.");return;}
    setSaving(true);setError("");
    try{
      await api(product?productsAPI+"/"+product.id+"/":productsAPI+"/",{
        name:values.get("name"),sku:values.get("sku"),description:values.get("description"),price:Number(values.get("price")),
        category,published,photo_ids:photos.map(row=>row.photo?.id),
      });
      window.location.assign(productsPath);
    }catch(err){setError(errorText(err));}
    finally{setSaving(false);}
  }

  return <>
    <a className="back" href={productsPath}><ArrowLeft className="ico" aria-hidden="true"/>К товарам</a>
    <div className="page-head"><h1 className="page-title">{product?"Изменить товар":"Новый товар"}</h1></div>
    <details className="desk-disclosure">
      <summary>Создать рубрику</summary>
      <form className="stack mt-4" onSubmit={addCategory}>
        <label className="field">Название рубрики<input name="name" required maxLength={64}/></label>
        <ErrorBox error={categoryError}/>
        <div className="actions"><button className="btn secondary" disabled={creatingCategory}>{creatingCategory?"Создаём…":"Создать рубрику"}</button></div>
      </form>
    </details>
    <form id="product-form" className="desk-grid" onSubmit={submit}>
      <div className="panel stack">
        <h2>Карточка товара</h2>
        <label className="field">Название<input name="name" required maxLength={160} defaultValue={product?.name}/></label>
        <div className="form-grid">
          <label className="field">Артикул<input name="sku" required maxLength={64} defaultValue={product?.sku}/></label>
          <label className="field">Цена, ₽<input name="price" type="number" step={1} min={1} max={99_999_999} required defaultValue={product?.price}/></label>
        </div>
        <label className="field">Рубрика
          <select name="category" value={category} onChange={event=>setCategory(event.target.value)}>
            <option value="">Без рубрики</option>
            {options.map(name=><option key={name} value={name}>{name}</option>)}
          </select>
        </label>
        <ErrorBox error={categoriesError}/>
        <label className="field">Описание<textarea name="description" rows={5} maxLength={5000} required defaultValue={product?.description}/></label>
      </div>
      <section className="panel stack desk-aside">
        <h2>Фотографии</h2>
        <label className="field">Добавить фото<input id="file-picker" type="file" aria-describedby="photo-requirements" accept="image/jpeg,image/png,image/webp" multiple onChange={event=>{pick(event.currentTarget.files);event.currentTarget.value="";}}/></label>
        <p id="photo-requirements" className="label-note">До 12 фото, JPG, PNG или WebP, до 3 МБ каждое. Обложка будет видна в каталоге.</p>
        <ErrorBox error={limitError}/>
        <div id="upload-list" className="upload-list" aria-live="polite">
          {photos.map(row=><div className="upload-row" key={row.key}>
            <div className="thumb-frame">{row.photo&&<ProductImage url={row.photo.thumbnail} name=""/>}</div>
            <div><strong className="small">{row.label}</strong><p className={"small"+(row.state==="error"?" error-text":"")}>
              {row.state==="loading"?"Загружается…":row.state==="error"?row.error:row.key===first?"Обложка":"Загружено"}
            </p></div>
            {row.state==="ready"&&row.key!==first&&<button type="button" className="text-btn" onClick={()=>setPhotos(current=>[row,...current.filter(item=>item.key!==row.key)])}>На обложку</button>}
            {row.state==="error"&&<button type="button" className="text-btn" onClick={()=>void upload(row)}>Повторить</button>}
            <button type="button" className="text-btn" onClick={()=>setPhotos(current=>current.filter(item=>item.key!==row.key))}>Убрать</button>
          </div>)}
        </div>
      </section>
      <div className="publication-actions">
        <label className="inline-check"><input name="published" type="checkbox" defaultChecked={product?.published}/> Опубликовать на витрине</label>
        <ErrorBox error={error}/>
        <div className="actions">
          <button type="submit" className="btn" disabled={saving||photos.some(row=>row.state==="loading")}>{saving?"Сохраняем…":"Сохранить товар"}</button>
          <a className="btn secondary" href={productsPath}>Отмена</a>
        </div>
      </div>
    </form>
  </>;
}

const actionLabels={create:"Создать",update:"Обновить",error:"Ошибка"};

function ExcelImport(){
  const [file,setFile]=useState<File>();
  const [preview,setPreview]=useState<ImportPreview>();
  const [result,setResult]=useState<ImportResult>();
  const [error,setError]=useState("");
  const [pending,setPending]=useState(false);
  const valid=preview?.rows.filter(row=>row.action!=="error").length??0;

  async function readFile(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(!file||pending)return;
    setPending(true);setError("");setPreview(undefined);setResult(undefined);
    try{
      const body=new FormData();body.append("file",file);
      setPreview(await api<ImportPreview>("/api/buyer/import/preview/",body));
    }catch(err){setError(errorText(err));}
    finally{setPending(false);}
  }

  async function confirm(){
    if(!preview||!valid||pending)return;
    setPending(true);setError("");
    try{setResult(await api<ImportResult>("/api/buyer/import/confirm/",{token:preview.token}));}
    catch(err){setError(errorText(err));}
    finally{setPending(false);}
  }

  return <>
    <div className="page-head"><h1 className="page-title">Импорт из Excel</h1><a className="btn secondary" href="/api/buyer/import/template/" download>Скачать шаблон XLSX</a></div>
    <form className="panel stack import-file" onSubmit={readFile}>
      <h2>Подготовить товары</h2>
      <p>Новые артикулы будут сохранены как скрытые. При обновлении существующего товара его видимость сохранится.</p>
      <label className="field narrow">Файл Excel<input type="file" name="file" accept=".xlsx" required disabled={pending} onChange={event=>{
        setFile(event.currentTarget.files?.[0]);setPreview(undefined);setResult(undefined);setError("");
      }}/></label>
      <div><button className="btn" type="submit" disabled={pending||!file}>Предпросмотр</button></div>
    </form>
    <div className="mt-4">
      <ErrorBox error={error}/>
      {pending&&<p className="small" role="status">Обрабатываем файл…</p>}
    </div>
    <section className="stack" aria-live="polite">
      {result?<div className="panel stack">
        <h2>Импорт завершён</h2>
        <p>Создано товаров: {result.created}. Обновлено: {result.updated}. Строк с ошибками: {result.errors}.</p>
        <a className="text-btn" href={productsPath}>К списку товаров</a>
      </div>:preview&&<>
        <h2 className="desk-heading">Предпросмотр</h2>
        <div className="stack">
          <table className="desk-table import-table" aria-label="Предпросмотр импорта">
            <thead><tr>
              <th scope="col">Строка</th><th scope="col">Артикул</th><th scope="col">Товар</th>
              <th scope="col">Цена</th><th scope="col">Действие</th><th scope="col">Причина ошибки</th>
            </tr></thead>
            <tbody>{preview.rows.map(row=><tr key={row.row}>
              <td data-label="Строка">{row.row}</td>
              <td data-label="Артикул">{row.sku}</td>
              <td data-label="Товар">{row.name}</td>
              <td data-label="Цена">{row.price}</td>
              <td data-label="Действие"><span className={"status"+(row.action==="error"?" error-badge":"")}>{actionLabels[row.action]}</span></td>
              <td data-label="Ошибка">{row.error}</td>
            </tr>)}</tbody>
          </table>
          <div className="actions"><button type="button" className="btn" id="confirm-import" disabled={!valid||pending} onClick={()=>void confirm()}>Импортировать строки ({valid})</button></div>
        </div>
      </>}
    </section>
  </>;
}

export function StaffShop({segments}:{segments:string[]}){
  if(segments[1]==="import") return <ExcelImport/>;
  const id=segments[2];
  if(!id) return <ProductList/>;
  if(id==="new") return <ProductEditor/>;
  return <Load<Product> key={id} path={productsAPI+"/"+id+"/"}>{product=><ProductEditor product={product}/>}</Load>;
}
