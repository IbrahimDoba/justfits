// Client-safe shop defaults, shared by the server-rendered /shop page and its
// client filters (lib/shop/list.ts pulls in Prisma, so keep these separate).
export const SHOP_DEFAULT_SORT = "price-high";
// High enough to show the whole catalogue: the shop has no "load more", so
// anything past this cap would silently disappear from the grid.
export const SHOP_PAGE_LIMIT = 500;
