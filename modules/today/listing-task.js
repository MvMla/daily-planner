import { listingReady, publishedCount } from "../../core/task-completion.js?v=28";

const PER_PAGE = 3;
const h = (value) => String(value ?? "").replace(/[&<>"]/g, (char) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[char]));

export function pageCount(listing) {
  return Math.ceil(listing.quantity / PER_PAGE);
}

export function listingView(listing, currentPage = 0) {
  const totalPages = pageCount(listing);
  const page = Math.max(0, Math.min(currentPage, totalPages - 1));
  const start = page * PER_PAGE + 1;
  const itemName = h(listing.itemName ?? "商品");
  const action = h(listing.action ?? "上架");
  const size = Math.min(PER_PAGE, listing.quantity - start + 1);
  const itemViews = Array.from({ length: size }, (_, localIndex) => {
    const index = start + localIndex;
    const item = listing.items[index];
    const published = Boolean(item?.published && listingReady(listing, item));
    const confirmationDate = published && item.publishedOn ? ` · ${h(item.publishedOn)}` : "";
    return `<section class="listing-item" data-listing-item="${index}" aria-label="第 ${index} 个${itemName}">
      <header><strong>第 ${index} 个${itemName}</strong><small>${published ? "已" + action + confirmationDate : listingReady(listing, item) ? "准备已完成" : "等待准备"}</small></header>
      ${listing.steps.map((label, n) =>
        `<label><input type="checkbox" data-listing-step="${n}" ${item?.checks.includes(n) ? "checked" : ""} ${published ? "disabled" : ""}>
          ${h(label)}</label>`).join("")}
      <button type="button" class="today-button" data-listing-change="${published ? "undo" : "publish"}"
        ${!published && !listingReady(listing, item) ? "disabled" : ""}>${published ? "撤销" + action : "确认已" + action}</button>
    </section>`;
  });
  return `<div class="listing-detail">
      <div class="today-section-head"><strong>已${action} ${publishedCount(listing)} / ${listing.quantity} 个</strong></div>
      ${itemViews.join("")}
      ${totalPages > 1 ? `<div class="today-actions listing-pager">
        <button type="button" class="today-button" data-listing-page="${page - 1}" ${!page ? "disabled" : ""}>上一组</button>
        <span>${page + 1} / ${totalPages}</span>
        <button type="button" class="today-button" data-listing-page="${page + 1}" ${page + 1 === totalPages ? "disabled" : ""}>下一组</button>
      </div>` : ""}
    </div>`;
}
