import assert from "node:assert/strict";
import {mkdtempSync,readFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {after,test} from "node:test";
import {initialHome,isMapCover,publicHome} from "../src/lib/home";
import {addHomeImage,homeImage,homeState,saveHome} from "../src/lib/storefront";

const dir=mkdtempSync(join(tmpdir(),"yupin-cover-tests-"));
process.env.YUPIN_SQLITE=join(dir,"test.sqlite3");
delete process.env.DATABASE_URL;
delete process.env.VERCEL;
after(()=>rmSync(dir,{recursive:true,force:true}));

test("the static map replaces only the built-in cover, including saved home_v1 defaults",()=>{
  assert.equal(initialHome.slides.length,1);
  assert.equal(initialHome.autoplay,false);
  const map=initialHome.slides[0];
  const studio={image:"/hero/studio.webp",alt:"Кеды",position:29};
  const archive={image:"/hero/living-room.webp",alt:"Гостиная",position:42};
  assert.equal(map.image,"/hero/china.svg");
  assert.ok(isMapCover(map));
  assert.ok(isMapCover(studio));
  assert.ok(!isMapCover(archive));
  const legacy={...initialHome,slides:[studio,archive]};
  assert.deepEqual(publicHome(legacy).slides,[map]);
  assert.deepEqual(legacy.slides,[studio,archive]);
  assert.deepEqual(publicHome({...legacy,slides:[archive,studio]}).slides,[archive]);
  const hidden=legacy.sections.map(block=>block.kind==="hero"?{...block,visible:false}:block);
  assert.deepEqual(publicHome({...legacy,sections:hidden}).slides,[]);
});

test("only the published cover is public; saves and rollback preserve archived images",async()=>{
  async function upload(name:string){
    const file=new File([readFileSync("public/collections/"+name+".webp")],name+".webp",{type:"image/webp"});
    const {image}=await addHomeImage(file);
    return {image,alt:name,position:42};
  }
  const first=await upload("shoes"),archive=await upload("home"),next=await upload("clothing");
  assert.ok(!isMapCover(first));
  const id=(src:string)=>src.split("/").at(-1)!;
  const slides=[first,archive,{image:"/hero/living-room.webp",alt:"Гостиная",position:50}];
  const legacy={...initialHome,slides,autoplay:true,seconds:14};
  const projection=publicHome(legacy);
  assert.deepEqual(projection.slides,[first]);
  assert.equal(projection.autoplay,false);
  assert.ok(!JSON.stringify(projection).includes(archive.image));
  assert.deepEqual(publicHome({...legacy,slides:[]}).slides,initialHome.slides);
  assert.deepEqual(publicHome({...legacy,sections:legacy.sections.filter(block=>block.kind!=="hero")}).slides,[]);
  const saved=await saveHome({action:"publish",revision:(await homeState()).revision,home:legacy});
  assert.equal((await homeImage(id(first.image),false)).status,200);
  assert.equal((await homeImage(id(archive.image),true)).status,200);
  await assert.rejects(homeImage(id(archive.image),false),{status:404});
  const changed={...legacy,slides:[next,...slides.slice(1)]};
  const draft=await saveHome({action:"save",revision:saved.revision,home:changed});
  assert.deepEqual(draft.draft.slides,changed.slides);
  assert.deepEqual(draft.published.slides,slides);
  await assert.rejects(homeImage(id(next.image),false),{status:404});
  const publication=await saveHome({action:"publish",revision:draft.revision,home:draft.draft});
  assert.equal((await homeImage(id(next.image),false)).status,200);
  await assert.rejects(homeImage(id(first.image),false),{status:404});
  await saveHome({action:"restore",revision:publication.revision});
  const restored=await homeState();
  assert.deepEqual(restored.published,legacy);
  assert.deepEqual(restored.draft,legacy);
  assert.deepEqual(restored.previous,changed);
  assert.equal((await homeImage(id(first.image),false)).status,200);
  await assert.rejects(homeImage(id(next.image),false),{status:404});
});

test("the builder can publish and restore both built-in cover formats without migrating the archive",async()=>{
  const studio={image:"/hero/studio.webp",alt:"Кеды",position:29};
  const archive={image:"/hero/training.webp",alt:"Спорт",position:35};
  const legacy={...initialHome,slides:[studio,archive]};
  const saved=await saveHome({action:"publish",revision:(await homeState()).revision,home:legacy});
  assert.deepEqual(publicHome(saved.published).slides,initialHome.slides);
  const map={...initialHome,slides:[...initialHome.slides,archive]};
  const changed=await saveHome({action:"publish",revision:saved.revision,home:map});
  assert.deepEqual(changed.published.slides,map.slides);
  const restored=await saveHome({action:"restore",revision:changed.revision});
  assert.deepEqual(restored.published.slides,legacy.slides);
  assert.deepEqual(publicHome(restored.published).slides,initialHome.slides);
});
