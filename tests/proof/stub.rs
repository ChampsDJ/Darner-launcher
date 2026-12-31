// Stands in for darner.exe where no game can run: notes what it was started with, and "plays" for a few seconds.
use std::io::Write;
fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let kit = std::env::current_exe().unwrap().parent().unwrap().to_owned();
    let var = |n: &str| std::env::var(n).unwrap_or_else(|_| "-".into());
    let mut f = std::fs::OpenOptions::new().create(true).append(true).open(kit.join("stub.log")).unwrap();
    writeln!(f, "RUN {args:?} data={} local={} temp={} game={}", var("DARNER_DATA_DIR"), var("LOCALAPPDATA"), var("TEMP"), var("DARNER_GAME_DIR")).unwrap();
    if args.is_empty() {
        std::thread::sleep(std::time::Duration::from_secs(6));
    }
}
