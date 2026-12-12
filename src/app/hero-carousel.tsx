"use client";

import {useEffect, useRef, useState, type TouchEvent} from "react";
import "./hero-carousel.css";

const slides = [
  {image: "/hero/studio.webp", alt: "Светлые кеды на фоне оранжевых студийных декораций"},
  {image: "/hero/living-room.webp", alt: "Светлая гостиная с креслами, ковром и зелёными растениями"},
  {image: "/hero/training.webp", alt: "Тренировка на коврике в светлом зале"},
];
const intervalMs = 6000;

export function HeroCarousel() {
  const [current, setCurrent] = useState(0);
  const [playing, setPlaying] = useState(false);
  const touch = useRef<{x: number; y: number} | null>(null);

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const syncPlayback = () => setPlaying(!document.hidden && !preference.matches);
    syncPlayback();
    preference.addEventListener("change", syncPlayback);
    document.addEventListener("visibilitychange", syncPlayback);
    return () => {
      preference.removeEventListener("change", syncPlayback);
      document.removeEventListener("visibilitychange", syncPlayback);
    };
  }, []);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => setCurrent(value => (value + 1) % slides.length), intervalMs);
    return () => window.clearTimeout(timer);
  }, [current, playing]);

  function changeSlide(offset: number) {
    setCurrent(value => (value + offset + slides.length) % slides.length);
  }

  function swipe(event: TouchEvent<HTMLElement>) {
    const start = touch.current;
    const end = event.changedTouches[0];
    touch.current = null;
    if (!start || !end) return;
    const dx = end.clientX - start.x;
    const dy = end.clientY - start.y;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) changeSlide(dx > 0 ? -1 : 1);
  }

  return <section className="yupin-carousel" aria-label="Подборки товаров Yupin. Листайте стрелками или свайпом."
    aria-roledescription="карусель" aria-live={playing ? "off" : "polite"} tabIndex={0}
    onKeyDown={event => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      changeSlide(event.key === "ArrowRight" ? 1 : -1);
    }}
    onTouchStart={event => {
      const point = event.touches[0];
      touch.current = event.touches.length === 1 && point ? {x: point.clientX, y: point.clientY} : null;
    }}
    onTouchEnd={swipe} onTouchCancel={() => {touch.current = null;}}>
    {slides.map((slide, index) => <img key={slide.image} src={slide.image} alt={slide.alt}
      aria-hidden={index !== current} fetchPriority={index === 0 ? "high" : "low"}
      className={index === current ? "is-current" : undefined}/>)}
  </section>;
}
