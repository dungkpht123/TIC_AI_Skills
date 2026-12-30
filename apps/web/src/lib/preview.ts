export interface Preview { html: string; missing: string[] }

/** The frame has no address of its own and may load nothing: whatever it needs is put into the page here. */
const policy = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:";

/** One page with its style sheets and scripts inside. `read` gives null for a file the project does not have. */
export async function buildPreview(entry: string, read: (path: string) => Promise<string | null>): Promise<Preview> {
  const page = new DOMParser().parseFromString((await read(entry)) ?? '', 'text/html');
  const missing: string[] = [];
  const root = 'http://project.invalid/';
  async function textOf(address: string) {
    const url = new URL(address, root + entry);
    const text = url.href.startsWith(root) ? await read(decodeURIComponent(url.pathname.slice(1))) : null;
    if (text === null) missing.push(address);
    return text ?? '';
  }
  for (const link of page.querySelectorAll<HTMLLinkElement>('link[rel~="stylesheet"][href]')) {
    const style = page.createElement('style');
    style.textContent = (await textOf(link.getAttribute('href')!)).replace(/<\/(style)/gi, '<\\/$1');
    link.replaceWith(style);
  }
  for (const script of page.querySelectorAll<HTMLScriptElement>('script')) {
    const address = script.getAttribute('src');
    if (address) {
      script.textContent = (await textOf(address)).replace(/<\/(script)/gi, '<\\/$1');
      script.removeAttribute('src');
      // A script without an address runs at once, so one that waits for the page goes to its end.
      if (script.hasAttribute('defer') && script.type !== 'module') page.body.append(script);
    }
    if (script.type === 'module') missing.push(...[...script.textContent!.matchAll(/\bimport\s*(?:[^'"()]*?from\s*)?['"]([^'"]+)['"]/g)].map((match) => match[1]!));
  }
  for (const image of page.querySelectorAll('img[src]')) if (!image.getAttribute('src')!.startsWith('data:')) missing.push(image.getAttribute('src')!);
  const meta = page.createElement('meta');
  meta.httpEquiv = 'Content-Security-Policy';
  meta.content = policy;
  page.head.prepend(meta);
  return { html: `<!doctype html>${page.documentElement.outerHTML}`, missing: [...new Set(missing)] };
}
