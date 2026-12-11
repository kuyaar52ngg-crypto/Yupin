"use client";

import {useRef,useState,type TouchEvent} from "react";
import "./hero-carousel.css";

const slides = [
  {
    title: "Дом на каждый день",
    description: "Посуда, декор и находки для дома из Китая.",
    image: "/catalog/hero.webp",
    alt: "Чайник, чашки и кувшин на столе",
    treatment: "scene",
    href: "#catalog",
    action: "Смотреть каталог",
  },
  {
    title: "Готовьте с радостью",
    description: "Посуда и принадлежности для приготовления и сервировки.",
    image: "/catalog/carbon-steel-wok.webp",
    alt: "Стальная сковорода вок с деревянной ручкой",
    treatment: "kitchen",
    href: "/?category=Для+кухни#catalog",
    action: "Товары для кухни",
  },
  {
    title: "Уют в деталях",
    description: "Освещение, кашпо и декор для жилых комнат.",
    image: "/catalog/house-showpiece-plant.webp",
    alt: "Зелёное растение в кашпо на металлической подставке",
    treatment: "interior",
    href: "/?category=Для+дома#catalog",
    action: "Товары для дома",
  },
];

export function HeroCarousel() {
  const [current,setCurrent] = useState(0);
  const touch = useRef<{x:number;y:number}|null>(null);
  const slide = slides[current];
  function changeSlide(offset:number) {
    setCurrent(value=>(value+offset+slides.length)%slides.length);
  }
  function swipe(event:TouchEvent<HTMLDivElement>) {
    const start=touch.current;
    const end=event.changedTouches[0];
    touch.current=null;
    if (!start||!end)return;
    const dx=end.clientX-start.x;
    const dy=end.clientY-start.y;
    if (Math.abs(dx)>50&&Math.abs(dx)>Math.abs(dy)) changeSlide(dx>0?-1:1);
  }

  return <section className="yupin-carousel" aria-label="Подборки для дома" aria-roledescription="карусель">
    <div className="yupin-carousel__content">
      <div className="yupin-carousel__copy" aria-live="polite" aria-atomic="true">
        <h1>{slide.title}</h1>
        <p className="yupin-carousel__description">{slide.description}</p>
        <a className="btn yupin-carousel__cta" href={slide.href}>{slide.action} <span aria-hidden="true">↗</span></a>
      </div>
      <div className="yupin-carousel__controls" role="group" aria-label="Управление слайдами"
        onKeyDown={event=>{
          if(event.key!=="ArrowLeft"&&event.key!=="ArrowRight")return;
          event.preventDefault();
          changeSlide(event.key==="ArrowRight"?1:-1);
        }}>
        <div className="yupin-carousel__pages" role="group" aria-label="Выбрать слайд">
          {slides.map((item,index)=><button key={item.title} type="button" className="yupin-carousel__page"
            aria-label={`Слайд ${index+1}: ${item.title}`} aria-current={current===index?"true":undefined}
            onClick={()=>setCurrent(index)}><span/></button>)}
        </div>
        <div className="yupin-carousel__arrows">
          <button type="button" className="yupin-carousel__arrow" onClick={()=>changeSlide(-1)} aria-label="Предыдущий слайд">←</button>
          <button type="button" className="yupin-carousel__arrow" onClick={()=>changeSlide(1)} aria-label="Следующий слайд">→</button>
        </div>
      </div>
    </div>
    <div className={`yupin-carousel__media yupin-carousel__media--${slide.treatment}`}
      onTouchStart={event=>{
        const point=event.touches[0];
        touch.current=event.touches.length===1&&point?{x:point.clientX,y:point.clientY}:null;
      }}
      onTouchEnd={swipe} onTouchCancel={()=>{touch.current=null;}}>
      <img key={slide.image} src={slide.image} alt={slide.alt} fetchPriority={current===0?"high":"auto"}/>
    </div>
  </section>;
}
