// The repo part of a session title (the person 21/12, in the Repo_Check session: "_ separates the parts, - joins the words
// inside one part, like the date"): `Repo_Check` titles its sessions `Repo-Check_Claude_21-12-2026`. Leading underscores
// are dropped (`_ShopHub` → `ShopHub`, `_DB_Sales` → `DB-Sales`), the others become hyphens. The folder keeps its name.

/** The repo part a session title carries for a repo folder. */
export const titleRepo = (folder: string): string => folder.replace(/^_+/, "").replace(/_/g, "-");

/** Does a title's repo part name this folder - the new form, or the folder's own name that older sessions still carry
 *  while they move over (a live session titled the old way is still that repo's). */
export const titleNamesRepo = (part: string, folder: string): boolean => {
  const p = part.toLowerCase();
  return p === titleRepo(folder).toLowerCase() || p === folder.toLowerCase();
};
