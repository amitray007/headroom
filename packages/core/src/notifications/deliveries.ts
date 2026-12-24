import { and, desc, eq, isNotNull, lt, or, sql } from "drizzle-orm";

import { type Db, schema } from "../db/index.ts";
import type { NotificationDeliveryFailure, NotificationDeliveryStatus } from "../enums.ts";

/** The dedupe record and retry state for one event on one channel. Holds no credential and no response body. */

export interface DeliveryRow {
  readonly channelId: string;
  readonly eventId: string;
  readonly kind: string;
  readonly status: NotificationDeliveryStatus;
  readonly attempts: number;
  readonly failure: NotificationDeliveryFailure | null;
  readonly firstAttemptAt: Date;
  readonly lastAttemptAt: Date;
  readonly nextAttemptAt: Date | null;
  readonly deliveredAt: Date | null;
}

export interface AttemptRecord {
  readonly channelId: string;
  readonly eventId: string;
  readonly kind: string;
  readonly status: NotificationDeliveryStatus;
  readonly attempts: number;
  readonly failure: NotificationDeliveryFailure | null;
  readonly at: Date;
  readonly nextAttemptAt: Date | null;
}

export interface LastDelivery {
  readonly status: NotificationDeliveryStatus;
  readonly at: Date;
  readonly failure: NotificationDeliveryFailure | null;
}

export class DeliveryStore {
  constructor(private readonly db: Db) {}

  get(channelId: string, eventId: string): DeliveryRow | null {
    return (
      this.db
        .select()
        .from(schema.notificationDeliveries)
        .where(
          and(
            eq(schema.notificationDeliveries.channelId, channelId),
            eq(schema.notificationDeliveries.eventId, eventId),
          ),
        )
        .get() ?? null
    );
  }

  /** Insert the first attempt, or update the row for a later one. */
  recordAttempt(attempt: AttemptRecord): void {
    const delivered = attempt.status === "delivered" ? attempt.at : null;
    this.db
      .insert(schema.notificationDeliveries)
      .values({
        channelId: attempt.channelId,
        eventId: attempt.eventId,
        kind: attempt.kind,
        status: attempt.status,
        attempts: attempt.attempts,
        failure: attempt.failure,
        firstAttemptAt: attempt.at,
        lastAttemptAt: attempt.at,
        nextAttemptAt: attempt.nextAttemptAt,
        deliveredAt: delivered,
      })
      .onConflictDoUpdate({
        target: [schema.notificationDeliveries.channelId, schema.notificationDeliveries.eventId],
        set: {
          status: attempt.status,
          attempts: attempt.attempts,
          failure: attempt.failure,
          lastAttemptAt: attempt.at,
          nextAttemptAt: attempt.nextAttemptAt,
          deliveredAt: delivered,
        },
      })
      .run();
  }

  /** Forget the channel's given-up sends, so a notice that is still current is sent again. */
  deleteFailed(channelId: string): void {
    this.db
      .delete(schema.notificationDeliveries)
      .where(
        and(
          eq(schema.notificationDeliveries.channelId, channelId),
          eq(schema.notificationDeliveries.status, "failed"),
        ),
      )
      .run();
  }

  /** The most recent attempt on the channel, or null when it never sent. */
  lastDelivery(channelId: string): LastDelivery | null {
    const row = this.db
      .select()
      .from(schema.notificationDeliveries)
      .where(eq(schema.notificationDeliveries.channelId, channelId))
      .orderBy(desc(schema.notificationDeliveries.lastAttemptAt))
      .limit(1)
      .get();
    return row ? { status: row.status, at: row.lastAttemptAt, failure: row.failure } : null;
  }

  /**
   * When an event of this kind whose id starts with `eventIdPrefix` last reached, or may have reached,
   * the channel: a delivery, or an attempt that timed out after the request was sent.
   */
  lastSentAt(channelId: string, kind: string, eventIdPrefix: string): Date | null {
    const t = schema.notificationDeliveries;
    const sentAt = sql<number>`coalesce(${t.deliveredAt}, ${t.lastAttemptAt})`;
    const row = this.db
      .select({ at: sentAt })
      .from(t)
      .where(
        and(
          eq(t.channelId, channelId),
          eq(t.kind, kind),
          or(isNotNull(t.deliveredAt), eq(t.failure, "timeout")),
          sql`substr(${t.eventId}, 1, ${eventIdPrefix.length}) = ${eventIdPrefix}`,
        ),
      )
      .orderBy(desc(sentAt))
      .limit(1)
      .get();
    return row ? new Date(row.at) : null;
  }

  /** Delete records whose last attempt is older than the cutoff. Returns the count. */
  prune(olderThan: Date): number {
    return this.db
      .delete(schema.notificationDeliveries)
      .where(lt(schema.notificationDeliveries.lastAttemptAt, olderThan))
      .returning({ id: schema.notificationDeliveries.eventId })
      .all().length;
  }
}
