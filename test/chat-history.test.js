import { test } from "node:test";
import assert from "node:assert/strict";
import {
  chatMenuPosition,
  nextConversation,
  removeConversation,
} from "../src/chat-history.js";

const chats = [
  { id: "first", title: "First", messages: [] },
  { id: "second", title: "Second", messages: [] },
  { id: "third", title: "Third", messages: [] },
];

test("deleting a conversation removes only that chat and preserves history order", () => {
  const remaining = removeConversation(chats, "second");
  assert.deepEqual(remaining, [chats[0], chats[2]]);
  assert.deepEqual(
    chats.map((chat) => chat.id),
    ["first", "second", "third"],
  );
  assert.deepEqual(removeConversation(chats, "missing"), chats);
  assert.deepEqual(removeConversation([chats[0]], "first"), []);
});

test("deletion focuses the next visible chat, then the previous chat, then nothing", () => {
  assert.equal(nextConversation(chats, "first"), chats[1]);
  assert.equal(nextConversation(chats, "second"), chats[2]);
  assert.equal(nextConversation(chats, "third"), chats[1]);
  assert.equal(nextConversation([chats[0]], "first"), null);
  assert.equal(nextConversation(chats, "missing"), null);
});

test("the chat menu opens below its trigger and flips or clamps at viewport edges", () => {
  const menu = { width: 154, height: 44 };
  assert.deepEqual(
    chatMenuPosition({ left: 205, right: 231, top: 350, bottom: 376 }, menu, {
      width: 1280,
      height: 800,
    }),
    { left: 236, top: 381 },
  );
  assert.deepEqual(
    chatMenuPosition({ left: 205, right: 231, top: 740, bottom: 766 }, menu, {
      width: 1280,
      height: 800,
    }),
    { left: 236, top: 691 },
  );
  assert.deepEqual(
    chatMenuPosition({ left: 8, right: 34, top: 200, bottom: 226 }, menu, {
      width: 284,
      height: 265,
    }),
    { left: 39, top: 151 },
  );
  assert.deepEqual(
    chatMenuPosition({ left: 205, right: 231, top: 200, bottom: 226 }, menu, {
      width: 390,
      height: 844,
    }),
    { left: 228, top: 231 },
  );
  assert.deepEqual(
    chatMenuPosition({ left: 270, right: 296, top: 10, bottom: 36 }, menu, {
      width: 300,
      height: 100,
    }),
    { left: 138, top: 41 },
  );
});
