import {adminUsername,buyerUsername,passwordHash,requireStaff} from "./auth";
import {one,store} from "./db";
import {Problem,type Input} from "./validate";

export interface EmployeeRow {
  username:string;
  role:"buyer"|"operator";
  enabled:number;
  external?:boolean;
}

export async function employees(request:Request, input?:Input) {
  const viewer=await requireStaff(request,["superadmin","buyer"]);
  const root=viewer.role==="superadmin";
  const primary=buyerUsername();
  const {transaction}=await store();
  return transaction(async tx=>{
    if (input) {
      const username=String(input.username??"").trim().toLowerCase();
      if (!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(username) || username===adminUsername() || username===viewer.username)
        throw new Problem("Укажите другой логин из 3–32 латинских букв, цифр, точек, дефисов или подчёркиваний.");
      const existing=await one<EmployeeRow>(tx,"SELECT username,role,enabled FROM employees WHERE username=?",username);
      const legacy=username===primary;
      if ((!root && (legacy || existing?.role==="buyer" || input.role==="buyer")))
        throw new Problem("Управление байерами доступно суперадмину.",403);
      if (input.action==="create") {
        if (legacy || existing || await one(tx,"SELECT id FROM customers WHERE username=?",username))
          throw new Problem("Этот логин уже занят.",409);
        if (input.role!=="operator" && input.role!=="buyer") throw new Problem("Выберите роль.");
        await tx.run("INSERT INTO employees(username,role,password) VALUES(?,?,?)",username,input.role,hash(input.password));
      } else {
        if(!existing && !legacy) throw new Problem("Сотрудник не найден.",404);
        if(legacy && !existing) await tx.run("INSERT INTO employees(username,role,password) VALUES(?,'buyer','')",username);
        if (input.action==="access" && typeof input.enabled==="boolean") {
          await tx.run("UPDATE employees SET enabled=? WHERE username=?",Number(input.enabled),username);
        } else if (input.action==="password" && !(legacy && process.env.BUYER_PASSWORD)) {
          await tx.run("UPDATE employees SET password=? WHERE username=?",hash(input.password),username);
        } else if (input.action==="role" && root && !legacy && (input.role==="operator" || input.role==="buyer")) {
          await tx.run("UPDATE employees SET role=? WHERE username=?",input.role,username);
        } else throw new Problem("Действие недоступно.");
        await tx.run("DELETE FROM staff_sessions WHERE username=?",username);
        if (legacy) await tx.run("DELETE FROM buyer_sessions");
      }
    }
    const rows=await tx.all<EmployeeRow>("SELECT username,role,enabled FROM employees ORDER BY username");
    if (root) {
      if (!rows.some(row=>row.username===primary)) rows.unshift({username:primary,role:"buyer",enabled:1});
      return rows.map(row=>({...row,primary:row.username===primary,external:row.username===primary && !!process.env.BUYER_PASSWORD}));
    }
    return rows.filter(row=>row.role==="operator");
  });
}

function hash(value:unknown) {
  if(typeof value!=="string" || value.trim().length<8 || value.length>128)
    throw new Problem("Пароль должен содержать от 8 до 128 символов.");
  return passwordHash(value);
}
