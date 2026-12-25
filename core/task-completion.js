export function subtasksFor(task) {
  return task.subtasks?.length ? task.subtasks : [{
    title: task.title, count: 1, doneCount: task.status === "done" ? 1 : 0,
  }];
}

export function updatedSubtasks(task, index, delta) {
  const subtasks = subtasksFor(task);
  const row = subtasks[index];
  if (!row || ![-1, 1].includes(delta)) return;
  const doneCount = row.doneCount + delta;
  if (doneCount < 0 || doneCount > row.count) return;
  return subtasks.map((step, i) => i === index ? { ...step, doneCount } : step);
}

export function listingReady(listing, item) {
  return listing.steps.every((_, index) => item?.checks.includes(index));
}

function isItem(listing, index) {
  return Number.isSafeInteger(index) && index >= 1 && index <= listing.quantity;
}

export function confirmedListingItems(listing) {
  return Object.entries(listing.items).filter(([key, item]) =>
    isItem(listing, Number(key)) && item.published && listingReady(listing, item))
    .map(([, item]) => item);
}

export function publishedCount(listing) {
  return confirmedListingItems(listing).length;
}

export function changeListing(listing, index, action, step, checked, date) {
  if (!isItem(listing, index)) return false;
  const item = listing.items[index] || { checks: [], published: false };
  if (action === "check") {
    if (item.published || !Number.isInteger(step) || step < 0 || step >= listing.steps.length) return false;
    item.checks = item.checks.filter((n) => n !== step);
    if (checked) item.checks.push(step);
  } else if (action === "publish") {
    if (item.published || !listingReady(listing, item)) return false;
    item.published = true;
    item.publishedOn = date;
    item.publishedAt = new Date().toISOString();
  } else if (action === "undo") {
    if (!item.published) return false;
    item.published = false;
    delete item.publishedOn;
    delete item.publishedAt;
  } else return false;
  listing.items[index] = item;
  return true;
}

export function isTaskComplete(task) {
  return task.listing ? publishedCount(task.listing) === task.listing.quantity
    : subtasksFor(task).every(({ count, doneCount }) => doneCount === count);
}
