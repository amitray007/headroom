import { z } from "zod";

import type {
  ChannelStore,
  DeliveryStore,
  NotificationDeliveryFailure,
  TelegramConfig,
} from "@headroom/core";

import { type Fetch, failureForStatus, post, type SendResult } from "./http.ts";

/**
 * Telegram Bot API calls. Responses are parsed for `ok`, `error_code`, `parameters.retry_after`,
 * `parameters.migrate_to_chat_id` and the result only. `description` can echo request data, so it is used to classify a
 * failure and then dropped: never stored, never logged. The token sits in the URL, so nothing
 * here puts a URL or an error message in its output.
 */

const apiBase = "https://api.telegram.org";

const envelope = z.object({
  ok: z.boolean(),
  error_code: z.number().optional(),
  description: z.string().optional(),
  parameters: z
    .object({ retry_after: z.number().optional(), migrate_to_chat_id: z.number().optional() })
    .optional(),
  result: z.unknown().optional(),
});

type Call = { ok: true; result: unknown } | Extract<SendResult, { ok: false }>;

async function call(
  fetchFn: Fetch,
  token: string,
  method: string,
  payload: unknown,
): Promise<Call> {
  const response = await post(
    fetchFn,
    `${apiBase}/bot${token}/${method}`,
    { "content-type": "application/json" },
    JSON.stringify(payload),
  );
  if (response === "timeout" || response === "network") return { ok: false, failure: response };
  const parsed = envelope.safeParse(await response.json().catch(() => null));
  const body = parsed.success ? parsed.data : null;
  if (response.ok && body?.ok) return { ok: true, result: body.result };
  const status = response.ok ? (body?.error_code ?? 400) : response.status;
  let failure: NotificationDeliveryFailure = failureForStatus(status);
  const description = body?.description?.toLowerCase() ?? "";
  if (status === 400 && description.includes("chat not found")) failure = "not_found";
  if (status === 403 && /blocked|kicked|not a member|deactivated/.test(description))
    failure = "not_found";
  const retryAfter = body?.parameters?.retry_after;
  const movedTo = body?.parameters?.migrate_to_chat_id;
  return {
    ok: false,
    failure,
    ...(movedTo === undefined ? {} : { movedToChatId: String(movedTo) }),
    ...(failure === "rate_limited" && retryAfter !== undefined
      ? { retryAfterSeconds: retryAfter }
      : {}),
  };
}

export async function telegramSend(
  fetchFn: Fetch,
  config: TelegramConfig,
  text: string,
): Promise<SendResult> {
  const result = await call(fetchFn, config.botToken, "sendMessage", {
    chat_id: config.chatId,
    text,
    parse_mode: "HTML",
    link_preview_options: { is_disabled: true },
  });
  return result.ok ? { ok: true } : result;
}

/**
 * Send to a stored channel. When Telegram says the group became a supergroup, save the new chat id
 * to the channel, in `config` too for later sends, and send once more.
 */
export async function telegramSendToChannel(
  fetchFn: Fetch,
  stores: {
    readonly channels: Pick<ChannelStore, "secretConfig" | "update">;
    readonly deliveries: Pick<DeliveryStore, "deleteFailed">;
  },
  channelId: string,
  config: TelegramConfig,
  text: string,
): Promise<SendResult> {
  const first = await telegramSend(fetchFn, config, text);
  if (first.ok || first.movedToChatId === undefined) return first;
  const { botToken, chatId } = config;
  config.chatId = first.movedToChatId;
  const stored = stores.channels.secretConfig(channelId);
  // The owner may have changed the bot or the chat while this was sent.
  if (stored?.type === "telegram" && stored.botToken === botToken && stored.chatId === chatId) {
    stores.channels.update(channelId, { config: { botToken, chatId: config.chatId } });
    stores.deliveries.deleteFailed(channelId);
  }
  return telegramSend(fetchFn, config, text);
}

export type MeResult =
  | { readonly ok: true; readonly username: string; readonly name: string }
  | Extract<SendResult, { ok: false }>;

/** Verify a token and read the bot's username. */
export async function telegramGetMe(fetchFn: Fetch, botToken: string): Promise<MeResult> {
  const result = await call(fetchFn, botToken, "getMe", {});
  if (!result.ok) return result;
  const me = z
    .object({ username: z.string().min(1), first_name: z.string().optional() })
    .safeParse(result.result);
  return me.success
    ? { ok: true, username: me.data.username, name: me.data.first_name || me.data.username }
    : { ok: false, failure: "rejected" };
}

interface TelegramChat {
  readonly id: string;
  readonly title: string;
  readonly type: string;
}

const chatSchema = z.object({
  id: z.number(),
  type: z.string(),
  title: z.string().optional(),
  first_name: z.string().optional(),
  last_name: z.string().optional(),
  username: z.string().optional(),
});
const updateSchema = z.object({
  message: z.object({ chat: chatSchema }).optional(),
  edited_message: z.object({ chat: chatSchema }).optional(),
  channel_post: z.object({ chat: chatSchema }).optional(),
  my_chat_member: z.object({ chat: chatSchema }).optional(),
});

export type ChatsResult =
  | { readonly ok: true; readonly chats: TelegramChat[] }
  | Extract<SendResult, { ok: false }>;

/** The unique chats in the bot's recent updates. Telegram keeps updates for 24 hours. */
export async function telegramGetChats(fetchFn: Fetch, botToken: string): Promise<ChatsResult> {
  const result = await call(fetchFn, botToken, "getUpdates", {
    limit: 100,
    timeout: 0,
    allowed_updates: ["message", "edited_message", "channel_post", "my_chat_member"],
  });
  if (!result.ok) return result;
  const updates = z.array(z.unknown()).safeParse(result.result);
  if (!updates.success) return { ok: false, failure: "rejected" };
  // Newest first: updates arrive oldest first, so walk them backwards and keep each chat's latest sighting.
  const chats = new Map<string, TelegramChat>();
  for (const raw of updates.data.toReversed()) {
    const update = updateSchema.safeParse(raw);
    if (!update.success) continue;
    const chat = (
      update.data.message ??
      update.data.edited_message ??
      update.data.channel_post ??
      update.data.my_chat_member
    )?.chat;
    if (!chat) continue;
    const id = String(chat.id);
    if (chats.has(id)) continue;
    const person = [chat.first_name, chat.last_name].filter(Boolean).join(" ");
    const title = chat.title ?? (person || (chat.username ?? id));
    chats.set(id, { id, title, type: chat.type });
  }
  return { ok: true, chats: [...chats.values()] };
}
