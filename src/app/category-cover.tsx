import {collections} from "@/lib/collections";

const covers = new Set(Object.values(collections).filter(path => path.startsWith("/collections/")));

export function CategoryCover({image, columns}: {image: string; columns: number}) {
  const fallback = <img src={image} alt="" loading="lazy" decoding="async"/>;
  if (!covers.has(image)) return <span className="category-photo">{fallback}</span>;

  // Generated offline by scripts/category-covers.ts. Keep the WebP for wide single-column layouts.
  const path = image.replace("/collections/", "/collections/preview/").replace(".webp", "");
  const large = image === "/collections/beauty.webp" ? 767 : 768;
  const mobile = Math.min(columns, 2);
  const sizes = "auto, (max-width: 800px) " + 91 / mobile + "vw, min(" +
    (91 / columns).toFixed(2) + "vw, " + 1560 / columns + "px)";
  return <picture className="category-photo">
    <source type="image/avif" media={columns === 1 ? "(max-width: 844px)" : undefined}
      sizes={sizes} srcSet={path + "-448.avif 448w, " + path + "-" + large + ".avif " + large + "w"}/>
    {fallback}
  </picture>;
}
