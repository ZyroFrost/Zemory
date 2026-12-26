/**
 * plan/46 §3 — what the gate of the laws says about a change, each thing twice: `en` goes to the agent that made the change (its letter, the
 * ledger, `zemory gates reviews`), `vi` to the person (their notice, the Projects page). An agent never reads the second one.
 */
export interface Said { en: string; vi: string }

/** The person's name for the gate, on their notice. */
export const VOICE = { title: "Người chấm luật" };
/** The same gate as the sender of a letter to an agent. */
export const SENDER = "Law reviewer";
/** How a wait on another part of HS begins, in the ledger. */
export const SETS_WAIT = "The sets wait for another part of HS that is not finished";

const say = (en: string, vi: string): Said => ({ en, vi });
export const SAYS = {
  moved: say("The branch or a test changed after it was handed in, so what was handed in is no longer whole. Commit, then hand the new one in.", "Nhánh hoặc bài kiểm đã đổi sau khi nộp, nên bản được nộp không còn nguyên. Commit rồi nộp lại bản mới."),
  clash: (why: string) => say(`While it waited, the main branch changed the same place as this work. Settle the clash, then hand it in again.\n${why}`, `Trong lúc chờ chấm, bản chính đã đổi cùng chỗ với bản này. Sửa chỗ trùng rồi nộp lại.\n${why}`),
  notRun: (why: string) => say(`The machine checks could not run: ${why}`, `Máy kiểm không chạy được: ${why}`),
  failed: (lines: string) => say(`The machine checks did not pass:\n${lines}`, `Máy kiểm chưa đạt:\n${lines}`),
  asRead: say("It only takes the laws back to the version that was read.", "Chỉ đưa luật về đúng bản đã được đọc."),
  noWords: say("The session that handed it in holds no words of the person, so this work stays on its branch as a proposal.", "Phiên nộp không có lời nào của người dùng, nên bản này nằm lại ở nhánh làm đề xuất."),
  notJudged: (why = "") => say(`It could not be judged: ${why || "no verdict"}`, `Chưa chấm được: ${why || "không có kết luận"}`),
  notTheirs: (quote: string, reason: Said) => say(`The words the reviewer quoted are not the person's: "${quote}". ${reason.en}`, `Câu người chấm trích không phải lời người dùng: "${quote}". ${reason.vi}`),
  answeredNo: (answer: string) => say(`The person answered no: "${answer}"`, `Người dùng đáp không: "${answer}"`),
  notOnMain: (main: string) => say(`The main checkout does not stand on the branch ${main}.`, `Bản chính đang không đứng ở nhánh ${main}.`),
  mainMoved: (files: string) => say(`While it was judged, the main branch changed ${files}. Hand it in again to be judged on the new version.`, `Trong lúc chấm, bản chính đã đổi ${files}. Nộp lại để chấm trên bản mới.`),
  busy: (files: string) => say(`Someone is in the middle of editing ${files} in the main checkout.`, `Có người đang sửa dở ${files} ở bản chính.`),
  mergeFailed: (why: string) => say(`The merge hit an error: ${why}`, `Lượt gộp gặp lỗi: ${why}`),
  judgeStopped: say("The review stopped half-way; it runs again by itself.", "Lượt chấm dừng giữa chừng, sẽ tự chạy lại."),
  mergeStopped: say("The merge stopped half-way; it runs again by itself.", "Lượt gộp dừng giữa chừng, sẽ tự chạy lại."),
  notBuilt: (why: string) => say(`The new code could not be built: ${why}`, `Mã mới chưa dựng được: ${why}`),
  notCommitted: (why: string) => say(`The rebuilt sets could not be committed: ${why}`, `Bản dựng lại chưa commit được: ${why}`),
  setsWait: (why: string) => say(`${SETS_WAIT}: ${why}`, `Bộ mẫu chờ phần HS khác chưa xong: ${why}`),
  notSynced: (why: string) => say(`The sync did not finish: ${why}`, `Đồng bộ chưa xong: ${why}`),
};
