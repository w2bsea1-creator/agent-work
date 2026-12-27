export function isFolderTextRequest(value) {
  if (typeof value !== "string") return false;
  const prompt = value.toLowerCase().replace(/[’']/g, "");
  const folder = /\b(?:folders?|directories|directory|workspace)\b|فولڈر/.test(
    prompt,
  );
  if (!folder) return false;
  const text =
    /\b(?:text|contents?|read|open|show|display|print|paste|copy|output|write)\b|\b(?:likh(?:o|na|do|de|den|dijiye)?|dikha(?:o|na|do|de|den|dijiye)?|parh(?:o|na|do)?|bata(?:o|na|do)?)\b|لکھ|دکھا|پڑھ|مواد|ٹیکسٹ/.test(
      prompt,
    );
  const question =
    /\b(?:what(?:s| is)?|whats)\s+(?:is\s+)?(?:in|inside)\b/.test(prompt);
  const listOnly =
    /\b(?:list|names|paths)\b/.test(prompt) &&
    !/\b(?:text|contents?|read|print|paste|copy|output)\b|لکھ|دکھا|پڑھ|مواد|ٹیکسٹ/.test(
      prompt,
    );
  return (text || question) && !listOnly;
}
