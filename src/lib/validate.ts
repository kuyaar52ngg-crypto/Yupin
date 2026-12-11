export class Problem extends Error {
  constructor(message:string, readonly status=400, readonly details:Record<string, unknown>={}) {super(message);}
}
export const MAX_PRICE = 10_000_000;
export const MAX_PHOTO = 3 * 1024 * 1024;
export type Input = Record<string, unknown>;
export function object(value:unknown):Input {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Problem("Проверьте отправленные данные.");
  return value as Input;
}
export function text(value:unknown, field:string, length:number) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > length || value.includes("\0")) throw new Problem(`${field}: укажите от 1 до ${length} символов.`);
  return value.trim();
}
export function integer(value:unknown, field:string, max=2147483647) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1 || value > max) throw new Problem(`${field}: укажите целое число от 1 до ${max}.`);
  return value;
}
export function uuid(value:unknown) {
  if (typeof value !== "string" || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(value)) throw new Problem("Обновите страницу и повторите попытку.");
  return value;
}
export function contact(input:Input) {
  const name = text(input.name,"Имя",120);
  const value = text(input.contact,"Контакт",254);
  const type = input.contact_type;
  const valid = type === "email" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
    || type === "telegram" && /^@?[A-Za-z][\w]{3,30}[A-Za-z0-9_]$/.test(value)
    || type === "phone" && /^\+?[\d\s()-]+$/.test(value) && /^\d{7,15}$/.test(value.replace(/\D/g,""));
  if (!valid) throw new Problem("Укажите корректный телефон, Telegram или email.");
  return {name, contact:value, contact_type:String(type)};
}
export function skuValue(value:unknown) {
  const sku = text(value,"Артикул",64).toUpperCase();
  if (!/^[\p{L}\p{N}_.-]+$/u.test(sku)) throw new Problem("Проверьте артикул.");
  return sku;
}
export async function json(request:Request) {
  const maxBytes=4_500_000;
  if (Number(request.headers.get("content-length"))>maxBytes) throw new Problem("Запрос слишком большой.",413);
  const reader=request.body?.getReader();
  if (!reader) throw new Problem("Проверьте отправленные данные.");
  const decoder=new TextDecoder();
  let raw="", size=0;
  try {
    while (true) {
      const {value,done}=await reader.read();
      if(done)break;
      size+=value.byteLength;
      if(size>maxBytes) {
        await reader.cancel();
        throw new Problem("Запрос слишком большой.",413);
      }
      raw+=decoder.decode(value,{stream:true});
    }
    raw+=decoder.decode();
    return object(JSON.parse(raw));
  } catch (error) {
    if(error instanceof Problem) throw error;
    throw new Problem("Проверьте отправленные данные.");
  } finally {reader.releaseLock();}
}
export async function formFile(request:Request, max:number) {
  if (Number(request.headers.get("content-length")) > max+16384) throw new Problem("Файл слишком большой.",413);
  const form = await request.formData().catch(() => {throw new Problem("Не удалось прочитать файл.");});
  const file = form.get("file");
  if (!(file instanceof File) || !file.size || file.size > max) throw new Problem("Выберите файл подходящего размера.");
  return file;
}
