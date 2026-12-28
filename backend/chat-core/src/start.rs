//! The words a session is started with when an agent opens it for another repo (plan 45 §6f).

/// One word of a command line, quoted the way a Windows program takes it apart again.
fn quoted(s: &str) -> String {
    let (mut out, mut back) = (String::from("\""), 0);
    for c in s.chars() {
        if c == '"' { out.push_str(&"\\".repeat(back + 1)); }
        back = if c == '\\' { back + 1 } else { 0 };
        out.push(c);
    }
    out + &"\\".repeat(back) + "\""
}
/// What a session is started with when an agent opens it for another repo: its name, its first message, and no prompt nobody would see.
#[derive(Default)]
pub struct Start<'a> { pub name: &'a str, pub say: &'a str, pub bypass: bool }
impl Start<'_> {
    pub(crate) fn words(&self) -> String {
        let mut out = String::new();
        if self.bypass { out += " --permission-mode bypassPermissions"; }
        if !self.name.is_empty() { out += &format!(" --name {}", quoted(self.name)); }
        if !self.say.is_empty() { out += &format!(" {}", quoted(self.say)); }
        out
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn a_first_message_stays_one_word_of_the_line() {
        assert_eq!(quoted(r"C:\a b\"), r#""C:\a b\\""#);
        assert_eq!(quoted(r#"say "x""#), r#""say \"x\"""#);
        let s = Start { name: "Shop_Claude_1-2-2026", say: "do it, then report", bypass: true };
        assert_eq!(s.words(), r#" --permission-mode bypassPermissions --name "Shop_Claude_1-2-2026" "do it, then report""#);
    }
}
