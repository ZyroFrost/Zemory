// The SQL that finds what the person typed on another machine of theirs, for the guards and the law review (docs/talk-far.ts). It decides whose words count, so it changes through
// the review of the laws only (modules/review/scope.ts). Named here, out of the code that runs it (constitution article 3: SQL lives in one place per domain - store/).

/** The sessions of these titles or ids (`?1`, a JSON list) written to since `?2`, the newest first. One with no title of the kind zemory gives is left out: it may be a run no person sat at,
 *  and a row kept before 5.20.12 does not say so. */
export const FAR_SESSIONS = `SELECT id, title, ended_at AS at FROM sessions WHERE source = 'claude-code' AND title GLOB '*_Claude_[0-9]*' AND ended_at >= ?2
  AND (title IN (SELECT value FROM json_each(?1)) OR id IN (SELECT value FROM json_each(?1))) ORDER BY ended_at DESC`;

/** One session, oldest first: what stands on the person's side and no tool printed, what they picked in a question box, what they said as they refused a call, what the agent said, the boxes it
 *  put up and the lines it typed into an input box itself (`-Line`). A tool can print the same words as the result of a box, so only the result right after the call of one is taken. With them
 *  what the person wrote to it on the Chat page or their phone, a letter in a thread of its own (memory/mail-gm.ts letterText): who wrote it stands before the first arrow, for its words may
 *  hold another one. */
export const FAR_ROWS = `SELECT role, content, timestamp AS at, id FROM messages m WHERE session_id = ?1 AND ((role = 'user' AND tool_name IS NULL AND (content NOT LIKE '[tool_result]%'
      OR content LIKE '[tool_result] The user doesn''t want to %the user said:%'
      OR ((content LIKE '[tool_result] Your questions have been answered: %' OR content LIKE '[tool_result] The user answered: %')
        AND 'AskUserQuestion' = (SELECT tool_name FROM messages WHERE session_id = ?1 AND id < m.id ORDER BY id DESC LIMIT 1))))
    OR (role = 'assistant' AND (tool_name IS NULL OR tool_name = 'AskUserQuestion' OR content LIKE '%-Line %')))
  UNION ALL SELECT role, substr(content, instr(content, char(10, 10)) + 2), timestamp, id FROM messages WHERE session_id = 'mail:to:' || ?1 AND role = 'user' AND tool_name IS NULL
    AND (substr(content, 1, instr(content, ' → ') - 1) LIKE '✉ %/user' OR content LIKE '✉ phone-%')
  ORDER BY 3, 4`;
