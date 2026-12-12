import {defaultCategories} from "./collections";
import {store, type DB} from "./db";
import {Problem, text} from "./validate";

export async function categoryNames(db?: DB) {
  const source = db ?? (await store()).db;
  const rows = await source.all<{name:string}>(
    "SELECT name FROM categories UNION SELECT category AS name FROM products WHERE category<>''",
  );
  const names = rows.map(row => row.name).sort((a, b) => a.localeCompare(b, "ru"));
  return [...new Set([...defaultCategories, ...names])];
}

export async function createCategory(value:unknown) {
  const name = text(value, "Название рубрики", 64);
  const {transaction} = await store();
  return transaction(async tx => {
    const names = await categoryNames(tx);
    if (names.some(existing => existing.toLocaleLowerCase("ru") === name.toLocaleLowerCase("ru"))) {
      throw new Problem("Рубрика с таким названием уже есть.", 409);
    }
    await tx.run("INSERT INTO categories(name) VALUES(?)", name);
    return {name};
  });
}
