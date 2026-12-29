/* `asset()` tags a file's URL with this build's id (vite.config.ts), so new code never meets the
   old models or sounds a browser still holds. The other way round — an old page, new files on the
   server — is the script in index.html's head: it moves the page on to the live build. */

declare const __BUILD__: string;
const BUILD = __BUILD__;

export const asset = (path: string) => `${import.meta.env.BASE_URL}${path}?v=${BUILD}`;
