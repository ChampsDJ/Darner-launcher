//! Reads a darner.exe and writes out the `render.pipelines` part it carries, verified.
//! Usage: extract-list <darner.exe> <out file>
use object::{Object, ObjectSection};
use std::io::Read;

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let bytes = std::fs::read(&args[1]).expect("read exe");
    let file = object::File::parse(&*bytes).expect("parse PE");
    // Map file offset <-> virtual address via sections.
    let sections: Vec<(u64, u64, u64)> = file
        .sections()
        .filter_map(|s| s.file_range().map(|(off, size)| (s.address(), off, size)))
        .collect();
    let off_to_va = |off: u64| sections.iter().find(|(_, o, sz)| off >= *o && off < o + sz).map(|(va, o, _)| va + (off - o));
    let va_to_off = |va: u64| sections.iter().find(|(a, _, sz)| va >= *a && va < a + sz).map(|(a, o, _)| o + (va - a));
    let read_u64 = |off: usize| u64::from_le_bytes(bytes[off..off + 8].try_into().unwrap());

    let name = b"render.pipelines";
    let mut found = 0;
    for name_off in memchr_all(&bytes, name) {
        let Some(name_va) = off_to_va(name_off as u64) else { continue };
        // Every 8-aligned place holding (name_va, 16): a &str of the name inside a Part.
        let mut i = 0;
        while i + 16 <= bytes.len() {
            if read_u64(i) == name_va && read_u64(i + 8) == name.len() as u64 {
                // The struct is three (ptr, len) pairs; look at the pairs around this one.
                let start = i.saturating_sub(32);
                let mut hash: Option<String> = None;
                let mut blobs: Vec<(usize, usize)> = Vec::new();
                let mut j = start;
                while j + 16 <= (i + 48).min(bytes.len()) {
                    let (p, l) = (read_u64(j), read_u64(j + 8));
                    if j != i {
                        if let Some(po) = va_to_off(p) {
                            let po = po as usize;
                            if l == 64 && po + 64 <= bytes.len() && bytes[po..po + 64].iter().all(|c| c.is_ascii_hexdigit()) {
                                hash = Some(String::from_utf8(bytes[po..po + 64].to_vec()).unwrap());
                            } else if l > 1024 && po + (l as usize) <= bytes.len() {
                                blobs.push((po, l as usize));
                            }
                        }
                    }
                    j += 8;
                }
                if let Some(hash) = hash {
                    for (po, l) in blobs {
                        let mut out = Vec::new();
                        if flate2::read::DeflateDecoder::new(&bytes[po..po + l]).read_to_end(&mut out).is_err() { continue; }
                        let got = blake3::hash(&out).to_hex().to_string();
                        let magic = out.starts_with(b"VICPSOS1");
                        println!("candidate: packed {} bytes at file offset {:#x}, unpacked {} bytes, magic VICPSOS1={}, blake3 {} (carried {})", l, po, out.len(), magic, got, hash);
                        if got == hash && magic {
                            std::fs::write(&args[2], &out).expect("write");
                            println!("OK: written {} ({} bytes), BLAKE3 verified", args[2], out.len());
                            found += 1;
                        }
                    }
                }
            }
            i += 8;
        }
    }
    if found != 1 { eprintln!("expected exactly one verified list, found {found}"); std::process::exit(1); }
}

fn memchr_all(hay: &[u8], needle: &[u8]) -> Vec<usize> {
    hay.windows(needle.len()).enumerate().filter(|(_, w)| *w == needle).map(|(i, _)| i).collect()
}
