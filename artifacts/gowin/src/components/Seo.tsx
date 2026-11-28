import { useEffect } from "react";

type Props = {
  title: string;
  description?: string;
  canonical?: string;
  noIndex?: boolean;
  image?: string;
  jsonLd?: Record<string, any> | Record<string, any>[];
};

const SITE = "https://gowinrdc.com";
const DEFAULT_DESC = "GoWin is a sports betting and lottery platform in DR Congo. Bet on football, live matches, and lotteries with secure mobile money deposits.";

function upsertMeta(attr: "name" | "property", key: string, content: string) {
  let el = document.head.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
  if (!el) { el = document.createElement("meta"); el.setAttribute(attr, key); document.head.appendChild(el); }
  el.setAttribute("content", content);
}
function upsertLink(rel: string, href: string) {
  let el = document.head.querySelector(`link[rel="${rel}"]`) as HTMLLinkElement | null;
  if (!el) { el = document.createElement("link"); el.setAttribute("rel", rel); document.head.appendChild(el); }
  el.setAttribute("href", href);
}

export function Seo({ title, description = DEFAULT_DESC, canonical, noIndex, image = `${SITE}/favicon.png`, jsonLd }: Props) {
  useEffect(() => {
    const fullTitle = title.includes("GoWin") ? title : `${title} | GoWin RDC`;
    document.title = fullTitle;
    upsertMeta("name", "description", description);
    upsertMeta("name", "robots", noIndex ? "noindex,nofollow" : "index,follow,max-image-preview:large");
    upsertMeta("property", "og:type", "website");
    upsertMeta("property", "og:site_name", "GoWin Sportsbook");
    upsertMeta("property", "og:title", fullTitle);
    upsertMeta("property", "og:description", description);
    upsertMeta("property", "og:image", image);
    upsertMeta("name", "twitter:card", "summary_large_image");
    upsertMeta("name", "twitter:title", fullTitle);
    upsertMeta("name", "twitter:description", description);
    upsertMeta("name", "twitter:image", image);
    const url = canonical || `${SITE}${window.location.pathname}`;
    upsertMeta("property", "og:url", url);
    upsertLink("canonical", url);
    document.documentElement.lang = "fr";

    const id = "seo-jsonld";
    let script = document.getElementById(id) as HTMLScriptElement | null;
    if (jsonLd) {
      if (!script) { script = document.createElement("script"); script.id = id; script.type = "application/ld+json"; document.head.appendChild(script); }
      script.textContent = JSON.stringify(jsonLd);
    } else if (script) {
      script.remove();
    }
  }, [title, description, canonical, noIndex, image, JSON.stringify(jsonLd)]);
  return null;
}
