export function removeConversation(conversations, id) {
  return conversations.filter((chat) => chat.id !== id);
}

export function nextConversation(conversations, id) {
  const index = conversations.findIndex((chat) => chat.id === id);
  if (index < 0) return null;
  return conversations[index + 1] || conversations[index - 1] || null;
}

export function chatMenuPosition(anchor, menu, viewport) {
  const margin = 8;
  const gap = 5;
  const width = Math.min(menu.width, Math.max(0, viewport.width - margin * 2));
  const height = Math.min(
    menu.height,
    Math.max(0, viewport.height - margin * 2),
  );
  const left = Math.max(
    margin,
    Math.min(anchor.right + gap, viewport.width - width - margin),
  );
  const below = anchor.bottom + gap;
  const top =
    below + height <= viewport.height - margin
      ? below
      : Math.max(margin, anchor.top - height - gap);
  return { left, top };
}
