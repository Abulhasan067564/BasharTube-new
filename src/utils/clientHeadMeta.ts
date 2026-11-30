import { SocialShareMetadata, guessVideoMimeType } from './socialMeta';

function upsertMeta(attr: 'name' | 'property', key: string, content: string): void {
  const head = document.head;
  if (!head) return;
  let el = head.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function removeMeta(attr: 'name' | 'property', key: string): void {
  const head = document.head;
  if (!head) return;
  const el = head.querySelector(`meta[${attr}="${key}"]`);
  if (el) el.remove();
}

function upsertLink(
  rel: string,
  href: string,
  extra?: { type?: string; title?: string }
): void {
  const head = document.head;
  if (!head) return;
  const selector = extra?.type
    ? `link[rel="${rel}"][type="${extra.type}"]`
    : `link[rel="${rel}"]`;
  let el = head.querySelector(selector) as HTMLLinkElement | null;
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', rel);
    if (extra?.type) el.setAttribute('type', extra.type);
    head.appendChild(el);
  }
  el.setAttribute('href', href);
  if (extra?.title) {
    el.setAttribute('title', extra.title);
  } else {
    el.removeAttribute('title');
  }
}

function removeLink(rel: string, type?: string): void {
  const head = document.head;
  if (!head) return;
  const selector = type ? `link[rel="${rel}"][type="${type}"]` : `link[rel="${rel}"]`;
  const el = head.querySelector(selector);
  if (el) el.remove();
}

export function applySocialMetadataToDocument(meta: SocialShareMetadata): void {
  if (typeof document === 'undefined' || !document.head) return;

  document.title = meta.title;
  upsertMeta('name', 'description', meta.description);
  upsertLink('canonical', meta.canonicalUrl);

  upsertMeta('property', 'og:site_name', meta.siteName);
  upsertMeta('property', 'og:type', meta.ogType);
  upsertMeta('property', 'og:title', meta.title);
  upsertMeta('property', 'og:description', meta.description);
  upsertMeta('property', 'og:url', meta.canonicalUrl);
  upsertMeta('property', 'og:image', meta.imageUrl);
  upsertMeta('property', 'og:image:secure_url', meta.imageUrl);
  upsertMeta('property', 'og:image:alt', meta.imageAlt);
  upsertMeta('property', 'og:image:width', '1200');
  upsertMeta('property', 'og:image:height', '630');

  if (meta.videoUrl) {
    const mime = meta.videoMimeType || guessVideoMimeType(meta.videoUrl);
    upsertMeta('property', 'og:video', meta.videoUrl);
    upsertMeta('property', 'og:video:secure_url', meta.videoUrl);
    upsertMeta('property', 'og:video:type', mime);
    upsertMeta('property', 'og:video:width', '1080');
    upsertMeta('property', 'og:video:height', '1920');
  } else {
    removeMeta('property', 'og:video');
    removeMeta('property', 'og:video:secure_url');
    removeMeta('property', 'og:video:type');
    removeMeta('property', 'og:video:width');
    removeMeta('property', 'og:video:height');
  }

  upsertMeta('name', 'twitter:card', meta.twitterCard);
  upsertMeta('name', 'twitter:title', meta.title);
  upsertMeta('name', 'twitter:description', meta.description);
  upsertMeta('name', 'twitter:image', meta.imageUrl);
  upsertMeta('name', 'twitter:image:alt', meta.imageAlt);

  if (meta.oembedUrl) {
    upsertLink('alternate', meta.oembedUrl, {
      type: 'application/json+oembed',
      title: meta.title,
    });
  } else {
    removeLink('alternate', 'application/json+oembed');
  }

  // Keep a single deterministic Schema.org JSON-LD block in <head>
  const existingScripts = document.head.querySelectorAll('script[type="application/ld+json"]');
  existingScripts.forEach((node) => {
    if (node.id !== 'bashartube-jsonld') node.remove();
  });

  let ldScript = document.getElementById('bashartube-jsonld') as HTMLScriptElement | null;
  if (meta.jsonLd) {
    if (!ldScript) {
      ldScript = document.createElement('script');
      ldScript.id = 'bashartube-jsonld';
      ldScript.type = 'application/ld+json';
      document.head.appendChild(ldScript);
    }
    ldScript.textContent = JSON.stringify(meta.jsonLd);
  } else if (ldScript) {
    ldScript.remove();
  }
}
