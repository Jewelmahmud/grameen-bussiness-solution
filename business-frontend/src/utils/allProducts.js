/**
 * Every product of the business for a picker. GET /catalog/products answers at most 100 per page
 * (a larger `limit` is refused), so the pages are read one after another.
 */
const PAGE = 100;
const MAX_PAGES = 30;

export async function listAllProducts(catalog) {
  const all = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    // eslint-disable-next-line no-await-in-loop
    const answer = await catalog.listProducts({ limit: PAGE, page });
    const rows = Array.isArray(answer) ? answer : answer?.items || [];
    all.push(...rows);
    if (rows.length < PAGE) break;
  }
  return all;
}
