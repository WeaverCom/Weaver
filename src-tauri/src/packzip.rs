//! Unpacks a pack .zip with streaming limits. Each entry is read through `take(limit)`, so the
//! real decompressed size is enforced even when the zip lies about its sizes (zip bombs).
//! Only `pack.json` and images are allowed; paths must stay inside the archive.
use base64::Engine;
use serde::Serialize;
use std::io::{Cursor, Read};
use tauri::ipc::{InvokeBody, Request};

pub const MAX_FILE_BYTES: usize = 25 * 1024 * 1024;
pub const MAX_UNZIPPED_BYTES: u64 = 50 * 1024 * 1024;
pub const MAX_ENTRIES: usize = 500;
pub const MAX_JSON_BYTES: u64 = 10 * 1024 * 1024;

#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Unpacked {
    pack_json: String,
    /// path -> base64 bytes
    assets: std::collections::BTreeMap<String, String>,
}

fn allowed(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    name == "pack.json"
        || [".png", ".jpg", ".jpeg", ".webp"]
            .iter()
            .any(|ext| lower.ends_with(ext))
}

pub fn unpack(bytes: &[u8]) -> Result<Unpacked, String> {
    if bytes.len() > MAX_FILE_BYTES {
        return Err("file is too large".into());
    }
    let mut archive = zip::ZipArchive::new(Cursor::new(bytes))
        .map_err(|_| "could not read zip file".to_string())?;
    if archive.len() > MAX_ENTRIES {
        return Err("zip has too many entries".into());
    }
    let mut total: u64 = 0;
    let mut pack_json: Option<String> = None;
    let mut assets = std::collections::BTreeMap::new();
    let mut rejected = Vec::new();
    for i in 0..archive.len() {
        let mut file = archive
            .by_index(i)
            .map_err(|_| "could not read zip entry".to_string())?;
        if file.is_dir() {
            continue;
        }
        // A name that isn't valid text is refused like any other unsafe name.
        let Ok(name) = file.name() else {
            rejected.push(format!("(entry {i}: unreadable name)"));
            continue;
        };
        let raw_name = name.into_owned();
        // enclosed_name() rejects absolute paths and `..`; also refuse backslashes and drive letters.
        let safe =
            file.enclosed_name().is_some() && !raw_name.contains('\\') && !raw_name.contains(':');
        if !safe || !allowed(&raw_name) {
            rejected.push(raw_name);
            continue;
        }
        let remaining = MAX_UNZIPPED_BYTES - total;
        let cap = if raw_name == "pack.json" {
            remaining.min(MAX_JSON_BYTES)
        } else {
            remaining
        };
        let mut buf = Vec::new();
        // Read at most cap + 1 bytes: if we get more than cap, the entry is too big, whatever it claims.
        (&mut file)
            .take(cap + 1)
            .read_to_end(&mut buf)
            .map_err(|_| "could not unpack zip entry".to_string())?;
        if buf.len() as u64 > cap {
            return Err(if raw_name == "pack.json" {
                "pack.json is too large".into()
            } else {
                "zip is too large when unpacked".into()
            });
        }
        total += buf.len() as u64;
        if raw_name == "pack.json" {
            pack_json = Some(
                String::from_utf8(buf).map_err(|_| "pack.json is not valid UTF-8".to_string())?,
            );
        } else {
            assets.insert(
                raw_name,
                base64::engine::general_purpose::STANDARD.encode(&buf),
            );
        }
    }
    if !rejected.is_empty() {
        rejected.truncate(10);
        return Err(format!(
            "zip contains files that are not allowed:\n{}",
            rejected.join("\n")
        ));
    }
    let pack_json = pack_json.ok_or("zip must contain pack.json at its root")?;
    Ok(Unpacked { pack_json, assets })
}

/// Receives the zip as a raw byte body (no JSON encoding of the bytes).
#[tauri::command]
pub fn unpack_pack_zip(request: Request<'_>) -> Result<Unpacked, String> {
    match request.body() {
        InvokeBody::Raw(bytes) => unpack(bytes),
        InvokeBody::Json(_) => Err("expected raw bytes".into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    fn make_zip(files: &[(&str, &[u8])]) -> Vec<u8> {
        let mut out = Cursor::new(Vec::new());
        {
            let mut w = zip::ZipWriter::new(&mut out);
            for (name, data) in files {
                w.start_file(*name, zip::write::SimpleFileOptions::default())
                    .unwrap();
                w.write_all(data).unwrap();
            }
            w.finish().unwrap();
        }
        out.into_inner()
    }

    #[test]
    fn unpacks_pack_and_images() {
        let z = make_zip(&[("pack.json", b"{}"), ("art/a.png", &[1, 2, 3])]);
        let u = unpack(&z).unwrap();
        assert_eq!(u.pack_json, "{}");
        assert!(u.assets.contains_key("art/a.png"));
    }

    #[test]
    fn rejects_scripts_and_traversal() {
        assert!(
            unpack(&make_zip(&[("pack.json", b"{}"), ("evil.js", b"x")]))
                .unwrap_err()
                .contains("not allowed")
        );
        assert!(
            unpack(&make_zip(&[("pack.json", b"{}"), ("../x.png", b"x")]))
                .unwrap_err()
                .contains("not allowed")
        );
    }

    #[test]
    fn enforces_real_size_not_declared_size() {
        // 12 MB of zeros compresses tiny but must be refused as pack.json (> 10 MB).
        let big = vec![b' '; 12 * 1024 * 1024];
        let z = make_zip(&[("pack.json", &big)]);
        assert!(z.len() < 1024 * 1024);
        assert_eq!(unpack(&z).unwrap_err(), "pack.json is too large");
    }

    /// Opt-in: WEAVER_TEST_ZIPS=DIR unpacks every .zip in DIR (e.g. zips of private packs made with a local script).
    #[test]
    fn unpacks_external_zips_if_given() {
        let Ok(dir) = std::env::var("WEAVER_TEST_ZIPS") else {
            return;
        };
        let mut count = 0;
        for entry in std::fs::read_dir(&dir).unwrap() {
            let path = entry.unwrap().path();
            if path.extension().and_then(|e| e.to_str()) != Some("zip") {
                continue;
            }
            let bytes = std::fs::read(&path).unwrap();
            let u = unpack(&bytes).unwrap_or_else(|e| panic!("{}: {e}", path.display()));
            assert!(u.pack_json.starts_with('{'), "{}", path.display());
            count += 1;
        }
        assert!(count > 0, "no zips in {dir}");
        println!("unpacked {count} zips from {dir}");
    }

    #[test]
    fn needs_pack_json() {
        assert!(
            unpack(&make_zip(&[("a.png", b"x")]))
                .unwrap_err()
                .contains("pack.json")
        );
    }
}
