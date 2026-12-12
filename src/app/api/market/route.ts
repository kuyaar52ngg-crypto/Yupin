import sharp from "sharp";
import {ensureOrigin} from "@/lib/auth";
import {inspectMarket} from "@/lib/market";
import {validateMarketUrl} from "@/lib/market-url";
import {Problem} from "@/lib/validate";

export const runtime = "nodejs";

const maxScreenshot = 2 * 1024 * 1024;
const maxRequest = maxScreenshot + 16384;
const formats = new Map([["image/png", "png"], ["image/jpeg", "jpeg"], ["image/webp", "webp"]]);
const noCache = {"Cache-Control": "private, no-store"};
let running = 0;
let windowStart = 0;
let requests = 0;

async function readForm(request: Request) {
  const contentType = request.headers.get("content-type") ?? "";
  if (!/^multipart\/form-data;/i.test(contentType) || !request.body) {
    throw new Problem("Отправьте ссылку и скриншот через форму.");
  }
  if (Number(request.headers.get("content-length")) > maxRequest) {
    throw new Problem("Скриншот должен быть не больше 2 МиБ.", 413);
  }
  const stream = request.body.getReader();
  const timer = setTimeout(() => {void stream.cancel().catch(() => undefined);}, 5000);
  const chunks: Buffer[] = [];
  let size = 0;
  try {
    while (true) {
      const {done, value} = await stream.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxRequest) {
        void stream.cancel().catch(() => undefined);
        throw new Problem("Скриншот должен быть не больше 2 МиБ.", 413);
      }
      chunks.push(Buffer.from(value));
    }
    return await new Response(Buffer.concat(chunks), {headers: {"Content-Type": contentType}}).formData();
  } catch (error) {
    if (error instanceof Problem) throw error;
    throw new Problem("Не удалось прочитать форму.");
  } finally {
    clearTimeout(timer);
    stream.releaseLock();
  }
}

async function screenshotData(file: FormDataEntryValue | null) {
  if (file === null || (file instanceof File && !file.name && !file.size)) return;
  if (!(file instanceof File) || !file.size || !formats.has(file.type)) {
    throw new Problem("Выберите скриншот в формате JPEG, PNG или WebP.");
  }
  if (file.size > maxScreenshot) throw new Problem("Скриншот должен быть не больше 2 МиБ.", 413);
  try {
    const image = sharp(Buffer.from(await file.arrayBuffer()), {limitInputPixels: 16_000_000});
    const metadata = await image.metadata();
    if (metadata.format !== formats.get(file.type) || (metadata.pages ?? 1) > 1) throw new Error();
    const data = await image.rotate().resize(1800, 1800, {fit: "inside", withoutEnlargement: true}).webp().toBuffer();
    return `data:image/webp;base64,${data.toString("base64")}`;
  } catch {
    throw new Problem("Не удалось прочитать скриншот. Выберите статичное изображение JPEG, PNG или WebP.");
  }
}

export async function POST(request: Request) {
  try {
    ensureOrigin(request);
    const now = Date.now();
    if (now - windowStart >= 60_000) {
      windowStart = now;
      requests = 0;
    }
    if (requests >= 24 || running >= 3) {
      throw new Problem("Сервис разбора занят. Попробуйте позже или заполните данные вручную.", 429);
    }
    requests++;
    running++;
    try {
      const form = await readForm(request);
      const value = form.get("url");
      if (typeof value !== "string") throw new Problem("Добавьте ссылку на товар.");
      let url: string;
      try {url = validateMarketUrl(value);} catch (error) {
        throw new Problem(error instanceof Error ? error.message : "Проверьте ссылку на товар.");
      }
      const screenshot = await screenshotData(form.get("screenshot"));
      return Response.json(await inspectMarket(url, screenshot), {headers: noCache});
    } finally {
      running--;
    }
  } catch (error) {
    const problem = error instanceof Problem ? error :
      new Problem("Разбор сейчас недоступен. Заполните данные вручную.", 503);
    return Response.json({error: problem.message}, {status: problem.status, headers: noCache});
  }
}
