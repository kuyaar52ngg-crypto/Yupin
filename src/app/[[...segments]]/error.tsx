"use client";

export default function ShopError() {
  return <main id="main" className="wrap">
    <section className="empty">
      <h1 className="section-title">Не удалось открыть страницу</h1>
      <p role="alert">Сейчас данные недоступны. Попробуйте загрузить страницу ещё раз.</p>
      <button type="button" className="btn" onClick={()=>window.location.reload()}>Попробовать ещё раз</button>
    </section>
  </main>;
}
