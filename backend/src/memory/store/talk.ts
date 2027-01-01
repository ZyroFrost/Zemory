// The SQL of the talks the Chat page shows (plan/45 §4a): one session's messages, whole or a part of them, and the lines people typed. Named here, out of
// the code that reads them (constitution article 3: SQL lives in one place per domain - store/).

/** What is said of a session above its talk. */
export const TALK_HEAD = "SELECT source, project_root, title, host FROM sessions WHERE id = ?";

/** A text the host wrote in the person's place (`host`, adapters/claude.ts) stands on their side of a talk, as the rows from before that name do: the page tells
 *  by its words what it is (frontend/scripts/room-text.js), and shows a letter among them under the name of who wrote it. */
const SIDE = "CASE role WHEN 'host' THEN 'user' ELSE role END AS role";

/** A talk from its first message on, up to a cap. */
export const TALK_WHOLE = `SELECT id, uuid, ${SIDE}, content, timestamp FROM messages WHERE session_id = ? ORDER BY id ASC LIMIT ?`;

/** `@before` messages ahead of the message `@from` and `@after` from it on, oldest first. The ids are picked in the index of the session: only the words of
 *  the part are read, not those of the thousands around it. */
export const TALK_PART = `SELECT id, uuid, ${SIDE}, content, timestamp FROM messages WHERE id IN (
    SELECT id FROM (SELECT id FROM messages WHERE session_id = @session AND id < @from ORDER BY id DESC LIMIT @before)
    UNION ALL SELECT id FROM (SELECT id FROM messages WHERE session_id = @session AND id >= @from ORDER BY id ASC LIMIT @after)
  ) ORDER BY id ASC`;

/** How many messages a talk has, and how many of them come after one. */
export const TALK_COUNT = "SELECT COUNT(*) AS total, COUNT(CASE WHEN id > @last THEN 1 END) AS rest FROM messages WHERE session_id = @session";

/** What stands on the person's side of one session and no tool printed, the newest first; of each only its beginning. */
export const TALK_SAID = `SELECT id, substr(content, 1, 20000) AS content, timestamp FROM messages
  WHERE session_id = ? AND role = 'user' AND tool_name IS NULL AND content NOT LIKE '[tool_result]%' ORDER BY id DESC`;

/** What stands on the person's side of every session and holds the words, the row written last first. */
export const TYPED = `SELECT m.id, m.session_id AS session, m.content, m.timestamp, s.source FROM messages_fts f JOIN messages m ON m.id = f.rowid JOIN sessions s ON s.id = m.session_id
  WHERE messages_fts MATCH ? AND m.role = 'user' AND m.tool_name IS NULL AND m.content NOT LIKE '[tool_result]%' ORDER BY f.rowid DESC`;
