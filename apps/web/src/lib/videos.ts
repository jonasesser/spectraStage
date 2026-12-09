/**
 * The show's uploaded videos on a projector PC: loaded ahead (with the show's token) as local
 * object URLs, so a video played in starts at once and every PC has it.
 */
export class ShowVideos {
  private cache = new Map<string, string | 'loading' | 'failed'>();
  constructor(private token: () => string) {}

  url = (id: string): string | null => {
    const c = this.cache.get(id);
    if (c && c !== 'loading' && c !== 'failed') return c;
    if (!c) this.load(id);
    return null;
  };

  /** Load these (new ones), forget the others. */
  sync(ids: readonly string[]): void {
    for (const id of ids) if (!this.cache.has(id)) this.load(id);
    for (const [id, v] of this.cache)
      if (!ids.includes(id)) {
        if (v !== 'loading' && v !== 'failed') URL.revokeObjectURL(v);
        this.cache.delete(id);
      }
  }

  private load(id: string): void {
    this.cache.set(id, 'loading');
    void fetch(`/api/videos/${encodeURIComponent(id)}`, {
      headers: { authorization: `Bearer ${this.token()}` },
    })
      .then(async (res) => {
        if (!res.ok) throw new Error(String(res.status));
        const blob = await res.blob();
        if (this.cache.get(id) === 'loading') this.cache.set(id, URL.createObjectURL(blob));
      })
      .catch(() => {
        if (this.cache.get(id) === 'loading') this.cache.set(id, 'failed');
      });
  }
}

const perConn = new WeakMap<object, ShowVideos>();
export function showVideosFor(conn: { authToken: string }): ShowVideos {
  let v = perConn.get(conn);
  if (!v) {
    v = new ShowVideos(() => conn.authToken);
    perConn.set(conn, v);
  }
  return v;
}

/** Fetches a sound recording (own uploads need the show's token; library files are public). */
export function soundFetcher(conn: { authToken: string } | null): (url: string) => Promise<ArrayBuffer> {
  return (url) =>
    fetch(
      url,
      conn && url.startsWith('/api/') ? { headers: { authorization: `Bearer ${conn.authToken}` } } : {},
    ).then((r) => {
      if (!r.ok) throw new Error(String(r.status));
      return r.arrayBuffer();
    });
}

/**
 * The logo of the show's private branding on a projector PC: fetched with the show's token and
 * decoded once; other logos are forgotten (only one is ever in use).
 */
export class BrandLogo {
  private id: string | null = null;
  private img: HTMLImageElement | null = null;
  private url: string | null = null;
  constructor(private token: () => string) {}

  get = (id: string): CanvasImageSource | null => {
    if (id !== this.id) this.load(id);
    return this.img;
  };

  private load(id: string): void {
    this.id = id;
    this.img = null;
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = null;
    void fetch(`/api/brand/logo/${encodeURIComponent(id)}`, {
      headers: { authorization: `Bearer ${this.token()}` },
    })
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
      .then(async (blob) => {
        if (this.id !== id) return;
        const url = URL.createObjectURL(blob);
        const img = new Image();
        img.src = url;
        await img.decode();
        if (this.id !== id) return URL.revokeObjectURL(url);
        this.url = url;
        this.img = img;
      })
      .catch(() => {
        // try again a little later
        setTimeout(() => {
          if (this.id === id && !this.img) this.id = null;
        }, 15_000);
      });
  }
}

const logos = new WeakMap<object, BrandLogo>();
export function brandLogoFor(conn: { authToken: string }): BrandLogo {
  let v = logos.get(conn);
  if (!v) {
    v = new BrandLogo(() => conn.authToken);
    logos.set(conn, v);
  }
  return v;
}
