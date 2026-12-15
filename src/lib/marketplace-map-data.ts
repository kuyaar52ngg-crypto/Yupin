// Public destinations, not the list of supported product imports in market-url.ts.
// All coordinates use the projection in public/hero/china.svg. Only labels move:
// Shanghai and Hangzhou are just 14 units apart at this scale.
export const marketplaceCities = [
  {
    id: "beijing", name: "Пекин",
    pin: [365.6, 151], bend: [330, 77], label: [285, 77],
    detail: "JD.com начинался с магазина электроники.",
    brands: [
      {id: "jd", name: "JD.com", href: "https://www.jd.com/"},
    ],
  },
  {
    id: "shanghai", name: "Шанхай",
    pin: [407.1, 237.7], bend: [459, 214], label: [459, 192],
    detail: "На Pinduoduo покупают вместе, на Dewu ищут кроссовки.",
    brands: [
      {id: "pinduoduo", name: "Pinduoduo", href: "https://mobile.yangkeduo.com/"},
      {id: "dewu", name: "Dewu", href: "https://www.dewu.com/"},
    ],
  },
  {
    id: "hangzhou", name: "Ханчжоу",
    pin: [396.3, 247.3], bend: [350, 217], label: [268, 217],
    detail: "На Taobao покупают в розницу, а на 1688 берут оптом.",
    brands: [
      {id: "taobao", name: "Taobao", href: "https://www.taobao.com/"},
      {id: "1688", name: "1688", href: "https://www.1688.com/"},
    ],
  },
  {
    id: "guangzhou", name: "Гуанчжоу",
    pin: [339.8, 318.7], bend: [314, 341], label: [256, 341],
    detail: "Vipshop проводит распродажи брендовых вещей.",
    brands: [
      {id: "vipshop", name: "Vipshop", href: "https://www.vip.com/"},
    ],
  },
] as const;
