"use client";

import {useRef, useState, type PointerEvent} from "react";
import {ArrowUpRight} from "lucide-react";
import {marketplaceCities} from "@/lib/marketplace-map-data";
import "./marketplace-map.css";

type City = typeof marketplaceCities[number];

export function MarketplaceMap() {
  const [selected, setSelected] = useState<City | null>(null);
  const [preview, setPreview] = useState<City | null>(null);
  const highlight = preview ?? selected;
  const buttons = useRef<Partial<Record<City["id"], HTMLButtonElement | null>>>({});

  function markerProps(city: City) {
    return {
      "data-active": selected === city,
      "data-highlighted": highlight === city,
      onPointerEnter: (event: PointerEvent) => {if (event.pointerType !== "touch") setPreview(city);},
      onPointerLeave: () => setPreview(null),
    };
  }

  function select(city: City | null) {
    setPreview(null);
    setSelected(city === selected ? null : city);
  }

  return <figure className="marketplace-map" aria-label="Карта Китая: где появились маркетплейсы"
    data-selected={selected?.id ?? "all"} data-highlight={highlight?.id ?? "all"}
    onKeyDown={event => {if (event.key === "Escape") select(null);}}>
    <div className="marketplace-chart">
      <svg className="marketplace-pins" viewBox="0 0 530 380" aria-hidden="true">
        {marketplaceCities.map(city => {
          const {id, pin, bend, label} = city;
          return <g key={id} className={`marketplace-pin marketplace-${id}`}
            {...markerProps(city)}>
            <polyline points={`${pin} ${bend} ${label}`} fill="none" stroke="currentColor" vectorEffect="non-scaling-stroke"/>
            <circle className="marketplace-halo" cx={pin[0]} cy={pin[1]} r="8" fill="none" stroke="currentColor"/>
            <circle className="marketplace-dot" cx={pin[0]} cy={pin[1]} r="4" fill="currentColor" stroke="var(--sheet)"/>
            {/* Pointer shortcut for the same city button; keep the two east-coast targets disjoint. */}
            <circle className="marketplace-hit" cx={pin[0]} cy={pin[1]} fill="transparent"
              r={id === "shanghai" || id === "hangzhou" ? 7 : 12}
              onClick={() => {
                buttons.current[id]?.focus({preventScroll: true});
                select(city);
              }}/>
          </g>;
        })}
      </svg>
      <ul className="marketplace-cities">
        {marketplaceCities.map(city => {
          const {id, name, label: [x, y], brands} = city;
          return <li className={`marketplace-label marketplace-${id}`} key={id}
            style={{left: x / 530 * 100 + "%", top: y / 380 * 100 + "%"}}
            {...markerProps(city)}
            onFocus={() => setPreview(city)}
            onBlur={event => {if (!event.currentTarget.contains(event.relatedTarget)) setPreview(null);}}>
            <button type="button" className="marketplace-city" aria-pressed={selected === city}
              ref={button => {buttons.current[id] = button;}} onClick={() => select(city)}>{name}</button>
            <div className="marketplace-brands">
              {brands.map(brand => <a className="marketplace-link" key={brand.id} href={brand.href} title={brand.name}
                target="_blank" rel="noopener noreferrer" aria-label={`${brand.name}, ${name} (откроется в новой вкладке)`}>
                <img src={`/marketplaces/${brand.id}.webp`} alt="" width="44" height="44"/>
                <span>{brand.name}</span>
                <ArrowUpRight size={14} aria-hidden="true"/>
              </a>)}
            </div>
          </li>;
        })}
      </ul>
    </div>
    <figcaption className="marketplace-caption">
      <span aria-live="polite" aria-atomic="true">
        {highlight ? `${highlight.name} · ${highlight.detail}` : "Выберите город или откройте сайт по логотипу."}
      </span>
      <button type="button" className="marketplace-reset" disabled={!selected} onClick={() => select(null)}>
        Все города
      </button>
    </figcaption>
  </figure>;
}
