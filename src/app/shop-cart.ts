"use client";

import {useEffect, useState} from "react";

export type CartItem = {id: number; name: string; price: number; thumbnail: string; quantity: number};
export const cartLimit = 999;

const cartKey = "yupin.cart";
const cartEvent = "yupin:cart";

export function readCart(): CartItem[] {
  try {
    const rows = JSON.parse(localStorage.getItem(cartKey) ?? "[]");
    if (!Array.isArray(rows)) return [];
    return rows.filter(row =>
      row && Number.isSafeInteger(row.id) && row.id > 0 &&
      Number.isSafeInteger(row.quantity) && row.quantity > 0 && row.quantity <= cartLimit &&
      Number.isSafeInteger(row.price) && row.price > 0 &&
      typeof row.name === "string" && typeof row.thumbnail === "string");
  } catch {
    return [];
  }
}

export function writeCart(rows: CartItem[]) {
  localStorage.setItem(cartKey, JSON.stringify(rows));
  window.dispatchEvent(new CustomEvent(cartEvent, {
    detail: rows.reduce((total, row) => total + row.quantity, 0),
  }));
}

export function useCart() {
  const [items, setItems] = useState<CartItem[] | null>(null);
  useEffect(() => {
    const sync = () => setItems(readCart());
    const onStorage = (event: StorageEvent) => {
      if (event.key === cartKey || event.key === null) sync();
    };
    sync();
    window.addEventListener(cartEvent, sync);
    window.addEventListener("storage", onStorage);
    window.addEventListener("pageshow", sync);
    return () => {
      window.removeEventListener(cartEvent, sync);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("pageshow", sync);
    };
  }, []);
  return items;
}
