// The attachments a bundle carries (L3, plan 08 §7 step ③), as one flattened table that exists only in a bundle, never in a
// live store (`Q.attachmentShipTable`). Why not ship `attachment` + `attachment_link` as they are: `messages.id` is a LOCAL
// autoincrement and never travels (merge keys on UNIQUE(session_id, uuid)); a `message_id` sent to another machine points at
// someone else's message. So each row carries `session_id` + `msg_uuid` and the receiver finds its own id. Content dedups on
// `sha256`, so one image from several machines costs one row.
import type Database from "better-sqlite3";
import { Q } from "./store/queries.js";

/**
 * A bundle of attachments only - no session, no message, no vector: those created in [`from`, `to`) whose message's session
 * has a host of `hosts` (every host when empty). For a machine that holds the messages but never got their attachments: a
 * delta ships only what the sending machine originated, so the attachments of sessions a web import or a third machine
 * originated never travel (07/12: 2,802 June-August attachments missing on the second machine, every message there).
 */
export interface AttachmentsOnly {
  hosts?: string[];
  from?: string;
  to?: string;
}

/** Rows in the bundle's `attachment_ship` (`db` is the bundle, with the source attached as `src`). */
export function shippedAttachments(db: Database.Database): number {
  return (db.prepare(Q.countAttachmentShip).get() as { c: number }).c;
}

/** Fill the bundle's `attachment_ship` with the attachments `only` names; returns the rows written. */
export function shipAttachmentsOnly(db: Database.Database, only: AttachmentsOnly): number {
  db.exec(Q.attachmentShipTable);
  db.prepare(Q.attachmentShipOnly).run({ from: only.from ?? "", to: only.to ?? "9999", hosts: JSON.stringify(only.hosts ?? []) });
  return shippedAttachments(db);
}

/**
 * Merge side (`db` is the receiving store, the bundle attached as `src`): take the attachments a bundle carries, linked to this
 * machine's own message ids. A bundle from a machine whose switch is off carries no table: nothing happens. Returns the
 * attachments added (those already held, by sha256, add none).
 */
export function receiveAttachments(db: Database.Database): number {
  if (!db.prepare(Q.srcTableExists).get("attachment_ship")) return 0;
  const added = db.prepare(Q.attachmentReceive).run().changes;
  db.prepare(Q.attachmentLinkReceive).run();
  return added;
}
