const PUBLIC_PATHS = ["/masuk", "/siapkan", "/nonaktif", "/api/cron"];

/**
 * Jalur yang tidak memerlukan sesi. `/api/cron` dicocokkan persis atau dengan
 * awalan `/api/cron/`; jalur seperti `/api/cronx` tetap privat.
 */
export function isPublicPath(pathname: string) {
  return PUBLIC_PATHS.some(
    (path) => pathname === path || pathname.startsWith(`${path}/`),
  );
}
